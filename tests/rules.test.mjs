// database.rules.json, seen from outside: what strangers can do and what they cannot.
// This file and the rules are the same in Nale and in Smart-Home-Three-JS-Project.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { database, NOW } from './helpers.mjs';

let db;
before(async () => { db = await database('demo-rules'); });

const allowed = async (request, what) => { const answer = await request; assert.ok(answer.ok, `should be allowed: ${what}`); return answer.data; };
const refused = async (request, what) => assert.ok(!(await request).ok, `should be refused: ${what}`);

const letters = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz';
const newId = () => '-' + Array.from({ length: 19 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
const message = (name, text = 'Hello') => ({ name, message: text, timestamp: NOW });
const send = body => db.put('/chats/' + newId(), body);

// Holding a name, the way nale.js does it
const amina = 'aminaaminaaminaaminaaaaa', stranger = 'strangerstrangerstranger';
const hold = (token, seen = NOW) => ({ token, seen, proof: { [token]: NOW } });
const sendAs = (name, key, token) => db.patch('/', { ['chats/' + newId()]: message(name), ['chatNames/' + key]: hold(token) });
const command = name => ({ name, at: NOW });

test('Everything outside the two demos is closed', async () => {
  await db.owner('PUT', '/something', { inside: 1 });
  for (const path of ['/', '/something', '/something/inside', '/somethingNew', '/chatNames', '/rooms']) {
    await refused(db.get(path), 'read ' + path);
    await refused(db.get(path, '&shallow=true'), 'list ' + path);
    await refused(db.get(path, '&orderBy="$key"&limitToLast=1'), 'read the last of ' + path);
    await refused(db.put(path, { x: 1 }), 'write ' + path);
    await refused(db.remove(path), 'delete ' + path);
  }
  await refused(db.patch('/', { ['chats/' + newId()]: message('Free'), 'something/inside': 2 }), 'something else together with a message');
  assert.deepEqual(await allowed(db.owner('GET', '/something'), 'owner'), { inside: 1 });
});

test('The chat gives out the newest 300 messages and no more', async () => {
  await allowed(send(message('Free')), 'a message');
  await allowed(db.get('/chats', '&orderBy="timestamp"&limitToLast=300'), 'the newest 300 by time');
  await allowed(db.get('/chats', '&orderBy="$key"&limitToLast=300'), 'the newest 300 by key');
  await refused(db.get('/chats'), 'the whole chat');
  await refused(db.get('/chats', '&orderBy="timestamp"&limitToLast=301'), '301 messages');
  await refused(db.get('/chats', '&orderBy="$key"&limitToFirst=10'), 'the oldest messages');
  await refused(db.get('/chats', '&shallow=true'), 'a list of all messages');
});

test('A message needs the right shape', async () => {
  for (const name of ["O'Brien", 'Mũgo wa Njeri', 'J. K. Otieno', 'አማርኛ', 'Lesh 😀', 'Tom & Jerry', 'x'.repeat(15)]) {
    await allowed(send(message(name)), 'the name ' + name);
  }
  for (const name of ['', ' ', ' Amina', 'Amina ', 'Ami  na', 'x'.repeat(16), '<b>Amina</b>', 'a>b', 'a/b', 'a.b/c', 'a#b', 'a$b', 'a[b', 'a]b', 5, true, { a: 1 }, ['a']]) {
    await refused(send(message(name)), 'the name ' + JSON.stringify(name));
  }
  await allowed(send(message('Free', 'x'.repeat(1000))), '1000 characters');
  await allowed(send(message('Free', '<script>alert(1)</script>')), 'code as text, the page shows it as text');
  for (const text of ['', '   ', 'x'.repeat(1001), 5, true, { a: 1 }]) {
    await refused(send(message('Free', text)), 'the text ' + JSON.stringify(text).slice(0, 20));
  }
  await refused(send({ name: 'Free', message: 'Hello' }), 'no time');
  await refused(send({ name: 'Free', timestamp: NOW }), 'no text');
  await refused(send({ message: 'Hello', timestamp: NOW }), 'no name');
  await refused(send({ ...message('Free'), timestamp: Date.now() - 60_000 }), 'a time in the past');
  await refused(send({ ...message('Free'), timestamp: Date.now() + 9e9 }), 'a time in the future');
  await refused(send({ ...message('Free'), extra: 'x' }), 'something extra');
  await refused(send('Hello'), 'only a text');
  // A priority would keep a message at the end of the list for ever, or hide a lot of data
  await refused(send({ ...message('Free'), '.priority': 'zzz' }), 'a priority');
  await refused(send({ ...message('Free'), message: { '.value': 'Hello', '.priority': 'zzz' } }), 'a priority on the text');
  for (const id of ['mine', 'zzzzzzzzzzzzzzzzzzzz', newId() + 'x', newId() + '/deeper']) {
    await refused(db.put('/chats/' + id, message('Free')), 'the place ' + id);
  }
});

test('Nobody can change or delete a message', async () => {
  const id = newId();
  await allowed(db.put('/chats/' + id, message('Free', 'First')), 'a message');
  await refused(db.put('/chats/' + id, message('Free', 'Second')), 'write over it');
  await refused(db.put(`/chats/${id}/message`, 'Second'), 'change the text');
  await refused(db.put(`/chats/${id}/name`, 'Other'), 'change the name');
  await refused(db.remove(`/chats/${id}/message`), 'delete the text');
  await refused(db.remove('/chats/' + id), 'delete the message');
  await refused(db.patch('/', { ['chats/' + id]: null }), 'delete it another way');
  await refused(db.remove('/chats'), 'delete the chat');
  await refused(db.put('/chats', {}), 'empty the chat');
  assert.equal(await allowed(db.owner('GET', `/chats/${id}/message`), 'owner'), 'First');
});

test('Nobody can take or use a name that is in use', async () => {
  await allowed(db.put('/chatNames/amina', hold(amina)), 'take a free name');
  await allowed(sendAs('Amina', 'amina', amina), 'a message with the own name');
  await allowed(db.put('/chatNames/amina', hold(amina)), 'a sign of life');

  await refused(db.put('/chatNames/amina', hold(stranger)), 'take the name');
  for (const name of ['Amina', 'amina', 'AMINA']) {
    await refused(send(message(name)), 'write as ' + name);
    await refused(sendAs(name, 'amina', stranger), `write as ${name} with another token`);
    await refused(db.patch('/', { ['chats/' + newId()]: message(name), 'chatNames/somebody': hold(stranger) }), `write as ${name} with the token of another name`);
  }
  await refused(db.put('/chatNames/amina/token', stranger), 'change the token');
  await refused(db.put('/chatNames/amina/seen', NOW), 'a sign of life without the token');
  await refused(db.put('/chatNames/amina/seen', 0), 'give the name free');
  await refused(db.put('/chatNames/amina/proof/' + stranger, NOW), 'another proof');
  await refused(db.remove('/chatNames/amina'), 'delete the name');
  await refused(db.remove('/chatNames/amina/token'), 'delete the token');
  for (const path of ['', '/token', '/proof', '/seen']) await refused(db.get('/chatNames/amina' + path), 'read ' + (path || 'the name'));

  // A name with a dot is kept with a comma, because the database allows no dot there
  await allowed(db.put('/chatNames/j, k,', hold(amina)), 'take J. K.');
  await refused(send(message('J. K.')), 'write as J. K.');
  await allowed(sendAs('J. K.', 'j, k,', amina), 'the holder writes as J. K.');
});

test('A stranger cannot slip in at the moment of a sign of life', async () => {
  await allowed(db.put('/chatNames/busy', hold(amina)), 'take a free name');
  let slipped = 0;
  for (let round = 0; round < 25; round++) {
    const [, ...strangers] = await Promise.all([db.put('/chatNames/busy', hold(amina)),
      ...Array.from({ length: 6 }, () => send(message('Busy'))), db.put('/chatNames/busy', hold(stranger))]);
    slipped += strangers.filter(answer => answer.ok).length;
  }
  assert.equal(slipped, 0);
});

test('A name is free again after leaving, or after 3 minutes without a sign of life', async () => {
  await allowed(db.put('/chatNames/otieno', hold(amina)), 'take a free name');
  await allowed(db.put('/chatNames/otieno', hold(amina, 0)), 'leave');
  await allowed(db.put('/chatNames/otieno', hold(stranger)), 'somebody else takes it');
  await refused(db.put('/chatNames/otieno', hold(amina)), 'the one who left wants it back');

  await db.owner('PUT', '/chatNames/otieno/seen', Date.now() - 2 * 60_000);
  await refused(db.put('/chatNames/otieno', hold(amina)), 'take it after 2 minutes');
  await db.owner('PUT', '/chatNames/otieno/seen', Date.now() - 3 * 60_000 - 1000);
  await allowed(db.put('/chatNames/otieno', hold(amina)), 'take it after 3 minutes');

  await refused(db.put('/chatNames/Otieno', hold(amina)), 'a second place for the same name');
  await refused(db.put('/chatNames/' + 'x'.repeat(16), hold(amina)), 'a name that is too long');
  await refused(db.put('/chatNames/short', hold('1234')), 'a token that can be guessed');
  await refused(db.put('/chatNames/extra', { ...hold(amina), extra: 1 }), 'something extra');
  await refused(db.put('/chatNames/later', hold(amina, Date.now() + 9e9)), 'hold a name for years');
  await refused(db.put('/chatNames/proofs', { ...hold(amina), proof: { [amina]: NOW, [stranger]: NOW } }), 'two proofs');
});

test('A room accepts only the commands on the list', async () => {
  const list = {
    view: ['start', 'front', 'top', 'left', 'right', 'back'],
    curtain1: ['open', 'close'], curtain2: ['open', 'close'], curtain3: ['open', 'close'],
    fan: ['on', 'slow', 'fast', 'off'], lamp: ['on', 'off'], light: ['day', 'night'],
  };
  for (const [item, names] of Object.entries(list)) {
    for (const name of names) await allowed(db.put(`/rooms/my-room/commands/${item}`, command(name)), `${item} ${name}`);
  }
  for (const [item, name] of [['fan', 'open'], ['fan', 'ON'], ['fan', 'on '], ['fan', 'fanOff()'], ['fan', 'alert(1)'], ['fan', ''], ['fan', 5], ['fan', true], ['fan', { on: 1 }],
    ['curtain4', 'open'], ['door', 'open'], ['__proto__', 'on'], ['constructor', 'on'], ['view front', 'on'], ['code', 'on']]) {
    await refused(db.put(`/rooms/my-room/commands/${item}`, command(name)), `${item} ${JSON.stringify(name)}`);
  }
  const fan = '/rooms/my-room/commands/fan';
  await refused(db.put(fan, 'on'), 'only a name');
  await refused(db.put(fan, { name: 'on' }), 'no time');
  await refused(db.put(fan, { name: 'on', at: 1 }), 'an old time');
  await refused(db.put(fan, { ...command('on'), code: 'alert(1)' }), 'code');
  await refused(db.put(fan, { ...command('on'), '.priority': 'x' }), 'a priority');
  await refused(db.put(fan + '/name', 'on'), 'a name without a new time');
  await refused(db.remove(fan), 'delete a command');
  await refused(db.remove('/rooms/my-room/commands'), 'delete all commands');
  await refused(db.remove('/rooms/my-room'), 'delete the room');
  await refused(db.put('/rooms/my-room', { commands: { fan: command('on') } }), 'replace the room');
  await refused(db.put('/rooms/my-room/other', 1), 'something else in the room');
});

test('A room is found only by its code', async () => {
  await allowed(db.put('/rooms/kitchen-7x2q/commands/fan', command('off')), 'a command');
  const room = await allowed(db.get('/rooms/kitchen-7x2q'), 'read a room whose code you know');
  assert.equal(room.commands.fan.name, 'off');
  for (const code of ['abc', 'x'.repeat(41), 'Kitchen', 'my room', 'my_room', 'room!', 'küche']) {
    const path = '/rooms/' + encodeURIComponent(code);
    await refused(db.put(path + '/commands/fan', command('off')), 'the code ' + code);
    await refused(db.get(path), 'read with the code ' + code);
  }
});

test('A room can say that it is open and what it has done', async () => {
  const viewer = '/rooms/hall-1234/viewer';
  await allowed(db.put('/rooms/hall-1234/commands/fan', command('off')), 'a command');
  const at = await allowed(db.get('/rooms/hall-1234/commands/fan/at'), 'its time');
  await allowed(db.patch(viewer, { seen: NOW }), 'open');
  await allowed(db.patch(viewer, { seen: NOW, 'done/fan': at }), 'done');
  await allowed(db.patch(viewer, { seen: 0 }), 'closed');
  await refused(db.patch(viewer, { seen: Date.now() + 9e9 }), 'open for years');
  await refused(db.patch(viewer, { seen: NOW, 'done/fan': at + 9e9 }), 'a command from the future');
  await refused(db.patch(viewer, { seen: NOW, 'done/lamp': at }), 'a command that nobody sent');
  await refused(db.patch(viewer, { seen: NOW, extra: 'x' }), 'something extra');
  await refused(db.put(viewer, 'open'), 'only a text');
  await refused(db.remove(viewer), 'delete it');
});
