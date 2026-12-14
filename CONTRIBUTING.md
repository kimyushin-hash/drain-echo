# Contributing to Drain Echo

## Report a discrepancy

Use [Issues](https://github.com/kimyushin-hash/drain-echo/issues) with the browser or Node version, a synthetic lab link or small fixture generator, expected distances and observed status, peaks and warnings. Remove personal information, file paths and recordings. A private observation can often be reproduced by varying the fixed-seed demo.

## Make a change

1. Run `npm test` and `npm run benchmark` on Node 22 or 24.
2. Add a minimal regression test. For a signal-processing change, construct the expected lag independently of the simulator. See `web/tests/signal-engine.test.cjs`.
3. Include both a changed recording and a control. Explain any new misses, extra candidates or inconclusive cases. Never pass injected distances to the analysis routine as tuning inputs.
4. For a UI change, check both languages and narrow screens. Run the optional Chrome checks described in the README.
5. Submit a focused pull request with the commands and results. Omit generated reports.

## Suggested experiment

Shift the current recording by a known sample count while keeping the reference unchanged. Characterize the resulting peaks as timing drift increases. A useful result includes failure cases and a note on how clock misalignment differs from a physical reflection.
