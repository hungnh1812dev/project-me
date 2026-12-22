#!/usr/bin/env node
// Runs e2e specs one at a time and records which source files each one executed. This is the
// ground truth for "which specs use this file": the files really run, not the module map.
//   server   cms-api loads scripts/e2e-coverage/cms-api-coverage.cjs (E2E_COVERAGE=1). Before each
//            spec the cms-api process is restarted (dev-stack restart-api), so the modules it loads
//            and the functions it runs are counted for that spec only. dist/x.js maps to src/x.ts
//            (tsconfig: rootDir src, outDir dist). A module with no function of its own (constants,
//            types) counts as used when a used module imports it.
//   browser  src/Coverage.fixture.ts writes, per test, the scripts that ran and the start offsets of
//            the functions that ran. Vite serves source files by path (/src/…, /@fs/…); any other
//            script (Next/Turbopack chunks, and the server-rendered chunks Chrome reports as
//            about://React/Server/file://…) maps through its source map: function offset -> generated
//            position -> original source. Scripts that come only from node_modules are third-party.
// Output: .e2e-coverage/by-spec.json, spec -> the source files it executed, with the scripts that
// could not be mapped listed apart. Each spec runs with E2E_STACK=dev against the kept dev stack.
// Usage: node scripts/e2e-coverage/run-coverage.mjs [tests/<spec> ...]   (default: every spec)
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const E2E_TESTS = join(ROOT, 'apps/e2e/tests');
const OUT = join(ROOT, '.e2e-coverage');
const BROWSER_DIR = join(OUT, 'browser');
const LOG_DIR = join(OUT, 'logs');
const CMS_API_DIST = 'apps/cms-api/dist/';
const COVERAGE_HOOK = process.env.E2E_COVERAGE_HOOK ?? 'http://127.0.0.1:9230';
const APP_PREFIXES = ['apps/web/', 'apps/cms-admin/', 'packages/form-commons/'];
const TRACKED = new Set(
  execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', 'apps', 'packages'],
    {
      cwd: ROOT,
      encoding: 'utf8',
    },
  )
    .split('\n')
    .filter(Boolean),
);
const importersOf = JSON.parse(
  readFileSync(join(ROOT, 'apps/e2e/affected/file-importers.json'), 'utf8'),
);

const requested = process.argv.slice(2).map((arg) => arg.replace(/^tests\//, ''));
const specs = requested.length
  ? requested
  : readdirSync(E2E_TESTS)
      .filter((file) => file.endsWith('.e2e.spec.ts'))
      .sort();

// ---- server: the cms-api hook -------------------------------------------------------------
// The hook answers a moment after the api restarts and can reset a connection: retry a few times.
const HOOK_ATTEMPTS = 5;
const HOOK_RETRY_DELAY_MS = 1000;
async function fetchHook(path) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await fetch(`${COVERAGE_HOOK}${path}`);
    } catch (error) {
      if (attempt >= HOOK_ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, HOOK_RETRY_DELAY_MS));
    }
  }
}

async function takeServerCoverage() {
  const response = await fetchHook('/take');
  if (!response.ok)
    throw new Error(
      `coverage hook answered ${response.status}: is the stack started with E2E_COVERAGE=1?`,
    );
  return response.json();
}

// ---- web: the Next.js processes (several; each writes its hook port in the hooks folder) ----------
const WEB_HOOK_DIR = join(OUT, 'hooks');
async function takeWebCoverage() {
  if (!existsSync(WEB_HOOK_DIR)) return [];
  const scripts = [];
  for (const name of readdirSync(WEB_HOOK_DIR).filter((file) => file.endsWith('.port'))) {
    const port = readFileSync(join(WEB_HOOK_DIR, name), 'utf8').trim();
    try {
      const response = await fetch(`http://127.0.0.1:${port}/take`);
      if (response.ok) scripts.push(...(await response.json()));
    } catch {
      // The process that wrote this port has stopped.
    }
  }
  return scripts;
}

