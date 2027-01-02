import { isAbsolute, matchesGlob, relative } from 'node:path';

import type { Rule } from 'eslint';

export interface HtmlRenderingRuleOptions {
  /** Files that may load the renderer packages, as globs relative to the lint working directory. Default `['src/lib/html-parser/**']`. */
  rendererFiles?: string[];
}

export const DEFAULT_RENDERER_FILES = ['src/lib/html-parser/**'];
const UNSAFE_ATTRIBUTE = 'dangerouslySetInnerHTML';
const RENDERER_PACKAGE = /^(dompurify|isomorphic-dompurify|html-react-parser)(\/|$)/;
const REQUIRE_NAME = 'require';

interface AstNode {
  type: string;
  name?: string;
  value?: unknown;
}

function isRendererFile(filename: string, cwd: string, globs: string[]): boolean {
  const path = (isAbsolute(filename) ? relative(cwd, filename) : filename).replaceAll('\\', '/');
  return globs.some((glob) => matchesGlob(path, glob));
}

function moduleName(source: AstNode | null | undefined): string | null {
  return source?.type === 'Literal' && typeof source.value === 'string' ? source.value : null;
}

/** D34: no file sets raw HTML, and only the HTML renderer loads the packages that parse and clean it. */
export const htmlRenderingRule: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [{ type: 'object' }],
    messages: {
      unsafeAttribute:
        '`dangerouslySetInnerHTML` is not allowed (D34); show HTML with <HTMLParser>.',
      rendererPackage:
        '`{{ name }}` is only allowed in the HTML renderer (D34); show HTML with <HTMLParser>.',
    },
  },
  create(context) {
    const options = (context.options[0] ?? {}) as HtmlRenderingRuleOptions;
    const rendererFiles = options.rendererFiles ?? DEFAULT_RENDERER_FILES;
    const isRenderer = isRendererFile(context.filename, context.cwd, rendererFiles);

    function checkModule(node: Rule.Node, name: string | null) {
      if (!isRenderer && name && RENDERER_PACKAGE.test(name)) {
        context.report({ node, messageId: 'rendererPackage', data: { name } });
      }
    }
    function checkKey(node: Rule.Node, key: AstNode) {
      const keyName =
        key.type === 'Identifier' || key.type === 'JSXIdentifier' ? key.name : key.value;
      if (keyName === UNSAFE_ATTRIBUTE) context.report({ node, messageId: 'unsafeAttribute' });
    }

    return {
      JSXAttribute(node: Rule.Node) {
        checkKey(node, (node as unknown as { name: AstNode }).name);
      },
      Property(node) {
        if (!node.computed || node.key.type === 'Literal') checkKey(node, node.key);
      },
      ImportDeclaration(node) {
        checkModule(node, moduleName(node.source));
      },
      ImportExpression(node) {
        checkModule(node, moduleName(node.source));
      },
      ExportAllDeclaration(node) {
        checkModule(node, moduleName(node.source));
      },
      ExportNamedDeclaration(node) {
        checkModule(node, moduleName(node.source));
      },
      CallExpression(node) {
        const { callee, arguments: args } = node;
        if (callee.type === 'Identifier' && callee.name === REQUIRE_NAME) {
          checkModule(node, moduleName(args[0]));
        }
      },
    };
  },
};
