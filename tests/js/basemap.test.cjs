const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../../src/h1b_explorer/assets/basemap.js'), 'utf8');

function load(search = '') {
  const nodes = [];
  const document = {getElementById: id => nodes.find(node => node.id === id), createElement: tag => {
    const node = {tag, dataset: {}, handlers: {}, children: [],
      append(...children) {this.children.push(...children);},
      setAttribute() {},
      addEventListener(event, handler) {this.handlers[event] = handler;}};
    nodes.push(node);
    return node;
  }};
  const context = {window: {location: {search}}, document, URLSearchParams};
  vm.runInNewContext(source, context);
  return {api: context.window.h1bBasemap, nodes};
}

test('street columns retain readable pixel sizes and one linear count scale', () => {
  const {api} = load();
  for (const latitude of [20, 40, 65]) {
    for (const zoom of [11, 14, 18]) {
      const view = {zoom, latitude};
      const geometry = api.geometry(view, 1000000 / 6378);
      const mpp = api.metersPerPixel(view);
      assert.ok(Math.abs(geometry.radius / mpp - 7.5) < 1e-9, 'column is 15 map pixels wide');
      assert.ok(Math.abs(6378 * geometry.elevationScale / mpp - 150) < 1e-9, 'baseline max is 150 map pixels high');
      assert.ok(Math.abs((500 * geometry.elevationScale) / (100 * geometry.elevationScale) - 5) < 1e-12);
      assert.equal(geometry.elevationScale, api.geometry(view, 1000000 / 6378).elevationScale);
    }
  }
  const national = api.geometry({zoom: 3.35, latitude: 38}, 1000000 / 6378);
  assert.equal(6378 * national.elevationScale, 1000000);
});

test('vector style, readiness, provider failure and offline toggles keep local fallback usable', () => {
  const {api, nodes} = load('?basemap=streets');
  let changes = 0;
  const map = api.mount({dataset: {styleUrl: 'https://example.test/style.json'}, replaceChildren() {}}, () => changes++);
  const handlers = {};
  const alignment = [];
  map.bind({on(event, callback) {handlers[event] = callback;}, isStyleLoaded() {return true;},
    getStyle() {return {layers: [{id: 'road-label', type: 'symbol', layout: {'text-field': 'street'}},
      {id: 'road', type: 'line'}]};},
    setLayoutProperty(...args) {alignment.push(args);}, setPaintProperty() {}});
  handlers['style.load']();
  assert.deepEqual(alignment, [['road-label', 'text-pitch-alignment', 'viewport']]);
  assert.equal(map.style(), 'https://example.test/style.json');
  assert.equal(map.needsFallback(), true);
  handlers.error();
  assert.equal(nodes.find(n => n.id === 'map-basemap-status').dataset.state, 'partial');
  handlers.idle();
  assert.equal(map.needsFallback(), false);
  const checkbox = nodes.find(n => n.id === 'map-street-detail');
  checkbox.value = 'offline';
  checkbox.handlers.change();
  assert.equal(map.needsFallback(), true);
  assert.equal(Object.keys(map.style().sources).length, 0);
  handlers.idle(); // offline must not accidentally become online/ready
  assert.equal(nodes.find(n => n.id === 'map-basemap-status').dataset.state, 'offline');
  checkbox.value = 'streets';
  checkbox.handlers.change();
  assert.equal(map.style(), 'https://example.test/style.json');
  handlers.idle();
  assert.equal(nodes.find(n => n.id === 'map-basemap-status').dataset.state, 'ready');
  assert.equal(changes, 4);
});

test('offline entry point has no remote sources, sprites or glyphs', () => {
  const {api, nodes} = load('?basemap=offline');
  const map = api.mount({dataset: {styleUrl: 'https://example.test/style.json'}, replaceChildren() {}}, () => {});
  assert.equal(Object.keys(map.style().sources).length, 0);
  assert.equal(map.style().glyphs, undefined);
  assert.equal(map.style().sprite, undefined);
  assert.equal(map.needsFallback(), true);
  assert.equal(nodes.find(n => n.id === 'map-basemap-status').dataset.state, 'offline');
});

test('automatic detail keeps national overview local and loads streets at city zoom', () => {
  const {api} = load();
  let changes = 0;
  const map = api.mount({dataset: {styleUrl: 'https://example.test/style.json'}, replaceChildren() {}}, () => changes++);
  assert.equal(Object.keys(map.style().sources).length, 0);
  map.setView({zoom: 5.9});
  assert.equal(changes, 0);
  map.setView({zoom: 6});
  assert.equal(map.style(), 'https://example.test/style.json');
  assert.equal(changes, 1);
  map.setView({zoom: 14});
  assert.equal(changes, 1, 'panning/zooming within street mode never reloads the style');
  map.setView({zoom: 4});
  assert.equal(Object.keys(map.style().sources).length, 0);
  assert.equal(changes, 2);
});

test('explicit offline mode stays offline even at street zoom', () => {
  const {api} = load('?basemap=offline');
  const map = api.mount({dataset: {styleUrl: 'https://example.test/style.json'}, replaceChildren() {}}, () => {});
  map.setView({zoom: 18});
  assert.equal(Object.keys(map.style().sources).length, 0);
});
