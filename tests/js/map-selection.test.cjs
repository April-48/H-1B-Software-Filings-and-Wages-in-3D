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

test('comparison CSV retains filter context, missing values, quotes and formula safety', () => {
  const csv = context.window.h1bMap.comparisonCSV({
    rows: [{label: 'New York, NY', cases: 366, median_wage: 200000, mapped: true},
      {label: '=UNSAFE', cases: 0, median_wage: null, mapped: false}],
    metadata: {dataset_id: 'fy2026-q3', period_start: '2025-10-01', period_end: '2026-06-30',
      employer: 'A "quoted" employer', wage_min: 0, wage_max: null, cohort: 'Certified',
      wage_definition: 'Annual lower bound', source_url: 'https://www.dol.gov/'},
  });
  assert.ok(csv.includes('"New York, NY","366","200000","Mapped"'));
  assert.ok(csv.includes('"2025-10-01","2026-06-30","A ""quoted"" employer","0",""'));
  assert.ok(csv.includes('"\'=UNSAFE","0","","No cases"'));
  assert.ok(csv.includes('Annual lower bound'));
});

test('missing and partial city locations are explicitly explained with the correct comparison slot', () => {
  const rows = [{label:'Seattle, WA',cases:6378,mapped:true,mapped_cases:6378,unmapped_cases:0},
    {label:'Sunnyvale, CA',cases:3983,mapped:true,mapped_cases:3983,unmapped_cases:0},
    {label:'San Francisco, CA',cases:3271,mapped:true,mapped_cases:3271,unmapped_cases:0},
    {label:'Mountain View, CA',cases:2603,mapped:true,mapped_cases:2599,unmapped_cases:4}];
  const notice = context.window.h1bMap.mappingNotice({rows});
  assert.ok(notice.includes('D · Mountain View, CA: 2,599 of 2,603'));
  assert.ok(notice.includes('4 remain in the charts'));
  rows[3].mapped = false;
  rows[3].mapped_cases = 0;
  rows[3].unmapped_cases = 2603;
  assert.ok(context.window.h1bMap.mappingNotice({rows}).includes('no verified map location'));
  const csv = context.window.h1bMap.comparisonCSV({rows:[{...rows[3],mapped:true,mapped_cases:2599,unmapped_cases:4}]});
  assert.ok(csv.includes('Partial (2599/2603)'));
  assert.ok(csv.includes('Mapped cases'));
});

test('city emphasis preserves selected salary colors and restores all colors when cleared', () => {
  const city = {city_id: 'NY|NEW YORK', color: [44, 180, 95], cases: 5087};
  const neutral = [200, 210, 220, 100];
  assert.deepEqual(plain(cityColor(city, new Set(), neutral)), [44, 180, 95, 255]);
  assert.deepEqual(plain(cityColor(city, new Set(['NY|NEW YORK']), neutral)), [44, 180, 95, 255]);
  assert.deepEqual(plain(cityColor(city, new Set(['WA|SEATTLE']), neutral)), neutral);
  assert.equal(city.cases, 5087);
  assert.deepEqual(city.color, [44, 180, 95]);
});

