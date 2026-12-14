(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PipeSignal = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Educational air-path reflectometry. Amplitudes are normalized ADC samples.
  // No branch identification, obstruction sizing or probability of failure is inferred.
  const MAX_SAMPLES = 65536;
  const MAX_WORK = 30000000;
  const MAD_SCALE = 1.482602218505602;

  function finite(value, name, min, max) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
      throw new RangeError(name + ' must be a finite number between ' + min + ' and ' + max + '.');
    }
    return value;
  }
  function sampleRate(value) {
    finite(value, 'sampleRate', 2000, 96000);
    if (!Number.isInteger(value)) throw new RangeError('sampleRate must be an integer.');
    return value;
  }
  function speed(temperature) {
    return 331.3 + 0.606 * finite(temperature, 'temperature', -20, 60);
  }
  function median(values) {
    const ordered = Array.from(values).sort(function (a, b) { return a - b; });
    const mid = ordered.length >> 1;
    return ordered.length % 2 ? ordered[mid] : (ordered[mid - 1] + ordered[mid]) / 2;
  }
  function robustSigma(values) {
    if (!values.length) return 0;
    const center = median(values);
    return MAD_SCALE * median(Array.from(values, function (v) { return Math.abs(v - center); }));
  }
  function energy(values) {
    let result = 0;
    for (let i = 0; i < values.length; i++) result += values[i] * values[i];
    return result;
  }
  function samples(values, name, minLength) {
    if ((!Array.isArray(values) && !ArrayBuffer.isView(values)) || !Number.isInteger(values.length) ||
        values.length < minLength || values.length > MAX_SAMPLES) {
      throw new RangeError(name + ' must contain ' + minLength + ' to ' + MAX_SAMPLES + ' samples.');
    }
    for (let i = 0; i < values.length; i++) {
      finite(values[i], name + '[' + i + ']', -1, 1);
    }
    return values;
  }
  function fft(real, imag, inverse) {
    const n = real.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        const re = real[i]; real[i] = real[j]; real[j] = re;
        const im = imag[i]; imag[i] = imag[j]; imag[j] = im;
      }
    }
    for (let len = 2; len <= n; len *= 2) {
      const angle = (inverse ? 2 : -2) * Math.PI / len;
      const wr0 = Math.cos(angle), wi0 = Math.sin(angle);
      for (let i = 0; i < n; i += len) {
        let wr = 1, wi = 0;
        for (let j = 0; j < len / 2; j++) {
          const a = i + j, b = a + len / 2;
          const vr = real[b] * wr - imag[b] * wi;
          const vi = real[b] * wi + imag[b] * wr;
          const ur = real[a], ui = imag[a];
          real[a] = ur + vr; imag[a] = ui + vi;
          real[b] = ur - vr; imag[b] = ui - vi;
          const nextWr = wr * wr0 - wi * wi0;
          wi = wr * wi0 + wi * wr0; wr = nextWr;
        }
      }
    }
    if (inverse) for (let i = 0; i < n; i++) { real[i] /= n; imag[i] /= n; }
  }
  function probeDetails(probe, fs) {
    let n = 1;
    while (n < probe.length * 2) n *= 2;
    const real = new Float64Array(n), imag = new Float64Array(n);
    real.set(probe);
    fft(real, imag, false);
    const spectrum = new Float64Array(n / 2 + 1);
    let total = 0;
    for (let i = 1; i < spectrum.length; i++) {
      spectrum[i] = real[i] * real[i] + imag[i] * imag[i];
      total += spectrum[i];
    }
    let low = 0, high = 0, cumulative = 0;
    for (let i = 1; i < spectrum.length; i++) {
      cumulative += spectrum[i];
      if (!low && cumulative >= 0.025 * total) low = i;
      if (!high && cumulative >= 0.975 * total) high = i;
    }
    // Hilbert transform of the probe supplies the quadrature matched filter.
    real[0] = 0; imag[0] = 0;
    real[n / 2] = 0; imag[n / 2] = 0;
    for (let i = 1; i < n; i++) {
      if (i === n / 2) continue;
      const sign = i < n / 2 ? 1 : -1;
      const re = real[i];
      real[i] = sign * imag[i]; imag[i] = -sign * re;
    }
    fft(real, imag, true);
    return { quadrature: real.slice(0, probe.length), bandwidth: Math.max(fs / n, (high - low) * fs / n) };
  }

  function generateProbe(options) {
    const opts = options || {};
    const fs = sampleRate(opts.sampleRate === undefined ? 8000 : opts.sampleRate);
    const duration = finite(opts.duration === undefined ? 0.03 : opts.duration, 'duration', 0.004, 0.25);
    const f0 = finite(opts.f0 === undefined ? 200 : opts.f0, 'f0', 1, fs * 0.48);
    const f1 = finite(opts.f1 === undefined ? Math.min(1400, fs * 0.45) : opts.f1, 'f1', 1, fs * 0.48);
    if (f1 <= f0) throw new RangeError('f1 must be greater than f0.');
    const n = Math.round(duration * fs);
    if (n < 8 || n > 8192) throw new RangeError('Probe must contain 8 to 8192 samples.');
    const chirpDuration = (n - 1) / fs;
    return Array.from({ length: n }, function (_, i) {
      const t = i / fs;
      const window = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1));
      return 0.65 * window * Math.sin(2 * Math.PI * (f0 * t + 0.5 * (f1 - f0) * t * t / chirpDuration));
    });
  }

  function simulate(options) {
    const opts = options || {};
    const fs = sampleRate(opts.sampleRate === undefined ? 8000 : opts.sampleRate);
    const temperature = opts.temperature === undefined ? 20 : opts.temperature;
    const c = speed(temperature);
    const length = finite(opts.length === undefined ? 14 : opts.length, 'length', 1, 1000);
    const distance = finite(opts.distance === undefined ? Math.min(6, length) : opts.distance, 'distance', 0, length);
    const reflection = finite(opts.reflection === undefined ? 0.3 : opts.reflection, 'reflection', -0.9, 0.9);
    const diameterMm = finite(opts.diameterMm === undefined ? 150 : opts.diameterMm, 'diameterMm', 25, 400);
    let noise = finite(opts.noise === undefined ? 0.01 : opts.noise, 'noise', 0, 0.5);
    const scenario = opts.scenario || 'blockage';
    if (!['blockage', 'normal', 'noisy', 'two'].includes(scenario)) throw new RangeError('Unknown scenario.');
    const seed = finite(opts.seed === undefined ? 1 : opts.seed, 'seed', 0, 4294967295);
    if (!Number.isInteger(seed)) throw new RangeError('seed must be an integer.');
    const modeCutoffHz = 0.5861 * c / (diameterMm / 1000);
    const f0 = 200;
    const f1 = Math.min(1200, modeCutoffHz * 0.85, fs * 0.45);
    const probe = generateProbe({ sampleRate: fs, f0: f0, f1: f1 });
    const n = Math.ceil(2 * length * fs / c) + probe.length + 32;
    if (n > MAX_SAMPLES || 2 * (n - probe.length + 1) * probe.length > MAX_WORK) {
      throw new RangeError('Simulation exceeds the sample or computation limit; lower sampleRate or path length.');
    }
    const baseline = new Array(n).fill(0), current = new Array(n).fill(0);
    function addEcho(target, location, amplitude) {
      const lag = Math.round(2 * location * fs / c);
      for (let i = 0; i < probe.length; i++) target[lag + i] += amplitude * probe[i];
    }
    // Fixed geometry appears in BOTH recordings and cancels when unchanged.
    addEcho(baseline, 0, 0.8);
    addEcho(baseline, length * 0.32, 0.09);
    addEcho(baseline, length, -0.14);
    for (let i = 0; i < n; i++) current[i] = baseline[i];
    const truthDistances = [];
    if (scenario !== 'normal') {
      addEcho(current, distance, reflection);
      truthDistances.push(distance);
      if (scenario === 'two') {
        const second = distance + 2.8 <= length ? distance + 2.8 : Math.max(0.6, distance - 2.8);
        if (Math.abs(second - distance) >= 0.5) {
          addEcho(current, second, -reflection * 0.75);
          truthDistances.push(second);
        }
      }
    }
    if (scenario === 'noisy') noise = Math.max(noise, 0.22);
    let state = seed >>> 0;
    function uniform() {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return (state + 0.5) / 4294967296;
    }
    function gaussian() { return Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform()); }
    for (let i = 0; i < n; i++) {
      baseline[i] = Math.max(-1, Math.min(1, baseline[i] + noise * gaussian()));
      current[i] = Math.max(-1, Math.min(1, current[i] + noise * gaussian()));
    }
    return {
      sampleRate: fs, probe: probe, baseline: baseline, current: current,
      temperature: temperature, pathLength: length, triggerOffsetSamples: 0,
      metadata: {
        synthetic: true, truthDistances: truthDistances, scenario: scenario,
        f0: f0, f1: f1, probeBandwidth: f1 - f0, probeDuration: probe.length / fs,
        diameterMm: diameterMm, modeCutoffHz: modeCutoffHz, noiseStd: noise,
        amplitudeUnits: 'normalized ADC full scale', model: 'linear single air path; fixed geometry; no propagation loss'
      }
    };
  }

  function analyze(dataset, options) {
    if (!dataset || typeof dataset !== 'object') throw new TypeError('A waveform dataset is required.');
    const opts = options || {};
    const fs = sampleRate(dataset.sampleRate);
    const probe = samples(dataset.probe, 'probe', 8);
    if (probe.length > 8192) throw new RangeError('Probe may contain at most 8192 samples.');
    const baseline = samples(dataset.baseline, 'baseline', probe.length);
    const current = samples(dataset.current, 'current', probe.length);
    if (baseline.length !== current.length) throw new RangeError('Baseline and current must have identical length and sampling clock.');
    const temperature = opts.temperature === undefined ? (dataset.temperature === undefined ? 20 : dataset.temperature) : opts.temperature;
    const c = speed(temperature);
    const pathLength = finite(opts.pathLength === undefined ? dataset.pathLength : opts.pathLength, 'pathLength', 0.1, 1000);
    const triggerOffset = finite(dataset.triggerOffsetSamples === undefined ? 0 : dataset.triggerOffsetSamples, 'triggerOffsetSamples', 0, current.length - probe.length);
    if (!Number.isInteger(triggerOffset)) throw new RangeError('triggerOffsetSamples must be an integer.');
    const minDistance = finite(opts.minDistance === undefined ? 0.6 : opts.minDistance, 'minDistance', 0, pathLength);
    const maxCandidates = finite(opts.maxCandidates === undefined ? 3 : opts.maxCandidates, 'maxCandidates', 1, 10);
    if (!Number.isInteger(maxCandidates)) throw new RangeError('maxCandidates must be an integer.');
    const thresholdSigma = finite(opts.thresholdSigma === undefined ? 8 : opts.thresholdSigma, 'thresholdSigma', 4, 30);
    const minAmplitude = finite(opts.minAmplitude === undefined ? 0.03 : opts.minAmplitude, 'minAmplitude', 0.001, 1);
    const probeEnergy = energy(probe);
    if (probeEnergy < 1e-10) throw new RangeError('Probe must have nonzero signal energy.');
    const availableLag = current.length - probe.length;
    const wantedLag = triggerOffset + Math.ceil(2 * pathLength * fs / c);
    // Two additional samples support interpolation of an echo at the path end.
    const lastLag = Math.min(availableLag, wantedLag + 2);
    const work = 2 * (lastLag - triggerOffset + 1) * probe.length;
    if (work > MAX_WORK) throw new RangeError('Dataset exceeds the 30 million multiply-add computation limit.');
    const details = probeDetails(probe, fs);
    const declaredBandwidth = dataset.metadata && dataset.metadata.probeBandwidth;
    const bandwidth = typeof declaredBandwidth === 'number' && Number.isFinite(declaredBandwidth) && declaredBandwidth > 0 && declaredBandwidth <= fs / 2
      ? declaredBandwidth : details.bandwidth;
    const resolutionEstimate = c / (2 * bandwidth);
    const difference = new Float64Array(current.length);
    let clippedCount = 0;
    for (let i = 0; i < current.length; i++) {
      difference[i] = current[i] - baseline[i];
      if (Math.abs(current[i]) >= 0.999) clippedCount++;
      if (Math.abs(baseline[i]) >= 0.999) clippedCount++;
    }
    const profile = [], signedProfile = [], quadratureProfile = [], distances = [];
    for (let lag = triggerOffset; lag <= lastLag; lag++) {
      let real = 0, quad = 0;
      for (let i = 0; i < probe.length; i++) {
        real += difference[lag + i] * probe[i];
        quad += difference[lag + i] * details.quadrature[i];
      }
      real /= probeEnergy; quad /= probeEnergy;
      signedProfile.push(real); quadratureProfile.push(quad);
      profile.push(Math.hypot(real, quad));
      distances.push((lag - triggerOffset) * c / (2 * fs));
    }
    const searchStart = Math.ceil(2 * minDistance * fs / c);
    const searchEnd = Math.min(profile.length - 1, Math.ceil(2 * pathLength * fs / c));
    if (searchEnd < searchStart) throw new RangeError('Capture is too short for the requested minimum distance.');
    const noiseSigma = Math.max(robustSigma(signedProfile.slice(searchStart, searchEnd + 1)), robustSigma(quadratureProfile.slice(searchStart, searchEnd + 1)));
    const threshold = Math.max(minAmplitude, noiseSigma * thresholdSigma);
    const sampleNoiseSigma = robustSigma(difference);
    const probeRms = Math.sqrt(probeEnergy / probe.length);
    const noiseToProbeRatio = sampleNoiseSigma / probeRms;
    const clippedFraction = clippedCount / (2 * current.length);
    const zeroRecording = energy(baseline) < 1e-10 || energy(current) < 1e-10;
    const completeCoverage = availableLag >= wantedLag;
    const warnings = [];
    const poorNoise = noiseToProbeRatio > 0.45;
    const severeClipping = clippedFraction > 0.001;
    if (poorNoise) warnings.push('NOISE_TOO_HIGH');
    if (clippedCount) warnings.push('CLIPPING_DETECTED');
    if (zeroRecording) warnings.push('MISSING_RECORDING_SIGNAL');
    if (!completeCoverage) warnings.push('INCOMPLETE_PATH_COVERAGE');
    if (bandwidth < 100) warnings.push('NARROWBAND_PROBE');
    const usable = !poorNoise && !severeClipping && !zeroRecording && bandwidth >= 100;
    const peaks = [];
    for (let i = Math.max(1, searchStart); i <= searchEnd; i++) {
      const right = i + 1 < profile.length ? profile[i + 1] : -Infinity;
      if (profile[i] >= threshold && profile[i] >= profile[i - 1] && profile[i] > right) peaks.push(i);
    }
    peaks.sort(function (a, b) { return profile[b] - profile[a]; });
    const separation = Math.max(2 * resolutionEstimate, c / fs);
    const selected = [];
    for (const index of peaks) {
      if (selected.some(function (other) { return Math.abs(distances[other] - distances[index]) < separation; })) continue;
      selected.push(index);
      if (selected.length >= maxCandidates) break;
    }
    const candidates = usable ? selected.map(function (index) {
      let offset = 0;
      if (index > 0 && index < profile.length - 1) {
        const denominator = profile[index - 1] - 2 * profile[index] + profile[index + 1];
        if (Math.abs(denominator) > 1e-15) offset = Math.max(-0.5, Math.min(0.5, 0.5 * (profile[index - 1] - profile[index + 1]) / denominator));
      }
      const lagSamples = index + offset;
      return {
        distance: Math.max(0, Math.min(pathLength, lagSamples * c / (2 * fs))),
        delayMs: lagSamples * 1000 / fs,
        amplitude: profile[index], sign: signedProfile[index] >= 0 ? 1 : -1,
        signedAmplitude: signedProfile[index], prominence: profile[index] - threshold,
        lagSamples: lagSamples, signalToNoise: noiseSigma > 1e-12 ? profile[index] / noiseSigma : null
      };
    }).sort(function (a, b) { return a.distance - b.distance; }) : [];
    const peakAmplitude = profile.slice(searchStart, searchEnd + 1).reduce(function (a, b) { return Math.max(a, b); }, 0);
    const status = !usable ? 'inconclusive' : candidates.length ? 'suspected' : completeCoverage ? 'no_change' : 'inconclusive';
    return {
      status: status, candidates: candidates, distances: distances, profile: profile,
      signedProfile: signedProfile, threshold: threshold, soundSpeed: c,
      resolutionEstimate: resolutionEstimate, bandwidth: bandwidth, minDistance: minDistance,
      sampleRate: fs, pathLength: pathLength, temperature: temperature,
      analyzedDistanceMax: Math.min(pathLength, (availableLag - triggerOffset) * c / (2 * fs)),
      captureLength: current.length, warnings: warnings,
      quality: {
        usable: usable, completeCoverage: completeCoverage, noiseSigma: noiseSigma,
        sampleNoiseSigma: sampleNoiseSigma, noiseRms: sampleNoiseSigma,
        noiseToProbeRatio: noiseToProbeRatio, clippedFraction: clippedFraction,
        probeEnergy: probeEnergy, peakAmplitude: peakAmplitude,
        snr: noiseSigma > 1e-12 ? peakAmplitude / noiseSigma : null,
        reason: usable ? (completeCoverage ? 'usable' : 'partial_coverage') : warnings.join(',')
      }
    };
  }
  return Object.freeze({ generateProbe: generateProbe, simulate: simulate, analyze: analyze, soundSpeed: speed,
    limits: Object.freeze({ maxSamples: MAX_SAMPLES, maxWork: MAX_WORK, minSampleRate: 2000, maxSampleRate: 96000 }) });
});
