const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict');
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await b.newPage({ locale: 'en-US', viewport: { width: 1350, height: 975 } });
    const issues = [];
    page.on('pageerror', (e) => console.log(e.message) || issues.push(e.message));
    const base =
      process.argv[2] ||
      require('node:url').pathToFileURL(require('node:path').resolve(__dirname, '../index.html'))
        .href;
    assert.ok((await page.goto(base)).ok());
    await page.waitForSelector('#distance', { timeout: 5000 });
    const text = (q) => page.locator(q).textContent();
    assert.match(await text('#value'), /5.26/);
    if (process.env.PREVIEW) await page.screenshot({ path: process.env.PREVIEW });
    await page.locator('#profile').click();
    assert.equal(await page.inputValue('#distance'), '7');
    await page.click('#reset');
    for (const [m, value] of [
      ['normal', 'No peaks'],
      ['noisy', 'Check recording'],
      ['two', '8.05'],
    ]) {
      await page.click('[data-mode=' + m + ']');
      assert.ok((await text('#value')).includes(value), m);
    }
    await page.click('#lang');
    await page.setViewportSize({ width: 375, height: 820 });
    assert.equal(await text('#status'), '반사 거리 후보');

    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('#length').press('Home');
    assert.equal(await page.inputValue('#length'), '6');
    const val = await text('#value');
    const dl = async (q) => {
      const [d] = await Promise.all([page.waitForEvent('download'), page.click(q)]);
      return await d.path();
    };
    const file = await dl('#dataset');
    await page.click('#reset');
    await page.setInputFiles('#file', file);
    await page.waitForSelector('#share:disabled');
    assert.equal(val, await text('#value'));
    assert(await page.isDisabled('#share'));
    let report = JSON.parse(require('node:fs').readFileSync(await dl('#save')));
    assert.equal(report.provenance, 'unverified_input');
    await page.setInputFiles('#file', {
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{}'),
    });
    await page.waitForFunction(() =>
      document.querySelector('#message').textContent.includes('입력 실패'),
    );
    assert.match(await text('#message'), /입력 실패/);
    await page.goto(base + '#length=26&distance=13&scenario=two');
    await page.reload();
    assert.equal(await page.inputValue('#distance'), '13');
    assert.match(await text('#value'), /13/);
    await page.click('#reset');
    await page.locator('#distance').press('End');
    assert.equal(await page.inputValue('#distance'), '14');
    await page.locator('#length').press('Home');
    assert.equal(await page.inputValue('#distance'), '6');
    await page.click('[data-mode=normal]');
    assert(await page.isDisabled('#distance'));
    assert.deepEqual(issues, []);
    console.log('browser OK', base);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
