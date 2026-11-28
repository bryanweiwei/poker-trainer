// Serves the app on this laptop and home Wi-Fi, and saves the hand log to logs/hands.jsonl.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

const PORT = Number(process.env.PORT) || 8660;
const LOG_DIR = process.env.LOG_DIR || path.join(ROOT, 'logs');
const LOG_FILE = path.join(LOG_DIR, 'hands.jsonl');
const MAX_BODY = 512 * 1024;
const MAX_RECORD = 40 * 1024;
const MAX_RECORDS = 20000;
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };

// Only these files can ever be served.
const publicFiles = () => new Set([
  'index.html', 'style.css', 'icon.svg',
  ...fs.readdirSync(path.join(ROOT, 'js')).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`),
]);

function readLog() {
  if (!fs.existsSync(LOG_FILE)) return [];
  const out = [];
  for (const line of fs.readFileSync(LOG_FILE, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { console.error('skipping unreadable log line'); }
  }
  return out;
}

const isCards = (v) => Array.isArray(v) && v.length <= 5 && v.every((c) => Number.isInteger(c) && c >= 0 && c < 52);

function valid(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return false;
  if (typeof r.uid !== 'string' || !/^[a-z0-9-]{6,40}$/.test(r.uid)) return false;
  if (!Number.isFinite(r.updated) || !isCards(r.board)) return false;
  if (JSON.stringify(r).length > MAX_RECORD) return false;
  if (r.kind === 'drill') return isCards(r.hole) && !!r.decision;
  if (r.kind === 'hand') return Array.isArray(r.players) && Array.isArray(r.actions) && Array.isArray(r.decisions);
  return false;
}

// Insert or replace by uid and give each new record the next number.
function merge(incoming) {
  const list = readLog();
  const byUid = new Map(list.map((r, i) => [r.uid, i]));
  let next = list.reduce((m, r) => Math.max(m, r.num || 0), 0) + 1;
  const numbers = {};
  let dirty = false;
  for (const r of incoming) {
    if (!valid(r)) continue;
    const i = byUid.get(r.uid);
    if (i === undefined) {
      if (list.length >= MAX_RECORDS) continue;
      byUid.set(r.uid, list.length);
      list.push({ ...r, num: next++ });
      dirty = true;
    } else if (r.updated >= list[i].updated) {
      list[i] = { ...r, num: list[i].num };
      dirty = true;
    }
    numbers[r.uid] = list[byUid.get(r.uid)].num;
  }
  if (dirty) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(`${LOG_FILE}.tmp`, list.map((r) => JSON.stringify(r)).join('\n') + '\n');
    fs.renameSync(`${LOG_FILE}.tmp`, LOG_FILE);
  }
  return numbers;
}

const send = (res, code, body, type = 'text/plain') => {
  res.writeHead(code, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
};

// Accept only local names and addresses, so other websites cannot reach this through DNS tricks.
const localHost = (host = '') => /^(localhost|127\.0\.0\.1|(\d{1,3}\.){3}\d{1,3}|[a-z0-9-]+\.local)(:\d+)?$/i.test(host);

const server = http.createServer((req, res) => {
  if (!localHost(req.headers.host)) return send(res, 403, 'forbidden');
  const url = req.url.split('?')[0];
  if (req.method === 'POST' && url === '/api/log') {
    const origin = req.headers.origin;
    if (origin && origin !== `http://${req.headers.host}`) return send(res, 403, 'forbidden');
    if (!String(req.headers['content-type']).startsWith('application/json')) return send(res, 415, 'json only');
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { send(res, 413, 'too large'); req.destroy(); } else chunks.push(c);
    });
    req.on('end', () => {
      if (size > MAX_BODY) return;
      let records;
      try { records = JSON.parse(Buffer.concat(chunks).toString()).records; } catch { return send(res, 400, 'bad json'); }
      if (!Array.isArray(records)) return send(res, 400, 'bad request');
      try {
        send(res, 200, JSON.stringify({ numbers: merge(records) }), 'application/json');
      } catch (err) {
        console.error(err);
        send(res, 500, 'could not save');
      }
    });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed');
  const file = url === '/' ? 'index.html' : url.slice(1);
  if (!publicFiles().has(file)) return send(res, 404, 'not found');
  send(res, 200, fs.readFileSync(path.join(ROOT, file)), TYPES[path.extname(file)]);
});

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Poker trainer: http://localhost:${PORT}`);
    for (const list of Object.values(os.networkInterfaces())) {
      for (const a of list || []) if (a.family === 'IPv4' && !a.internal) console.log(`On home Wi-Fi: http://${a.address}:${PORT}`);
    }
  });
}

export { server, merge, readLog };
