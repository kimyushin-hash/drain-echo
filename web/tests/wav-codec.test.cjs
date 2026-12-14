'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const wav = require('../wav-codec.js');

// Independent fixtures: construct RIFF headers without calling the codec encoder.
function fixture({ bits = 16, tag = 1, channels = 1, sampleRate = 8000, values = [0], extraChunk = false } = {}) {
  const align = channels * bits / 8;
  const length = values.length * bits / 8;
  const extraLength = extraChunk ? 12 : 0;
  const file = Buffer.alloc(44 + extraLength + length + (length % 2));
  file.write('RIFF', 0);
  file.writeUInt32LE(file.length - 8, 4);
  file.write('WAVE', 8);
  file.write('fmt ', 12);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(tag, 20);
  file.writeUInt16LE(channels, 22);
  file.writeUInt32LE(sampleRate, 24);
  file.writeUInt32LE(sampleRate * align, 28);
  file.writeUInt16LE(align, 32);
  file.writeUInt16LE(bits, 34);
  if (extraChunk) {
    file.write('JUNK', 36);
    file.writeUInt32LE(3, 40);
    file.write('abc', 44);
  }
  const dataHeader = 36 + extraLength;
  file.write('data', dataHeader);
  file.writeUInt32LE(length, dataHeader + 4);
  for (let i = 0; i < values.length; i += 1) {
    const at = dataHeader + 8 + i * bits / 8;
    if (tag === 3) file.writeFloatLE(values[i], at);
    else if (bits === 16) file.writeInt16LE(values[i], at);
    else if (bits === 24) file.writeIntLE(values[i], at, 3);
    else file.writeInt32LE(values[i], at);
  }
  return file;
}

test('PCM16 encoder writes an interoperable mono RIFF header and round-trips', () => {
  const samples = [-1, -0.75, -0.1, 0, 0.2, 0.75, 1];
  const buffer = wav.encode(samples, 12000);
  assert.ok(buffer instanceof ArrayBuffer);
  const bytes = Buffer.from(buffer);
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.readUInt32LE(4), bytes.length - 8);
  assert.equal(bytes.toString('ascii', 8, 12), 'WAVE');
  assert.equal(bytes.readUInt16LE(20), 1);
  assert.equal(bytes.readUInt16LE(22), 1);
  assert.equal(bytes.readUInt32LE(24), 12000);
  assert.equal(bytes.readUInt32LE(28), 24000);
  assert.equal(bytes.readUInt16LE(32), 2);
  assert.equal(bytes.readUInt16LE(34), 16);
  assert.equal(bytes.readInt16LE(44), -32768);
  assert.equal(bytes.readInt16LE(bytes.length - 2), 32767);
  const result = wav.decode(buffer);
  assert.equal(result.sampleRate, 12000);
  assert.ok(Array.isArray(result.samples));
  samples.forEach((sample, i) => assert.ok(Math.abs(sample - result.samples[i]) <= 1 / 32768));
});

test('decodes independent PCM16, PCM24 signed, and PCM32 fixtures', () => {
  assert.deepEqual(wav.decode(fixture({ values: [-32768, -1, 0, 32767] })).samples,
    [-1, -1 / 32768, 0, 32767 / 32768]);
  assert.deepEqual(wav.decode(fixture({ bits: 24, values: [-8388608, -1, 0, 8388607] })).samples,
    [-1, -1 / 8388608, 0, 8388607 / 8388608]);
  assert.deepEqual(wav.decode(fixture({ bits: 32, values: [-2147483648, -1, 0, 2147483647] })).samples,
    [-1, -1 / 2147483648, 0, 2147483647 / 2147483648]);
});

test('decodes IEEE float32 and valid unknown odd-sized chunks', () => {
  const result = wav.decode(fixture({ tag: 3, bits: 32, values: [-1, -0.5, 0, 0.5, 1], extraChunk: true }));
  assert.deepEqual(result, { samples: [-1, -0.5, 0, 0.5, 1], sampleRate: 8000 });
  assert.deepEqual(wav.decode(fixture({ bits: 24, values: [1] })).samples, [1 / 8388608]);
});

