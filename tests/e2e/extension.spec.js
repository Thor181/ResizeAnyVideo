const { test: base, expect, chromium } = require('@playwright/test');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const pages = require('./fixtures.js');

const ROOT = path.resolve(__dirname, '../..');

const test = base.extend({
  server: [async ({}, use) => {
    const baseJs = fs.readFileSync(path.join(__dirname, 'fixtures/base.js'));
    const server = http.createServer((req, res) => {
      const port = server.address().port;
      if (req.url === '/base.js') return res.setHeader('content-type', 'text/javascript').end(baseJs);
      const html = pages[req.url.split('?')[0]];
      res.statusCode = html ? 200 : 404;
      res.setHeader('content-type', 'text/html; charset=utf-8');
      return res.end(html?.replaceAll('PORT', port) ?? '');
    });
    await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
    await use((p, host = 'site.test') => `http://${host}:${server.address().port}${p}`);
    server.closeAllConnections();
    server.close();
  }, { scope: 'worker' }],
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      viewport: { width: 1200, height: 800 },
      args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`,
        '--host-resolver-rules=MAP *.test 127.0.0.1'],
    });
    await use(context);
    await context.close();
  },
  extId: async ({ context }, use) => {
    const p = await context.newPage();
    await p.goto('chrome://extensions');
    const id = await p.evaluate(async () => (await chrome.management.getAll()).find((e) => e.name === 'ResizeAnyVideo').id);
    await p.close();
    await use(id);
  },
  openPopup: async ({ context, extId }, use) => {
    await use(async (page) => {
      const popup = await context.newPage();
      await popup.setViewportSize({ width: 300, height: 420 });
      await popup.goto(`chrome-extension://${extId}/manifest.json`);
      const tab = await popup.evaluate(async () => (await chrome.tabs.query({})).map((t) => t.id));
      // Вкладку страницы узнаём по ответу: адреса без разрешения tabs не видны.
      const order = context.pages().filter((p) => p !== popup).indexOf(page);
      const target = tab.filter((id) => id)[order];
      await popup.goto(`chrome-extension://${extId}/popup/popup.html?tab=${target}`);
      await expect(popup.locator('#status')).not.toHaveText('Ищу видео…');
      return popup;
    });
  },
});

const rect = (page, s) => page.locator(s).first().evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height };
});
const setSize = async (popup, w, h) => {
  await popup.locator('#ratio').uncheck();
  await popup.locator('#width').fill(String(w));
  await popup.locator('#height').fill(String(h));
  await popup.locator('#size button').click();
  await expect(popup.locator('#status')).toContainText(`${w} × ${h}`);
};

const cases = [
  ['/simple', 'video', 270], ['/player', '#player', 270], ['/flowbar', '#player', 306], ['/ratio', '#player', 270],
  ['/flex', '#player', 270], ['/clipped', '#player', 270], ['/transition', '#player', 270],
  ['/centered', '#player', 270], ['/important', '#player', 270], ['/shadow', 'x-player', 270], ['/iframe', '#wrap', 270],
];
for (const [url, target, height] of cases) {
  test(`${url}: размер меняется поверх страницы, соседи на месте, после перезагрузки восстановлен`, async ({ context, server, openPopup }) => {
    const page = await context.newPage();
    await page.goto(server(url));
    await page.waitForTimeout(700);
    const after = await rect(page, '#after');
    const side = url === '/flex' ? await rect(page, '#side') : null;
    const popup = await openPopup(page);
    await expect(popup.locator('#status')).toContainText(`× ${height}`);
    await setSize(popup, 800, 450);

    const check = async () => {
      await expect.poll(async () => { const r = await rect(page, target); return [r.w, r.h]; }).toEqual([800, 450]);
      expect(await rect(page, '#after')).toEqual(after);
      if (side) expect(await rect(page, '#side')).toEqual(side);
      // Видно ли видео в нижнем правом углу, где раньше были соседи.
      const r = await rect(page, target);
      const onTop = await page.evaluate(([s, x, y]) => {
        const el = document.elementFromPoint(x, y);
        return Boolean(el?.closest(s));
      }, [target, r.x + r.w - 5, r.y + r.h - 5]);
      expect(onTop).toBe(true);
      const mediaBox = url === '/shadow'
        ? await page.evaluate(() => [shadowVideo.offsetWidth, shadowVideo.offsetHeight])
        : await page.locator('video, iframe').first().evaluate((v) => [v.offsetWidth, v.offsetHeight]);
      expect(mediaBox).toEqual([800, url === '/flowbar' ? 414 : 450]);
    };
    await check();
    await page.reload();
    await check();

    await popup.reload();
    await popup.locator('#reset').click();
    await expect.poll(async () => (await rect(page, target)).w).toBeLessThan(600);
    expect(await page.locator('[data-rav-target],[data-rav-fill],[data-rav-unclip],[data-rav-raise]').count()).toBe(0);
    expect(await rect(page, '#after')).toEqual(after);
  });
}

