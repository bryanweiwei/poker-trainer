import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poker-'));
process.env.LOG_DIR = dir;
const { server, readLog } = await import('../server.js');

const drill = (uid, updated = 1) => ({ uid, updated, kind: 'drill', hole: [0, 1], board: [], decision: { verdict: 'good' } });

test('server saves each entry once and protects other files', async (t) => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (body, headers = {}) => fetch(`${base}/api/log`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });

  let res = await (await post({ records: [drill('aaaaaaaa'), drill('bbbbbbbb')] })).json();
  assert.deepEqual(res.numbers, { aaaaaaaa: 1, bbbbbbbb: 2 });
  res = await (await post({ records: [{ ...drill('aaaaaaaa', 2), flagged: true, num: 99 }, drill('cccccccc')] })).json();
  assert.deepEqual(res.numbers, { aaaaaaaa: 1, cccccccc: 3 });
  await post({ records: [drill('aaaaaaaa', 1)] }); // stale retry must not undo the flag
  assert.equal(readLog().length, 3);
  assert.equal(readLog()[0].flagged, true);

  await post({ records: [{ uid: '../x', updated: 1 }, null, { ...drill('dddddddd'), hole: 'no' }] });
  assert.equal(readLog().length, 3);
  assert.equal((await post({ records: [] }, { Origin: 'http://evil.example' })).status, 403);
  assert.equal((await fetch(`${base}/api/log`, { method: 'POST', body: 'x' })).status, 415);
  for (const p of ['/logs/hands.jsonl', '/server.js', '/../server.js', '/.gitignore', '/js/../server.js']) {
    assert.equal((await fetch(base + p)).status, 404, p);
  }
  for (const p of ['/', '/js/app.js', '/style.css']) assert.equal((await fetch(base + p)).status, 200, p);
  const badHost = await new Promise((r) => http.get(base, { headers: { Host: 'evil.example' } }, (x) => r(x.statusCode)));
  assert.equal(badHost, 403);
});
