import { createTable, startHand, act, legalActions, potSize, STREETS } from './engine.js';
import { botAction } from './bots.js';
import { coachSpot, gradeAction, adviceWords, CHOICE_WORDS } from './coach.js';
import { STYLES } from './strategy.js';
import { saveRecord } from './log.js';
import { el, cardRow, feedback, logTools } from './ui.js';
import { setCurrentCards } from './side.js';
import { seatHelp } from './seats.js';

const BOT_DELAY = 650;
const SEATS = [
  { name: 'You', hero: true },
  { name: 'Ana', style: 'caller' },
  { name: 'Ben', style: 'raiser' },
  { name: 'Cy', style: 'tight' },
  { name: 'Dee', style: 'solid' },
  { name: 'Eli', style: 'caller' },
];

// Kept between visits to this screen, so leaving does not lose the hand.
let table = null;
let record = null;
let advice = null;
let timer = null;
let root = null;
const hintsOn = () => localStorage.getItem('poker.hints') !== 'off';

export function tableView(node) {
  root = node;
  if (!table) {
    table = createTable({ players: SEATS.map((s) => ({ ...s })) });
    deal();
  } else {
    render();
    step();
  }
  return () => { clearTimeout(timer); timer = null; root = null; };
}

function deal() {
  advice = null;
  startHand(table);
  const h = table.hand;
  record = {
    kind: 'hand', heroSeat: 0, blinds: [table.smallBlind, table.bigBlind],
    players: table.players.map((p, i) => ({
      name: p.name, style: p.style, position: h.seats[i].position, stack: h.seats[i].startStack,
      hole: p.hero ? h.seats[i].hole : [], folded: false,
    })),
    board: [], actions: [], decisions: [], result: null,
  };
  sync();
  render();
  step();
}

// Copy the live hand into the log entry. Opponent cards are only added once the hand is over.
function sync() {
  const h = table.hand;
  record.board = [...h.board];
  record.actions = h.actions.map((a) => ({ ...a }));
  h.seats.forEach((s, i) => { record.players[i].folded = s.folded; });
  if (h.done) {
    h.seats.forEach((s, i) => { record.players[i].hole = s.hole; });
    record.result = { net: h.results.net[0], showed: h.results.shown.map((x) => x.seat) };
  }
  saveRecord(record);
}

// Let bots play until it is the hero's turn or the hand ends.
function step() {
  clearTimeout(timer);
  const h = table.hand;
  if (!root || h.done) return;
  if (h.toAct === 0) {
    if (!advice) { advice = coachSpot(table); render(); }
    return;
  }
  timer = setTimeout(() => {
    act(table, botAction(table));
    if (table.hand.done) sync();
    render();
    step();
  }, BOT_DELAY);
}

function heroAct(action) {
  const h = table.hand;
  if (h.done || h.toAct !== 0 || !advice) return;
  const legal = legalActions(table);
  const pot = potSize(h);
  const street = STREETS[h.street];
  const { choice, verdict, note } = gradeAction(advice, action, { pot, bigBlind: table.bigBlind });
  const best = adviceWords(advice, legal.canCheck);
  record.decisions.push({
    skill: advice.skill, street, choice, verdict, best: advice.best, bestWords: best, close: advice.close,
    reason: note ? `${advice.reason} ${note}` : advice.reason, numbers: advice.numbers, canCheck: legal.canCheck,
  });
  advice = null;
  act(table, action);
  sync();
  render();
  step();
}

function buttons() {
  const h = table.hand;
  const legal = legalActions(table);
  const pot = potSize(h);
  const out = [];
  if (!legal.canCheck) out.push(el('button', { onclick: () => heroAct({ type: 'fold' }) }, 'Fold'));
  out.push(legal.canCheck
    ? el('button', { onclick: () => heroAct({ type: 'check' }) }, 'Check')
    : el('button', { onclick: () => heroAct({ type: 'call' }) }, `Call ${legal.toCall}`));
  if (legal.canRaise) {
    const word = h.currentBet ? 'Raise to' : 'Bet';
    const afterCall = pot + legal.toCall;
    let sizes;
    if (!h.board.length) {
      const limpers = h.actions.filter((a) => a.type === 'call').length;
      const standard = h.currentBet === table.bigBlind ? (3 + limpers) * table.bigBlind : h.currentBet * 3;
      sizes = [['', standard], [' (pot)', h.currentBet + afterCall]];
    } else {
      sizes = [[' (⅓)', h.currentBet + afterCall / 3], [' (¾)', h.currentBet + afterCall * 0.75], [' (pot)', h.currentBet + afterCall]];
    }
    const seen = new Set([legal.maxTo]);
    for (const [tag, size] of sizes) {
      const to = Math.max(legal.minTo, Math.min(legal.maxTo, Math.round(size)));
      if (seen.has(to)) continue;
      seen.add(to);
      out.push(el('button', { onclick: () => heroAct({ type: 'raise', to }) }, `${word} ${to}${tag}`));
    }
    out.push(el('button', { onclick: () => heroAct({ type: 'raise', to: legal.maxTo }) }, `All-in ${legal.maxTo}`));
  }
  return out;
}