async function mountedMap(useOverview = false, groupCities = cities => ({cities, groups: []})) {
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
  let renderer, resize;
  class Layer {constructor(props) {Object.assign(this, props);}}
  class DeckGL {
    constructor(props) {renderer = this; this.props = props;}
    setProps(props) {Object.assign(this.props, props);}
    getMapboxMap() {return {};}
  }
  const changes = [];
  const fits = [];
  const previews = [];
  const annotations = [];
  const pickerOpens = [];
  const pickerStates = [];
  let pickerHandlers;
  const controls = {setState() {}};
  let surfaceHandlers;
  const window = {devicePixelRatio: 1, addEventListener() {},
    deck: {DeckGL, GeoJsonLayer: Layer, ScatterplotLayer: Layer, ColumnLayer: Layer,
      WebMercatorViewport: class {fitBounds(bounds, options) {
        fits.push({bounds, options}); return {longitude:(bounds[0][0]+bounds[1][0])/2,
          latitude:(bounds[0][1]+bounds[1][1])/2, zoom:8};
      }}},
    maplibregl: {}, dash_clientside: {set_props(id, props) {changes.push({id, ...props});}},
    h1bBasemap: {mount: () => ({style() {}, needsFallback: () => false, bind() {}}),
      geometry: () => ({radius: 1, elevationScale: 1, markerRadius: 1, selectionRadius: 1})},
    h1bCameraControls: {mount: () => controls}, h1bMapSurface: {mount: (host, handlers) => {surfaceHandlers = handlers; return controls;}},
    h1bMapTooltip: {mount: () => ({show(city, column, trigger) {previews.push({city, column, trigger});}, hide() {}, destroy() {}})},
    h1bMapPicker: {mount: (host, handlers) => {pickerHandlers = handlers; return {
      open(members) {pickerOpens.push(members);}, hide() {},
      setState(cities, selected) {pickerStates.push({cities, selected});}, isOpen() {return false;}
    };}}};
  if (useOverview) {
    window.deck.WebMercatorViewport.prototype.project = ([lon, lat]) => [(lon + 130) * 12, (55 - lat) * 15];
    window.h1bMapLayout = {
      groupCities,
      mount: (canvas, zoom, preview) => ({render(points, width, height, options) {
        annotations.push({points, zoom, preview, ...options});
        return [];
      }})
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../src/h1b_explorer/assets/overview.js'), 'utf8'),
      {window, document, Intl});
  }
  vm.runInNewContext(source, {window, document, URL, Intl, console,
    setTimeout(callback, delay) {const id = ++timerId; timers.set(id, {at: now + delay, callback}); return id;},
    clearTimeout(id) {timers.delete(id);},
    fetch: async () => ({ok: true, json: async () => ({})}),
    ResizeObserver: class {constructor(callback) {resize = callback;} observe() {}}});
  const cities = [
    {city_id: 'WA|SEATTLE', city_label: 'Seattle, WA', latitude:47.6, longitude:-122.35, cases: 6378, color: [66, 191, 113]},
    {city_id: 'NY|NEW YORK', city_label: 'New York, NY', latitude:40.7, longitude:-74, cases: 5087, color: [200, 223, 45]},
    {city_id: 'TX|AUSTIN', city_label: 'Austin, TX', latitude:30.2, longitude:-97.7, cases: 3379, color: [66, 191, 113]},
    {city_id: 'CA|SAN FRANCISCO', city_label: 'San Francisco, CA', latitude:37.7, longitude:-122.4, cases: 3271, color: [200, 223, 45]},
    {city_id: 'WA|BELLEVUE', city_label: 'Bellevue, WA', latitude:47.6, longitude:-122.2, cases:2888, color:[66,191,113]}
  ];
  const update = async (selected, catalog, command) => {
    await window.h1bMap.update({cities: cities.map(city => ({...city, selected: selected.includes(city.city_id)})),
      comparison: {rows: selected.map(id => {const city=cities.find(row=>row.city_id===id);
        return {city_id:id,label:city.city_label,cases:city.cases};})},
      states: [{state:"WA", cases:9266, median_wage:172000, color:[102,150,138]},
        {state:"NY", cases:5087, median_wage:177786, color:[200,223,45]}],
      max_state_cases: 9266, max_cases: 6378, dataset_id: 'test', context_color: [197, 207, 219, 100]},
    'us', 1, 1, 0, catalog, command);
  };
  await update([]);
  return {renderer, changes, cities, update, advance, previews, annotations, surfaceHandlers, fits, pickerOpens, pickerHandlers, pickerStates, nodes, resize};
}

