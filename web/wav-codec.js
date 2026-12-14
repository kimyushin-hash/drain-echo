(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PipeWav = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MAX_SAMPLES = 65536;
  const fail = (message) => { throw new Error(message); };

  function checkSampleRate(sampleRate) {
    if (!Number.isInteger(sampleRate) || sampleRate < 2000 || sampleRate > 96000) {
      fail('샘플링 주파수는 2,000~96,000 Hz의 정수여야 합니다.');
    }
  }

  function checkSampleCount(length) {
    if (!Number.isInteger(length) || length < 1 || length > MAX_SAMPLES) {
      fail('WAV 샘플 수는 1~65,536개여야 합니다. 긴 녹음은 필요한 구간만 잘라 주세요.');
    }
  }

  function checkSample(value) {
    if (!Number.isFinite(value) || value < -1 || value > 1) {
      fail('WAV 샘플 값은 -1~1 범위의 유한한 숫자여야 합니다.');
    }
  }

  function readText(view, offset, size) {
    let result = '';
    for (let i = 0; i < size; i += 1) result += String.fromCharCode(view.getUint8(offset + i));
    return result;
  }

  function writeText(view, offset, text) {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  }

  function decode(arrayBuffer) {
    let view;
    try {
      view = ArrayBuffer.isView(arrayBuffer)
        ? new DataView(arrayBuffer.buffer, arrayBuffer.byteOffset, arrayBuffer.byteLength)
        : new DataView(arrayBuffer);
    } catch (_) {
      fail('WAV 파일을 ArrayBuffer로 읽어 주세요.');
    }
    if (view.byteLength < 12) fail('WAV 헤더가 잘렸습니다.');
    if (readText(view, 0, 4) !== 'RIFF' || readText(view, 8, 4) !== 'WAVE') {
      fail('RIFF little-endian WAV 파일만 지원합니다.');
    }
    const end = view.getUint32(4, true) + 8;
    if (end < 12 || end !== view.byteLength) {
      fail('WAV RIFF 크기가 실제 파일 크기와 다릅니다. 파일이 잘렸거나 손상되었습니다.');
    }

    let format = null;
    let data = null;
    let offset = 12;
    while (offset < end) {
      if (end - offset < 8) fail('WAV 청크 헤더가 잘렸습니다.');
      const id = readText(view, offset, 4);
      const size = view.getUint32(offset + 4, true);
      const start = offset + 8;
      const next = start + size + (size % 2);
      if (next > end) fail('WAV 청크 데이터 또는 정렬 바이트가 잘렸습니다.');

      if (id === 'fmt ') {
        if (format) fail('fmt 청크가 여러 개인 WAV는 지원하지 않습니다.');
        if (size < 16) fail('WAV 형식 정보가 잘렸습니다.');
        const tag = view.getUint16(start, true);
        if (tag === 0xfffe) fail('WAVE_FORMAT_EXTENSIBLE은 지원하지 않습니다. 일반 PCM WAV로 변환해 주세요.');
        if (tag !== 1 && tag !== 3) fail('PCM 또는 IEEE float32 WAV만 지원합니다.');
        const channels = view.getUint16(start + 2, true);
        if (channels !== 1) fail('모노(1채널) WAV만 지원합니다. 스테레오 파일은 모노로 변환해 주세요.');
        const sampleRate = view.getUint32(start + 4, true);
        const byteRate = view.getUint32(start + 8, true);
        const blockAlign = view.getUint16(start + 12, true);
        const bits = view.getUint16(start + 14, true);
        checkSampleRate(sampleRate);
        if ((tag === 1 && ![16, 24, 32].includes(bits)) || (tag === 3 && bits !== 32)) {
          fail('PCM 16/24/32비트 또는 IEEE float32 WAV만 지원합니다.');
        }
        if (blockAlign !== bits / 8 || byteRate !== sampleRate * blockAlign) {
          fail('WAV의 샘플 정렬 또는 바이트 전송률 정보가 올바르지 않습니다.');
        }
        if (size === 17 || (size >= 18 && view.getUint16(start + 16, true) > size - 18)) {
          fail('WAV 확장 형식 정보가 잘렸습니다.');
        }
        format = { tag, bits, sampleRate, blockAlign };
      } else if (id === 'data') {
        if (data) fail('data 청크가 여러 개인 WAV는 지원하지 않습니다.');
        data = { start, size };
      }
      offset = next;
    }
    if (!format || !data) fail('WAV에 fmt 또는 data 청크가 없습니다.');
    if (data.size % format.blockAlign !== 0) fail('WAV 데이터 길이가 샘플 크기에 맞지 않습니다.');
    const count = data.size / format.blockAlign;
    checkSampleCount(count);
    const samples = new Array(count);
    for (let i = 0; i < count; i += 1) {
      const at = data.start + i * format.blockAlign;
      let value;
      if (format.tag === 3) value = view.getFloat32(at, true);
      else if (format.bits === 16) value = view.getInt16(at, true) / 32768;
      else if (format.bits === 24) {
        let raw = view.getUint8(at) | (view.getUint8(at + 1) << 8) | (view.getUint8(at + 2) << 16);
        if (raw & 0x800000) raw -= 0x1000000;
        value = raw / 8388608;
      } else value = view.getInt32(at, true) / 2147483648;
      checkSample(value);
      samples[i] = value;
    }
    return { samples, sampleRate: format.sampleRate };
  }

  function encode(samples, sampleRate) {
    checkSampleRate(sampleRate);
    if (!Array.isArray(samples) && !ArrayBuffer.isView(samples)) {
      fail('샘플은 숫자 배열이어야 합니다.');
    }
    checkSampleCount(samples.length);
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    writeText(view, 0, 'RIFF');
    view.setUint32(4, buffer.byteLength - 8, true);
    writeText(view, 8, 'WAVE');
    writeText(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeText(view, 36, 'data');
    view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i += 1) {
      const value = samples[i];
      checkSample(value);
      const quantized = Math.round(value * (value < 0 ? 32768 : 32767));
      view.setInt16(44 + i * 2, quantized, true);
    }
    return buffer;
  }

  return { decode, encode };
}));
