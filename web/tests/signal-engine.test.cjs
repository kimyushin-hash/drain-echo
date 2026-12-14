'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Signal = require('../signal-engine.js');

// Independent analytic fixture: this deliberately does not call simulate() or generateProbe().
function independentRecording({ distances = [5.25], amplitudes = [0.24], fs = 8000,
  length = 14, temperature = 20, offset = 0, noise = 0 } = {}) {
  const c = 331.3 + 0.606 * temperature;
  const count = Math.round(fs * 0.024), low = 180, high = Math.min(1150, fs * 0.4);
  const probe = Array.from({ length: count }, (_, i) => {
    const duration = (count - 1) / fs, t = i / fs;
    return 0.55 * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / (count - 1))) *
      Math.sin(2 * Math.PI * (low * t + (high - low) * t * t / (2 * duration)));
  });
  const n = offset + Math.ceil(2 * length * fs / c) + count + 16;
  const baseline = Array(n).fill(0), current = Array(n).fill(0);
  function add(target, distance, amplitude) {
    const shift = offset + Math.round(2 * distance * fs / c);
    for (let i = 0; i < count; i++) target[shift + i] += amplitude * probe[i];
  }
  add(baseline, 0, 0.8);
  add(baseline, length * 0.7, -0.1);
  for (let i = 0; i < n; i++) current[i] = baseline[i];
  distances.forEach((distance, i) => add(current, distance, amplitudes[i] === undefined ? 0.24 : amplitudes[i]));
  let state = 321;
  function random() { state = (Math.imul(state, 1103515245) + 12345) >>> 0; return (state + 0.5) / 4294967296; }
  for (let i = 0; i < n && noise; i++) {
    const radius = Math.sqrt(-2 * Math.log(random())) * noise;
    const angle = 2 * Math.PI * random();
    baseline[i] = Math.max(-1, Math.min(1, baseline[i] + radius * Math.cos(angle)));
    current[i] = Math.max(-1, Math.min(1, current[i] + radius * Math.sin(angle)));
  }
  return { sampleRate: fs, probe, baseline, current, temperature, pathLength: length, triggerOffsetSamples: offset };
}

for (const distance of [1.2, 3.37, 6, 9.1, 13.99, 14]) {
  test(`independent chirp finds a changed reflection at ${distance} m`, () => {
    const result = Signal.analyze(independentRecording({ distances: [distance] }));
    assert.equal(result.status, 'suspected');
    assert.equal(result.candidates.length, 1);
    assert.ok(Math.abs(result.candidates[0].distance - distance) < 0.045, JSON.stringify(result.candidates));
    assert.ok(Math.abs(result.candidates[0].amplitude - 0.24) < 0.015);
  });
}

for (const fs of [2000, 4000, 8000, 16000]) {
  test(`distance conversion works at ${fs} Hz`, () => {
    const distance = 7.3, result = Signal.analyze(independentRecording({ distances: [distance], fs }));
    assert.equal(result.status, 'suspected');
    assert.ok(Math.abs(result.candidates[0].distance - distance) <= 331.3 / (2 * fs) + 0.01);
    assert.ok(Number.isFinite(result.resolutionEstimate));
  });
}

test('clock trigger offset is removed exactly once', () => {
  const result = Signal.analyze(independentRecording({ distances: [4.2], offset: 137 }));
  assert.equal(result.status, 'suspected');
  assert.ok(Math.abs(result.candidates[0].distance - 4.2) < 0.03);
  assert.ok(Math.abs(result.candidates[0].delayMs - 2 * 4.2 / result.soundSpeed * 1000) < 0.2);
});

test('known temperature changes sound speed without using metadata truth', () => {
  const dataset = independentRecording({ distances: [8.4], temperature: 45 });
  dataset.metadata = { synthetic: true, truthDistances: [1.23] };
  const result = Signal.analyze(dataset);
  assert.ok(Math.abs(result.candidates[0].distance - 8.4) < 0.03);
  assert.equal(result.soundSpeed, 331.3 + 0.606 * 45);
});

test('separated positive and negative reflections are both detected', () => {
  const result = Signal.analyze(independentRecording({ distances: [3.1, 9.4], amplitudes: [0.3, -0.2] }));
  assert.equal(result.status, 'suspected');
  assert.equal(result.candidates.length, 2);
  assert.ok(Math.abs(result.candidates[0].distance - 3.1) < 0.03);
  assert.ok(Math.abs(result.candidates[1].distance - 9.4) < 0.03);
  assert.equal(result.candidates[0].sign, 1);
  assert.equal(result.candidates[1].sign, -1);
});