test('double-click zoom has a forgiving interval and never toggles a city', async () => {
  const {renderer, changes, cities, advance} = await mountedMap();
  const options = renderer.props.eventRecognizerOptions;
  assert.ok(options.dblclick.interval >= 600);
  assert.equal(options.click.interval, 0, 'collect taps without an additional engine delay');
  assert.equal(renderer.props.controller.doubleClickZoom, true);
  assert.equal(renderer.props.controller.scrollZoom, false);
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
  assert.equal(renderer.props.layers.find(layer => layer.id === 'city-count-circles').pickable, true);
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
  const {renderer, changes, cities, previews, surfaceHandlers} = await mountedMap();
  surfaceHandlers.onTilt();
  const viewport = {project: ([longitude, latitude, elevation]) => elevation ? [110, 100] : [100, 300]};
  renderer.props.onHover({object: cities[0], x: 105, y: 200, viewport});
  assert.equal(previews.length, 1);
  assert.equal(previews[0].city.city_id, 'WA|SEATTLE');
  assert.ok(previews[0].column.top < 100 && previews[0].column.bottom > 300);
  renderer.props.onHover({object: cities[0], x: 109, y: 180, viewport});
  assert.equal(previews.length, 2, 'position refreshes even while staying on the same column');
  assert.equal(changes.filter(change => change.id === 'map-click').length, 0);
});

test('2D circle areas are proportional and 3D is opt-in', async () => {
  const radius = context.window.h1bMap.proportionalRadius;
  assert.ok(Math.abs((radius({cases:400},1000) / radius({cases:100},1000)) ** 2 - 4) < 1e-12);
  assert.equal(radius({cases:0},1000), 0);
  const {renderer, surfaceHandlers} = await mountedMap();
  assert.equal(renderer.props.viewState.pitch, 0);
  assert.ok(renderer.props.layers.some(layer => layer.id === 'city-count-circles'));
  assert.ok(!renderer.props.layers.some(layer => layer.id === 'city-filings'));
  surfaceHandlers.onTilt();
  assert.equal(renderer.props.viewState.pitch, 55);
  assert.ok(renderer.props.layers.some(layer => layer.id === 'city-filings'));
  surfaceHandlers.onTopDown();
  assert.equal(renderer.props.viewState.pitch, 0);
});

test('a selected city preview wins over delayed state picks until leave or zoom', async () => {
  const {renderer, changes, update, previews, annotations} = await mountedMap(true);
  await update(['WA|SEATTLE']);
  const {points, preview, zoom} = annotations.at(-1);
  const label = {city:points[0].city, button:{}, point:{...points[0], x:120, y:120, width:110, height:30}};
  const state = renderer.props.layers.find(layer => layer.id === 'state-count-circles').data[0];
  const hoverState = () => renderer.props.onHover({object:state, x:100, y:120});
  hoverState();
  preview(label,true);
  hoverState();
  assert.equal(previews.at(-1).city.city_id,'WA|SEATTLE');
  assert.equal(previews.at(-1).trigger,label.button);
  assert.ok(previews.at(-1).column.left <= points[0].anchorX && previews.at(-1).column.right >= 230);
  preview(label,false);
  hoverState();
  assert.equal(previews.at(-1).city,state);
  preview(label,true);
  zoom(label.city);
  assert.equal(renderer.props.viewState.zoom,10);
  renderer.props.onHover({object:label.city,x:230,y:130});
  assert.equal(previews.at(-1).trigger,undefined);
  assert.ok(!changes.some(change => change.id === 'map-click'));
});

