import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { after, beforeEach } from 'node:test';
import { JSDOM } from 'jsdom';
import ts from 'typescript';

const dom = new JSDOM('<div id="root"></div>', { url: 'https://example.test/' });
const { window } = dom;
const { document, CustomEvent } = window;
Object.assign(globalThis, {
  window,
  document,
  CustomEvent,
  HTMLElement: window.HTMLElement,
  Node: window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
window.HTMLElement.prototype.scrollIntoView = () => {};
const require = createRequire(import.meta.url);
const { act, createElement } = require('react');
const root = require('react-dom/client').createRoot(document.querySelector('#root'));
const cache = new Map();

// Follow the project's TypeScript test convention, with TSX and Vite's ?raw fixtures.
function load(file) {
  if (file.endsWith('.json')) return JSON.parse(fs.readFileSync(file, 'utf8'));
  if (file.endsWith('?raw')) return { default: fs.readFileSync(file.slice(0, -4), 'utf8'), __esModule: true };
  if (!path.extname(file)) file += fs.existsSync(`${file}.ts`) ? '.ts' : '.tsx';
  if (cache.has(file)) return cache.get(file);
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });
  const exports = {};
  cache.set(file, exports);
  const localRequire = (id) => (id.startsWith('.') ? load(path.join(path.dirname(file), id)) : require(id));
  new Function('require', 'exports', outputText)(localRequire, exports);
  return exports;
}

const progress = load('src/lib/progress.ts');
const text = () => document.body.textContent;
const mount = (name, props = {}) =>
  act(() => {
    root.render(createElement(load(`src/components/${name}.tsx`).default, props));
  });
const freshMount = (name, props = {}) => {
  act(() => root.render(null));
  mount(name, props);
};
const click = (label, parent = document) => {
  const button = [...parent.querySelectorAll('button')].find((b) => b.textContent.includes(label));
  assert.ok(button, `Missing ${label}`);
  act(() => button.click());
};
function setInput(index, value, type = 'input') {
  const input = document.querySelectorAll(type)[index];
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set;
    setter.call(input, String(value));
    input.dispatchEvent(new window.Event(type === 'select' ? 'change' : 'input', { bubbles: true }));
  });
}
beforeEach(() => {
  act(() => root.render(null));
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});
after(() => {
  act(() => root.unmount());
  window.close();
});

export {
  act,
  click,
  createElement,
  document,
  freshMount,
  load,
  mount,
  progress,
  root,
  setInput,
  text,
  window,
};
