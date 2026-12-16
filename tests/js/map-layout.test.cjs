const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const context = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../src/h1b_explorer/assets/map-layout.js'), 'utf8'), context);
const {groupCities, placeLabels} = context.window.h1bMapLayout;
const city = (id, x, y, cases) => ({city_id: id, longitude: x, latitude: y, cases, median_wage: 100000});

test('grouping preserves every visible city and count without inventing a combined wage median', () => {
  const source = [city('a', 100, 100, 400), city('b', 108, 104, 200), city('c', 400, 300, 100)];
  const before = JSON.stringify(source);
  const grouped = groupCities(source, point => point, point => point, () => 12, 600, 400, 3);
  assert.equal(grouped.cities.length, 1);
  assert.equal(grouped.groups.length, 1);
  assert.equal(grouped.groups[0].members.length, 2);
  assert.equal(grouped.groups[0].cases, 600);
  assert.equal(grouped.groups[0].median_wage, undefined);
  assert.equal(grouped.cities[0].cases + grouped.groups[0].cases, 700);
  assert.equal(JSON.stringify(source), before, 'grouping never moves source coordinates or edits aggregates');
});

test('zoom separates close cities once their projected positions separate', () => {
  const source = [city('a', 10, 10, 400), city('b', 12, 10, 100)];
  const national = groupCities(source, p => p, p => p, () => 10, 600, 400, 3);
  const detail = groupCities(source, ([x, y]) => [x * 20, y * 20], ([x, y]) => [x / 20, y / 20], () => 10, 600, 400, 12);
  assert.equal(national.groups.length, 1);
  assert.equal(detail.groups.length, 0);
  assert.equal(detail.cities.length, 2);
});

test('four coincident city labels stay in bounds and do not overlap on desktop or mobile', () => {
  for (const [width, height] of [[900, 650], [350, 480]]) {
    const points = [0, 1, 2, 3].map(index => ({city: {city_id: String(index)}, x: width / 2, y: height / 2, radius: 15}));
    const labels = placeLabels(points, width, height);
    assert.equal(labels.length, 4);
    for (const [index, a] of labels.entries()) {
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.width <= width && a.y + a.height <= height);
      for (const b of labels.slice(index + 1)) {
        assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);
      }
    }
  }
});

test('nearby Bay Area selections keep distinct names, true anchors and a clickable California circle', () => {
  const points = [['South San Francisco, CA',66,250], ['New York, NY',633,205], ['Sunnyvale, CA',70,254]]
    .map(([city_label,x,y]) => ({city:{city_label},x,y,anchorX:x,anchorY:y,radius:7}));
  const california = {x:66, y:234, width:56, height:56};
  const placed = placeLabels(points,726,490,{compact:true,obstacles:[california]});
  assert.equal(placed.length,3);
  for (const [i, a] of placed.entries()) {
    assert.equal(a.anchorX,points[i].x);
    assert.equal(a.anchorY,points[i].y);
    for (const b of [california,...placed.slice(i+1)]) {
      assert.ok(a.x+a.width <= b.x || b.x+b.width <= a.x || a.y+a.height <= b.y || b.y+b.height <= a.y);
    }
  }
});
