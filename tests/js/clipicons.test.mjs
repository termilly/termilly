// Tests for clipicons.js: which drawing each clip gets, and that the two sizes are drawn at their own size with their
// straight lines on half pixels, so none is blurred.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLIP_KIND } from '../../src/Termilly.Desktop/wwwroot/js/constants.js';
import { CLIP_DRAWING, CLIP_DRAWINGS, CLIP_ICON_SIZE, clipDrawing, clipIconHtml } from '../../src/Termilly.Desktop/wwwroot/js/clipicons.js';

const path = (text, folder) => ({ kind: CLIP_KIND.path, text, folder });

test('a path shows what it is: a folder, code, another file, or not on this PC', () => {
  assert.equal(clipDrawing(path('D:\\shop\\src', true)), CLIP_DRAWING.folder);
  assert.equal(clipDrawing(path('D:\\shop\\routes.ts', false)), CLIP_DRAWING.code);
  assert.equal(clipDrawing(path('/home/ada/build.sh', false)), CLIP_DRAWING.code);
  assert.equal(clipDrawing(path('D:\\shop\\README.md', false)), CLIP_DRAWING.file);
  assert.equal(clipDrawing(path('/var/www/current', null)), CLIP_DRAWING.missing);
});

test('a network path, which nobody looked up, goes by its name', () => {
  assert.equal(clipDrawing(path('\\\\nas\\shop\\routes.ts', null)), CLIP_DRAWING.code);
  assert.equal(clipDrawing(path('"\\\\nas\\shop\\README.md"', null)), CLIP_DRAWING.file);
  assert.equal(clipDrawing(path('\\\\nas.local\\shop\\src', null)), CLIP_DRAWING.folder);
});

test('quotes and spaces around a path don\'t hide its extension', () => {
  assert.equal(clipDrawing(path(' "D:\\my shop\\routes.ts"\n', false)), CLIP_DRAWING.code);
});

test('every kind of clip has its drawing, and one not known yet shows as text', () => {
  for (const kind of CLIP_KIND.all.filter(k => k !== CLIP_KIND.path)) assert.equal(clipDrawing({ kind, text: '', folder: null }), kind);
  assert.equal(clipDrawing({ kind: 'later', text: '', folder: null }), CLIP_DRAWING.text);
});

test('both sizes have every drawing, shown at the size it is drawn', () => {
  for (const size of Object.values(CLIP_ICON_SIZE)) {
    assert.deepEqual(Object.keys(CLIP_DRAWINGS[size]).sort(), Object.values(CLIP_DRAWING).sort());
    const html = clipIconHtml({ kind: CLIP_KIND.command, text: 'ls', folder: null }, size);
    assert.ok(html.includes(`width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"`), html);
    assert.ok(html.includes('data-icon="command"'), html);
  }
});

test('straight lines that stand alone lie on half pixels', () => {
  for (const [size, set] of Object.entries(CLIP_DRAWINGS)) {
    for (const [name, parts] of Object.entries(set)) {
      for (const [, y] of `${parts.line ?? ''}${parts.soft ?? ''}`.matchAll(/M[\d.]+ ([\d.]+)h/g)) {
        assert.equal(Number(y) % 1, 0.5, `${name} at ${size}px: a line at ${y}`);
      }
    }
  }
});