test('Olympia group uses legible proportional dots and a matching local legend, including on small screens', async () => {
  const {renderer, cities, update, nodes, resize, surfaceHandlers, changes, advance} = await mountedMap(true);
  const members = [
    ['OLYMPIA', 13, 47.040604, -122.895],
    ['LACEY', 9, 47.043087, -122.798232],
    ['TUMWATER', 3, 46.989463, -122.917277]
  ].map(([name, cases, latitude, longitude]) => ({
    city_id: 'WA|' + name, city_label: name + ', WA', cases, latitude, longitude, color:[40,115,128]
  }));
  cities.push(...members);
  await update([]);
  const layer = id => renderer.props.layers.find(item => item.id === id);
  const click = object => renderer.props.onClick({object}, {type:'click'});
  const legend = nodes.get('count-key');
  click(layer('state-count-circles').data[0]);
  assert.ok(layer('city-locators').data.some(city => city.city_id === 'WA|TUMWATER'));
  click({cluster:true, members});
  for (const width of [726, 350]) {
    nodes.get('city-map').clientWidth = width;
    resize();
    const circles = layer('city-count-circles');
    assert.equal(circles.data.length, 3);
    assert.equal(legend.children[0].textContent, 'City filings · group scale');
    const samples = legend.children.slice(1);
    assert.deepEqual(samples.map(item => item.children[1]), ['3','9','13']);
    for (const city of circles.data) {
      const r = circles.getRadius(city);
      assert.ok(r >= 8);
      assert.ok(Math.abs((r / 18) ** 2 - city.cases / 13) < 1e-10);
      const sample = samples.find(item => item.children[1] === String(city.cases));
      assert.equal(sample.children[0].style.width, 2 * r + 'px');
    }
    assert.equal(layer('city-locators'), undefined);
  }
  const hit = layer('city-hit-targets');
  assert.ok(hit.pickable && hit.getRadius >= 12 && hit.getFillColor[3] === 0);
  click(hit.data.find(city => city.city_id === 'WA|TUMWATER'));
  advance(650);
  assert.equal(changes.at(-1).data.city_id, 'WA|TUMWATER');
  surfaceHandlers.onBack();
  assert.equal(legend.children[0].textContent, 'City filings');
  surfaceHandlers.onNational();
  assert.equal(legend.children[0].textContent, 'State filings');
  assert.equal(layer('city-hit-targets'), undefined);
});

test('explicit fitting includes every mapped city and uses tighter bounds for a close pair', async () => {
  const {cities, update, fits, surfaceHandlers} = await mountedMap(true);
  await update(cities.slice(0,4).map(city=>city.city_id));
  assert.equal(fits.length, 0);
  surfaceHandlers.onFitCities();
  const wide=fits.at(-1).bounds;
  assert.ok(Math.abs(wide[0][0]+122.4)<1e-9);
  assert.ok(Math.abs(wide[1][0]+74)<1e-9);
  assert.equal(wide[0][1],30.2);
  assert.equal(wide[1][1],47.6);
  await update(['WA|SEATTLE','WA|BELLEVUE']);
  assert.equal(surfaceHandlers.stateMode(), true);
  surfaceHandlers.onFitCities();
  const close=fits.at(-1).bounds;
  assert.ok(close[1][0]-close[0][0]<.2);
});

test('background context can be restored without changing selected cities or case aggregates', async () => {
  const {renderer, cities, update, changes, surfaceHandlers} = await mountedMap(true);
  await update(['WA|SEATTLE', 'WA|BELLEVUE']);
  surfaceHandlers.onFitCities();
  const shown = () => renderer.props.layers.find(layer => layer.id === 'city-count-circles').data;
  assert.equal(shown().length, 2);
  surfaceHandlers.onOtherCities(true);
  assert.equal(shown().length, cities.length);
  surfaceHandlers.onOtherCities(false);
  assert.equal(shown().length, 2);
  assert.equal(shown().reduce((sum, city) => sum + city.cases, 0), 9266);
  assert.equal(changes.filter(change => change.id === 'map-click').length, 0);
});

test('a group zooms to its members, supports smaller subgroups and lets Back restore the parent', async () => {
  const {renderer, cities, changes, advance, pickerOpens, surfaceHandlers} = await mountedMap();
  const zoom = renderer.props.viewState.zoom;
  const clickGroup = members => renderer.props.onClick({object: {cluster: true, members}}, {type: 'click'});
  const displayed = () => renderer.props.layers.find(layer => layer.id === 'city-count-circles').data;
  const parent = [cities[0],cities[1],cities[4]];
  clickGroup(parent);
  advance(1000);
  const parentZoom = renderer.props.viewState.zoom;
  assert.ok(parentZoom > zoom);
  assert.equal(displayed().length, 3, 'only members of the clicked circle are regrouped');
  clickGroup([cities[0], cities[4]]);
  assert.ok(renderer.props.viewState.zoom > parentZoom);
  assert.equal(displayed().length, 2);
  assert.deepEqual(Array.from(pickerOpens.at(-1), city => city.city_id), ['WA|SEATTLE', 'WA|BELLEVUE']);
  clickGroup([cities[0], cities[4]]);
  surfaceHandlers.onBack();
  assert.equal(renderer.props.viewState.zoom, parentZoom, 'repeat clicks do not duplicate history');
  assert.equal(displayed().length, 3);
  assert.deepEqual(Array.from(pickerOpens.at(-1), c => c.city_id), parent.map(c => c.city_id));
  surfaceHandlers.onBack();
  assert.equal(renderer.props.viewState.zoom, zoom);
  assert.equal(surfaceHandlers.canGoBack(), false);
  assert.equal(changes.filter(change => change.id === 'map-click').length, 0);
});

