const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function setup() {
  const nodes = [];
  function node() {
    const classes = new Set();
    const element = {dataset: {}, style: {setProperty() {}}, attributes: {}, children: [], handlers: {}, hidden: false,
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
  document.createElementNS = node;
  const window = Object.assign(node(), {innerWidth: 1000, innerHeight: 800});
  const context = {window, document, Intl};
  for (const filename of ['popup-position.js', 'map-tooltip.js', 'map-layout.js']) {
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

test('Katy preview clears the Atlanta label and moves the accessible description between targets', () => {
  const {tooltip, popup, canvas, document, stage} = setup();
  const katy = {city_id:'TX|KATY', city_label:'Katy, TX', cases:196, median_wage:121000, employers:146,
    selected:true, selection_index:3};
  canvas.rect.right = 746;
  const button = document.createElement('button');
  const bounds = {left:326, top:354, right:426, bottom:412};
  const atlanta = {x:452, y:401, width:116, height:30};
  tooltip.show(katy, bounds);
  assert.equal(canvas.attributes['aria-describedby'], popup.id);
  tooltip.show(katy, bounds, button, [atlanta]);
  assert.equal(canvas.attributes['aria-describedby'], undefined);
  assert.equal(button.attributes['aria-describedby'], popup.id);
  assert.equal(popup.children[1].textContent, 'City D · selected · Click to zoom in');
  assert.deepEqual(popup.children[2].children.filter((_,i) => i%2).map(n => n.textContent), ['196','$121,000','146']);
  const x = parseFloat(popup.style.left) + stage.rect.left - canvas.rect.left;
  const y = parseFloat(popup.style.top) + stage.rect.top - canvas.rect.top;
  assert.ok(x + parseFloat(popup.style.width) <= atlanta.x || y + parseFloat(popup.style.maxHeight) <= atlanta.y);
  document.handlers.keydown({key:'Escape'});
  assert.equal(popup.hidden, true);
  assert.equal(button.attributes['aria-describedby'], undefined);
});

test('label and diamond events use the latest city, preserve zoom and clean up on removal', () => {
  const {window, canvas, city} = setup();
  const previews = [], zooms = [];
  const layout = window.h1bMapLayout.mount(canvas, c => zooms.push(c), (label, visible, trigger) => {
    previews.push([label.city.cases, visible, trigger === canvas ? 'pin' : 'label']);
  });
  const render = cases => layout.render([{city:{...city, cases, comparison_color:[0,150,80], selection_index:0},
    x:200, y:150, anchorX:200, anchorY:150, radius:7}],600,480,{compact:true, pins:true});
  render(6378);
  const button = canvas.children[0].children[1];
  assert.equal(button.title, undefined);
  button.handlers.pointerenter({pointerType:'touch'});
  assert.equal(previews.length,0);
  button.handlers.pointerenter({pointerType:'mouse'});
  button.handlers.pointerleave();
  render(32);
  button.handlers.focus();
  button.handlers.blur();
  const move = dx => canvas.handlers.pointermove({clientX:canvas.rect.left+200+dx,clientY:canvas.rect.top+150});
  move(1);
  move(3);
  move(15);
  assert.deepEqual(previews, [[6378,true,'label'],[6378,false,'label'],[32,true,'label'],[32,false,'label'],
    [32,true,'pin'],[32,false,'pin']]);
  assert.equal(zooms.length,0);
  button.handlers.click({stopPropagation() {}});
  assert.equal(zooms[0].cases,32);
  button.handlers.focus();
  layout.render([],600,480);
  assert.deepEqual(previews.at(-1),[32,false,'label']);
  layout.destroy();
  assert.equal(canvas.handlers.pointermove,undefined);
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
