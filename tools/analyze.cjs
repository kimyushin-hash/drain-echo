'use strict';
const fs = require('node:fs');
const Signal = require('../web/signal-engine.js');
function analyzeFile(input) {
  if (fs.statSync(input).size > 8 * 1024 * 1024) throw new Error('Input exceeds 8 MiB');
  const data = JSON.parse(fs.readFileSync(input, 'utf8'));
  const result = Signal.analyze(data);
  return {
    schemaVersion: 1,
    source: input,
    provenance: data.metadata?.synthetic === true ? 'declared_synthetic' : 'unverified_input',
    status: result.status,
    candidates: result.candidates,
    quality: result.quality,
    warnings: result.warnings,
    temperature: result.temperature,
    pathLength: result.pathLength,
    sampleRate: result.sampleRate,
    note: 'Distance candidates on a single air path; not confirmed leak locations or automatic branch identification.'
  };
}
if (require.main === module) {
  const [input, output] = process.argv.slice(2);
  if (!input || !output || process.argv.length !== 4) {
    console.error('Usage: node tools/analyze.cjs input.json report.json'); process.exitCode = 2;
  } else {
    try {
      const report = analyzeFile(input);
      fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n', {flag:'wx'});
      console.log(JSON.stringify({status:report.status, output, candidateCount:report.candidates.length}));
    } catch (error) { console.error(error.message); process.exitCode = 1; }
  }
}
module.exports = {analyzeFile};