test('adding New York from the national list or search keeps the map at U.S. scale', async () => {
  const {renderer, cities, changes, update, pickerHandlers, pickerStates, surfaceHandlers} = await mountedMap(true);
  const zoom = renderer.props.viewState.zoom;
  pickerHandlers.onToggle('NY|NEW YORK');
  assert.equal(changes.at(-1).data.city_id, 'NY|NEW YORK');
  await update(['NY|NEW YORK']);
  assert.equal(surfaceHandlers.stateMode(), true);
  assert.equal(renderer.props.viewState.zoom, zoom);
  assert.equal(pickerStates.at(-1).cities.length, cities.length);
  pickerHandlers.onLocate('NY|NEW YORK');
  assert.ok(renderer.props.viewState.zoom > zoom, 'locating a selected city is an explicit action');
  pickerHandlers.onToggle('WA|SEATTLE');
  await update(['NY|NEW YORK','WA|SEATTLE']);
  assert.equal(surfaceHandlers.stateMode(), true);
  assert.equal(renderer.props.viewState.zoom, zoom);
  assert.equal(surfaceHandlers.selectionCount(), 2);
});

test('selecting a city from nested groups clears their scope and restores all state circles', async () => {
  const {renderer, cities, update, pickerHandlers, surfaceHandlers} = await mountedMap(true);
  const click = object => renderer.props.onClick({object}, {type:'click'});
  const states = () => renderer.props.layers.find(layer => layer.id === 'state-count-circles').data;
  click(states()[0]);
  click({cluster:true, members:[cities[0],cities[4]]});
  assert.equal(surfaceHandlers.canGoBack(), true);
  pickerHandlers.onToggle('WA|SEATTLE');
  await update(['WA|SEATTLE']);
  assert.equal(surfaceHandlers.canGoBack(), false);
  assert.equal(states().length, 2);
  click(states()[1]);
  assert.ok(renderer.props.layers.find(layer => layer.id === 'city-count-circles').data.some(c => c.city_id === 'NY|NEW YORK'));
  surfaceHandlers.onBack();
  assert.equal(surfaceHandlers.stateMode(), true);
  assert.equal(surfaceHandlers.selectionCount(), 1);
});

test('picking another city while looking at a 3D preset returns to the 2D U.S. overview', async () => {
  const {renderer, update, surfaceHandlers} = await mountedMap(true);
  const selected = ['WA|SEATTLE', 'WA|BELLEVUE'];
  await update(selected, null, {event:'example', mode:'3d', cities:selected});
  await update([...selected,'NY|NEW YORK']);
  assert.equal(surfaceHandlers.stateMode(), true);
  assert.equal(renderer.props.viewState.pitch, 0);
  assert.equal(renderer.props.viewState.longitude, -97);
  assert.equal(surfaceHandlers.selectionCount(), 3);
});

test('persistent city list receives unlocated cities from the full filtered catalog', async () => {
  const {update, cities, pickerStates} = await mountedMap();
  const catalog = [...cities, {city_id:'TX|UNLOCATED',city_label:'Unlocated, TX',cases:20,located_cases:0}];
  await update([], catalog);
  assert.equal(pickerStates.at(-1).cities.length, cities.length + 1);
  assert.equal(pickerStates.at(-1).cities.at(-1).city_id, 'TX|UNLOCATED');
});

