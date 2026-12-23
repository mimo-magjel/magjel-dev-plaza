/**
 * A tiny DOM shim + smoke test for site/app.js. This is not a browser, but it
 * exercises the real rendering/search/filter/sort code paths and guarantees
 * that text from data.json is inserted with textContent rather than HTML.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { renderSiteData } from '../scripts/lib/board.mjs';
import { CONFIG, makeRecord } from './fixtures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

class FakeNode {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.nodeType = tag === '#text' ? 3 : 1;
    this.childNodes = [];
    this.parentNode = null;
    this.attributes = {};
    this.dataset = {};
    this.listeners = {};
    this._text = '';
    this._classes = new Set();
    this.hidden = false;
    this.value = '';
    this.classList = {
      add: (...names) => names.forEach((name) => this._classes.add(name)),
      remove: (...names) => names.forEach((name) => this._classes.delete(name)),
      contains: (name) => this._classes.has(name),
      toggle: (name, force) => {
        const next = force === undefined ? !this._classes.has(name) : force;
        if (next) this._classes.add(name);
        else this._classes.delete(name);
        return next;
      },
    };
  }

  get className() {
    return [...this._classes].join(' ');
  }

  set className(value) {
    this._classes = new Set(String(value).split(/\s+/).filter(Boolean));
  }

  get textContent() {
    return this._text + this.childNodes.map((child) => child.textContent).join('');
  }

  set textContent(value) {
    this._text = String(value);
    this.childNodes = [];
  }

  append(...children) {
    for (const child of children) {
      const node = child instanceof FakeNode ? child : new FakeNode('#text');
      if (node instanceof FakeNode && node.tagName === '#TEXT' && !node._text && typeof child === 'string') {
        node._text = child;
      }
      node.parentNode = this;
      this.childNodes.push(node);
    }
  }

  replaceChildren(...children) {
    this.childNodes = [];
    this._text = '';
    this.append(...children);
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === 'id') this.id = String(value);
    if (name.startsWith('data-')) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      this.dataset[key] = String(value);
    }
  }

  getAttribute(name) {
    return this.attributes[name] ?? null;
  }

  addEventListener(type, listener) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(listener);
  }

  dispatch(type) {
    for (const listener of this.listeners[type] || []) listener({ type, target: this });
  }

  descendants() {
    const all = [];
    for (const child of this.childNodes) {
      all.push(child, ...child.descendants());
    }
    return all;
  }

  querySelectorAll(selector) {
    if (selector.startsWith('.')) {
      const name = selector.slice(1);
      return this.descendants().filter((node) => node.classList.contains(name));
    }
    return [];
  }
}

function camelDataKey(name) {
  return name.replace(/^data-/, '').replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
}

class FakeDocument {
  constructor(html) {
    this.nodes = [];
    this.byId = new Map();
    this.title = '';
    const body = html.replace(/<!--[\s\S]*?-->/g, '');
    const tagPattern = /<([a-zA-Z][\w-]*)([^>]*)>/g;
    let match;
    while ((match = tagPattern.exec(body))) {
      const node = new FakeNode(match[1]);
      const attrs = match[2];
      const attrPattern = /([a-zA-Z_:][\w:.-]*)(?:="([^"]*)")?/g;
      let attr;
      while ((attr = attrPattern.exec(attrs))) {
        const name = attr[1];
        const value = attr[2] ?? '';
        node.setAttribute(name, value);
        if (name === 'class') node.className = value;
        if (name === 'hidden') node.hidden = true;
      }
      this.nodes.push(node);
      if (node.id) this.byId.set(node.id, node);
    }
  }

  getElementById(id) {
    return this.byId.get(id) ?? null;
  }

  querySelectorAll(selector) {
    if (selector === '[data-link]') {
      return this.nodes.filter((node) => Object.prototype.hasOwnProperty.call(node.dataset, 'link'));
    }
    return [];
  }

  querySelector(selector) {
    if (selector === 'meta[name="description"]') {
      return this.nodes.find((node) => node.tagName === 'META' && node.attributes.name === 'description') ?? null;
    }
    return null;
  }

  createElement(tag) {
    return new FakeNode(tag);
  }

  createTextNode(text) {
    const node = new FakeNode('#text');
    node._text = String(text);
    return node;
  }
}

function findByClass(node, name) {
  return node.descendants().find((child) => child.classList.contains(name)) ?? null;
}

test('site/app.js hydrates, renders, searches, filters, sorts and shows empty states', async () => {
  const old = makeRecord();
  const recent = makeRecord({
    repo: 'bob/solar-oven',
    name: 'Solar Oven',
    tagline: '用阳光烤出第一炉面包的硬件设计。',
    description: 'Solar Oven 是一个适合周末动手的太阳能烤箱设计，包含图纸、物料表和测试记录。',
    author: 'bob',
    tags: ['硬件与机器人', '其他'],
    license: 'CERN-OHL-S-2.0',
    added_at: '2026-12-02',
    issue: 'https://github.com/mimo-magjel/magjel-dev-plaza/issues/13',
    submitted_by: 'bob',
  });
  const data = renderSiteData([recent, old], CONFIG);

  const html = readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8');
  const document = new FakeDocument(html);
  globalThis.document = document;
  globalThis.Node = FakeNode;
  globalThis.fetch = async (url) => {
    assert.equal(url, 'data.json');
    return { ok: true, json: async () => data };
  };

  await import(`${pathToFileURL(path.join(ROOT, 'site', 'app.js')).href}?smoke=${Date.now()}`);

  // wait for the async fetch + load to settle
  for (let i = 0; i < 20 && document.getElementById('state-loading').hidden !== true; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }

  const byId = (id) => document.getElementById(id);

  assert.equal(byId('state-loading').hidden, true);
  assert.equal(byId('state-error').hidden, true);
  assert.equal(byId('site-name').textContent, CONFIG.name);
  assert.equal(byId('stat-projects').textContent, '2');
  assert.equal(byId('stat-authors').textContent, '2');
  assert.equal(byId('stat-tags').textContent, '3');
  assert.equal(byId('search').getAttribute('href'), null);
  assert.match(byId('result-count').textContent, /共 2 个项目/);
  assert.equal(byId('projects').childNodes.length, 2);
  assert.match(byId('projects').childNodes[0].textContent, /Solar Oven/);

  // data-link anchors were pointed at config-derived URLs
  const submitLinks = document.querySelectorAll('[data-link]').filter((node) => node.dataset.link === 'submit');
  assert.ok(submitLinks.length >= 1);
  for (const link of submitLinks) assert.equal(link.getAttribute('href'), data.site.links.submit);
  assert.match(byId('projects').childNodes[0].textContent, /2026-12-02/);

  // search
  const search = byId('search');
  search.value = 'solar';
  search.dispatch('input');
  assert.equal(byId('projects').childNodes.length, 1);
  assert.match(byId('result-count').textContent, /显示 1 \/ 2 个项目/);
  search.value = '';
  search.dispatch('input');
  assert.equal(byId('projects').childNodes.length, 2);

  // tag filter
  const filters = byId('tag-filters').querySelectorAll('.filter');
  const hardware = filters.find((button) => button.dataset.tag === '硬件与机器人');
  assert.ok(hardware);
  hardware.dispatch('click');
  assert.equal(hardware.getAttribute('aria-pressed'), 'true');
  assert.equal(byId('projects').childNodes.length, 1);
  assert.match(byId('projects').childNodes[0].textContent, /Solar Oven/);
  const all = filters.find((button) => button.dataset.tag === '全部');
  all.dispatch('click');
  assert.equal(byId('projects').childNodes.length, 2);

  // sort
  const sort = byId('sort');
  sort.value = 'oldest';
  sort.dispatch('change');
  assert.match(byId('projects').childNodes[0].textContent, /Tiny Notes/);
  sort.value = 'newest';
  sort.dispatch('change');
  assert.match(byId('projects').childNodes[0].textContent, /Solar Oven/);

  // empty search -> empty state -> clear filters
  search.value = 'no-such-project-zzz';
  search.dispatch('input');
  assert.equal(byId('projects').childNodes.length, 0);
  assert.equal(byId('state-empty').hidden, false);
  assert.match(byId('state-empty').textContent, /没有找到匹配的项目/);
  const clear = findByClass(byId('state-empty'), 'empty-action');
  assert.ok(clear);
  clear.dispatch('click');
  assert.equal(byId('projects').childNodes.length, 2);
  assert.equal(search.value, '');
  assert.equal(byId('state-empty').hidden, true);
});

test('the site HTML has all ids and data-link keys app.js expects', () => {
  const html = readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8');
  const app = readFileSync(path.join(ROOT, 'site', 'app.js'), 'utf8');
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]));
  for (const match of app.matchAll(/\$\('([^']+)'\)/g)) {
    assert.ok(ids.has(match[1]), `missing id in index.html: ${match[1]}`);
  }
  const linkKeys = new Set([...html.matchAll(/data-link="([^"]+)"/g)].map((match) => match[1]));
  for (const key of linkKeys) {
    assert.ok(key in renderSiteData([], CONFIG).site.links, `unknown data-link key: ${key}`);
  }
});
