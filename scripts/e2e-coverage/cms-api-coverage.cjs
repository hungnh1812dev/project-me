// Preloaded by the dev stack into the processes it measures (NODE_OPTIONS=--require, E2E_COVERAGE=1).
// It does nothing in any other node process, so the stack's other processes are untouched.
// Each measured process turns on V8 precise coverage and serves it over HTTP on 127.0.0.1:
//   cms-api (apps/cms-api/dist/main)   on E2E_COVERAGE_PORT (default 9230).
//   web (E2E_COVERAGE_ROLE=web)        on a free port; the port is written to
//                                      E2E_COVERAGE_HOOK_DIR/web-<pid>.port, because Next runs
//                                      several node processes.
// GET /modules returns the paths of every module loaded so far (require.cache).
// GET /take returns the counts since the last take and resets them. run-coverage.mjs takes once
// before each spec (the discarded startup work) and once after it.
const inspector = require('node:inspector');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const isCmsApi = /apps\/cms-api\/dist\/main(\.js)?$/.test(process.argv[1] || '');
const isWeb = process.env.E2E_COVERAGE_ROLE === 'web';

if (process.env.E2E_COVERAGE && (isCmsApi || isWeb)) {
  const session = new inspector.Session();
  session.connect();
  const post = (method, params = {}) =>
    new Promise((ok, fail) =>
      session.post(method, params, (error, result) => (error ? fail(error) : ok(result))),
    );
  const ready = post('Profiler.enable').then(() =>
    post('Profiler.startPreciseCoverage', { callCount: true, detailed: true }),
  );
  const server = http.createServer((request, response) => {
    if (request.url === '/modules') {
      // Every module this process has loaded: the require cache, which V8 coverage can omit for a
      // module that has no function of its own.
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify(Object.keys(require.cache)));
      return;
    }
    if (request.url !== '/take') {
      response.statusCode = 404;
      response.end();
      return;
    }
    ready
      .then(() => post('Profiler.takePreciseCoverage'))
      .then(({ result }) => {
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify(result));
      })
      .catch((error) => {
        response.statusCode = 500;
        response.end(String(error));
      });
  });

  if (isCmsApi) {
    server.listen(Number(process.env.E2E_COVERAGE_PORT || 9230), '127.0.0.1');
  } else {
    server.listen(0, '127.0.0.1', () => {
      const dir = process.env.E2E_COVERAGE_HOOK_DIR;
      if (!dir) return;
      fs.mkdirSync(dir, { recursive: true });
      const { port } = server.address();
      fs.writeFileSync(path.join(dir, `web-${process.pid}.port`), String(port));
    });
  }
}
