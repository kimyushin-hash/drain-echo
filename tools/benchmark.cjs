'use strict';
// Independent analytic single-path fixtures. No application simulator or truth metadata.
const fs = require('node:fs'),
  path = require('node:path');
const Signal = require('../web/signal-engine.js');
function recording(sampleRate, temperature, distance, offset, seed) {
  const c = 331.3 + 0.606 * temperature,
    nProbe = Math.round(sampleRate * 0.024),
    duration = (nProbe - 1) / sampleRate;
  const probe = Array.from({ length: nProbe }, (_, i) => {
    const t = i / sampleRate;
    return (
      0.45 *
      (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (nProbe - 1))) *
      Math.sin(2 * Math.PI * (180 * t + ((1150 - 180) * t * t) / (2 * duration)))
    );
  });
  const count = offset + Math.ceil((2 * 14 * sampleRate) / c) + nProbe + 32;
  const baseline = Array(count).fill(0),
    current = Array(count).fill(0);
  function add(target, d, amplitude) {
    const delay = offset + Math.round((2 * d * sampleRate) / c);
    for (let i = 0; i < nProbe; i++) target[delay + i] += amplitude * probe[i];
  }
  add(baseline, 0, 0.5);
  add(baseline, 10, -0.12);
  current.splice(0, current.length, ...baseline);
  if (distance !== null) add(current, distance, 0.22);
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return (state + 0.5) / 4294967296;
  };
  const gaussian = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
  for (let i = 0; i < count; i++) {
    baseline[i] += 0.001 * gaussian();
    current[i] += 0.001 * gaussian();
  }
  return {
    sampleRate,
    temperature,
    probe,
    baseline,
    current,
    pathLength: 14,
    triggerOffsetSamples: offset,
  };
}
const score = require('./score.cjs');
const cases = [];
let seed = 0;
for (const rate of [8000, 16000])
  for (const temperature of [-10, 20, 45])
    for (const target of [
      1, 1.7, 2.4, 3.37, 4.2, 5.25, 6, 6.8, 7.3, 8.4, 9.1, 10, 11.2, 12, 13.2, 13.99,
    ]) {
      const offset = (seed % 4) * 17,
        data = recording(rate, temperature, target, offset, ++seed),
        result = Signal.analyze(data);
      cases.push({ sampleRate: rate, temperature, target, offset, seed, ...score(result, target) });
    }
for (let i = 0; i < 24; i++) {
  const result = Signal.analyze(recording(8000, 20, null, 0, 1000 + i));
  cases.push({
    type: 'unchanged_with_independent_noise',
    target: null,
    seed: 1000 + i,
    ...score(result, null),
  });
}
const errors = cases
  .filter((c) => c.errorM !== undefined && c.errorM !== null)
  .map((c) => c.errorM);
const summary = {
  kind: 'independent_synthetic_single_air_path',
  realMeasurements: false,
  cases: cases.length,
  passed: cases.filter((c) => c.pass).length,
  matches: cases.filter((c) => c.matched).length,
  misses: cases.filter((c) => c.target !== null && !c.matched).length,
  extraCandidates: cases.reduce((n, c) => n + c.extra, 0),
  unchangedWithCandidates: cases.filter((c) => c.target === null && c.extra > 0).length,
  inconclusive: cases.filter((c) => c.status === 'inconclusive').length,
  maxErrorM: errors.length ? Math.max(...errors) : null,
  meanErrorM: errors.length ? errors.reduce((a, b) => a + b, 0) / errors.length : null,
  limitation: 'Synthetic single-path regression only. No field measurements.',
};
const output = path.resolve(__dirname, '../benchmark-results.json');
fs.writeFileSync(output, JSON.stringify({ ...summary, details: cases }, null, 2));
console.log(JSON.stringify(summary, null, 2));
if (summary.passed !== summary.cases) process.exitCode = 1;