test('z-index: сосед с z-index выше остаётся поверх, значение сохраняется', async ({ context, server, openPopup }) => {
  const page = await context.newPage();
  await page.goto(server('/flex'));
  await page.waitForTimeout(700);
  const popup = await openPopup(page);
  await popup.locator('#z').fill('1');
  await setSize(popup, 800, 450);

  const sideOnTop = () => page.evaluate(() => {
    const r = document.querySelector('#side').getBoundingClientRect();
    return Boolean(document.elementFromPoint(r.x + 20, r.y + 20)?.closest('#side'));
  });
  const check = async () => {
    await expect.poll(async () => (await rect(page, '#player')).w).toBe(800);
    expect(await page.locator('#player').evaluate((el) => getComputedStyle(el).zIndex)).toBe('1');
    expect(await sideOnTop()).toBe(true);
  };
  await check();
  await page.reload();
  await check();
  await popup.reload();
  await expect(popup.locator('#z')).toHaveValue('1');

  // Пустое поле — снова поверх всего.
  await popup.locator('#z').fill('');
  await popup.locator('#size button').click();
  await expect.poll(sideOnTop).toBe(false);
  await popup.reload();
  await expect(popup.locator('#z')).toHaveValue('');
});

async function dragHandle(page, name, mx, my, shift = false) {
  const h = await page.locator(`rav-overlay .handle[data-handle=${name}]`).boundingBox();
  const x = h.x + h.width / 2; const y = h.y + h.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.move(x + mx / 2, y + my / 2, { steps: 4 });
  await page.mouse.move(x + mx, y + my, { steps: 4 });
  await page.mouse.up();
  if (shift) await page.keyboard.up('Shift');
}

test('рамка: перетаскивание, пропорции, Shift, левый край, Esc, другой домен', async ({ context, server, openPopup }) => {
  const page = await context.newPage();
  await page.goto(server('/centered'));
  await page.waitForTimeout(500);
  const popup = await openPopup(page);
  await popup.locator('#frame').click().catch(() => {});
  await page.bringToFront();
  await expect(page.locator('rav-overlay .handle')).toHaveCount(8);
  const r0 = await rect(page, '#player');
  await dragHandle(page, 'se', 160, 90);
  let r = await rect(page, '#player');
  expect([r.w, r.h, r.x, r.y]).toEqual([640, 360, r0.x, r0.y]);
  await page.screenshot({ path: path.join(ROOT, 'test-results/frame.png') });

  await dragHandle(page, 'w', -100, 0, true);
  r = await rect(page, '#player');
  expect([r.w, r.h]).toEqual([740, 360]);
  expect(Math.abs(r.x - (r0.x - 100))).toBeLessThan(1);

  await page.keyboard.press('Escape');
  await expect(page.locator('rav-overlay')).toHaveCount(0);
  await page.reload();
  await expect.poll(async () => (await rect(page, '#player')).w).toBe(740);

  await page.goto(server('/centered', 'another.test'));
  await page.waitForTimeout(800);
  expect((await rect(page, '#player')).w).toBe(480);
});

