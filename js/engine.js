// No-limit hold'em for 2-9 seats: blinds, betting rounds, all-ins and side pots.
import { newDeck, shuffle, evaluate, categoryOf, CATEGORY_NAMES } from './cards.js';

export const STREETS = ['preflop', 'flop', 'turn', 'river'];

export function createTable({ players, smallBlind = 1, bigBlind = 2, buyIn = 200 }) {
  return {
    smallBlind, bigBlind, buyIn,
    players: players.map((p) => ({ ...p, stack: p.stack ?? buyIn })),
    button: -1, hand: null,
  };
}

const POSITION_ORDER = {
  2: ['BTN', 'BB'],
  3: ['BTN', 'SB', 'BB'],
  4: ['BTN', 'SB', 'BB', 'CO'],
  5: ['BTN', 'SB', 'BB', 'HJ', 'CO'],
  6: ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO'],
};

export function startHand(table, { rng = Math.random, deck } = {}) {
  const n = table.players.length;
  for (const p of table.players) if (p.stack < table.bigBlind) { p.stack = table.buyIn; p.rebuys = (p.rebuys || 0) + 1; }
  table.button = (table.button + 1) % n;
  const cards = deck ? deck.slice() : shuffle(newDeck(), rng);
  const seats = table.players.map((p, i) => ({
    hole: [], folded: false, allIn: false, bet: 0, committed: 0, acted: false, canRaise: true,
    startStack: p.stack, position: POSITION_ORDER[n]?.[(i - table.button + n) % n] ?? `seat ${i}`,
  }));
  for (let k = 0; k < 2; k++) for (let i = 1; i <= n; i++) seats[(table.button + i) % n].hole.push(cards.shift());
  const hand = {
    seats, deck: cards, board: [], street: 0, actions: [], currentBet: 0, minRaise: table.bigBlind,
    toAct: null, done: false, results: null,
  };
  table.hand = hand;
  const sb = n === 2 ? table.button : (table.button + 1) % n;
  const bb = (sb + 1) % n;
  put(table, sb, table.smallBlind);
  hand.actions.push({ street: 'preflop', seat: sb, type: 'small blind', amount: table.smallBlind });
  put(table, bb, table.bigBlind);
  hand.actions.push({ street: 'preflop', seat: bb, type: 'big blind', amount: table.bigBlind });
  hand.currentBet = table.bigBlind;
  advance(table, bb);
  return hand;
}

function put(table, i, amount) {
  const s = table.hand.seats[i], p = table.players[i];
  const paid = Math.min(amount, p.stack);
  p.stack -= paid;
  s.bet += paid;
  s.committed += paid;
  if (p.stack === 0) s.allIn = true;
  return paid;
}

export const potSize = (hand) => hand.seats.reduce((sum, s) => sum + s.committed, 0);

export function legalActions(table) {
  const h = table.hand;
  if (h.done || h.toAct === null) return null;
  const i = h.toAct, s = h.seats[i], stack = table.players[i].stack;
  const toCall = Math.min(h.currentBet - s.bet, stack);
  const maxTo = s.bet + stack;
  const canRaise = s.canRaise && maxTo > h.currentBet
    && h.seats.some((o, j) => j !== i && !o.folded && !o.allIn);
  return {
    seat: i, toCall,
    canCheck: toCall === 0,
    canRaise,
    minTo: Math.min(h.currentBet + h.minRaise, maxTo),
    maxTo,
  };
}