test('profile amplitudes preserve calibration instead of normalizing to their own maximum', () => {
  const weak = Signal.analyze(independentRecording({ amplitudes: [0.1] }));
  const strong = Signal.analyze(independentRecording({ amplitudes: [0.4] }));
  const a = weak.candidates[0].amplitude, b = strong.candidates[0].amplitude;
  assert.ok(Math.abs(b / a - 4) < 0.001);
  assert.ok(b < 0.41);
});

test('an unchanged independent reference has no changed echo', () => {
  const result = Signal.analyze(independentRecording({ distances: [], noise: 0.008 }));
  assert.equal(result.status, 'no_change');
  assert.equal(result.candidates.length, 0);
  assert.ok(result.threshold >= 0.03);
});

test('high noise with no defect is inconclusive, never healthy', () => {
  const result = Signal.analyze(independentRecording({ distances: [], noise: 0.24 }));
  assert.equal(result.status, 'inconclusive');
  assert.equal(result.quality.usable, false);
  assert.ok(result.warnings.includes('NOISE_TOO_HIGH'));
  assert.equal(result.candidates.length, 0);
});

test('all-zero recordings do not masquerade as no change', () => {
  const dataset = independentRecording();
  dataset.baseline.fill(0); dataset.current.fill(0);
  const result = Signal.analyze(dataset);
  assert.equal(result.status, 'inconclusive');
  assert.ok(result.warnings.includes('MISSING_RECORDING_SIGNAL'));
});

test('ADC clipping invalidates candidate interpretation', () => {
  const dataset = independentRecording();
  dataset.current.fill(1, 100, 130);
  const result = Signal.analyze(dataset);
  assert.equal(result.status, 'inconclusive');
  assert.ok(result.warnings.includes('CLIPPING_DETECTED'));
});

test('a capture too short to cover the path cannot report no change', () => {
  const dataset = independentRecording({ distances: [] });
  dataset.baseline.length -= 100; dataset.current.length -= 100;
  const result = Signal.analyze(dataset);
  assert.equal(result.status, 'inconclusive');
  assert.equal(result.quality.completeCoverage, false);
  assert.ok(result.warnings.includes('INCOMPLETE_PATH_COVERAGE'));
});

test('simulation is deterministic and all scenario statuses are meaningful', () => {
  const a = Signal.simulate({ seed: 12 }), b = Signal.simulate({ seed: 12 });
  assert.deepEqual(a, b);
  assert.equal(Signal.analyze(a).status, 'suspected');
  assert.equal(Signal.analyze(Signal.simulate({ scenario: 'normal' })).status, 'no_change');
  assert.equal(Signal.analyze(Signal.simulate({ scenario: 'noisy' })).status, 'inconclusive');
  assert.equal(Signal.analyze(Signal.simulate({ scenario: 'two' })).candidates.length, 2);
  assert.equal(a.metadata.diameterMm, 150);
  assert.ok(a.metadata.f1 <= 0.85 * a.metadata.modeCutoffHz + 1e-10);
});

test('finite, amplitude, array length and configuration checks reject invalid input', () => {
  for (const change of [
    d => { d.current[10] = NaN; },
    d => { d.current[10] = Infinity; },
    d => { d.current[10] = 1.1; },
    d => { d.current.pop(); },
    d => { d.probe.fill(0); },
    d => { d.sampleRate = 1000; },
    d => { d.temperature = 120; },
    d => { d.triggerOffsetSamples = 0.5; },
    d => { d.current = Array(65537).fill(0); },
    d => { d.pathLength = -1; }
  ]) {
    const dataset = independentRecording(); change(dataset);
    assert.throws(() => Signal.analyze(dataset), RangeError);
  }
  assert.throws(() => Signal.generateProbe({ f0: 1000, f1: 500 }), RangeError);
  assert.throws(() => Signal.simulate({ distance: 15, length: 14 }), RangeError);
  assert.throws(() => Signal.analyze(independentRecording(), { maxCandidates: 1.5 }), RangeError);
});

test('bounded processing rejects excessive correlation workload', () => {
  const dataset = {
    sampleRate: 96000, probe: Array(4000).fill(0.1), baseline: Array(16000).fill(0.1),
    current: Array(16000).fill(0.1), pathLength: 20, temperature: 20
  };
  assert.throws(() => Signal.analyze(dataset), /computation limit/);
});
