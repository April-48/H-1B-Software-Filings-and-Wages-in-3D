const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../../src/h1b_explorer/assets/explorer-map.js'), 'utf8');
const context = {window: {addEventListener() {}}, document: {currentScript: {src: 'http://localhost/assets/explorer-map.js'}}, URL, Intl};
vm.runInNewContext(source, context);
const {cityColor} = context.window.h1bMap;
const plain = value => Array.from(value);

test('city emphasis preserves selected salary colors and restores all colors when cleared', () => {
  const city = {city_id: 'NY|NEW YORK', color: [44, 180, 95], cases: 5087};
  const neutral = [200, 210, 220, 100];
  assert.deepEqual(plain(cityColor(city, new Set(), neutral)), [44, 180, 95, 255]);
  assert.deepEqual(plain(cityColor(city, new Set(['NY|NEW YORK']), neutral)), [44, 180, 95, 255]);
  assert.deepEqual(plain(cityColor(city, new Set(['WA|SEATTLE']), neutral)), neutral);
  assert.equal(city.cases, 5087);
  assert.deepEqual(city.color, [44, 180, 95]);
});

async function mountedMap() {
  let now = 0;
  let timerId = 0;
  const timers = new Map();
  const advance = milliseconds => {
    now += milliseconds;
    for (const [id, timer] of timers) {
      if (timer.at <= now) {timers.delete(id); timer.callback();}
    }
  };
  const nodes = new Map();
  const node = () => ({dataset: {}, style: {}, children: [], clientWidth: 900, clientHeight: 650,
    append(...children) {this.children.push(...children);},
    appendChild(child) {this.children.push(child);},
    replaceChildren(...children) {this.children = children;},
    addEventListener() {}, setAttribute() {}});
  const document = {currentScript: {src: 'http://localhost/assets/explorer-map.js'},
    createElement: node, getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, node());
      return nodes.get(id);
    }};
  let renderer;
  class Layer {constructor(props) {Object.assign(this, props);}}
  class DeckGL {
    constructor(props) {renderer = this; this.props = props;}
    setProps(props) {Object.assign(this.props, props);}
    getMapboxMap() {return {};}
  }
  const changes = [];
  const previews = [];
  const controls = {setState() {}};
  const window = {devicePixelRatio: 1, addEventListener() {},
    deck: {DeckGL, GeoJsonLayer: Layer, ScatterplotLayer: Layer, ColumnLayer: Layer},
    maplibregl: {}, dash_clientside: {set_props(id, props) {changes.push({id, ...props});}},
    h1bBasemap: {mount: () => ({style() {}, needsFallback: () => false, bind() {}}),
      geometry: () => ({radius: 1, elevationScale: 1, markerRadius: 1, selectionRadius: 1})},
    h1bCameraControls: {mount: () => controls}, h1bMapSurface: {mount: () => controls},
    h1bMapTooltip: {mount: () => ({show(city, column) {previews.push({city, column});}, hide() {}, destroy() {}})}};
  vm.runInNewContext(source, {window, document, URL, Intl, console,
    setTimeout(callback, delay) {const id = ++timerId; timers.set(id, {at: now + delay, callback}); return id;},
    clearTimeout(id) {timers.delete(id);},
    fetch: async () => ({ok: true, json: async () => ({})}),
    ResizeObserver: class {observe() {}}});
  const cities = [
    {city_id: 'WA|SEATTLE', city_label: 'Seattle, WA', cases: 6378, color: [66, 191, 113]},
    {city_id: 'NY|NEW YORK', city_label: 'New York, NY', cases: 5087, color: [200, 223, 45]}
  ];
  const update = async selected => {
    await window.h1bMap.update({cities: cities.map(city => ({...city, selected: selected.includes(city.city_id)})),
      comparison: {rows: []}, max_cases: 6378, dataset_id: 'test', context_color: [197, 207, 219, 100]},
    'us', 1, 1, 0, selected[0], selected[1]);
  };
  await update([]);
  return {renderer, changes, cities, update, advance, previews};
}

test('double-click zoom has a forgiving interval and never toggles a city', async () => {
  const {renderer, changes, cities, advance} = await mountedMap();
  const options = renderer.props.eventRecognizerOptions;
  assert.ok(options.dblclick.interval >= 600);
  assert.equal(options.click.interval, 0, 'collect taps without an additional engine delay');
  assert.equal(renderer.props.controller.doubleClickZoom, true);
  renderer.props.onClick({object: cities[0]}, {type: 'click', offsetCenter: {x: 50, y: 50}});
  advance(500);
  assert.equal(changes.filter(change => change.id === 'map-click').length, 0);
  renderer.props.onClick({object: cities[0]}, {type: 'dblclick', offsetCenter: {x: 54, y: 50}});
  advance(1000);
  assert.equal(changes.filter(change => change.id === 'map-click').length, 0);
});

test('a recognized single click remains responsive after the first selection rerenders', async () => {
  const {renderer, changes, cities, update, advance} = await mountedMap();
  renderer.props.onClick({object: cities[0]}, {type: 'click'});
  advance(650);
  await update([cities[0].city_id]);
  assert.equal(renderer.props.layers.find(layer => layer.id === 'city-filings').pickable, true);
  renderer.props.onHover({object: cities[1]});
  renderer.props.onClick({object: cities[1]}, {type: 'click'});
  advance(650);
  assert.deepEqual(changes.filter(change => change.id === 'map-click').map(change => change.data.city_id),
    ['WA|SEATTLE', 'NY|NEW YORK']);
  renderer.props.onClick({object: null}, {type: 'click'});
  assert.equal(changes.filter(change => change.id === 'map-click').length, 2);
});

test('nearby double-clicks cancel only their own pick and retain independent city clicks', async () => {
  const {renderer, changes, cities, advance} = await mountedMap();
  renderer.props.onClick({object: cities[0]}, {type: 'click', offsetCenter: {x: 50, y: 50}});
  advance(100);
  renderer.props.onClick({object: cities[1]}, {type: 'click', offsetCenter: {x: 300, y: 50}});
  advance(400);
  renderer.props.onClick({object: cities[1]}, {type: 'dblclick', offsetCenter: {x: 302, y: 50}});
  advance(1000);
  assert.deepEqual(changes.filter(change => change.id === 'map-click').map(change => change.data.city_id),
    ['WA|SEATTLE']);
});

test('hover previews protect the column base and top without changing the comparison', async () => {
  const {renderer, changes, cities, previews} = await mountedMap();
  const viewport = {project: ([longitude, latitude, elevation]) => elevation ? [110, 100] : [100, 300]};
  renderer.props.onHover({object: cities[0], x: 105, y: 200, viewport});
  assert.equal(previews.length, 1);
  assert.equal(previews[0].city.city_id, 'WA|SEATTLE');
  assert.ok(previews[0].column.top < 100 && previews[0].column.bottom > 300);
  renderer.props.onHover({object: cities[0], x: 109, y: 180, viewport});
  assert.equal(previews.length, 2, 'position refreshes even while staying on the same column');
  assert.equal(changes.filter(change => change.id === 'map-click').length, 0);
});
