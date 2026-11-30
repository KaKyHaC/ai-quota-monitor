'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

test('daily summary adapts and restores its labels as width changes', () => {
  let observer;
  const classes = new Set();
  const row = {
    clientWidth: 200,
    get scrollWidth() { return classes.has('hide-extra-label') ? 120 : classes.has('compact') ? 160 : 180; },
    classList: { add: value => classes.add(value), remove: (...values) => values.forEach(value => classes.delete(value)) }
  };
  const summary = { querySelector: () => row };
  const context = {
    acquireVsCodeApi: () => ({}),
    ResizeObserver: class { constructor(callback) { observer = callback; } observe() {} },
    document: { querySelectorAll: () => [summary], addEventListener() {} }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../media/chart.js'), 'utf8'), context);
  const resize = width => { row.clientWidth = width; observer([{ target: summary }]); };
  resize(170); assert.deepEqual([...classes], ['compact']);
  resize(130); assert.deepEqual([...classes], ['compact', 'hide-extra-label']);
  resize(100); assert.deepEqual([...classes], ['compact', 'hide-extra-label', 'wrap']);
  resize(200); assert.deepEqual([...classes], []);
});
