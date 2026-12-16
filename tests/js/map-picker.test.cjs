const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const context = {window: {}, Intl};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../src/h1b_explorer/assets/map-picker.js'), 'utf8'), context);
const {choices} = context.window.h1bMapPicker;
const cities = Array.from({length: 6}, (_, index) => ({city_id: `c${index}`, city_label: `City ${index}, WA`,
  longitude: -122, latitude: 47.6, cases: 600 - index * 100, median_wage: 100000}));
const ids = cities.map(city => city.city_id);

test('all members remain directly selectable even when they have identical coordinates', () => {
  const rows = choices(ids, cities, [], '');
  assert.equal(rows.length, 6);
  assert.ok(rows.every(city => !city.disabled && city.slot === -1));
  assert.deepEqual(Array.from(rows, city => city.city_id), ids);
});

test('four-city limit disables additions but always leaves selected members removable', () => {
  const rows = choices(ids, cities, ids.slice(0, 4), '');
  assert.deepEqual(Array.from(rows.slice(0, 4), city => city.slot), [0, 1, 2, 3]);
  assert.ok(rows.slice(0, 4).every(city => !city.disabled));
  assert.ok(rows.slice(4).every(city => city.disabled));
});

test('search covers every member and refreshed filters retain only available city aggregates', () => {
  assert.equal(choices(ids, cities, [], ' CITY 5 ')[0].city_id, 'c5');
  assert.equal(choices(ids, cities.slice(0, 2), [], '').length, 2);
  assert.equal(choices(ids, cities, [], 'missing').length, 0);
});

test('typing a search escapes a map group and the default list includes every city', () => {
  assert.equal(choices(['c0'], cities, [], '').length, 1);
  assert.equal(choices(['c0'], cities, [], 'City 5')[0].city_id, 'c5');
  assert.equal(choices(null, cities, [], '').length, cities.length);
});

test('selected-city coverage distinguishes unavailable and partially located records from zero cases', () => {
  const coverage = context.window.h1bMapPicker.locationCoverage;
  assert.equal(coverage({cases:2603,located_cases:2599}).unmapped,4);
  assert.equal(coverage({cases:2603,mapped:false}).unmapped,2603);
  assert.equal(coverage({cases:0,mapped:false}).unmapped,0);
  assert.equal(coverage({cases:10,located_cases:10}).unmapped,0);
});
