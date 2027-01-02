import assert from 'node:assert/strict';
import { test } from 'node:test';

import baseEslint from '@abyss/base-config/eslint';
import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';

const linter = new Linter({ configType: 'flat' });
const RENDERER_FILE = 'src/lib/html-parser/HTMLParser.tsx';
const OTHER_FILE = 'src/features/home/Home.tsx';

function lint(fileName: string, code: string, htmlRendererFiles?: string[]): string[] {
  const ruleBlock = baseEslint({
    tsconfigRootDir: '/',
    ...(htmlRendererFiles && { htmlRendererFiles }),
  })
    .toReversed()
    .find((block) => block.rules?.['abyss/html-rendering']);
  assert.ok(ruleBlock);
  return linter
    .verify(
      code,
      [
        {
          ...ruleBlock,
          languageOptions: {
            parser: tseslint.parser,
            parserOptions: { ecmaFeatures: { jsx: true } },
          },
        },
      ],
      { filename: fileName },
    )
    .map((message) => message.message);
}

const unsafeCases: [string, string][] = [
  ['a JSX attribute', 'const a = <div dangerouslySetInnerHTML={{ __html: x }} />;'],
  ['a JSX attribute without a value', 'const a = <div dangerouslySetInnerHTML />;'],
  ['a spread object key', 'const p = { ...rest, dangerouslySetInnerHTML: { __html: x } };'],
  ['a string key', "const p = { 'dangerouslySetInnerHTML': value };"],
  ['createElement props', "React.createElement('div', { dangerouslySetInnerHTML: v });"],
];

const packageCases: [string, string][] = [
  ['dompurify import', "import DOMPurify from 'dompurify';"],
  ['isomorphic-dompurify import', "import DOMPurify from 'isomorphic-dompurify';"],
  ['html-react-parser import', "import parse from 'html-react-parser';"],
  ['subpath import', "import { Element } from 'html-react-parser/lib/index';"],
  ['type import', "import type { Config } from 'dompurify';"],
  ['dynamic import', "const m = await import('dompurify');"],
  ['require', "const parse = require('html-react-parser');"],
  ['re-export', "export { default } from 'dompurify';"],
];

await test('reports raw HTML in every file, the renderer folder included', () => {
  for (const file of [OTHER_FILE, RENDERER_FILE]) {
    for (const [label, code] of unsafeCases) {
      const messages = lint(file, code);
      assert.equal(messages.length, 1, `${file}, ${label}: ${messages.join(' | ')}`);
      assert.match(messages[0] ?? '', /dangerouslySetInnerHTML.*D34/, label);
    }
  }
});

await test('reports the renderer packages outside the renderer folder', () => {
  for (const [label, code] of packageCases) {
    const messages = lint(OTHER_FILE, code);
    assert.equal(messages.length, 1, `${label}: ${messages.join(' | ')}`);
    assert.match(messages[0] ?? '', /D34/, label);
  }
});

await test('accepts the renderer packages inside the renderer folder', () => {
  for (const [label, code] of packageCases) {
    assert.deepEqual(lint(RENDERER_FILE, code), [], label);
  }
});

await test('rendererFiles option replaces the default folder', () => {
  const code = "import parse from 'html-react-parser';";
  assert.deepEqual(lint('src/render/Html.tsx', code, ['src/render/**']), []);
  assert.equal(lint(RENDERER_FILE, code, ['src/render/**']).length, 1);
});

await test('accepts similar names and unrelated code', () => {
  assert.deepEqual(lint(OTHER_FILE, "import x from 'dompurify-extra';"), []);
  assert.deepEqual(lint(OTHER_FILE, 'const p = { [dangerouslySetInnerHTML]: 1 };'), []);
  assert.deepEqual(lint(OTHER_FILE, 'const a = <div className="a">{text}</div>;'), []);
});
