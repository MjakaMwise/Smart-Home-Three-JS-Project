// The control page and the 3D room in a real browser, with the rules of database.rules.json
import test, { before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { database, serve, visitor, sleep } from './helpers.mjs';

const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' };
const small = { viewport: { width: 320, height: 200 } }; // drawing 3D without a graphics card is slow

let db, site, browser;
before(async () => { db = await database('demo-home'); site = await serve(db); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await site?.close(); });
beforeEach(async () => { await db.useRules(); await db.owner('DELETE', '/'); });
afterEach(async () => { for (const context of browser.contexts()) await context.close(); });

async function openRoom(code) {
  const page = await visitor(browser, small);
  page.failed = [];
  page.on('response', answer => { if (answer.status() >= 400) page.failed.push(answer.url()); });
  await page.goto(`${site.url}/viewer.html${code ? '?room=' + code : ''}`);
  await ready(page);
  return page;
}
// Every model has arrived, and the room has told the database that it is open
const ready = page => page.waitForFunction(() => window.T && T.modelCount.loaded === T.modelCount.wanted
  && document.getElementById('loading').textContent === '' && /ready/.test(document.getElementById('state').textContent), null, { timeout: 90_000 });
async function openControls(code) {
  const page = await visitor(browser, phone);
  await page.goto(`${site.url}/control.html${code ? '?room=' + code : ''}`);
  await page.waitForSelector('[data-item=fan]:enabled');
  return page;
}
const tap = (page, item, name) => page.click(`[data-item=${item}][data-name=${name}]`);
const says = (page, words) => page.waitForFunction(words => document.getElementById('status').textContent.includes(words), words, { timeout: 30_000 });
const waitFor = (page, check, value) => page.waitForFunction(check, value, { timeout: 30_000 });

// The camera has arrived: degrees round the room, and degrees above the floor
const lookingFrom = (page, view) => waitFor(page, ([turned, height]) => {
  const now = T.looking();
  const off = Math.abs(((now.turned - turned) % 360 + 540) % 360 - 180);
  return Math.abs(now.height - height) < 0.5 && (off < 0.5 || height > 89); // straight down, every side is the same
}, view);
// How far a curtain has got: 0 is open, 1 is drawn
const curtainAt = (page, item, drawn) => waitFor(page, ([item, drawn]) => T.shown()[item] === drawn, [item, drawn]);
const isNight = page => waitFor(page, () => T.shown().day === 0 && T.lights.ceiling.intensity === 0);
const isDay = page => waitFor(page, () => T.shown().day === 1 && T.lights.ceiling.intensity > 0);
const lampIs = (page, on) => waitFor(page, on => T.shown().lamp === on && (T.lights.lampA.spot.intensity > 0) === Boolean(on), on ? 1 : 0);
const hidden = (page, wall) => page.evaluate(wall => T.objects[wall].children[0].material.opacity === 0, wall);
// Turns of the fan in one second, measured over two seconds, once it has reached its speed
const fanSpeed = async (page, wanted) => {
  if (wanted !== undefined) await waitFor(page, wanted => T.shown().fan === wanted, wanted);
  return page.evaluate(async () => {
    const frame = () => new Promise(done => requestAnimationFrame(() => done([Date.now(), myFan.rotation.y])));
    const [t0, r0] = await frame();
    await new Promise(done => setTimeout(done, 2000));
    const [t1, r1] = await frame();
    return Math.abs(r1 - r0) / (2 * Math.PI) / ((t1 - t0) / 1000);
  });
};
const about = (value, wanted) => assert.ok(Math.abs(value - wanted) < 0.25 * (wanted || 1), `${value} should be about ${wanted}`);

test('Every button on the phone moves the right thing in the room', async () => {
  const [room, controls] = await Promise.all([openRoom(), openControls()]);
  assert.deepEqual(room.failed, [], 'every file of the page exists');
  assert.deepEqual(await room.evaluate(() => T.modelCount.failed), []);
  await says(controls, 'open and listening');
  assert.deepEqual(await room.evaluate(() => T.state()), { view: 'start', curtain1: 'open', curtain2: 'open', fan: 0, lamp: false, day: true },
    'a new room is as commands.js says');
  assert.deepEqual([await hidden(room, 'frontWall'), await hidden(room, 'rightWall'), await hidden(room, 'backWall'), await hidden(room, 'leftWall')],
    [true, true, false, false], 'the two walls in front of the room are away');
  const views = { front: [0, 24], back: [180, 24], left: [-90, 24], right: [90, 24], top: [0, 89.9], start: [40, 35] };
  for (const [name, view] of Object.entries(views)) {
    await tap(controls, 'view', name);
    await lookingFrom(room, view);
    if (name === 'back') await waitFor(room, () => T.objects.backWall.children[0].material.opacity === 0 && T.objects.frontWall.children[0].material.opacity === 1);
  }
  for (const [item, model] of [['curtain1', 'myCurtain1'], ['curtain2', 'myCurtain2']]) {
    const width = () => room.evaluate(model => T.objects[model].scale.x, model);
    const open = await width();
    await tap(controls, item, 'close');
    await curtainAt(room, item, 1);
    assert.ok(await width() > open * 2, 'drawn, the cloth is much wider');
    await tap(controls, item, 'open');
    await curtainAt(room, item, 0);
    assert.equal(await width(), open);
  }
  await tap(controls, 'light', 'night');
  await isNight(room);
  await waitFor(controls, () => document.documentElement.dataset.night === 'true'); // the remote goes dark with the room
  await tap(controls, 'light', 'day');
  await isDay(room);
  await tap(controls, 'lamp', 'on');
  await lampIs(room, true);
  await tap(controls, 'lamp', 'off');
  await lampIs(room, false);
  await says(controls, 'Done');
  assert.deepEqual([...room.problems, ...controls.problems], []);
});

test('The fan keeps its speed when On is pressed again', async () => {
  const [room, controls] = await Promise.all([openRoom(), openControls()]);
  assert.equal(await fanSpeed(room), 0, 'a new room has a fan that stands still');
  for (let i = 0; i < 3; i++) {
    await tap(controls, 'fan', 'on');
    await says(controls, 'Done');
  }
  about(await fanSpeed(room, 1), 1);
  for (const [name, speed] of [['fast', 2], ['slow', 0.5], ['off', 0], ['on', 1]]) {
    await tap(controls, 'fan', name);
    await says(controls, 'Done');
    about(await fanSpeed(room, speed), speed);
  }
  await room.evaluate(() => setFanSpeed(2)); // as the README describes
  about(await fanSpeed(room, 2), 2);
});

test('A curtain that changes direction ends where the last command says', async () => {
  const room = await openRoom();
  await room.evaluate(async () => { closeCurtain1(); await new Promise(done => setTimeout(done, 700)); openCurtain1(); });
  await curtainAt(room, 'curtain1', 0);
  await sleep(500);
  await curtainAt(room, 'curtain1', 0);
});

test('After a reload the room is as it was left', async () => {
  const [room, controls] = await Promise.all([openRoom(), openControls()]);
  for (const [item, name] of [['fan', 'fast'], ['curtain1', 'close'], ['lamp', 'on'], ['light', 'night']]) {
    await tap(controls, item, name);
    await says(controls, 'Done');
  }
  await room.reload();
  await ready(room);
  await curtainAt(room, 'curtain1', 1);
  await isNight(room);
  await lampIs(room, true);
  about(await fanSpeed(room, 2), 2);
  assert.deepEqual(await room.evaluate(() => T.state()), { view: 'start', curtain1: 'close', curtain2: 'open', fan: 2, lamp: true, day: false });
  assert.deepEqual(room.problems, []);
});

test('The switches on the page of the room work, and the phone hears of them', async () => {
  const [room, controls] = await Promise.all([openRoom(), openControls()]);
  const pressed = (page, selector) => page.getAttribute(selector, 'aria-pressed');
  const onPhone = (item, name) => waitFor(controls, selector => document.querySelector(selector).getAttribute('aria-pressed') === 'true', `[data-item=${item}][data-name=${name}]`);
  // The room tells the database what it has carried out, with the time of that very command
  const told = async item => {
    for (let tries = 0; tries < 100; tries++) {
      const { data } = await db.owner('GET', '/rooms/demo');
      const at = data?.commands?.[item]?.at;
      if (at > 0 && data.viewer?.done?.[item] === at) return;
      await sleep(100);
    }
    assert.fail(`the room did not tell the database that it carried out "${item}"`);
  };

  await room.click('[data-switch=curtains]');
  assert.equal(await pressed(room, '[data-switch=curtains]'), 'true');
  await curtainAt(room, 'curtain1', 1);
  await curtainAt(room, 'curtain2', 1);
  await onPhone('curtain1', 'close');
  await onPhone('curtain2', 'close');
  await told('curtain1');
  await told('curtain2');

  await room.click('[data-switch=fan]');
  about(await fanSpeed(room, 1), 1);
  await onPhone('fan', 'on');
  await room.click('[data-switch=lamp]');
  await lampIs(room, true);
  await onPhone('lamp', 'on');
  await room.click('[data-switch=night]');
  await isNight(room);
  await onPhone('light', 'night');
  assert.equal(await room.evaluate(() => document.documentElement.dataset.night), 'true');

  // The phone turns one of them back: the switch of the room follows
  await tap(controls, 'curtain2', 'open');
  await curtainAt(room, 'curtain2', 0);
  assert.equal(await pressed(room, '[data-switch=curtains]'), 'false');
  await room.click('[data-switch=night]');
  await isDay(room);
  await onPhone('light', 'day');
  assert.deepEqual([...room.problems, ...controls.problems], []);
});

test('A room that the database refuses still obeys its own switches', async () => {
  const room = await openRoom();
  await db.closeAll();
  await room.click('[data-switch=lamp]');
  await lampIs(room, true);
  await room.click('[data-switch=curtains]');
  await curtainAt(room, 'curtain1', 1);
  assert.deepEqual(room.problems, []);
});

test('The picture follows the size of the window', async () => {
  const room = await openRoom();
  for (const [width, height] of [[480, 300], [260, 300]]) {
    await room.setViewportSize({ width, height });
    await waitFor(room, ([width, height]) => {
      const canvas = document.getElementById('c');
      return canvas.clientWidth === width && canvas.clientHeight === height && canvas.width === width && canvas.height === height;
    }, [width, height]);
  }
});

test('The room never runs code from the database', async () => {
  const code = 'window.hacked = true';
  await db.owner('PUT', '/trigger', { code, name: 'x', timestamp: Date.now() });
  await db.owner('PUT', '/rooms/demo/commands', {
    fan: { name: code, code, at: Date.now() }, lamp: { name: 'constructor', at: Date.now() },
    [`clearAllObjects`]: { name: 'on', at: Date.now() }, light: { name: 'night', code, at: Date.now() },
  });
  const room = await openRoom();
  await db.owner('PUT', '/trigger', { code, name: 'y', timestamp: Date.now() + 1000 });
  await isNight(room); // the one real command
  await sleep(1000);
  assert.equal(await room.evaluate(() => window.hacked), undefined);
  assert.ok(await room.evaluate(() => Object.keys(T.objects).length > 5));
  assert.deepEqual(await room.evaluate(() => { const { fan, lamp } = T.state(); return { fan, lamp }; }), { fan: 0, lamp: false });
  assert.deepEqual(room.problems, []);
});

test('Rooms with different codes do not disturb each other', async () => {
  const [mine, controls, others] = await Promise.all([openRoom('Mine-7x2q'), openControls('mine-7x2q'), openControls()]);
  await tap(others, 'light', 'night');
  await says(others, 'No 3D room is open');
  await tap(controls, 'lamp', 'on');
  await lampIs(mine, true);
  assert.equal(await mine.evaluate(() => T.state().day), true);
  const link = await mine.locator('#phoneLink').getAttribute('href');
  assert.equal(link, `${site.url}/control.html?room=mine-7x2q`);
});

test('The phone says whether the room is open, and what became of a command', async () => {
  const controls = await openControls('hall-1234');
  await says(controls, 'No 3D room');
  await tap(controls, 'light', 'night');
  await says(controls, 'when it opens');
  const [first, second] = await Promise.all([openRoom('hall-1234'), openRoom('hall-1234')]);
  await isNight(first);
  await says(controls, 'Done');
  await first.context().close(); // one of two is closed: the room is still open
  await sleep(1500);
  await controls.reload();
  await says(controls, 'open and listening');
  await second.context().close();
  await says(controls, 'No 3D room');
});

test('A refused command is not shown as sent', async () => {
  const controls = await openControls();
  await db.closeAll();
  await controls.click('[data-item=lamp][data-name=on]:enabled', { timeout: 3000 }).catch(() => {});
  await controls.waitForFunction(() => /not sent|cannot be controlled/.test(document.getElementById('status').textContent));
});

test('A room that cannot be drawn does not say that it is open', async () => {
  const room = await visitor(browser, small);
  await room.route(/cdn\.jsdelivr\.net/, route => route.abort());
  await room.goto(site.url + '/viewer.html');
  await room.waitForFunction(() => /could not be drawn/.test(document.getElementById('state').textContent));
  const controls = await openControls();
  await sleep(1500);
  await says(controls, 'No 3D room');
});

test('A wrong room code is explained on both pages', async () => {
  for (const file of ['viewer.html', 'control.html']) {
    const page = await visitor(browser, small);
    await page.goto(`${site.url}/${file}?room=a%20b!`);
    await page.getByText('does not work').waitFor();
    assert.equal(await page.isVisible('input[name=room]'), true);
  }
});

test('The first page opens the right page, with the room code', async () => {
  for (const [options, file] of [[phone, 'control.html'], [small, 'viewer.html']]) {
    const page = await visitor(browser, options);
    await page.goto('about:blank');
    await page.goto(`${site.url}/index.html?room=mine-7x2q`);
    await page.waitForURL(`${site.url}/${file}?room=mine-7x2q`);
    await page.goBack();
    assert.equal(page.url(), 'about:blank');
  }
});

test('On a phone every button is in reach', async () => {
  const controls = await openControls();
  assert.equal(await controls.evaluate(() => document.documentElement.scrollWidth), 390);
  for (const button of await controls.locator('.control-btn').all()) {
    const box = await button.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 390 && box.height >= 40);
  }
  await tap(controls, 'fan', 'on');
  await controls.waitForFunction(() => { // blue, although the finger was just there
    const color = name => getComputedStyle(document.querySelector(`[data-item=fan][data-name=${name}]`)).backgroundColor;
    return color('on') === 'rgb(36, 64, 255)' && color('off') === 'rgb(255, 255, 255)';
  }, null, { timeout: 5000 });
});

test('The switches of the room fit on a phone held upright', async () => {
  const room = await visitor(browser, { viewport: { width: 390, height: 700 }, hasTouch: true });
  await room.goto(site.url + '/viewer.html');
  await ready(room);
  assert.equal(await room.evaluate(() => document.documentElement.scrollWidth), 390);
  for (const button of await room.locator('[data-switch]').all()) {
    const box = await button.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 390 && box.y + box.height <= 700 && box.height >= 40);
  }
});
