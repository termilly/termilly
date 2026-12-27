// Tests for what the bundled xterm.js (src/Termilly.Desktop/wwwroot/lib/xterm.js, patched as THIRD-PARTY-NOTICES.md
// says) draws while its terminal is hidden: nothing, not even the selection, which every scrolled line asks for again.
// Run with: node --test tests/js/xtermhidden.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const BUNDLE = new URL('../../src/Termilly.Desktop/wwwroot/lib/xterm.js', import.meta.url);
/** Where the bundle names its render service, which it keeps to itself. */
const SERVICE = 't.RenderService=d,';
const ROWS = 24;
const START = [2, 1];
const END = [5, 3];

/** The bundle's RenderService class. */
function loadRenderService() {
  const source = readFileSync(BUNDLE, 'utf8');
  assert.equal(source.split(SERVICE).length, 2, 'the bundle names its render service once');
  const found = {};
  const module = { exports: {} };
  new Function('module', 'exports', 'found', source.replace(SERVICE, `${SERVICE}found.RenderService=d,`))(module, module.exports, found);
  return found.RenderService;
}

/** A render service with a renderer that only notes what it's asked to draw. @param {boolean} paused */
function renderService(paused) {
  /** @type {unknown[][]} */
  const drawn = [];
  const service = Object.create(loadRenderService().prototype);
  const renderer = {
    renderRows: (start, end) => drawn.push(['rows', start, end]),
    handleSelectionChanged: (start, end, columns) => drawn.push(['selection', start, end, columns])
  };
  const own = {
    _isPaused: paused, _needsFullRefresh: false, _needsSelectionRefresh: false, _isNextRenderRedrawOnly: true, _rowCount: ROWS,
    _selectionState: {}, _renderer: { value: renderer }, _charSizeService: { hasValidSize: true },
    _pausedResizeTask: { flush() {} }, _coreService: { decPrivateModes: { synchronizedOutput: false } },
    _syncOutputHandler: { flush() {} }, _onRender: { fire() {} }, _onRenderedViewportChange: { fire() {} },
    _renderDebouncer: { refresh: (start, end) => service._renderRows(start, end) }
  };
  for (const [name, value] of Object.entries(own)) Object.defineProperty(service, name, { value, writable: true });
  return { service, drawn };
}

test('a hidden terminal draws nothing when its selection is refreshed', () => {
  const { service, drawn } = renderService(true);
  service.handleSelectionChanged(START, END, false);
  assert.deepEqual(drawn, []);
});

test('shown again, it draws its rows and the selection as it is by then, once', () => {
  const { service, drawn } = renderService(true);
  service.handleSelectionChanged(undefined, undefined, false);
  service.handleSelectionChanged(START, END, true);
  service._handleIntersectionChange({ isIntersecting: true });
  assert.deepEqual(drawn, [['rows', 0, ROWS - 1], ['selection', START, END, true]]);
});

test('a terminal on screen draws its selection right away', () => {
  const { service, drawn } = renderService(false);
  service.handleSelectionChanged(START, END, false);
  assert.deepEqual(drawn, [['selection', START, END, false]]);
});
