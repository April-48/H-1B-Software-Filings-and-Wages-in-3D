const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../../src/h1b_explorer/assets/map-surface.js'), 'utf8');

function setup(native = 'absent') {
  const nodes = [];
  const events = {};
  const document = {fullscreenEnabled: native !== 'absent', fullscreenElement: null,
    addEventListener(name, handler) {events[name] = handler;},
    removeEventListener(name) {delete events[name];}};
  function node() {
    const classes = new Set();
    const element = {children: [], attributes: {}, dataset: {}, handlers: {}, isConnected: true,
      classList: {toggle(name, enabled) {enabled ? classes.add(name) : classes.delete(name);},
        remove(name) {classes.delete(name);}, contains(name) {return classes.has(name);}},
      setAttribute(key, value) {this.attributes[key] = value;},
      removeAttribute(key) {delete this.attributes[key];},
      addEventListener(name, handler) {this.handlers[name] = handler;},
      removeEventListener(name) {delete this.handlers[name];},
      append(...children) {this.children.push(...children);},
      replaceChildren(...children) {this.children = children;},
      focus() {document.activeElement = this;}};
    nodes.push(element);
    return element;
  }
  document.createElement = node;
  document.documentElement = node();
  const priorFocus = node();
  document.activeElement = priorFocus;
  const host = node();
  const surface = node();
  const stage = node();
  stage.id = 'map-stage';
  stage.querySelector = selector => selector === '#city-map' ? surface : host;
  if (native !== 'absent') stage.requestFullscreen = async () => {
    if (native === 'rejected') throw new Error('Fullscreen is not available in this embed');
    document.fullscreenElement = stage;
    events.fullscreenchange();
  };
  document.exitFullscreen = async () => {
    document.fullscreenElement = null;
    events.fullscreenchange();
  };
  const actions = [];
  const context = {window: {}, document};
  vm.runInNewContext(source, context);
  let wheelZoom = false;
  const controls = context.window.h1bMapSurface.mount(stage, {
    onMode(mode) {actions.push(mode);}, onZoom(amount) {actions.push(amount);}, onTilt() {actions.push('tilt');},
    onTopDown() {actions.push('top-down');},
    onWheelZoom(enabled) {wheelZoom = enabled; actions.push(enabled);},
    wheelZoom() {return wheelZoom;},
  });
  const get = id => nodes.find(element => element.id === id);
  return {controls, stage, surface, document, events, actions, get, priorFocus};
}

test('native fullscreen keeps tools active and exiting restores focus and scroll', async () => {
  const {controls, stage, document, events, get, priorFocus, actions} = setup('available');
  controls.setState({zoom: 14, pitch: 55}, 'pan');
  await get('map-fullscreen').handlers.click();
  assert.equal(stage.dataset.fullscreen, 'screen');
  assert.equal(stage.attributes['aria-modal'], 'true');
  assert.equal(document.documentElement.classList.contains('map-fullscreen-open'), true);
  get('map-overlay-zoom-in').handlers.click();
  get('map-overlay-zoom-out').handlers.click();
  get('map-overlay-rotate').handlers.click();
  assert.deepEqual(actions, [1, -1, 'rotate']);
  await get('map-fullscreen').handlers.click();
  assert.equal(stage.classList.contains('map-expanded'), false);
  assert.equal(document.activeElement, priorFocus);
  assert.equal(document.documentElement.classList.contains('map-fullscreen-open'), false);
  // Browser Escape can leave native fullscreen without invoking the exit button.
  await get('map-fullscreen').handlers.click();
  document.fullscreenElement = null;
  events.fullscreenchange();
  assert.equal(stage.classList.contains('map-expanded'), false);
});

for (const availability of ['absent', 'rejected']) {
  test(`fullscreen fallback works when the native API is ${availability}`, async () => {
    const {controls, stage, events, get} = setup(availability);
    await get('map-fullscreen').handlers.click();
    assert.equal(stage.dataset.fullscreen, 'window');
    assert.equal(stage.classList.contains('map-expanded'), true);
    assert.equal(get('map-fullscreen').attributes['aria-expanded'], 'true');
    let prevented = false;
    events.keydown({key: 'Escape', preventDefault() {prevented = true;}});
    assert.equal(prevented, true);
    assert.equal(stage.classList.contains('map-expanded'), false);
    controls.destroy();
    assert.equal(events.keydown, undefined);
  });
}

test('on-map zoom limits and drag mode match the shared camera', () => {
  const {controls, get, actions} = setup();
  controls.setState({zoom: 18, pitch: 55}, 'pan');
  assert.equal(get('map-overlay-zoom-in').disabled, true);
  assert.equal(get('map-overlay-pan').attributes['aria-pressed'], 'true');
  assert.equal(get('map-overlay-view').textContent, 'Zoom 18.0 · Tilt 55°');
  controls.setState({zoom: 1, pitch: 0}, 'rotate');
  assert.equal(get('map-overlay-zoom-in').disabled, false);
  assert.equal(get('map-overlay-zoom-out').disabled, true);
  assert.equal(get('map-overlay-rotate').attributes['aria-pressed'], 'true');
  get('map-overlay-tilt').handlers.click();
  assert.deepEqual(actions, ['tilt']);
});

for (const availability of ['available', 'absent']) {
  test(`fullscreen controls leave canvas click recognition to the map (${availability})`, async () => {
    const {controls, stage, surface, get} = setup(availability);
    assert.equal(surface.handlers.click, undefined);
    assert.equal(surface.handlers.dblclick, undefined);
    assert.equal(stage.classList.contains('map-expanded'), false);
    await get('map-fullscreen').handlers.click();
    assert.equal(stage.classList.contains('map-expanded'), true);
    controls.destroy();
  });
}

test('top down is explicit and wheel zoom is opt-in and survives camera changes', () => {
  const {controls, get, actions} = setup();
  controls.setState({zoom: 3, pitch: 60}, 'pan');
  assert.equal(get('map-overlay-wheel').attributes['aria-pressed'], 'false');
  get('map-overlay-top-down').handlers.click();
  get('map-overlay-wheel').handlers.click();
  controls.setState({zoom: 4, pitch: 0}, 'pan');
  assert.equal(get('map-overlay-top-down').attributes['aria-pressed'], 'true');
  assert.equal(get('map-overlay-wheel').attributes['aria-pressed'], 'true');
  get('map-overlay-wheel').handlers.click();
  assert.deepEqual(actions, ['top-down', true, false]);
});