test('nationwide marks show filing totals and drill into real state members without picking a city', async () => {
  const {renderer, nodes, pickerOpens, changes, surfaceHandlers} = await mountedMap(true);
  const stateLayer = renderer.props.layers.find(layer => layer.id === 'state-count-circles');
  assert.equal(stateLayer.data.length, 2);
  const washington = stateLayer.data[0];
  assert.equal(washington.cases, 9266);
  assert.equal(washington.members.length, 2);
  assert.equal(washington.median_wage, 172000);
  assert.deepEqual(Array.from(stateLayer.getFillColor(washington)), [102,150,138,255]);
  assert.equal(nodes.get('count-key').children[0].textContent, 'State filings');
  renderer.props.onClick({object:washington}, {type:'click'});
  assert.equal(pickerOpens[0].length, 2);
  assert.ok(renderer.props.layers.some(layer => layer.id === 'city-count-circles'));
  assert.ok(renderer.props.viewState.zoom >= 4.8);
  assert.equal(changes.filter(change => change.id === 'map-click').length, 0);
  surfaceHandlers.onNational();
  assert.equal(surfaceHandlers.stateMode(), true);
});

test('overview labels selected cities in comparison order without changing state marks', async () => {
  const {renderer, annotations, update, surfaceHandlers} = await mountedMap(true);
  const states = () => renderer.props.layers.find(layer => layer.id === 'state-count-circles');
  const ordered = ['WA|BELLEVUE', 'NY|NEW YORK', 'WA|SEATTLE'];
  const drawn = () => Array.from(annotations.at(-1).points, p => p.city.city_id);
  await update(ordered);
  assert.equal(annotations.at(-1).compact, true);
  assert.equal(annotations.at(-1).pins, true);
  assert.deepEqual(drawn(), ordered);
  assert.equal(annotations.at(-1).obstacles.length, 2);
  assert.equal(states().pickable, true);
  assert.deepEqual(Array.from(states().data, d => d.cases), [9266, 5087]);
  surfaceHandlers.onFitCities();
  assert.equal(annotations.at(-1).compact, false);
  surfaceHandlers.onNational();
  assert.deepEqual(drawn(), ordered);
  await update(ordered.slice(1));
  assert.deepEqual(drawn(), ordered.slice(1));
  await update([]);
  assert.deepEqual(drawn(), []);
});

test('exploring a cluster keeps selected members in its total without drawing rings over it', async () => {
  const {renderer, annotations, update, pickerOpens} = await mountedMap(true, data => {
    const members = data.filter(d => d.city_id.startsWith('WA|'));
    return {cities: data.filter(d => !members.includes(d)), groups: [{
      cluster:true, members, longitude:-122.3, latitude:47.6, radius:19,
      cases:members.reduce((n, city) => n + city.cases, 0)
    }]};
  });
  const layer = id => renderer.props.layers.find(item => item.id === id);
  const click = object => renderer.props.onClick({object}, {type:'click'});
  await update(['WA|SEATTLE', 'NY|NEW YORK']);
  click(layer('state-count-circles').data[0]);
  const group = layer('city-groups').data[0];
  assert.equal(group.cases, 9266);
  assert.ok(!layer('selected-cities').data.some(d => d.city_id === 'WA|SEATTLE'));
  click(group);
  assert.equal(pickerOpens.at(-1).length, 2);
  assert.equal(annotations.at(-1).points.length, 1);
  assert.equal(annotations.at(-1).points[0].city.city_id, 'WA|SEATTLE');
  assert.equal(annotations.at(-1).points[0].radius, 19);
  assert.equal(annotations.at(-1).pins, false);
});

