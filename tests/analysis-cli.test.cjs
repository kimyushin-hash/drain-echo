const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const cli = path.resolve(__dirname, '../tools/analyze.cjs');
// Independent delayed sinusoidal sweep, not the application's simulator.
function fixture() {
 const fs=8000, n=256, c=343.42, distance=5.25;
 const probe=Array.from({length:n},(_,i)=>0.3*(0.5-0.5*Math.cos(2*Math.PI*i/(n-1)))*Math.sin(2*Math.PI*(200*i/fs+450*(i/fs)**2/(n/fs))));
 const baseline=Array(1600).fill(0), current=baseline.slice();
 const lag=Math.round(2*distance*fs/c);
 for(let i=0;i<n;i++){baseline[i]=probe[i]*0.5;current[i]=baseline[i];}
 for(let i=0;i<n;i++) current[lag+i]+=0.3*probe[i];
 return {sampleRate:fs,probe,baseline,current,temperature:20,pathLength:14};
}
test('CLI identifies independent echo and does not certify provenance or a leak',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pipe-cli-'));
 try {
  const input=path.join(dir,'input.json'),output=path.join(dir,'output.json');
  fs.writeFileSync(input,JSON.stringify(fixture()));
  const run=spawnSync(process.execPath,[cli,input,output],{encoding:'utf8'});
  assert.equal(run.status,0,run.stderr);
  const report=JSON.parse(fs.readFileSync(output));
  assert.equal(report.provenance,'unverified_input');
  assert.equal(report.status,'suspected');
  assert.ok(Math.abs(report.candidates[0].distance-5.25)<0.05);
  const second=spawnSync(process.execPath,[cli,input,output]);
  assert.equal(second.status,1); // Existing measurement report cannot be overwritten.
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
test('invalid data cannot produce a report',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pipe-invalid-'));
 try {
  const input=path.join(dir,'input.json'),output=path.join(dir,'output.json');
  fs.writeFileSync(input,'{"sampleRate":0}');
  const run=spawnSync(process.execPath,[cli,input,output]);
  assert.equal(run.status,1); assert.equal(fs.existsSync(output),false);
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