test('rejects stereo and unsupported extensible WAV explicitly', () => {
  assert.throws(() => wav.decode(fixture({ channels: 2, values: [0, 0] })), /모노.*스테레오/);
  assert.throws(() => wav.decode(fixture({ tag: 0xfffe })), /WAVE_FORMAT_EXTENSIBLE/);
});

test('rejects truncated headers, data chunks, and odd chunk padding', () => {
  assert.throws(() => wav.decode(new ArrayBuffer(8)), /헤더가 잘렸/);
  const shortFile = fixture().subarray(0, 45);
  assert.throws(() => wav.decode(shortFile), /RIFF 크기/);
  const badChunk = fixture();
  badChunk.writeUInt32LE(999, 40);
  assert.throws(() => wav.decode(badChunk), /청크 데이터/);
  const noPad = fixture({ bits: 24 }).subarray(0, 47);
  noPad.writeUInt32LE(noPad.length - 8, 4);
  assert.throws(() => wav.decode(noPad), /정렬 바이트/);
});

test('rejects partial samples, inconsistent format fields, missing chunks, and bad format extensions', () => {
  const partial = fixture({ values: [0, 0] });
  partial.writeUInt32LE(3, 40);
  assert.throws(() => wav.decode(partial), /데이터 길이/);
  const wrongAlignment = fixture();
  wrongAlignment.writeUInt16LE(4, 32);
  assert.throws(() => wav.decode(wrongAlignment), /샘플 정렬/);
  const wrongRate = fixture();
  wrongRate.writeUInt32LE(1, 28);
  assert.throws(() => wav.decode(wrongRate), /바이트 전송률/);
  const noData = fixture();
  noData.write('JUNK', 36);
  assert.throws(() => wav.decode(noData), /fmt 또는 data/);
  const badExtension = fixture();
  badExtension.writeUInt32LE(17, 16);
  assert.throws(() => wav.decode(badExtension), /확장 형식/);
});

test('rejects nonfinite and out-of-range float samples on decode and encode', () => {
  for (const value of [NaN, Infinity, -Infinity, 1.25, -1.25]) {
    assert.throws(() => wav.decode(fixture({ tag: 3, bits: 32, values: [value] })), /유한한 숫자/);
    assert.throws(() => wav.encode([value], 8000), /유한한 숫자/);
  }
  assert.throws(() => wav.encode(['0'], 8000), /유한한 숫자/);
});

test('enforces bounded sample count and sampling frequency', () => {
  assert.throws(() => wav.decode(fixture({ values: [] })), /샘플 수/);
  assert.throws(() => wav.decode(fixture({ values: new Array(65537).fill(0) })), /샘플 수/);
  assert.throws(() => wav.encode([], 8000), /샘플 수/);
  assert.throws(() => wav.encode(new Array(65537).fill(0), 8000), /샘플 수/);
  for (const sampleRate of [1000, 96001]) {
    assert.throws(() => wav.decode(fixture({ sampleRate })), /샘플링 주파수/);
    assert.throws(() => wav.encode([0], sampleRate), /샘플링 주파수/);
  }
  assert.throws(() => wav.encode([0], 8000.5), /샘플링 주파수/);
  for (const sampleRate of [2000, 96000]) {
    assert.equal(wav.decode(wav.encode(new Float32Array(65536), sampleRate)).samples.length, 65536);
  }
});

test('exports browser global PipeWav without CommonJS', () => {
  const context = vm.createContext({});
  const source = fs.readFileSync(path.join(__dirname, '..', 'wav-codec.js'), 'utf8');
  vm.runInContext(source, context);
  assert.equal(typeof context.PipeWav.decode, 'function');
  assert.equal(typeof context.PipeWav.encode, 'function');
  const decoded = vm.runInContext('PipeWav.decode(PipeWav.encode([0, 0.5], 8000))', context);
  assert.equal(decoded.sampleRate, 8000);
  assert.equal(decoded.samples[0], 0);
});
