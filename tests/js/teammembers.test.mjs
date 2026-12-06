// Tests for a team's members in words (src/Termilly.Desktop/wwwroot/js/teammembers.js): counted by what they do, the
// largest group first, builders as many as build at once; where room is short, as many groups as fit, the rest counted.
// Run with: node --test tests/js/teammembers.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { membersInWords } = await import('../../src/Termilly.Desktop/wwwroot/js/teammembers.js');

const member = role => ({ role, agent: 'claude', model: '', starts: '' });
const team = (roles, buildersAtOnce = 1) => /** @type {any} */ ({ members: roles.map(member), buildersAtOnce });

test('a small team says every member, builders as many as build at once', () => {
  const words = membersInWords(team(['orchestrator', 'builder', 'reviewer'], 2));
  assert.equal(words.short, '4 members: 2 build, 1 plan, 1 review');
  assert.equal(words.all, words.short);
});

test('one member is "1 member"', () => {
  assert.equal(membersInWords(team(['builder'])).short, '1 member: 1 build');
});

const BIG = ['builder', 'reviewer', 'reviewer', 'reviewer', 'reviewer', 'ui', 'ui', 'ui', 'docs', 'docs', 'phones', 'phones'];

test('with room for it all, a big team names every group', () => {
  const words = membersInWords(team(BIG, 4));
  assert.equal(words.short, '15 members: 4 build, 4 review, 3 ui, 2 docs, 2 phones');
  assert.equal(words.all, words.short);
});

test('with less room, as many groups as fit, the rest counted as more', () => {
  assert.equal(membersInWords(team(BIG, 4), 44).short, '15 members: 4 build, 4 review, 3 ui, +4 more');
  assert.equal(membersInWords(team(BIG, 4), 43).short, '15 members: 4 build, 4 review, +7 more');
  assert.equal(membersInWords(team(BIG, 4), 44).all, '15 members: 4 build, 4 review, 3 ui, 2 docs, 2 phones');
});

test('the largest group is named however little room there is', () => {
  assert.equal(membersInWords(team(BIG, 4), 5).short, '15 members: 4 build, +11 more');
});

test('a role met again adds to its group; equal groups keep the team\'s order', () => {
  assert.equal(membersInWords(team(['reviewer', 'designer', 'reviewer'])).short, '3 members: 2 review, 1 design UI');
  assert.equal(membersInWords(team(['designer', 'reviewer'])).short, '2 members: 1 design UI, 1 review');
});

test('builders count once per builder in the list, at least one each', () => {
  assert.equal(membersInWords(team(['builder'], 0)).short, '1 member: 1 build');
});

test('a team with no members says so', () => {
  assert.equal(membersInWords(team([])).short, 'No members');
});