for (const [url, target] of [['/centered', '#player'], ['/clipped', '#player'], ['/iframe', '#wrap']]) {
  test(`${url}: плеер сдвигается за середину, соседи на месте, положение сохраняется`, async ({ context, server, openPopup }) => {
    const page = await context.newPage();
    await page.goto(server(url));
    await page.waitForTimeout(800);
    const r0 = await rect(page, target);
    const after = await rect(page, '#after');
    const popup = await openPopup(page);
    await popup.locator('#frame').click().catch(() => {});
    await page.bringToFront();
    const drag = async (mx, my) => {
      const r = await page.locator('rav-overlay .frame').boundingBox();
      const x = r.x + r.width / 2; const y = r.y + r.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + mx, y + my, { steps: 6 });
      await page.mouse.up();
    };
    const moved = { x: r0.x + 150, y: r0.y + 200, w: r0.w, h: r0.h };
    await drag(150, 200);
    expect(await rect(page, target)).toEqual(moved);
    expect(await rect(page, '#after')).toEqual(after);
    const visible = await page.evaluate(([s, x, y]) => Boolean(document.elementFromPoint(x, y)?.closest(s)),
      [`${target}, rav-overlay`, moved.x + moved.w - 20, moved.y + moved.h - 20]);
    expect(visible).toBe(true);

    // Изменение размера не сбрасывает положение.
    await dragHandle(page, 'se', 160, 90);
    const resized = { x: moved.x, y: moved.y, w: 640, h: 360 };
    expect(await rect(page, target)).toEqual(resized);
    await page.keyboard.press('Escape');
    await page.reload();
    await expect.poll(() => rect(page, target)).toEqual(resized);
    const onTop = await page.evaluate(([s, x, y]) => Boolean(document.elementFromPoint(x, y)?.closest(s)),
      [target, resized.x + resized.w - 5, resized.y + resized.h - 5]);
    expect(onTop).toBe(true);

    // За левый и верхний край страницы плеер не уходит.
    const again = await openPopup(page);
    await again.locator('#frame').click().catch(() => {});
    await page.bringToFront();
    await page.screenshot({ path: path.join(ROOT, 'test-results/moved.png') });
    await drag(-1500, -1500);
    expect(await rect(page, target)).toEqual({ x: 0, y: 0, w: 640, h: 360 });
    await page.locator('rav-overlay button', { hasText: 'Сбросить' }).click();
    await expect.poll(() => rect(page, target)).toEqual(r0);
  });
}

test('рамка над iframe: мышь не теряется', async ({ context, server, openPopup }) => {
  const page = await context.newPage();
  await page.goto(server('/iframe'));
  await page.waitForTimeout(800);
  const popup = await openPopup(page);
  await popup.locator('#frame').click().catch(() => {});
  await page.bringToFront();
  await dragHandle(page, 'se', 160, 90);
  await dragHandle(page, 'se', -320, -180);
  const r = await rect(page, 'iframe');
  expect([r.w, r.h]).toEqual([320, 180]);
});

test('выбор элемента на странице без видео', async ({ context, server, openPopup }) => {
  const page = await context.newPage();
  await page.goto(server('/none'));
  let popup = await openPopup(page);
  await expect(popup.locator('#status')).toContainText('Видео не найдено');
  await popup.screenshot({ path: path.join(ROOT, 'test-results/popup-none.png') });
  await popup.locator('#pick').click().catch(() => {});
  await page.bringToFront();
  await page.mouse.move(200, 100);
  await expect(page.locator('rav-overlay .label')).toContainText('canvas');
  await page.keyboard.press('Escape');
  await expect(page.locator('rav-overlay')).toHaveCount(0);

  popup = await openPopup(page);
  await popup.locator('#pick').click().catch(() => {});
  await page.bringToFront();
  await page.mouse.move(200, 100);
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('rav-overlay .label')).toContainText('div');
  await page.screenshot({ path: path.join(ROOT, 'test-results/picker.png') });
  await page.mouse.click(200, 100);
  expect(await page.evaluate(() => window.clicks)).toBe(0);
  await dragHandle(page, 'se', 200, 100);
  const size = async () => [(await rect(page, '.stage')).w, (await rect(page, 'canvas')).w, (await rect(page, 'canvas')).h];
  expect(await size()).toEqual([600, 600, 300]);
  await page.reload();
  await expect.poll(size).toEqual([600, 600, 300]);

  popup = await openPopup(page);
  await expect(popup.locator('#status')).toContainText('Выбранный элемент: 600 × 300');
  await popup.screenshot({ path: path.join(ROOT, 'test-results/popup.png') });
});

