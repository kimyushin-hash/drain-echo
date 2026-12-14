# Drain Echo

**[Open the interactive lab](https://kimyushin-hash.github.io/drain-echo/)** · [한국어 안내](README.ko.md) · [MIT license](LICENSE)

Compare a reference recording with a later acoustic response to find **candidate distances to changed reflections** along an air-filled drain. The analysis engine runs locally with Node.js and has no package dependencies.

**Award-winning project · 2026 Green AI**

Our team received an award at the [KIAEBS Green AI competition](https://www.kiaebs.org/html/btchallenge.vm) for a system that uses acoustic reflections to locate potential anomalies in residential drains. Drain Echo publishes the signal analysis code and tests from that project. We added the interactive lab after the competition.

[![Checks](https://github.com/kimyushin-hash/drain-echo/actions/workflows/checks.yml/badge.svg)](https://github.com/kimyushin-hash/drain-echo/actions/workflows/checks.yml)

## One experiment, two outcomes

1. Open [two echoes at 5.25 m and 8.05 m](https://kimyushin-hash.github.io/drain-echo/#scenario=two&distance=5.25&length=14). Compare the extra reflections with the original trace.
2. Switch to **High noise**. The engine withholds the estimate when the recording becomes unreliable.
3. Click the distance plot or move the slider to change the injected echo. **Copy link** shares the simulation parameters. **Input JSON** saves the sample arrays for CLI use. **Save report** exports the estimates and quality flags.

[![Drain Echo showing a synthetic reflection at 5.26 m](docs/lab.png)](https://kimyushin-hash.github.io/drain-echo/)

The lab also works offline by opening `index.html`. **Open JSON** loads a recording into memory in the current tab. Sharing is disabled for imported records. Use **Reset** to return to simulation.

## Try it in Node.js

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

The [independent benchmark](tools/benchmark.cjs) generates a separate sweep without using the application simulator. It tests 96 single-reflection cases (nearest candidate within 0.1 m of the injected distance) and 24 unchanged controls. It writes `benchmark-results.json` locally. An extra peak fails the case even when the nearest peak is correct. An inconclusive result also fails these clean fixtures. Noisy inputs are tested separately for correct abstention.

Run the [browser checks](tests/browser.cjs) with Chrome installed and the optional test dependency:

```sh
npm install --no-save --package-lock=false --ignore-scripts playwright-core@1.66.0
npm run test:browser
```

The library, CLI and lab do not require Playwright.

These are **synthetic regression checks**. Field accuracy, branch selection, defect classification, leak location and environmental savings have not been established. No private recordings, device firmware or competition documents are distributed.

## Contributing

For a reproducible issue, include your Node version, a minimal synthetic fixture, expected result and actual warnings. Please omit private paths and recordings. Pull requests should include a failing regression case and pass the commands above. A useful first contribution is a fixture with known timing drift. See [how to contribute](CONTRIBUTING.md).
