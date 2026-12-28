// @ts-check
// Tests for a commit's files in one scroll (js/gitcommitdiffs.js): which file is the one shown at a place, and how
// tall one not loaded yet is taken to be. Run with: node --test tests/js/gitcommitdiffs.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { fileInView, guessHeight, fileToHold, grownAbove } = await import('../../src/Termilly.Desktop/wwwroot/js/gitcommitdiffs.js');

/** Three files, 400, 300 and 100 tall, in a view 500 tall, scrolled by `y`. @param {number} y */
const at = y => fileInView([[0, 400], [400, 700], [700, 800]].map(([top, bottom]) => ({ top: top - y, bottom: bottom - y })), 500);

test('the file shown is the one at the top, and it changes as the next one reaches it', () => {
  assert.equal(at(0), 0);
  assert.equal(at(250), 0);
  assert.equal(at(298), 0);
});

test('at the end it is the last file, which can\'t reach the top', () => {
  assert.equal(at(300), 2);
});

test('the next file counts once its head is at the top', () => {
  const long = (/** @type {number} */ y) => fileInView([{ top: -y, bottom: 400 - y }, { top: 400 - y, bottom: 2000 - y }], 500);
  assert.equal(long(399), 1, 'less than a pixel or so away is there');
  assert.equal(long(390), 0);
  assert.equal(long(900), 1);
});

test('files that all fit are not taken for the last one', () => {
  assert.equal(fileInView([{ top: 0, bottom: 100 }, { top: 100, bottom: 200 }], 500), 0);
  assert.equal(fileInView([{ top: 80, bottom: 100 }], 500), 0, 'in a column, with the commit over them');
  assert.equal(fileInView([], 500), -1);
});

test('a file not loaded yet is as tall as its changes suggest, within reason', () => {
  assert.ok(guessHeight({ added: 100, removed: 20 }) > guessHeight({ added: 3, removed: 0 }));
  assert.equal(guessHeight({ added: 1e6, removed: 0 }), guessHeight({ added: 2e6, removed: 0 }));
  assert.ok(guessHeight({ added: null, removed: null }) > 0, 'a picture');
});

test('as a file loads, what is read stays: the file read on from its top going down, the next one going up', () => {
  const half = [{ top: -100, bottom: 200 }, { top: 200, bottom: 900 }];
  assert.equal(fileToHold(half, 500, 0, true), 0);
  assert.equal(fileToHold(half, 500, 0, false), 1);
  assert.equal(fileToHold([{ top: -300, bottom: -50 }, { top: -50, bottom: 900 }], 500, 0, true), 1, 'one over the view');
  assert.equal(fileToHold(half, 500, 1, true), 1);
});

test('files over the view that change size later (a picture, a narrower window) are made up for; ones in it are not', () => {
  assert.equal(grownAbove(-500, [{ was: 100, is: 340 }, { was: 200, is: 200 }, { was: 300, is: 900 }]), 240);
  assert.equal(grownAbove(0, [{ was: 100, is: 340 }]), 0);
});
