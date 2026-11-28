// Small rendering helpers. Text is always inserted as text, never as HTML.
import { rankOf, suitOf, rankChar, SUIT_SYMBOLS } from './cards.js';
import { copyText, flagRecord, refOf, onLogChange } from './log.js';

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v === null || v === undefined) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'class') node.className = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export function card(c, mini = false) {
  const cls = `card${mini ? ' mini' : ''}`;
  if (c === null || c === undefined) return el('span', { class: `${cls} back`, 'aria-label': 'hidden card' });
  const red = suitOf(c) === 1 || suitOf(c) === 2;
  return el('span', { class: `${cls}${red ? ' red' : ''}` },
    el('span', {}, rankChar(rankOf(c)).replace('T', '10')), el('span', {}, SUIT_SYMBOLS[suitOf(c)]));
}

export const cardRow = (cards, mini) => el('div', { class: 'cards' }, cards.map((c) => card(c, mini)));

// The exact figures, for anyone who wants them.
function numberLines(n = {}) {
  const p = (x) => `${Math.round(x * 100)}%`;
  return [
    n.need !== undefined && `Needed to break even: ${p(n.need)}`,
    n.foldChance !== undefined && `Chance everyone folds: ${p(n.foldChance)}`,
    n.equity !== undefined && `Chance to win${n.foldChance !== undefined ? ' if called' : ''}: ${p(n.equity)}`,
  ].filter(Boolean);
}

export function feedback(verdict, title, reason, numbers) {
  const lines = numberLines(numbers);
  return el('div', { class: `feedback ${verdict}` },
    el('div', {}, el('span', { class: `verdict ${verdict}` }, verdict), ` · ${title}`),
    el('p', {}, reason),
    lines.length ? el('details', {}, el('summary', {}, 'Show the numbers'), lines.map((l) => el('div', { class: 'small dim' }, l))) : null);
}

// Keeps a "#42" label current once the laptop assigns the number.
const live = new Set();
onLogChange(() => {
  for (const item of live) {
    if (!item.node.isConnected) live.delete(item);
    else item.node.textContent = refOf(item.record);
  }
});
export function refLabel(record) {
  const node = el('strong', {}, refOf(record));
  live.add({ node, record });
  return node;
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Plain http over Wi-Fi has no clipboard API.
    const box = el('textarea', {});
    box.value = text;
    document.body.append(box);
    box.select();
    const ok = document.execCommand('copy');
    box.remove();
    return ok;
  }
}

// Flag + note + copy controls for one log entry.
export function logTools(record) {
  const wrap = el('div', {});
  const draw = () => {
    const note = el('textarea', { rows: 2, maxlength: 500, placeholder: 'Optional note: what confused you?', 'aria-label': 'Note' });
    note.value = record.note || '';
    note.addEventListener('change', () => flagRecord(record, true, note.value));
    const copyButton = el('button', {
      onclick: async () => { copyButton.textContent = (await copy(copyText(record))) ? 'Copied' : 'Could not copy'; },
    }, 'Copy for Claude');
    wrap.replaceChildren(
      el('div', { class: 'row' },
        el('button', { onclick: () => { flagRecord(record, !record.flagged, note.value); draw(); } },
          record.flagged ? '★ Flagged' : '☆ Flag'),
        copyButton,
        el('span', { class: 'dim small' }, 'Saved as ', refLabel(record))),
      record.flagged ? note : '');
  };
  draw();
  return wrap;
}
