// Hand log: kept in the browser, and copied to logs/hands.jsonl when served by server.js.
import { cardsStr } from './cards.js';

const KEY = 'poker.log';
const SEQ = 'poker.seq';
const DEVICE = 'poker.device';
export const KEEP = 1500;

const store = () => globalThis.localStorage;
const read = (k, fallback) => {
  try { return JSON.parse(store().getItem(k)) ?? fallback; } catch { return fallback; }
};
const write = (k, v) => {
  try { store().setItem(k, JSON.stringify(v)); return true; } catch { return false; }
};

let records = null;
let listeners = [];
export const onLogChange = (fn) => { listeners.push(fn); };
const changed = () => listeners.forEach((fn) => fn());

export function allRecords() {
  if (!records) records = read(KEY, []);
  return records;
}

function deviceLetter() {
  let d = read(DEVICE, null);
  if (!d) {
    d = 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 23)];
    write(DEVICE, d);
  }
  return d;
}

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// Short name shown on screen. The laptop's server hands out plain numbers.
export const refOf = (r) => (r.num ? `#${r.num}` : r.ref);

function persist() {
  let list = allRecords();
  if (list.length > KEEP) list = records = list.slice(-KEEP);
  // If storage is full, drop the oldest entries already saved on the laptop.
  while (!write(KEY, list) && list.length > 50) list = records = list.slice(100);
}

export function saveRecord(rec) {
  const list = allRecords();
  if (!rec.uid) {
    const n = read(SEQ, 0) + 1;
    write(SEQ, n);
    rec.uid = uid();
    rec.ref = `${deviceLetter()}-${n}`;
    rec.time = new Date().toISOString();
  }
  rec.updated = Date.now();
  rec.synced = false;
  const i = list.findIndex((r) => r.uid === rec.uid);
  if (i >= 0) list[i] = rec; else list.push(rec);
  persist();
  changed();
  sync();
  return rec;
}

export function flagRecord(rec, flagged, note = '') {
  rec.flagged = flagged;
  rec.note = flagged ? note.slice(0, 500) : '';
  return saveRecord(rec);
}

export let serverState = 'unknown'; // 'saving' (laptop log reachable) | 'offline'
let syncing = false;
let again = false;

export async function sync() {
  if (typeof location === 'undefined' || !location.protocol.startsWith('http')) return;
  if (location.hostname.endsWith('github.io')) { serverState = 'offline'; return; }
  if (syncing) { again = true; return; }
  syncing = true;
  try {
    const pending = allRecords().filter((r) => !r.synced).slice(0, 25);
    const sent = pending.map((r) => ({ uid: r.uid, updated: r.updated }));
    const res = await fetch('api/log', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ records: pending.map(({ synced, ...r }) => r) }),
    });
    if (!res.ok) throw new Error(String(res.status));
    const { numbers } = await res.json();
    for (const s of sent) {
      const r = allRecords().find((x) => x.uid === s.uid);
      if (!r || !numbers[s.uid]) continue;
      r.num = numbers[s.uid];
      if (r.updated === s.updated) r.synced = true;
    }
    persist();
    serverState = 'saving';
    if (pending.length === 25) again = true;
  } catch {
    serverState = 'offline';
    again = false;
  } finally {
    syncing = false;
    changed();
    if (again) { again = false; sync(); }
  }
}

// ---------- Readable text ----------

const name = (r, seat) => (seat === r.heroSeat ? 'You' : r.players[seat].name);

function adviceLine(d) {
  return `You chose ${d.choice.toUpperCase()}. Coach: ${d.verdict}, preferred ${d.best}${d.close?.length ? ` (also ok: ${d.close.join(', ')})` : ''}. ${d.reason}`;
}

export function formatRecord(r) {
  const out = [];
  const head = `Poker ${r.kind === 'hand' ? 'hand' : 'drill'} ${refOf(r)} (${r.time?.slice(0, 16).replace('T', ' ')} UTC)`;
  out.push(head);
  if (r.flagged) out.push(`Flagged. My note: ${r.note || '(none)'}`);
  if (r.kind === 'drill') {
    out.push(`Drill: ${r.skill}`);
    out.push(`My cards: ${cardsStr(r.hole)}${r.board.length ? ` | Board: ${cardsStr(r.board)}` : ''}${r.position ? ` | Seat: ${r.position}` : ''}`);
    out.push(`Situation: ${r.story} ${r.question}`);
    for (const t of r.thinking || []) out.push(`  Thinking: "${t.ask}" I said "${t.choice}" (${t.right ? 'right' : 'wrong'}). ${t.why}`);
    out.push(adviceLine(r.decision));
    return out.join('\n');
  }
  out.push(`Blinds ${r.blinds.join('/')}. My seat: ${r.players[r.heroSeat].position}. My cards: ${cardsStr(r.players[r.heroSeat].hole)}`);
  out.push('Players: ' + r.players.map((p, i) => `${name(r, i)} (${p.position}, ${p.stack} chips${p.style ? `, ${p.style}` : ''})`).join('; '));
  const boardAt = { preflop: 0, flop: 3, turn: 4, river: 5 };
  let street = '';
  let decision = 0;
  for (const a of r.actions) {
    if (a.street !== street) {
      street = a.street;
      const n = boardAt[street];
      out.push(`-- ${street.toUpperCase()}${n ? `: ${cardsStr(r.board.slice(0, n))}` : ''} --`);
    }
    const amount = a.to ? ` to ${a.to}` : a.amount ? ` ${a.amount}` : '';
    out.push(`${name(r, a.seat)}: ${a.type}${amount}${a.allIn ? ' (all-in)' : ''}${a.potBefore !== undefined ? ` [pot before ${a.potBefore}]` : ''}`);
    if (a.seat === r.heroSeat && a.potBefore !== undefined) {
      const d = r.decisions[decision++];
      if (d) out.push(`  > ${adviceLine(d)}`);
    }
  }
  if (r.result) {
    out.push(`Final board: ${cardsStr(r.board) || '(no flop)'}`);
    out.push(`Result for me: ${r.result.net >= 0 ? '+' : ''}${r.result.net} chips.`);
    out.push('Opponent cards (hidden from me when I decided): ' + r.players
      .map((p, i) => (i === r.heroSeat ? null : `${p.name} ${cardsStr(p.hole)}${r.result.showed.includes(i) ? ' (shown)' : p.folded ? ' (folded, never shown)' : ' (never shown)'}`))
      .filter(Boolean).join('; '));
  } else {
    out.push('(Hand not finished.)');
  }
  return out.join('\n');
}

export const copyText = (r) =>
  `Please explain my decisions in this poker hand in plain English. Say if you disagree with the app's coach. Judge each decision only on what I could see then.\n\n${formatRecord(r)}`;
