const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../../src/h1b_explorer/assets/basemap.js'), 'utf8');

function load(search = '') {
  const nodes = [];
  const document = {createElement: tag => {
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

test('street-scale overlays stay small and preserve case-count proportions', () => {
  const {api} = load();
  const national = api.geometry({zoom: 3.35, latitude: 38}, 3.35, 150);
  const street = api.geometry({zoom: 15, latitude: 38}, 3.35, 150);
  assert.ok(street.radius > 0 && street.radius < 100, 'street markers must not cover whole neighborhoods');
  assert.ok(national.radius > 1000);
  assert.ok(Math.abs((500 * street.elevationScale) / (100 * street.elevationScale) - 5) < 1e-12);
  assert.ok(Math.abs((500 * national.elevationScale) / (100 * national.elevationScale) - 5) < 1e-12);
  assert.ok(street.elevationScale < national.elevationScale);
  assert.equal(street.elevationScale, api.geometry({zoom: 15, latitude: 38}, 3.35, 150).elevationScale);
});

test('tile loading is viewport-driven, bounded, and can be disabled', () => {
  const {api, nodes} = load();
  let changes = 0;
  const map = api.mount({dataset: {tileUrl: 'https://example.test/{z}/{x}/{y}.png'}, replaceChildren() {}}, () => changes++);
  class TileLayer {constructor(props) {this.props = props;}}
  class BitmapLayer {constructor(inherited, props) {this.props = props;}}
  const deck = {TileLayer, BitmapLayer};
  const tile = map.layer(deck)[0].props;
  assert.equal(tile.data, 'https://example.test/{z}/{x}/{y}.png');
  assert.equal(tile.maxRequests, 4);
  assert.equal(tile.maxCacheSize, 96);
  assert.equal(tile.tileSize, 256);
  const bitmap = tile.renderSubLayers({data: 'image', tile: {bbox: {west: -74, south: 40, east: -73, north: 41}}});
  assert.deepEqual(Array.from(bitmap.props.bounds), [-74, 40, -73, 41]);
  const newBitmap = tile.renderSubLayers({data: 'image', tile: {boundingBox: [[-74, 40], [-73, 41]]}});
  assert.deepEqual(Array.from(newBitmap.props.bounds), [-74, 40, -73, 41]);
  tile.onTileError();
  assert.equal(nodes.find(n => n.id === 'map-basemap-status').dataset.state, 'partial');
  const checkbox = nodes.find(n => n.id === 'map-street-detail');
  checkbox.checked = false;
  checkbox.handlers.change();
  assert.equal(changes, 1);
  assert.equal(map.layer(deck).length, 0);
});

test('offline entry point never creates a network tile layer', () => {
  const {api, nodes} = load('?basemap=offline');
  const map = api.mount({dataset: {}, replaceChildren() {}}, () => {});
  assert.equal(map.layer({}).length, 0);
  assert.equal(nodes.find(n => n.id === 'map-basemap-status').dataset.state, 'offline');
});
