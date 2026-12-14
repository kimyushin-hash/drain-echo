'use strict';

const $ = (id) => document.getElementById(id);
const presets = [...document.querySelectorAll('[data-mode]')];
const initial = {
  scenario: 'blockage',
  length: 14,
  distance: 5.25,
  diameterMm: 150,
  temperature: 20,
  noise: 0.01,
};
const specs = [
  ['length', 'Path length', '경로 길이', 6, 50, 1, 'm'],
  ['distance', 'Injected echo', '설정 반사 거리', 1, 14, 0.05, 'm'],
  ['diameterMm', 'Diameter', '배관 직경', 50, 300, 5, 'mm'],
  ['temperature', 'Air temperature', '공기 온도', -10, 45, 1, '°C'],
  ['noise', 'Noise σ', '잡음 σ', 0, 0.25, 0.005, 'FS'],
];
let ko = navigator.language.startsWith('ko');
const t = (en, kr) => (ko ? kr : en);
let settings = { ...initial };
let input,
  result,
  imported = false;
const query = new URLSearchParams(location.hash.slice(1));
if (presets.some((b) => b.dataset.mode === query.get('scenario')))
  settings.scenario = query.get('scenario');
for (const [key, en, kr, min, max, step, unit] of specs) {
  const label = document.createElement('label');
  label.htmlFor = key;
  const name = document.createElement('span');
  name.dataset.ko = kr;
  name.textContent = en;
  const value = document.createElement('output');
  value.id = key + 'Out';
  label.append(name, value);
  const range = document.createElement('input');
  Object.assign(range, { type: 'range', min, max, step, id: key });
  range.value =
    query.has(key) && Number.isFinite(+query.get(key)) ? +query.get(key) : settings[key];
  if (key === 'distance') {
    range.max = settings.length;
    range.value = query.get(key) || initial.distance;
  }
  settings[key] = range.valueAsNumber;
  range.oninput = () => {
    settings[key] = range.valueAsNumber;
    simulate();
  };
  $('sliders').append(label, range);
}

function simulate() {
  imported = false;
  settings.distance = Math.min(settings.distance, settings.length);
  $('distance').max = settings.length;
  $('distance').disabled = settings.scenario === 'normal';
  $('noise').disabled = settings.scenario === 'noisy';
  for (const [key, , , , , , unit] of specs) {
    $(key).value = settings[key];
    $(key + 'Out').value = $(key).disabled
      ? key === 'noise'
        ? Math.max(settings.noise, 0.22) + ' FS'
        : '—'
      : +settings[key].toFixed(3) + ' ' + unit;
  }
  for (const b of presets) b.setAttribute('aria-pressed', b.dataset.mode === settings.scenario);
  input = PipeSignal.simulate({ ...settings, seed: 17 });
  result = PipeSignal.analyze(input);
  $('message').textContent = '';
  render();
}

function plot(id, limit, series, scale, threshold, markers) {
  const canvas = $(id);
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const width = w - 24,
    height = h - 29;
  const x = (v) => 12 + (v / limit) * width;
  const y = (v) => 6 + height * (id === 'wave' ? 0.5 - v / (2 * scale) : 1 - v / scale);
  const ticks = w < 500 ? 4 : 8;
  ctx.font = '12px monospace';
  ctx.fillStyle = '#a5bbc6';
  ctx.strokeStyle = '#253b47';
  for (let i = 0; i <= ticks; i++) {
    const px = x((limit * i) / ticks);
    ctx.beginPath();
    ctx.moveTo(px, 6);
    ctx.lineTo(px, height + 6);
    ctx.stroke();
    ctx.textAlign = i === 0 ? 'left' : i === ticks ? 'right' : 'center';
    ctx.fillText(String(+((limit * i) / ticks).toFixed(2)), px, h - 4);
  }
  for (let i = 0; i <= 4; i++) {
    ctx.fillStyle = '#253b47';
    ctx.fillRect(12, 6 + (i * height) / 4, width, 1);
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(12, 5, width, height + 2);
  ctx.clip();
  if (threshold !== null) {
    ctx.fillStyle = '#97acc21a';
    ctx.fillRect(12, 6, x(result.minDistance) - 12, height);
    ctx.fillRect(x(result.analyzedDistanceMax), 6, w, height);
    ctx.strokeStyle = '#ffb271';
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(12, y(threshold));
    ctx.lineTo(w, y(threshold));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const [values, dx, color] of series) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < values.length; i++) ctx.lineTo(x(i * dx), y(values[i]));
    ctx.stroke();
  }
  ctx.restore();
  for (const c of markers) {
    ctx.fillStyle = '#60ead1';
    ctx.beginPath();
    ctx.arc(x(c.distance), y(c.amplitude), 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = 'center';
    const near = markers.some((m) => m !== c && Math.abs(x(m.distance) - x(c.distance)) < 44);
    if (!near)
      ctx.fillText(
        c.distance.toFixed(2),
        Math.max(28, Math.min(w - 28, x(c.distance))),
        Math.max(14, y(c.amplitude) - 9),
      );
  }
}

