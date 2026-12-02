const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function setup() {
  const nodes = [];
  function node() {
    const classes = new Set();
    const element = {dataset: {}, style: {}, attributes: {}, children: [], handlers: {}, hidden: false,
      classList: {add(...names) {names.forEach(name => classes.add(name));},
        remove(...names) {names.forEach(name => classes.delete(name));},
        toggle(name, on) {on ? classes.add(name) : classes.delete(name);}},
      append(...children) {this.children.push(...children);},
      replaceChildren(...children) {this.children = children;},
      setAttribute(name, value) {this.attributes[name] = value;},
      removeAttribute(name) {delete this.attributes[name];},
      addEventListener(name, handler) {this.handlers[name] = handler;},
      removeEventListener(name) {delete this.handlers[name];},
      remove() {this.removed = true;},
      getBoundingClientRect() {return this.rect || {height: classes.has('map-hover-compact') ? 110 : 165};}};
    nodes.push(element);
    return element;
  }
  const stage = node();
  stage.rect = {left: 20, top: 100, right: 620, bottom: 860};
  const canvas = node();
  canvas.rect = {left: 20, top: 160, right: 620, bottom: 640};
  const document = node();
  document.createElement = node;
  const window = Object.assign(node(), {innerWidth: 1000, innerHeight: 800});
  const context = {window, document, Intl};
  for (const filename of ['popup-position.js', 'map-tooltip.js']) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../src/h1b_explorer/assets', filename), 'utf8'), context);
  }
  let dismissed = 0;
  const tooltip = window.h1bMapTooltip.mount(stage, canvas, () => dismissed++);
  const popup = nodes.find(element => element.id === 'map-hover-popup');
  const city = {city_id: 'WA|SEATTLE', city_label: 'Seattle, WA', cases: 6378,
    median_wage: 167000, employers: 297, selected: false};
  const column = {left: 280, right: 320, top: 80, bottom: 270};
  return {tooltip, popup, city, column, canvas, stage, window, document, dismissed: () => dismissed};
}

test('hover card shows exact metrics and sits outside the entire projected column', () => {
  const {tooltip, popup, city, column, canvas, stage} = setup();
  tooltip.show(city, column);
  assert.equal(popup.hidden, false);
  assert.equal(canvas.attributes['aria-describedby'], 'map-hover-popup');
  const text = element => [element.textContent || '', ...element.children.map(text)].join(' ');
  for (const value of ['Seattle, WA', '6,378', '$167,000', '297']) assert.ok(text(popup).includes(value));
  const left = stage.rect.left + parseFloat(popup.style.left);
  const top = stage.rect.top + parseFloat(popup.style.top);
  const right = left + parseFloat(popup.style.width);
  const bottom = top + parseFloat(popup.style.maxHeight);
  assert.ok(left >= canvas.rect.left && right <= canvas.rect.right);
  assert.ok(top >= canvas.rect.top && bottom <= canvas.rect.bottom);
  assert.ok(left >= canvas.rect.left + column.right + 12 || right <= canvas.rect.left + column.left - 12
    || top >= canvas.rect.top + column.bottom + 12 || bottom <= canvas.rect.top + column.top - 12);
});

test('hover metrics refresh after selection or filter changes without treating city text as HTML', () => {
  const {tooltip, popup, city, column} = setup();
  tooltip.show(city, column);
  tooltip.show({...city, city_label: '<img src=x>', cases: 3, employers: 2,
    median_wage: 120000, selected: true, selection_index: 1, small_sample: true}, column);
  assert.equal(popup.children[0].textContent, '<img src=x>');
  assert.equal(popup.children[1].textContent, 'City B · selected');
  assert.ok(popup.children[2].children.some(element => element.textContent === '$120,000'));
  assert.ok(popup.children[3].textContent.includes('Small sample'));
});

test('leaving, scrolling, camera dismissal and Escape hide the card; teardown removes listeners', () => {
  const {tooltip, popup, city, column, canvas, window, document, dismissed} = setup();
  for (const dismiss of [() => canvas.handlers.mouseleave(), () => window.handlers.scroll(),
    () => document.handlers.keydown({key: 'Escape'}), () => document.handlers.fullscreenchange()]) {
    tooltip.show(city, column);
    dismiss();
    assert.equal(popup.hidden, true);
    assert.equal(canvas.attributes['aria-describedby'], undefined);
  }
  assert.equal(dismissed(), 4);
  tooltip.show(city, column);
  tooltip.hide();
  assert.equal(popup.hidden, true);
  tooltip.destroy();
  assert.equal(popup.removed, true);
  assert.equal(window.handlers.scroll, undefined);
  assert.equal(document.handlers.keydown, undefined);
});