test('choose two states in a row, retain both cities and fit them only on request', async () => {
  const {renderer, changes, update, advance, surfaceHandlers, pickerHandlers, pickerStates, nodes, resize} = await mountedMap(true);
  const layer = id => renderer.props.layers.find(item => item.id === id);
  const click = object => renderer.props.onClick({object}, {type:'click'});
  const start = renderer.props.viewState;
  const chooseState = code => click(layer('state-count-circles').data.find(row => row.state === code));
  chooseState('WA');
  pickerHandlers.onToggle('WA|SEATTLE');
  assert.equal(surfaceHandlers.stateMode(), false, 'wait for the accepted selection');
  await update(['WA|SEATTLE']);
  assert.equal(surfaceHandlers.stateMode(), true);
  assert.equal(renderer.props.viewState.zoom, start.zoom);
  assert.equal(nodes.get('count-key').children[0].textContent, 'State filings');
  assert.equal(layer('selected-cities').data.length, 0, 'city rings cannot intercept state clicks');
  const states = layer('state-count-circles');
  const ny = states.data.find(row => row.state === 'NY');
  assert.deepEqual(Array.from(states.getFillColor(ny)), [...ny.color, 255]);

  chooseState('NY');
  const york = layer('city-count-circles').data.find(city => city.city_id === 'NY|NEW YORK');
  assert.ok(york, 'unselected cities are still available in the next state');
  click({cluster:true, members:[york]});
  await update(['WA|SEATTLE']);
  assert.equal(surfaceHandlers.stateMode(), false, 'opening a group or filtering keeps the detail view');
  click(york);
  advance(650);
  const selected = ['WA|SEATTLE', 'NY|NEW YORK'];
  await update(selected);
  assert.deepEqual(Array.from(pickerStates.at(-1).selected), selected);
  assert.equal(surfaceHandlers.stateMode(), true);
  assert.equal(nodes.get('map-inspector').dataset.cityCount, '2');
  nodes.get('city-map').clientWidth = 3000;
  resize();
  assert.equal(surfaceHandlers.stateMode(), true, 'resizing does not auto-fit the comparison');
  surfaceHandlers.onFitCities();
  assert.equal(layer('city-count-circles').data.length, 2);
  renderer.props.onViewStateChange({viewState:{zoom:2.8}});
  assert.equal(surfaceHandlers.stateMode(), false, 'a wide comparison is still a city map');
  surfaceHandlers.onNational();
  assert.equal(surfaceHandlers.stateMode(), true);
  assert.equal(surfaceHandlers.selectionCount(), 2);
  assert.deepEqual(changes.map(change => change.data.city_id), selected, 'navigation never clears the selection');
  await update(['NY|NEW YORK']);
  assert.equal(surfaceHandlers.stateMode(), true, 'removing a chip in the overview keeps the overview');
});

test('a full selection stays in detail on a rejected addition and presets take priority', async () => {
  const {renderer, update, surfaceHandlers, pickerHandlers} = await mountedMap(true);
  const four = ['WA|SEATTLE','NY|NEW YORK','TX|AUSTIN','CA|SAN FRANCISCO'];
  await update(four);
  surfaceHandlers.onNational();
  const washington = renderer.props.layers.find(layer => layer.id === 'state-count-circles').data[0];
  renderer.props.onClick({object:washington}, {type:'click'});
  pickerHandlers.onToggle('WA|BELLEVUE');
  await update(four);
  assert.equal(surfaceHandlers.stateMode(), false);
  assert.ok(renderer.props.viewState.zoom > 4.8);
  const pair = ['WA|SEATTLE','WA|BELLEVUE'];
  await update(pair, null, {event:'demo', mode:'3d', cities:pair});
  assert.ok(renderer.props.layers.some(layer => layer.id === 'city-filings' && layer.data.length === 2));
});

test('regional preset applies 3D once and leaves later manual mode changes intact', async () => {
  const {renderer, update, surfaceHandlers, nodes} = await mountedMap(true);
  const selected = ['WA|SEATTLE', 'WA|BELLEVUE'];
  const command = {event:'demo-1', mode:'3d', cities:selected};
  await update(selected, null, command);
  assert.ok(renderer.props.layers.some(layer=>layer.id === 'city-filings' && layer.data.length === 2));
  assert.ok(renderer.props.viewState.pitch > 0);
  assert.equal(nodes.get('map-inspector').dataset.comparing, 'true');
  surfaceHandlers.onTopDown();
  await update(selected, null, command);
  assert.equal(renderer.props.viewState.pitch, 0);
  assert.ok(renderer.props.layers.some(layer=>layer.id === 'city-count-circles'));
  await update([]);
  assert.equal(surfaceHandlers.stateMode(), true);
});