function draw() {
  const r = result;
  const peak = r.profile.reduce((a, b) => Math.max(a, b), r.threshold);
  plot(
    'profile',
    r.pathLength,
    [[r.profile, r.soundSpeed / (2 * r.sampleRate), '#60ead1']],
    peak * 1.24,
    r.threshold,
    r.candidates,
  );
  const dt = 1000 / r.sampleRate;
  const max = [input.current, input.baseline].reduce(
    (m, a) => a.reduce((v, n) => Math.max(v, Math.abs(n)), m),
    0.001,
  );
  plot(
    'wave',
    (input.current.length - 1) * dt,
    [
      [input.baseline, dt, '#ffb271'],
      [input.current, dt, '#60ead1bb'],
    ],
    max * 1.1,
    null,
    [],
  );
}
function render() {
  document.documentElement.lang = ko ? 'ko' : 'en';
  for (const el of document.querySelectorAll('[data-ko]')) {
    if (!el.dataset.en) el.dataset.en = el.textContent;
    el.textContent = t(el.dataset.en, el.dataset.ko);
  }
  $('lang').textContent = t('한국어', 'English');
  $('settings').disabled = imported;
  $('profile').style.cursor = imported ? 'default' : 'crosshair';
  $('profile').setAttribute(
    'aria-label',
    t('Reflection profile', '반사 강도') + ' ' + result.status,
  );
  $('wave').setAttribute('aria-label', t('Baseline and current recording', '기준 및 현재 파형'));
  $('hint').hidden = imported;
  $('share').disabled = $('dataset').disabled = imported;
  $('source').textContent = imported
    ? t('Local file · unverified', '로컬 파일 · 출처 미검증')
    : t('Synthetic signal  /  Seed 17', '합성 신호  /  시드 17');
  const r = result;
  const missing = r.status === 'inconclusive';
  $('status').textContent = missing
    ? t('Inconclusive', '판단 보류')
    : r.candidates.length
      ? t('Candidate distance', '반사 거리 후보')
      : t('No significant change', '유의한 변화 없음');
  $('status').style.color = missing ? '#ffb271' : '';
  $('rate').textContent = r.sampleRate / 1000 + ' kHz';
  $('value').textContent =
    r.candidates.map((c) => c.distance.toFixed(2) + ' m').join('  ·  ') ||
    (missing ? t('Check recording', '측정 상태 확인') : t('No peaks', '검출된 반사 없음'));
  $('summary').replaceChildren();
  for (const [label, value] of [
    [
      t('Search interval', '탐색 범위'),
      r.minDistance + '–' + +r.analyzedDistanceMax.toFixed(2) + ' m',
    ],
    [t('Sound speed', '음속'), r.soundSpeed.toFixed(1) + ' m/s'],
    [t('Resolution est.', '추정 분해능'), r.resolutionEstimate.toFixed(2) + ' m'],
  ]) {
    const block = document.createElement('div'),
      num = document.createElement('strong');
    num.textContent = value;
    block.append(label, num);
    $('summary').append(block);
  }
  $('warnings').textContent = r.warnings.join(' · ');
  $('explain').textContent = imported
    ? t(
        'Use Reset to leave file mode. Shaded regions are outside the search interval.',
        '초기화를 누르면 파일 모드가 끝납니다. 음영은 탐색 범위 밖입니다.',
      )
    : (input.metadata.truthDistances.length
        ? t('Injected at ', '설정 거리 ') +
          input.metadata.truthDistances.map((d) => d.toFixed(2) + ' m').join(', ') +
          '. '
        : t('No echo added. ', '추가 반사가 없습니다. ')) +
      t(
        'Move the sliders to compare known inputs with estimated peaks. Diameter changes the simulated probe bandwidth. Shading marks the excluded range.',
        '슬라이더로 조건을 바꾸며 설정 거리와 후보를 비교하세요. 직경은 모의 검사음의 대역폭에 영향을 줍니다. 음영은 탐색 제외 구간입니다.',
      );
  draw();
}
function download(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
$('dataset').onclick = () => download('drain-input.json', input);
$('save').onclick = () => {
  const { distances, profile, signedProfile, ...summary } = result;
  download('drain-report.json', {
    version: '0.2.0',
    provenance: imported ? 'unverified_input' : 'synthetic',
    simulation: imported ? null : { ...settings, seed: 17 },
    ...summary,
  });
};
$('share').onclick = async () => {
  if (imported) return;
  const url = new URL(location.href);
  url.hash = new URLSearchParams(settings).toString();
  try {
    await navigator.clipboard.writeText(url.href);
    $('message').textContent = t('Experiment link copied.', '실험 조건 링크를 복사했어요.');
  } catch {
    window.prompt(t('Copy this link', '이 링크를 복사하세요'), url.href);
  }
};
$('load').onclick = () => $('file').click();
$('file').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = '';
  try {
    if (file.size > 8 * 1024 * 1024) throw Error('8 MiB maximum');
    const next = JSON.parse(await file.text());
    const analysis = PipeSignal.analyze(next);
    input = next;
    result = analysis;
    imported = true;
    $('message').textContent = '';
    render();
  } catch (err) {
    $('message').textContent =
      t('Import failed. Previous result retained. ', '입력 실패. 이전 결과를 유지합니다. ') +
      err.message;
  }
};
$('lang').onclick = () => {
  ko = !ko;
  render();
};
$('reset').onclick = () => {
  settings = { ...initial };
  simulate();
};
for (const b of presets)
  b.onclick = () => {
    settings.scenario = b.dataset.mode;
    simulate();
  };
$('profile').onclick = (event) => {
  if (imported) return;
  const rect = event.currentTarget.getBoundingClientRect();
  const fraction = (event.clientX - rect.left - 12) / (rect.width - 24);
  if (fraction < 0 || fraction > 1) return;
  $('distance').value = fraction * settings.length;
  settings.distance = $('distance').valueAsNumber;
  if (settings.scenario === 'normal') settings.scenario = 'blockage';
  simulate();
};
window.addEventListener('resize', draw);
simulate();