// Web scripts of the Next build (apps/web/.next) -> { url, starts }: the start offsets of the
// functions that ran. The top level (offset 0) is left out: it runs once, at startup.
function webScriptsOf(result) {
  const scripts = [];
  for (const script of result) {
    if (!script.url.startsWith('file://') || !script.url.includes('/apps/web/.next/')) continue;
    const starts = new Set();
    for (const fn of script.functions) {
      if (
        fn.ranges[0] &&
        fn.ranges[0].startOffset > 0 &&
        fn.ranges.some((range) => range.count > 0)
      ) {
        starts.add(fn.ranges[0].startOffset);
      }
    }
    if (starts.size > 0)
      scripts.push({ url: script.url, starts: [...starts].sort((a, b) => a - b) });
  }
  return scripts;
}

// file:// url of a compiled cms-api file -> tracked source file, or null.
function serverSource(url) {
  if (!url.startsWith('file://')) return null;
  const rel = relative(ROOT, fileURLToPath(url));
  if (!rel.startsWith(CMS_API_DIST) || !rel.endsWith('.js')) return null;
  const source = `apps/cms-api/src/${rel.slice(CMS_API_DIST.length, -3)}.ts`;
  return TRACKED.has(source) ? source : null;
}

// Tracked server files the cms-api process has loaded (its require cache, from the hook).
async function loadedServerFiles() {
  const response = await fetchHook('/modules');
  if (!response.ok) throw new Error(`coverage hook answered ${response.status} for /modules`);
  const files = new Set();
  for (const path of await response.json()) {
    const source = serverSource(pathToFileURL(path).href);
    if (source) files.add(source);
  }
  return files;
}

// Server files of one spec from the hook's take. A module with no function of its own (constants,
// types) shows no executed code: it counts as used when a used module imports it.
function serverFilesOf(result) {
  const direct = new Set();
  const constantOnly = new Set();
  const unmapped = new Set();
  for (const script of result) {
    if (!script.url.includes(CMS_API_DIST)) continue;
    const source = serverSource(script.url);
    if (!source) {
      unmapped.add(script.url);
      continue;
    }
    // Index 0 is the module's top level (it starts at offset 0); the others are its functions.
    const nested = script.functions.filter((fn) => fn.ranges[0] && fn.ranges[0].startOffset > 0);
    if (nested.length === 0) constantOnly.add(source);
    else if (nested.some((fn) => fn.ranges.some((range) => range.count > 0))) direct.add(source);
  }
  const files = new Set(direct);
  for (let grew = true; grew;) {
    grew = false;
    for (const file of constantOnly) {
      if (!files.has(file) && (importersOf[file] ?? []).some((importer) => files.has(importer))) {
        files.add(file);
        grew = true;
      }
    }
  }
  return { files, unmapped };
}

// Each spec starts from a fresh cms-api, so the modules it loads and the functions it runs are
// counted for that spec only. The take after the restart drops the startup work.
function restartApi() {
  const restart = spawnSync('bash', ['scripts/dev-stack.sh', 'restart-api'], {
    cwd: ROOT,
    env: { ...process.env, E2E_COVERAGE: '1' },
    encoding: 'utf8',
  });
  if (restart.status !== 0)
    throw new Error(`restart-api failed: ${restart.stderr || restart.stdout}`);
}