// action: { type: 'fold' | 'check' | 'call' | 'raise', to }   `to` = total bet for this street.
export function act(table, action) {
  const h = table.hand;
  const legal = legalActions(table);
  if (!legal) throw new Error('no action expected');
  const i = legal.seat, s = h.seats[i];
  const record = { street: STREETS[h.street], seat: i, type: action.type, amount: 0, potBefore: potSize(h), toCall: legal.toCall };
  if (action.type === 'fold') {
    s.folded = true;
  } else if (action.type === 'check') {
    if (!legal.canCheck) throw new Error('cannot check');
  } else if (action.type === 'call') {
    if (legal.canCheck) throw new Error('nothing to call');
    record.amount = put(table, i, legal.toCall);
  } else if (action.type === 'raise') {
    if (!legal.canRaise) throw new Error('cannot raise');
    const to = Math.round(action.to);
    if (!(to >= legal.minTo && to <= legal.maxTo)) throw new Error(`bad raise to ${action.to}`);
    const increase = to - h.currentBet;
    record.type = h.currentBet === 0 ? 'bet' : 'raise';
    record.amount = put(table, i, to - s.bet);
    record.to = to;
    const full = increase >= h.minRaise;
    h.seats.forEach((o, j) => {
      if (j === i || o.folded || o.allIn) return;
      // A short all-in does not reopen raising for players who already acted.
      if (full) o.canRaise = true;
      else if (o.acted) o.canRaise = false;
      o.acted = false;
    });
    if (full) h.minRaise = increase;
    h.currentBet = to;
  } else {
    throw new Error(`unknown action ${action.type}`);
  }
  s.acted = true;
  if (s.allIn) record.allIn = true;
  h.actions.push(record);
  advance(table, i);
  return record;
}

// Find who acts next, deal the next street, or finish the hand.
function advance(table, from) {
  const h = table.hand, n = h.seats.length;
  const live = h.seats.filter((s) => !s.folded);
  if (live.length === 1) return finish(table);
  const needs = (s) => !s.folded && !s.allIn && (s.bet < h.currentBet || !s.acted);
  const active = h.seats.filter((s) => !s.folded && !s.allIn);
  // With at most one player able to bet, only a call (not further betting) can be owed.
  const bettingOpen = active.length > 1 || active.some((s) => s.bet < h.currentBet);
  if (bettingOpen) {
    for (let k = 1; k <= n; k++) {
      const j = (from + k) % n;
      if (needs(h.seats[j])) { h.toAct = j; return; }
    }
  }
  if (h.street === 3) return finish(table);
  h.street++;
  const count = h.street === 1 ? 3 : 1;
  for (let k = 0; k < count; k++) h.board.push(h.deck.shift());
  h.currentBet = 0;
  h.minRaise = table.bigBlind;
  for (const s of h.seats) { s.bet = 0; s.acted = false; s.canRaise = true; }
  return advance(table, table.button);
}

// Split committed chips into main and side pots.
export function buildPots(seats) {
  const levels = [...new Set(seats.filter((s) => !s.folded).map((s) => s.committed))].sort((a, b) => a - b);
  const pots = [];
  let prev = 0;
  for (const level of levels) {
    let amount = 0;
    for (const s of seats) amount += Math.max(0, Math.min(s.committed, level) - prev);
    const eligible = seats.map((s, i) => i).filter((i) => !seats[i].folded && seats[i].committed >= level);
    if (amount > 0) pots.push({ amount, eligible });
    prev = level;
  }
  // Chips folded players put in above the highest live level go to the last pot.
  const extra = seats.reduce((sum, s) => sum + Math.max(0, s.committed - prev), 0);
  if (extra && pots.length) pots[pots.length - 1].amount += extra;
  return pots;
}

function finish(table) {
  const h = table.hand, n = h.seats.length;
  const live = h.seats.map((s, i) => i).filter((i) => !h.seats[i].folded);
  const showdown = live.length > 1;
  const scores = showdown ? Object.fromEntries(live.map((i) => [i, evaluate([...h.seats[i].hole, ...h.board])])) : {};
  const won = new Array(n).fill(0);
  for (const pot of buildPots(h.seats)) {
    let winners = pot.eligible;
    if (showdown) {
      const best = Math.max(...pot.eligible.map((i) => scores[i]));
      winners = pot.eligible.filter((i) => scores[i] === best);
    }
    // Odd chips go to the first winners left of the button.
    winners = [...winners].sort((a, b) => ((a - table.button - 1 + n) % n) - ((b - table.button - 1 + n) % n));
    const share = Math.floor(pot.amount / winners.length);
    let rest = pot.amount - share * winners.length;
    for (const w of winners) { won[w] += share + (rest > 0 ? 1 : 0); rest--; }
  }
  won.forEach((amount, i) => { table.players[i].stack += amount; });
  h.done = true;
  h.toAct = null;
  h.results = {
    showdown, won,
    net: h.seats.map((s, i) => won[i] - s.committed),
    shown: showdown ? live.map((i) => ({ seat: i, hand: CATEGORY_NAMES[categoryOf(scores[i])] })) : [],
  };
}
