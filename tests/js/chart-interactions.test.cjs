const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../../src/h1b_explorer/assets/chart-interactions.js'), 'utf8');
const context = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../src/h1b_explorer/assets/popup-position.js'), 'utf8'), context);
vm.runInNewContext(source, context);
const {focusPlan, pointFocus, placePopup} = context.window.h1bChartFocus;
const plain = value => JSON.parse(JSON.stringify(value));
const palette = {context: '#CBD5E1', outline: '#111827'};

test('employer highlight preserves both city series and dims other employers without removing cases', () => {
  const data = ['NY', 'WA'].map((scope, index) => ({type: 'bar', meta: {kind: 'employer', scope, base_color: ['blue', 'orange'][index]},
    customdata: [['A', 100], ['B', 200]], x: [10, 30]}));
  const before = JSON.stringify(data);
  const plan = focusPlan(data, {kind: 'employer', value: 'B'}, palette);
  assert.deepEqual(plain(plan.update['marker.color']), [[palette.context, 'blue'], [palette.context, 'orange']]);
  assert.deepEqual(plain(focusPlan(data, null, palette).update['marker.color']), [['blue', 'blue'], ['orange', 'orange']]);
  assert.equal(JSON.stringify(data), before, 'no filtering, count changes or data mutation');
  assert.deepEqual(plain(pointFocus(data, {curveNumber: 1, pointNumber: 1})), {kind: 'employer', value: 'B'});
});

test('a wage selection highlights its box and outliers together; clearing restores all', () => {
  const data = [{type: 'box', meta: {kind: 'wage', scope: 'NY', base_color: 'blue', base_fill: 'lightblue'}},
    {type: 'scatter', meta: {kind: 'outlier', scope: 'NY', base_color: 'blue', base_fill: 'transparent'}},
    {type: 'box', meta: {kind: 'wage', scope: 'WA', base_color: 'orange', base_fill: 'peachpuff'}}];
  const focused = focusPlan(data, {kind: 'scope', value: 'NY'}, palette).update;
  assert.deepEqual(plain(focused['line.color']), ['blue', 'blue', palette.context]);
  assert.deepEqual(plain(focused.fillcolor), ['lightblue', 'transparent', palette.context]);
  assert.deepEqual(plain(focusPlan(data, null, palette).update['line.color']), ['blue', 'blue', 'orange']);
  assert.deepEqual(plain(focusPlan(data, null, palette).update.fillcolor), ['lightblue', 'transparent', 'peachpuff']);
  assert.equal(pointFocus(data, {curveNumber: 1, y: 350000}).outlier, 350000);
});

test('heatmap focus lightens other cells, preserves percentage labels, and never compounds fading', () => {
  const scale = [[0, '#F0F6F2'], [.35, '#A7D3C0'], [1, '#165C4A']];
  const data = ['I', 'II'].map(level => ({type: 'heatmap', z: [[50]],
    meta: {kind: 'level', scope: 'NY', level, base_scale: scale}}));
  const plan = focusPlan(data, {kind: 'level', value: 'NY', level: 'II'}, palette);
  assert.deepEqual(plain(plan.update.opacity), [1, 1], 'numbers stay fully opaque');
  assert.deepEqual(plain(plan.update.colorscale[1]), scale);
  assert.notDeepEqual(plain(plan.update.colorscale[0]), scale);
  assert.ok(plan.update.colorscale[0].every(([, color]) => color === palette.context), 'context uses the shared neutral');
  data[0].colorscale = plan.update.colorscale[0];
  assert.deepEqual(plain(focusPlan(data, null, palette).update.colorscale), [scale, scale]);
  assert.deepEqual(data.map(trace => trace.z), [[[50]], [[50]]]);
});

test('floating details fit the viewport and never cover selected bars, boxes or edge cells', () => {
  const cases = [
    {viewport: {width: 1440, height: 900}, marks: [{left: 850, right: 1100, top: 300, bottom: 325}]},
    {viewport: {width: 385, height: 777}, marks: [{left: 200, right: 347, top: 250, bottom: 268}]},
    {viewport: {width: 385, height: 777}, marks: [{left: 100, right: 315, top: 200, bottom: 450}]},
    {viewport: {width: 385, height: 777}, marks: [{left: 25, right: 350, top: 650, bottom: 705}]},
    {viewport: {width: 385, height: 777}, marks: [{left: 210, right: 300, top: 30, bottom: 80},
      {left: 210, right: 330, top: 82, bottom: 100}]},
    {viewport: {width: 1440, height: 900}, marks: [{left: 700, right: 770, top: 220, bottom: 550}]},
    {viewport: {width: 351, height: 480}, marks: [{left: 150, right: 210, top: 60, bottom: 300}]},
  ];
  for (const {viewport, marks} of cases) {
    const card = placePopup(marks, viewport, {width: 300, height: 350});
    assert.ok(card && card.width >= 200 && card.height >= 140, 'readable card, scrollable when necessary');
    assert.ok(card.x >= 8 && card.y >= 8);
    assert.ok(card.x + card.width <= viewport.width - 8);
    assert.ok(card.y + card.height <= viewport.height - 8);
    for (const mark of marks) assert.ok(card.x >= mark.right + 12 || card.x + card.width <= mark.left - 12
      || card.y >= mark.bottom + 12 || card.y + card.height <= mark.top - 12, 'selected mark has a clear gap');
  }
});

test('a pinned popup disappears when its selected marks scroll out of view', () => {
  assert.equal(placePopup([{left: 100, right: 250, top: -200, bottom: -10}],
    {width: 385, height: 777}, {width: 300, height: 200}), null);
});
