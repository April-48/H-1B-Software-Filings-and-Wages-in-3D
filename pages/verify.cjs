// Check the standalone build without installing a browser or npm dependencies.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(process.argv[2] || "dist/site");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const db = JSON.parse(read("snapshot.json"));
require(path.join(root, "query.js"));
require(path.join(root, "charts.js"));
const {explore} = AtlasData.queryEngine(db);

const national = explore();
assert.deepEqual(national.summary, {
  cases: 111508, located: 106154, cities: 3231, employers: 13727, median_wage: 148139.5
});
assert.equal(national.map.cities.length, 2280);
assert.equal(national.selected.length, 0);

const cities = db.demos["demo-national"];
const four = explore(cities);
assert.equal(four.total, 18115);
assert.deepEqual(four.groups.map(g => g.n), [5087, 6378, 3379, 3271]);
assert.equal(four.map.cities.filter(c => c.selected).length, 4);
assert.equal(four.groups.reduce((sum, g) => sum + g.paired.paired, 0), 4698);
const pins = view => AtlasCharts(db, view).scatter(100)[0].data.find(t => t.mode === "markers+text");
const allPins = pins(four);
assert.deepEqual(allPins.text, ["A", "B", "C", "D"]);
assert.deepEqual(allPins.textfont.color, ["#ffffff", "#000000", "#000000", "#000000"]);
// Filtering out A must not assign A's white label to the first remaining marker.
const partial = pins({...four, catalog: four.catalog.filter(c => c.city_id !== cities[0])});
assert.deepEqual(partial.text, ["B", "C", "D"]);
assert.deepEqual(partial.marker.color, db.colors.slice(1));
assert.deepEqual(partial.textfont.color, ["#000000", "#000000", "#000000"]);
const context = {window: {addEventListener() {}}, URL, Intl,
  document: {currentScript: {src: "http://localhost/assets/explorer-map.js"}}};
vm.runInNewContext(read("assets/explorer-map.js"), context);
const csv = context.window.h1bMap.comparisonCSV(four.map.comparison);
const expected = fs.readFileSync(path.join(__dirname, "../examples/four_city_comparison.csv"), "utf8");
assert.equal(csv.replaceAll("\r\n", "\n"), expected.replaceAll("\r\n", "\n"));

// Independently calculated with DuckDB over the shipped FY2026 Q3 Parquet.
const filtered = explore(cities, "GOOGLE LLC", 150000, 200000);
assert.deepEqual(filtered.groups.map(g => [g.n, g.mark.median_wage]),
  [[220, 190000], [188, 173000], [25, 170000], [77, 188000]]);
assert.equal(explore(db.demos["demo-google"], "GOOGLE LLC").total, 614);
assert.equal(explore(cities, null, 9000000).total, 0);
assert.equal(explore().total, 111508);

for (const keys of [[], ...Object.values(db.demos)]) {
  const view = explore(keys);
  const charts = AtlasCharts(db, view);
  for (const f of [charts.scatter(100)[0], charts.boxes(false), charts.employers(),
                   charts.mix("share"), charts.levels(false), charts.sensitivity()[0]]) {
    assert.ok(f.layout && f.data.length, "Missing chart for " + keys.join(", "));
  }
}
console.log("Pages checks passed for national totals, four cities, CSV, filters and charts.");
