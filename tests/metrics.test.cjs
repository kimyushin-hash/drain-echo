'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const score = require('../tools/score.cjs');
const result = (...distances) => ({
  status: 'suspected',
  candidates: distances.map((distance) => ({ distance })),
});

test('finding the injected echo cannot hide an extra candidate', () => {
  const x = score(result(2.5, 5.25), 5.25);
  assert.equal(x.matched, true);
  assert.equal(x.extra, 1);
  assert.equal(x.pass, false);
});
test('an off-target peak counts as both a miss and an extra', () => {
  const x = score(result(3), 4);
  assert.equal(x.matched, false);
  assert.equal(x.extra, 1);
  assert.equal(x.pass, false);
});
test('abstention does not count as a correct unchanged recording', () => {
  for (const target of [null, 3]) {
    assert.equal(score({ status: 'inconclusive', candidates: [] }, target).pass, false);
  }
  assert.equal(score(result(3), null).pass, false);
  assert.equal(score({ status: 'no_change', candidates: [] }, null).pass, true);
});
