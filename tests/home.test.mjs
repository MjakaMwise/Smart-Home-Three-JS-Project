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
const ready = page => page.waitForFunction(() => ['openCurtain1', 'openCurtain2', 'openCurtain3', 'fanOn', 'lampAOn'].every(name => window[name])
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

const cameraAt = (page, position) => waitFor(page, ([x, y, z]) => {
  const at = T.activeCamera.position;
  return Math.hypot(at.x - x, at.y - y, at.z - z) < 0.5;
}, position);
const curtainAt = (page, name, x) => waitFor(page, ([name, x]) => Math.abs(T.objects[name].position.x - x) < 0.01, [name, x]);
// Turns of the fan in one second, measured over two seconds
const fanSpeed = page => page.evaluate(async () => {
  const frame = () => new Promise(done => requestAnimationFrame(() => done([Date.now(), myFan.rotation.y])));
  const [t0, r0] = await frame();
  await new Promise(done => setTimeout(done, 2000));
  const [t1, r1] = await frame();
  return (r1 - r0) / (2 * Math.PI) / ((t1 - t0) / 1000);
});
const about = (value, wanted) => assert.ok(Math.abs(value - wanted) < 0.25 * (wanted || 1), `${value} should be about ${wanted}`);

test('Every button on the phone moves the right thing in the room', async () => {
  const [room, controls] = await Promise.all([openRoom(), openControls()]);
  assert.deepEqual(room.failed, [], 'every file of the page exists');
  await says(controls, 'open and listening');
  const views = { front: [0, 32, 30], back: [0, 32, -30], left: [-30, 10, 0], right: [30, 32, 0], top: [0, 40, 0], start: [-25, 32, -1] };
  for (const [name, position] of Object.entries(views)) {
    await tap(controls, 'view', name);
    await cameraAt(room, position);
  }
  for (const [item, model, open, closed] of [['curtain1', 'myCurtain', 0, 5.6], ['curtain2', 'myCurtain2', -15.7, -10.7], ['curtain3', 'myCurtain3', 45, 53]]) {
    await tap(controls, item, 'open');
    await curtainAt(room, model, open);
    await tap(controls, item, 'close');
    await curtainAt(room, model, closed);
  }
  await tap(controls, 'light', 'night');
  await waitFor(room, () => T.lights.ambient.intensity === 0);
  await tap(controls, 'light', 'day');
  await waitFor(room, () => T.lights.ambient.intensity > 0);
  await tap(controls, 'lamp', 'on');
  await waitFor(room, () => T.lights.lampA.spot.intensity > 0);
  await tap(controls, 'lamp', 'off');
  await waitFor(room, () => T.lights.lampA.spot.intensity === 0);
  await says(controls, 'Done');
  assert.deepEqual([...room.problems, ...controls.problems], []);
});

test('The fan keeps its speed when On is pressed again', async () => {
  const [room, controls] = await Promise.all([openRoom(), openControls()]);
  for (let i = 0; i < 3; i++) {
    await tap(controls, 'fan', 'on');
    await says(controls, 'Done');
  }
  await sleep(3000); // the fan starts slowly
  about(await fanSpeed(room), 1);
  for (const [name, speed] of [['fast', 2], ['slow', 0.5], ['off', 0], ['on', 1]]) {
    await tap(controls, 'fan', name);
    await says(controls, 'Done');
    about(await fanSpeed(room), speed);
  }
  await room.evaluate(() => setFanSpeed(2)); // as the README describes
  about(await fanSpeed(room), 2);
});

test('A curtain that changes direction ends where the last command says', async () => {
  const room = await openRoom();
  await room.evaluate(async () => { openCurtain1(); await new Promise(done => setTimeout(done, 1500)); closeCurtain1(); });
  await curtainAt(room, 'myCurtain', 5.6);
  await sleep(500);
  await curtainAt(room, 'myCurtain', 5.6);
});

test('After a reload the room is as it was left', async () => {
  const [room, controls] = await Promise.all([openRoom(), openControls()]);
  for (const [item, name] of [['fan', 'off'], ['curtain1', 'open'], ['lamp', 'on'], ['light', 'night']]) {
    await tap(controls, item, name);
    await says(controls, 'Done');
  }
  await room.reload();
  await ready(room);
  await curtainAt(room, 'myCurtain', 0);
  await waitFor(room, () => T.lights.ambient.intensity === 0 && T.lights.lampA.spot.intensity > 0);
  assert.equal(await fanSpeed(room), 0);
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
  await waitFor(room, () => T.lights.ambient.intensity === 0); // the one real command
  await sleep(1000);
  assert.equal(await room.evaluate(() => window.hacked), undefined);
  assert.ok(await room.evaluate(() => Object.keys(T.objects).length > 5));
  assert.deepEqual(room.problems, []);
});

test('Rooms with different codes do not disturb each other', async () => {
  const [mine, controls, others] = await Promise.all([openRoom('Mine-7x2q'), openControls('mine-7x2q'), openControls()]);
  await tap(others, 'light', 'night');
  await says(others, 'No 3D room is open');
  await tap(controls, 'lamp', 'on');
  await waitFor(mine, () => T.lights.lampA.spot.intensity > 0);
  assert.ok(await mine.evaluate(() => T.lights.ambient.intensity > 0));
  const link = await mine.locator('#phoneLink').getAttribute('href');
  assert.equal(link, `${site.url}/control.html?room=mine-7x2q`);
});

test('The phone says whether the room is open, and what became of a command', async () => {
  const controls = await openControls('hall-1234');
  await says(controls, 'No 3D room');
  await tap(controls, 'light', 'night');
  await says(controls, 'when it opens');
  const [first, second] = await Promise.all([openRoom('hall-1234'), openRoom('hall-1234')]);
  await waitFor(first, () => T.lights.ambient.intensity === 0);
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
  await tap(controls, 'fan', 'off');
  await controls.waitForFunction(() => { // green, although the finger was just there
    const color = name => getComputedStyle(document.querySelector(`[data-item=fan][data-name=${name}]`)).backgroundColor;
    return color('off') === 'rgb(46, 125, 50)' && color('on') === 'rgb(255, 255, 255)';
  }, null, { timeout: 5000 });
});
