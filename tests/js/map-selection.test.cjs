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