test('видео, появившееся позже, и пересозданный плеер', async ({ context, server, openPopup }) => {
  const page = await context.newPage();
  await page.goto(server('/rerender'));
  await page.waitForTimeout(500);
  await setSize(await openPopup(page), 640, 360);
  await page.evaluate(() => { slot.innerHTML = '<video style="width:480px;height:270px"></video>'; });
  await expect.poll(async () => (await rect(page, 'video')).w).toBe(640);
  await page.goto(server('/late'));
  await expect.poll(async () => page.locator('video').count()).toBe(1);
  await expect.poll(async () => (await rect(page, 'video')).w).toBe(640);
});

test('Esc посреди перетаскивания сохраняет размер и не ломает восстановление', async ({ context, server, openPopup }) => {
  const page = await context.newPage();
  await page.goto(server('/rerender'));
  await page.waitForTimeout(500);
  const popup = await openPopup(page);
  await popup.locator('#frame').click().catch(() => {});
  await page.bringToFront();
  const h = await page.locator('rav-overlay .handle[data-handle=se]').boundingBox();
  await page.mouse.move(h.x + 8, h.y + 8);
  await page.mouse.down();
  await page.mouse.move(h.x + 168, h.y + 98, { steps: 5 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.evaluate(() => { slot.innerHTML = '<video style="width:480px;height:270px"></video>'; });
  await expect.poll(async () => (await rect(page, 'video')).w).toBe(640);
});

test('видео, которое сайт обернул в плеер после загрузки', async ({ context, server, openPopup }) => {
  const page = await context.newPage();
  await page.goto(server('/wrapped'));
  await page.waitForTimeout(1200);
  await setSize(await openPopup(page), 800, 450);
  await page.bringToFront();
  await page.reload();
  await expect.poll(() => page.locator('#player').count()).toBe(1);
  await expect.poll(async () => (await rect(page, '#controls')).w).toBe(800);
  const r = await rect(page, 'video');
  expect([r.w, r.h]).toEqual([800, 450]);
});

test('полный экран и узкое окно', async ({ context, server, openPopup }) => {
  const page = await context.newPage();
  await page.goto(server('/player'));
  await page.waitForTimeout(500);
  await setSize(await openPopup(page), 1000, 500);
  await page.bringToFront();
  await page.evaluate(() => document.querySelector('video').addEventListener('click', (e) => e.target.parentElement.requestFullscreen()));
  await page.mouse.click(300, 150);
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await expect(page.locator('[data-rav-target]')).toHaveCount(0);
  await page.evaluate(() => document.exitFullscreen());
  await expect.poll(async () => (await rect(page, '#player')).w).toBe(1000);

  await page.setViewportSize({ width: 600, height: 800 });
  await expect.poll(async () => (await rect(page, '#player')).w).toBeLessThanOrEqual(600);
  await page.setViewportSize({ width: 1200, height: 800 });
  await expect.poll(async () => (await rect(page, '#player')).w).toBe(1000);
});

test('селекторы находят тот же элемент', async ({ page, server }) => {
  await page.goto(server('/shadow'));
  await page.setContent(`<div id="ok"></div><div id="p-12345"><p></p><p></p></div><i class="a"></i><i class="a b"></i>
    <section><template shadowrootmode="open"><b></b><b></b></template></section>`);
  await page.evaluate(() => { const s = document.querySelector('section'); if (!s.shadowRoot) s.attachShadow({ mode: 'open' }).innerHTML = '<b></b><b></b>'; });
  for (const f of ['finder', 'selector']) await page.evaluate(fs.readFileSync(path.join(ROOT, `src/${f}.js`), 'utf8'));
  const result = await page.evaluate(() => {
    const els = [...document.body.querySelectorAll('div,p,i,section'), ...document.querySelector('section').shadowRoot.querySelectorAll('b')];
    return els.map((el) => [RAV.selector.build(el), RAV.selector.query(RAV.selector.build(el)) === el]);
  });
  expect(result.filter(([, same]) => !same)).toEqual([]);
  expect(result[0][0]).toBe('#ok');
  expect(result[1][0]).not.toContain('12345');
});
