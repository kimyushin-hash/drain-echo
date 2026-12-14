# Drain Echo

[한국어 안내](README.ko.md) · [MIT license](LICENSE)

Compare a reference recording with a later acoustic response to find **candidate distances to changed reflections** along an air-filled drain. This research prototype grew out of a 2026 Green AI competition project on residential drainage. It runs locally with Node.js and has no package dependencies.

## Try it in a minute

Use Node.js 22 or later. No microphone, board or account is required.

```sh
git clone https://github.com/kimyushin-hash/drain-echo.git
cd drain-echo
npm run demo
npm test
npm run benchmark
```

The demo uses a fixed seed. Try changing the distance in [the demo](tools/demo.cjs) or running the engine directly:

```js
const { simulate, analyze } = require('./web/signal-engine.js');
const input = simulate({ scenario: 'blockage', distance: 5.25, seed: 17 });
const result = analyze(input);
console.log(result.status, result.candidates.map(c => c.distance));
```

| Synthetic case | Expected interpretation |
| --- | --- |
| Unchanged | `no_change` within the analyzed path |
| Added echo at 5.25 m | `suspected`, candidate near 5.26 m |
| Two added echoes | Two candidates near 5.26 m and 8.05 m |
| Excessive noise and clipping | `inconclusive`, inspect warnings |

## Analyze a JSON recording

Generate a synthetic input and write a separate report. Choose new filenames on each run.

```sh
node -e "require('node:fs').writeFileSync('input.json', JSON.stringify(require('./web/signal-engine.js').simulate({seed:17})),{flag:'wx'})"
node tools/analyze.cjs input.json report.json
```

Supply a JSON object with `sampleRate` (Hz), `pathLength` (m), and normalized mono sample arrays `probe`, `baseline`, and `current`. Align both captures to the same trigger, geometry and gain. Optional `temperature` (°C) defaults to 20 and `triggerOffsetSamples` defaults to zero. The CLI reads JSON up to 8 MiB. WAV helpers are available separately in [web/wav-codec.js](web/wav-codec.js).

The engine subtracts the baseline, correlates the difference with the probe and converts round-trip delay to distance using temperature-adjusted sound speed. Check `quality`, coverage and warnings before interpreting peaks. A changed echo can come from a change in coupling or geometry. A quiet result does not establish pipe integrity.

## Reproducibility and limits

The [independent benchmark](tools/benchmark.cjs) generates a separate sweep without using the application simulator. It tests 96 single-reflection cases (nearest candidate within 0.1 m of the injected distance) and 24 unchanged controls. It writes `benchmark-results.json` locally. The nearest-candidate test alone does not penalize extra peaks.

These are **synthetic regression checks**. Field accuracy, branch selection, defect classification, leak location and environmental savings have not been established. No private recordings, device firmware or competition documents are distributed.

## Contributing

For a reproducible issue, include your Node version, a minimal synthetic fixture, expected result and actual warnings. Please omit private paths and recordings. Pull requests should include a failing regression case and pass the commands above. Useful next steps include extra-peak metrics and fixtures with timing drift.
