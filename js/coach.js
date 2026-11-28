// Table coach: turns the live hand into the same questions the drills ask.
// It reads only the hero's cards and public information.
import { legalActions, potSize, STREETS } from './engine.js';
import { classify, preflopAdvice, facingBetAdvice, valueAdvice, bluffAdvice, grade } from './strategy.js';

const aggressive = (a) => a.type === 'raise' || a.type === 'bet';

// How an opponent has played so far, used to guess their likely hands.
function profile(table, seat) {
  const h = table.hand;
  const mine = h.actions.filter((a) => a.seat === seat);
  const pre = mine.filter((a) => a.street === 'preflop');
  const preRaises = h.actions.filter((a) => a.street === 'preflop' && a.type === 'raise');
  const reraised = preRaises.findIndex((a) => a.seat === seat) > 0;
  const preflop = reraised ? '3bet' : pre.some(aggressive) ? 'open' : 'call';
  const post = mine.filter((a) => a.street !== 'preflop');
  const last = [...post].reverse().find(aggressive);
  const action = last ? last.type : post.some((a) => a.type === 'call') ? 'call' : 'any';
  return { style: table.players[seat].style, preflop, action };
}

export function coachSpot(table, { rng = Math.random } = {}) {
  const a = rawAdvice(table, rng);
  // When raising is not allowed (e.g. facing an all-in), calling is the strongest option.
  if (a.skill !== 'value' && a.skill !== 'bluff' && !legalActions(table).canRaise) {
    if (a.best === 'raise') a.best = 'call';
    a.close = a.close.filter((c) => c !== 'raise' && c !== a.best);
  }
  return a;
}

function rawAdvice(table, rng) {
  const h = table.hand;
  const legal = legalActions(table);
  const me = legal.seat;
  const seat = h.seats[me];
  const pot = potSize(h);
  const bb = table.bigBlind;

  if (!h.board.length) {
    const raises = h.actions.filter((a) => a.type === 'raise');
    const limpers = h.actions.filter((a) => a.type === 'call').length;
    let situation = 'unopened';
    if (raises.length >= 2) situation = '3bet';
    else if (raises.length === 1) situation = 'raised';
    else if (limpers > 0 || seat.position === 'BB') situation = 'limped';
    const raise = raises[raises.length - 1];
    const a = preflopAdvice({
      cards: seat.hole, position: seat.position, situation,
      raiseBB: raise ? Math.round(raise.to / bb) : 3,
      raiserPosition: raise ? h.seats[raise.seat].position : undefined,
      limpers: Math.max(1, limpers),
    });
    return { ...a, skill: 'preflop' };
  }

  const others = h.seats.map((s, i) => i).filter((i) => i !== me && !h.seats[i].folded);
  if (legal.toCall > 0) {
    const bettor = [...h.actions].reverse().find((a) => a.street === STREETS[h.street] && aggressive(a))?.seat;
    const ordered = [...others].sort((a, b) => (b === bettor) - (a === bettor));
    const opponents = ordered.map((i) => profile(table, i));
    // Only chips we can actually win count when we are short.
    const winnable = h.seats.reduce((sum, s) => sum + Math.min(s.committed, seat.committed + legal.toCall), 0);
    return { ...facingBetAdvice({ hole: seat.hole, board: h.board, pot: winnable, toCall: legal.toCall, opponents, rng }), skill: 'facing' };
  }

  const opponents = others.map((i) => profile(table, i));
  const c = classify(seat.hole, h.board);
  if (c.label === 'monster' || c.label === 'good') {
    return { ...valueAdvice({ hole: seat.hole, board: h.board, pot, opponents, rng }), skill: 'value' };
  }
  if (c.label === 'marginal') {
    const v = valueAdvice({ hole: seat.hole, board: h.board, pot, opponents, rng });
    return { ...v, skill: 'value' };
  }
  return { ...bluffAdvice({ hole: seat.hole, board: h.board, pot, opponents, rng }), skill: 'bluff' };
}

// Translate a table action into the advice vocabulary, then grade it.
export function gradeAction(advice, action, { pot, bigBlind = 2 }) {
  let choice = action.type;
  if (advice.skill === 'value') {
    if (action.type !== 'raise') choice = 'check';
    else choice = action.to > pot * 0.55 ? 'big' : 'small';
  } else if (advice.skill === 'bluff') {
    choice = action.type === 'raise' ? 'bet' : 'check';
  } else if (advice.skill === 'preflop' && action.type === 'check') {
    choice = 'call';
  }
  let verdict = grade(choice, advice);
  // A raise far bigger than needed is risky even when raising is right.
  if (action.type === 'raise') {
    const postflopBet = advice.skill === 'value' || advice.skill === 'bluff';
    const limit = postflopBet ? pot * 1.2 : Math.max(25 * bigBlind, pot * 3.5);
    if (action.to > limit && verdict !== 'mistake') {
      verdict = verdict === 'good' ? 'close' : 'mistake';
      return { choice, verdict, note: 'Your bet was far bigger than needed: weaker hands fold and mostly better ones call.' };
    }
  }
  return { choice, verdict };
}

export const CHOICE_WORDS = {
  fold: 'fold', call: 'call', raise: 'raise', check: 'check', bet: 'bet', small: 'bet small', big: 'bet big',
};

export function adviceWords(advice, canCheck) {
  if (canCheck && advice.best === 'call') return 'check';
  return CHOICE_WORDS[advice.best];
}
