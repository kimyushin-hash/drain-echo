'use strict';

// One injected reflector or one unchanged control per independent recording.
// A second candidate never gets a second true positive on a single-reflector case.
function score(result, target, tolerance = 0.1) {
  const distances = result.candidates.map((c) => c.distance);
  const errorM =
    target === null || !distances.length
      ? null
      : Math.min(...distances.map((d) => Math.abs(d - target)));
  const matched = errorM !== null && errorM < tolerance && result.status === 'suspected';
  const extra = distances.length - Number(matched);
  const pass =
    target === null ? result.status === 'no_change' && extra === 0 : matched && extra === 0;
  return { status: result.status, distances, errorM, matched, extra, pass };
}
module.exports = score;
