import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { after, beforeEach } from 'node:test';
import { JSDOM } from 'jsdom';
import '../scripts/node-loader.mjs';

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

function load(file) {
  if (!path.extname(file)) file += fs.existsSync(`${file}.ts`) ? '.ts' : '.tsx';
  return require(path.resolve(file));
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
  changeValue(input, value);
}
function slider(label) {
  const matches = [...document.querySelectorAll('input[type="range"]')].filter((input) => {
    const name = input.getAttribute('aria-label') || [...input.labels].map((el) => el.textContent).join(' ');
    return name.includes(label);
  });
  assert.equal(matches.length, 1, `Expected one slider named ${label}`);
  return matches[0];
}
function setSlider(label, value) {
  changeValue(slider(label), value);
}
function changeValue(input, value) {
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set;
    setter.call(input, String(value));
    input.dispatchEvent(new window.Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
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
  setSlider,
  slider,
  text,
  window,
};