// ---- browser: source maps -----------------------------------------------------------------
// A source name (from a source map) -> tracked source file. Turbopack names them
// turbopack:///[project]/apps/web/src/…; webpack uses ./src/… relative to the app.
function trackedFor(name) {
  const clean = decodeURIComponent(name.split('?')[0]).replace(/^[a-z-]+:\/*/i, '');
  const at = clean.search(/(^|\/)(apps|packages)\//);
  if (at >= 0 && TRACKED.has(clean.slice(at))) return clean.slice(at);
  const srcAt = clean.lastIndexOf('src/');
  if (srcAt < 0) return null;
  const rest = clean.slice(srcAt);
  for (const prefix of APP_PREFIXES) if (TRACKED.has(prefix + rest)) return prefix + rest;
  return null;
}

// Vite: the module is served under its own path.
function directSource(url) {
  let pathname;
  try {
    pathname = new URL(url.split('?')[0]).pathname;
  } catch {
    return null;
  }
  if (pathname.startsWith('/@fs/')) {
    const rel = relative(ROOT, pathname.slice('/@fs'.length));
    return TRACKED.has(rel) ? rel : null;
  }
  if (pathname.startsWith('/src/')) {
    const candidate = `apps/cms-admin${pathname}`;
    return TRACKED.has(candidate) ? candidate : null;
  }
  return null;
}

const VLQ_INDEX = new Map(
  [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].map((c, i) => [c, i]),
);
function decodeMappings(mappings) {
  const lines = [];
  let source = 0;
  let sourceLine = 0;
  let sourceColumn = 0;
  for (const line of mappings.split(';')) {
    let generatedColumn = 0;
    const segments = [];
    for (const segment of line.split(',')) {
      if (!segment) continue;
      const values = [];
      let value = 0;
      let shift = 0;
      for (const char of segment) {
        let digit = VLQ_INDEX.get(char);
        const more = digit & 32;
        digit &= 31;
        value += digit << shift;
        if (more) {
          shift += 5;
          continue;
        }
        values.push(value & 1 ? -(value >>> 1) : value >>> 1);
        value = 0;
        shift = 0;
      }
      generatedColumn += values[0];
      if (values.length >= 4) {
        source += values[1];
        sourceLine += values[2];
        sourceColumn += values[3];
        segments.push({ generatedColumn, source });
      }
    }
    lines.push(segments);
  }
  return lines;
}

async function readText(url) {
  if (url.startsWith('file://')) {
    const path = fileURLToPath(url);
    return existsSync(path) ? readFileSync(path, 'utf8') : null;
  }
  if (/^https?:\/\//.test(url)) {
    // A dev server can reset the connection under load: retry once, then skip this script.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await fetch(url);
        return response.ok ? await response.text() : null;
      } catch {
        // retry, then fall through to null
      }
    }
  }
  return null;
}

// Parsed source map of a script, or null. The script url is the coverage url without its
// about://React/Server/ prefix and its ?n query.
const mapCache = new Map();
async function mapOf(rawUrl) {
  const url = rawUrl
    .replace(/^about:\/\/React\/Server\//, '')
    .replace(/\?\d+$/, '')
    .split('?')[0];
  if (mapCache.has(url)) return mapCache.get(url);
  const entry = (async () => {
    const script = await readText(url);
    if (script === null) return null;
    const comments = [...script.matchAll(/\/\/# sourceMappingURL=(\S+)/g)];
    if (comments.length === 0) return null;
    const reference = comments[comments.length - 1][1];
    let mapText;
    if (reference.startsWith('data:application/json;base64,')) {
      mapText = Buffer.from(reference.split(',')[1], 'base64').toString('utf8');
    } else {
      mapText = await readText(new URL(reference, url).toString());
    }
    if (mapText === null) return null;
    const map = JSON.parse(mapText);
    const lineStarts = [0];
    for (let i = 0; i < script.length; i += 1) if (script[i] === '\n') lineStarts.push(i + 1);
    // A plain map is one part at 0:0; an index map (Turbopack, sections) has one part per section.
    const parts = (map.sections ?? [{ offset: { line: 0, column: 0 }, map }]).map((section) => {
      const inner = section.map ?? section;
      return {
        line: section.offset?.line ?? 0,
        column: section.offset?.column ?? 0,
        lines: decodeMappings(inner.mappings ?? ''),
        sources: inner.sources ?? [],
      };
    });
    return { lineStarts, parts };
  })();
  mapCache.set(url, entry);
  return entry;
}

// Source name of the mapped position of a script offset, or null.
function sourceAt(map, offset) {
  let low = 0;
  let high = map.lineStarts.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (map.lineStarts[mid] <= offset) low = mid;
    else high = mid - 1;
  }
  const line = low;
  const column = offset - map.lineStarts[line];
  let part = null;
  for (const candidate of map.parts) {
    if (candidate.line < line || (candidate.line === line && candidate.column <= column))
      part = candidate;
    else break;
  }
  if (!part) return null;
  const relLine = line - part.line;
  const relColumn = relLine === 0 ? column - part.column : column;
  let found = null;
  for (const segment of part.lines[relLine] ?? []) {
    if (segment.generatedColumn <= relColumn) found = segment;
    else break;
  }
  return found ? (part.sources[found.source] ?? null) : null;
}

// Browser scripts of one spec -> { files, unmapped, thirdParty }.
async function browserFilesOf(spec) {
  const file = join(BROWSER_DIR, `${spec}.browser.jsonl`);
  if (!existsSync(file)) return scriptFilesOf([]);
  const scripts = readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .flatMap((line) => JSON.parse(line).scripts);
  return scriptFilesOf(scripts);
}

// Scripts ({ url, starts }) -> the source files they ran, through source maps.
async function scriptFilesOf(scripts) {
  const files = new Set();
  const unmapped = new Set();
  const thirdParty = new Set();
  const generated = new Set();
  for (const script of scripts) {
    if (script.url === '<anonymous>') continue;
    const direct = directSource(script.url);
    if (direct) {
      files.add(direct);
      continue;
    }
    const map = await mapOf(script.url);
    if (!map) {
      unmapped.add(script.url);
      continue;
    }
    let mapped = false;
    const names = [];
    for (const start of script.starts) {
      const name = sourceAt(map, start);
      if (name) names.push(name);
      const source = name ? trackedFor(name) : null;
      if (source) {
        files.add(source);
        mapped = true;
      }
    }
    if (!mapped) {
      // No executed offset maps to a source (generated glue, such as a chunk's externals list), or
      // only to node_modules: neither is a gap in the repo's map.
      if (names.length === 0) generated.add(script.url);
      else if (names.every((name) => name.includes('/node_modules/'))) thirdParty.add(script.url);
      else unmapped.add(script.url);
    }
  }
  return { files, unmapped, thirdParty, generated };
}

// ---- run ----------------------------------------------------------------------------------
mkdirSync(BROWSER_DIR, { recursive: true });
mkdirSync(LOG_DIR, { recursive: true });

// Keep the entries of specs this run does not touch: a run of some specs updates only those.
const OUT_FILE = join(OUT, 'by-spec.json');
const bySpec = existsSync(OUT_FILE) ? JSON.parse(readFileSync(OUT_FILE, 'utf8')) : {};
for (const spec of specs) {
  writeFileSync(join(BROWSER_DIR, `${spec}.browser.jsonl`), ''); // empty the last run's record
  restartApi();
  // Startup of the fresh process: every module it loads runs in every spec, so these count for the
  // spec even when no function of theirs is called (app root, module barrels, constants).
  await takeServerCoverage(); // startup counts: discarded
  const bootFiles = await loadedServerFiles();
  await takeWebCoverage(); // web: discard what ran before this spec
  const log = openSync(join(LOG_DIR, `${spec}.log`), 'w');
  const run = spawnSync('bash', ['scripts/e2e-spec.sh', `tests/${spec}`], {
    cwd: ROOT,
    env: { ...process.env, E2E_STACK: 'dev', E2E_COVERAGE_DIR: BROWSER_DIR },
    stdio: ['ignore', log, log],
  });
  const serverRun = serverFilesOf(await takeServerCoverage());
  const server = {
    files: new Set([...serverRun.files, ...bootFiles]),
    unmapped: serverRun.unmapped,
  };
  const browser = await browserFilesOf(spec);
  const web = await scriptFilesOf(webScriptsOf(await takeWebCoverage()));
  bySpec[spec] = {
    exit: run.status,
    files: [...new Set([...server.files, ...browser.files, ...web.files])].sort(),
    web: web.files.size,
    server: server.files.size,
    browser: browser.files.size,
    unmapped: { server: [...server.unmapped].sort(), browser: [...browser.unmapped].sort() },
    thirdParty: browser.thirdParty.size,
    generated: browser.generated.size,
  };
  console.log(
    `${spec}: exit ${run.status}, ${bySpec[spec].files.length} source files (server ${server.files.size}, browser ${browser.files.size}, unmapped ${server.unmapped.size + browser.unmapped.size}, third-party ${browser.thirdParty.size}, generated ${browser.generated.size})`,
  );
  writeFileSync(OUT_FILE, `${JSON.stringify(bySpec, null, 2)}\n`);
}
console.log(
  `wrote .e2e-coverage/by-spec.json: ${Object.keys(bySpec).length} specs (${specs.length} run now)`,
);
