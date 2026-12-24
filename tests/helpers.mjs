// Shared by the tests. Everything runs on this computer: the pages are served from this
// folder, and the address of the database is replaced by the Firebase emulator.
import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if (!host) throw new Error('The Firebase emulator is not running. Start the tests with "npm test" in the folder "tests".');

export const NOW = { '.sv': 'timestamp' };
export const sleep = ms => new Promise(done => setTimeout(done, ms));

// A database of its own for each test file, with the rules of this repo
export async function database(name) {
  const address = (path, query = '') => `http://${host}${path}.json?ns=${name}${query}`;
  const owner = { Authorization: 'Bearer owner' }; // the emulator lets this pass all rules
  const send = async (headers, method, path, body, query) => {
    const answer = await fetch(address(path, query), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { ok: answer.ok, status: answer.status, data: await answer.json() };
  };
  const setRules = async rules => {
    const answer = await fetch(address('/.settings/rules'), { method: 'PUT', headers: owner, body: rules });
    if (!answer.ok) throw new Error('The rules were refused: ' + await answer.text());
  };
  const db = {
    name,
    // What anybody on the internet can do: every request goes through the rules
    get: (path, query) => send({}, 'GET', path, undefined, query),
    put: (path, body) => send({}, 'PUT', path, body),
    patch: (path, body) => send({}, 'PATCH', path, body),
    remove: path => send({}, 'DELETE', path),
    // What only the owner can do in the Firebase console
    owner: (method, path, body) => send(owner, method, path, body),
    useRules: async () => setRules(await readFile(path.join(root, 'database.rules.json'), 'utf8')),
    closeAll: () => setRules('{"rules":{".read":false,".write":false}}'),
  };
  await db.useRules();
  await db.owner('DELETE', '/');
  return db;
}

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary' };
export async function serve(db) {
  const server = http.createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    const file = path.join(root, path.normalize(decodeURIComponent(pathname === '/' ? '/index.html' : pathname)));
    try {
      let content = await readFile(file);
      const type = types[path.extname(file)] || 'application/octet-stream';
      if (type.startsWith('text/')) {
        content = content.toString().replace(/https:\/\/[\w-]+\.firebaseio\.com/g, `http://${host}/?ns=${db.name}`);
      }
      response.writeHead(200, { 'Content-Type': type }).end(content);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(done => server.close(done)) };
}

// A browser window of its own. Requests to a hosted database are stopped, whatever happens.
export async function visitor(browser, options = {}) {
  const context = await browser.newContext({ locale: 'en-GB', timezoneId: 'Africa/Nairobi', ...options });
  await context.route(/firebaseio\.com|firebasedatabase\.app/, route => route.abort());
  await context.routeWebSocket(/firebaseio\.com|firebasedatabase\.app/, socket => socket.close());
  const page = await context.newPage();
  page.problems = [];
  page.on('pageerror', error => page.problems.push(error.message));
  return page;
}
