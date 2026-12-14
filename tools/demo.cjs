'use strict';
const {simulate,analyze}=require('../web/signal-engine.js');
for (const scenario of ['normal','blockage','two','noisy']) {
  const input=simulate({scenario,distance:5.25,seed:17});
  const {status,candidates,warnings}=analyze(input);
  console.log(JSON.stringify({synthetic:true,scenario,status,expectedM:input.metadata.truthDistances,
    candidatesM:candidates.map(c=>Number(c.distance.toFixed(3))),warnings}));
}