function lastMove(i) {
  const h = table.hand;
  const street = STREETS[h.street];
  const a = [...h.actions].reverse().find((x) => x.seat === i && (h.done || x.street === street));
  if (h.seats[i].folded) return 'folded';
  if (h.done && h.results.won[i]) return `${i ? 'wins' : 'win'} ${h.results.won[i]}`;
  if (!a) return '';
  if (a.allIn) return 'all-in';
  return a.to ? `${a.type} ${a.to}` : a.amount ? `${a.type.replace(' blind', ' bl.')} ${a.amount}` : a.type;
}

function seatBox(i) {
  const h = table.hand, p = table.players[i], s = h.seats[i];
  const shown = h.done && h.results.shown.some((x) => x.seat === i);
  const reveal = p.hero || shown || (h.done && root?.dataset.reveal === 'yes');
  // Seat 0 (you) sits at the bottom; the others follow clockwise, the way play moves.
  return el('div', { class: `seat at-${i}${p.hero ? ' hero' : ''}${h.toAct === i ? ' turn' : ''}${s.folded ? ' folded' : ''}` },
    s.position === 'BTN' ? el('span', { class: 'dealer', title: 'Dealer' }, 'D') : null,
    el('div', { class: 'who' }, `${p.name} · ${s.position}`),
    p.style ? el('div', { class: 'dim small' }, STYLES[p.style].name) : null,
    cardRow(reveal ? s.hole : [null, null], !p.hero),
    el('div', {}, `${p.stack} chips`),
    el('div', { class: 'chip' }, lastMove(i)));
}

function coachPanel() {
  const h = table.hand;
  const show = hintsOn() || h.done;
  if (!record.decisions.length) return null;
  if (!show) return el('p', { class: 'dim' }, 'Coach notes will appear when the hand ends.');
  const items = record.decisions.map((d) => feedback(d.verdict,
    `${d.street}: you chose ${d.canCheck && d.choice === 'call' ? 'check' : CHOICE_WORDS[d.choice]}, coach prefers ${d.bestWords}`, d.reason, d.numbers));
  return el('div', {}, el('h2', {}, 'Coach'), items.reverse());
}

function render() {
  if (!root) return;
  const h = table.hand;
  const myTurn = !h.done && h.toAct === 0;
  setCurrentCards([...h.seats[0].hole, ...h.board]);
  const hints = el('input', { type: 'checkbox', checked: hintsOn() });
  hints.addEventListener('change', () => {
    localStorage.setItem('poker.hints', hints.checked ? 'on' : 'off');
    render();
  });

  let controls;
  if (h.done) {
    const net = h.results.net[0];
    const winners = h.results.won.map((w, i) => (w ? `${table.players[i].name} ${i ? 'wins' : 'win'} ${w}${h.results.shown.find((x) => x.seat === i) ? ` with ${h.results.shown.find((x) => x.seat === i).hand}` : ''}` : null)).filter(Boolean);
    controls = el('div', {},
      el('p', {}, el('strong', {}, `${winners.join(', ')}. You: ${net >= 0 ? '+' : ''}${net}.`)),
      el('div', { class: 'row' },
        el('button', { class: 'primary', onclick: () => { root.dataset.reveal = ''; deal(); } }, 'Next hand'),
        el('button', { onclick: () => { root.dataset.reveal = root.dataset.reveal === 'yes' ? '' : 'yes'; render(); } },
          root.dataset.reveal === 'yes' ? 'Hide cards' : 'Show all cards')),
      el('p', { class: 'dim small' }, 'Judge your play by the decision, not by who won this one.'));
  } else if (myTurn && advice) {
    controls = el('div', { class: 'choices' }, buttons());
  } else {
    controls = el('p', { class: 'dim' }, myTurn ? 'Your turn…' : `${table.players[h.toAct].name} is thinking…`);
  }

  root.replaceChildren(
    el('p', { class: 'dim small table-info' }, `Play chips · Blinds ${table.smallBlind}/${table.bigBlind} · Play moves clockwise${table.players[0].rebuys ? ` · Rebuys: ${table.players[0].rebuys}` : ''}`),
    el('div', { class: 'round-table' },
      el('div', { class: 'felt' }),
      el('div', { class: 'board' }, cardRow(h.board), el('div', { class: 'chip' }, `Pot ${potSize(h)}`)),
      h.seats.map((_, i) => seatBox(i))),
    controls,
    el('label', { class: 'toggle' }, hints, 'Show coach after each decision'),
    coachPanel() || '',
    seatHelp(h.seats[0].position),
    logTools(record));
}
