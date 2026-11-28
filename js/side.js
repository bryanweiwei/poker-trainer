// Side panel: poker hand rankings, with your current hand highlighted.
import { evaluate, categoryOf, parseCards, CATEGORY } from './cards.js';
import { el, cardRow } from './ui.js';

// Strongest first.
export const RANKINGS = [
  ['Royal flush', 'Ten to ace, all one suit', 'As Ks Qs Js Ts'],
  ['Straight flush', 'Five in a row, all one suit', '9h 8h 7h 6h 5h'],
  ['Four of a kind', 'Four matching ranks', 'Qs Qh Qd Qc 4s'],
  ['Full house', 'Three of a kind plus a pair', 'Ks Kh Kd 7c 7s'],
  ['Flush', 'Five of one suit, any order', 'Ad Jd 8d 6d 2d'],
  ['Straight', 'Five in a row, mixed suits', 'Ts 9h 8d 7c 6s'],
  ['Three of a kind', 'Three matching ranks', '8s 8h 8d Kc 3s'],
  ['Two pair', 'Two different pairs', 'As Ah 9d 9c 5s'],
  ['One pair', 'Two matching ranks', 'Js Jh Ad 7c 2s'],
  ['High card', 'None of the above', 'As Jh 8d 5c 2s'],
];

// Row in RANKINGS for the best hand these cards make, or -1 with no cards.
export function rankingIndex(cards) {
  if (cards.length < 2) return -1;
  const score = evaluate(cards);
  const category = categoryOf(score);
  if (category === CATEGORY.STRAIGHT_FLUSH && ((score >> 16) & 15) === 14) return 0;
  return 9 - category;
}

const KEY = 'poker.panel';
const wide = () => window.matchMedia('(min-width: 1100px)').matches;
const settings = { show: true, side: 'right', examples: true, highlight: true };
let openOnSmall = false; // small screens start closed on every visit
let current = [];
let panel = null;
let toggle = null;

const isOpen = () => (wide() ? settings.show : openOnSmall);
function setOpen(open) {
  if (wide()) { settings.show = open; save(); } else openOnSmall = open;
  draw();
}
const save = () => localStorage.setItem(KEY, JSON.stringify(settings));

export function initSide(panelNode, toggleNode) {
  panel = panelNode;
  toggle = toggleNode;
  try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY))); } catch { /* keep defaults */ }
  toggle.addEventListener('click', () => setOpen(!isOpen()));
  window.addEventListener('resize', draw);
  draw();
}

export function setCurrentCards(cards) {
  current = cards;
  if (panel) draw();
}

function option(label, key) {
  const box = el('input', { type: 'checkbox', checked: settings[key] });
  box.addEventListener('change', () => { settings[key] = box.checked; save(); draw(); });
  return el('label', { class: 'toggle' }, box, label);
}

function draw() {
  const open = isOpen();
  toggle.setAttribute('aria-expanded', String(open));
  toggle.textContent = open ? 'Hide hand rankings' : 'Show hand rankings';
  panel.hidden = !open;
  document.body.dataset.side = settings.side;
  document.body.classList.toggle('with-side', open);
  if (!open) return;
  const mine = settings.highlight ? rankingIndex(current) : -1;
  panel.replaceChildren(
    el('div', { class: 'side-head' }, el('strong', {}, 'Hand rankings'),
      el('button', { onclick: () => setOpen(false), 'aria-label': 'Close hand rankings' }, '✕')),
    el('p', { class: 'dim small' }, 'Strongest at the top. Your best five cards count.'),
    el('ol', { class: 'ranks' }, RANKINGS.map(([title, text, example], i) => el('li', { class: i === mine ? 'mine' : '' },
      el('div', {}, el('strong', {}, title), i === mine ? el('span', { class: 'you' }, 'you have this') : null),
      el('div', { class: 'dim small' }, text),
      settings.examples ? cardRow(parseCards(example), true) : null))),
    el('div', { class: 'side-options' },
      option('Example cards', 'examples'),
      option('Highlight my hand', 'highlight'),
      el('button', { onclick: () => { settings.side = settings.side === 'right' ? 'left' : 'right'; save(); draw(); } },
        `Move to the ${settings.side === 'right' ? 'left' : 'right'}`)));
}
