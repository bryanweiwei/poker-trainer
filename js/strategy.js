// One source of advice, shared by the drills, the table coach and the bots.
// These are charts and rules of thumb for casual home games, not solver output.
import {
  RANKS, CATEGORY, rankOf, suitOf, rankChar, evaluate, categoryOf, straightHigh, equity, newDeck,
} from './cards.js';
import { odds } from './words.js';

export const VERDICTS = ['good', 'close', 'mistake'];
export const pct = (x) => `${Math.round(x * 100)}%`;

// ---------- Starting hands ----------

export function handCode([a, b]) {
  let hi = rankOf(a), lo = rankOf(b);
  if (lo > hi) [hi, lo] = [lo, hi];
  if (hi === lo) return rankChar(hi) + rankChar(lo);
  return rankChar(hi) + rankChar(lo) + (suitOf(a) === suitOf(b) ? 's' : 'o');
}

// "22+, A9s+, KQo" -> Set of hand codes.
export function parseRange(text) {
  const out = new Set();
  for (const raw of text.split(',')) {
    let t = raw.trim();
    if (!t) continue;
    const plus = t.endsWith('+');
    if (plus) t = t.slice(0, -1);
    const hi = RANKS.indexOf(t[0]), lo = RANKS.indexOf(t[1]), s = t[2] || '';
    if (hi === lo) {
      for (let r = lo; r <= (plus ? 12 : lo); r++) out.add(RANKS[r] + RANKS[r]);
    } else {
      for (let r = lo; r <= (plus ? hi - 1 : lo); r++) out.add(RANKS[hi] + RANKS[r] + s);
    }
  }
  return out;
}

export const POSITIONS = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
export const POSITION_NAMES = {
  UTG: 'first to act', HJ: 'middle seat', CO: 'one before the dealer',
  BTN: 'dealer button', SB: 'small blind', BB: 'big blind',
};

// Raise-first-in charts, tightest to widest.
const OPEN_TEXT = {
  TIGHT: '88+, AJs+, KQs, AKo',
  UTG: '55+, A9s+, A5s, A4s, KTs+, QTs+, JTs, T9s, AJo+, KQo',
  HJ: '33+, A2s+, K9s+, QTs+, J9s+, T9s, 98s, ATo+, KJo+, QJo',
  CO: '22+, A2s+, K7s+, Q9s+, J9s+, T8s+, 98s, 87s, 76s, A9o+, KTo+, QTo+, JTo',
  SB: '22+, A2s+, K6s+, Q8s+, J8s+, T8s+, 97s+, 87s, 76s, 65s, A7o+, KTo+, QTo+, JTo',
  BTN: '22+, A2s+, K2s+, Q5s+, J7s+, T7s+, 97s+, 86s+, 75s+, 64s+, 54s, A2o+, K9o+, Q9o+, J9o+, T9o, 98o',
  WIDE: '22+, A2s+, K2s+, Q2s+, J4s+, T6s+, 96s+, 85s+, 74s+, 63s+, 53s+, 43s, A2o+, K7o+, Q8o+, J8o+, T8o+, 97o+, 87o',
};
export const OPEN = Object.fromEntries(Object.entries(OPEN_TEXT).map(([k, v]) => [k, parseRange(v)]));

// For each seat: the next-tighter and next-wider chart, used to mark borderline hands.
const NEIGHBOURS = {
  UTG: ['TIGHT', 'HJ'], HJ: ['UTG', 'CO'], CO: ['HJ', 'BTN'],
  SB: ['HJ', 'BTN'], BTN: ['CO', 'WIDE'], BB: ['HJ', 'CO'],
};

const PREMIUM = parseRange('QQ+, AKs, AKo');
const STRONG_3BET_LATE = parseRange('JJ, TT, AQs, AQo');
const CALL_RAISE = parseRange('22+, ATs+, KTs+, QTs+, JTs, T9s, 98s, AQo+');
const CALL_RAISE_BB = parseRange('22+, A2s+, K9s+, Q9s+, J9s+, T8s+, 97s+, 87s, 76s, 65s, ATo+, KJo+, QJo, JTo');
const CALL_RAISE_EDGE = parseRange('A8s+, K9s+, Q9s+, J9s+, T8s+, 87s, 76s, AJo, ATo, KQo, KJo');
const LIMP_BEHIND = parseRange('22+, A2s+, K8s+, Q9s+, J9s+, T8s+, 97s+, 86s+, 76s, 65s, 54s, KTo, QTo, JTo');
const FOUR_BET = parseRange('KK+');
const CALL_3BET = parseRange('QQ, JJ, AKs, AKo, AQs');

function describeHand(code) {
  if (code[0] === code[1]) {
    const r = RANKS.indexOf(code[0]) + 2;
    if (r >= 11) return 'a big pair';
    if (r >= 7) return 'a middle pair';
    return 'a small pair';
  }
  const hi = RANKS.indexOf(code[0]) + 2, lo = RANKS.indexOf(code[1]) + 2, suited = code[2] === 's';
  if (hi === 14 && lo >= 12) return 'a premium ace';
  if (lo >= 10) return suited ? 'two suited high cards' : 'two high cards';
  if (hi === 14) return suited ? 'a suited ace' : 'an ace with a weak kicker';
  if (!suited && lo >= 8 && hi - lo <= 2) return 'a so-so pair of connected cards';
  if (suited && hi - lo <= 2) return 'suited connected cards';
  if (suited) return 'a weak suited hand';
  return 'a weak offsuit hand';
}

const advice = (best, close, reason) => ({ best, close, reason });

// situation: 'unopened' | 'limped' | 'raised' | '3bet'
export function preflopAdvice({ cards, position, situation, raiseBB = 3, raiserPosition = 'HJ', limpers = 1 }) {
  const code = handCode(cards);
  const what = `${code} is ${describeHand(code)}`;
  const late = position === 'CO' || position === 'BTN' || position === 'SB';

  if (situation === 'unopened' || situation === 'limped') {
    const [tightKey, wideKey] = NEIGHBOURS[position];
    const chart = OPEN[position === 'BB' ? 'HJ' : position];
    const inChart = chart.has(code);
    const core = OPEN[tightKey].has(code);

    if (position === 'BB') {
      // Only reached after limpers: checking is free.
      if (OPEN.UTG.has(code)) {
        return advice('raise', core ? [] : ['call'],
          `${what}. Limpers usually have weak hands, so raise and make them pay.`);
      }
      return advice('call', [], `${what}. Checking is free here, so take the flop without putting in more.`);
    }

    if (situation === 'unopened') {
      if (inChart) {
        return advice('raise', core ? [] : ['fold'],
          `${what}, strong enough to raise from the ${POSITION_NAMES[position]}. ${core ? 'Raising beats just calling: you can win right away.' : 'It is near the bottom of what to play here.'}`);
      }
      const edge = OPEN[wideKey].has(code);
      return advice('fold', edge ? ['raise'] : [],
        `${what}, ${edge ? 'just short of' : 'well short of'} what to play from the ${POSITION_NAMES[position]}. ${late ? '' : 'Too many players still to act behind you.'}`.trim());
    }

    // Limpers in front.
    if (OPEN.UTG.has(code) && !(code[0] === code[1] && RANKS.indexOf(code[0]) < 6)) {
      return advice('raise', core ? [] : ['call'],
        `${what}. With ${limpers} limper${limpers > 1 ? 's' : ''} in, raise (about ${3 + limpers} big blinds) to get value and thin the field.`);
    }
    if (LIMP_BEHIND.has(code) && (late || limpers >= 2)) {
      return advice('call', inChart ? ['raise'] : ['fold'],
        `${what}. Cheap to see a flop with limpers, and it can make a big hand. Fold if you miss.`);
    }
    if (inChart) {
      return advice('raise', ['call', 'fold'], `${what}. Playable here; raising or limping behind are both reasonable.`);
    }
    const edge = LIMP_BEHIND.has(code);
    return advice('fold', edge ? ['call'] : [],
      `${what}. A cheap price does not make it good: it often makes second-best hands.`);
  }

  if (situation === 'raised') {
    const big = raiseBB >= 6;
    const early = raiserPosition === 'UTG' || raiserPosition === 'HJ';
    if (PREMIUM.has(code)) {
      return advice('raise', code === 'QQ' || code === 'AKo' ? ['call'] : [],
        `${what}. This is one of the best hands: re-raise and build the pot.`);
    }
    if (STRONG_3BET_LATE.has(code) && !early && !big) {
      return advice('raise', ['call'], `${what}. Strong against a late-seat raise: re-raising or calling both work.`);
    }
    const callRange = position === 'BB' && !big ? CALL_RAISE_BB : CALL_RAISE;
    if (callRange.has(code)) {
      if (big) {
        const keep = parseRange('99+, AQs+, AKo').has(code);
        return keep
          ? advice('call', ['fold'], `${what}. A ${raiseBB}-big-blind raise is large, but this is still strong enough to continue.`)
          : advice('fold', STRONG_3BET_LATE.has(code) ? ['call'] : [], `${what}. A ${raiseBB}-big-blind raise is too expensive for this hand.`);
      }
      const thin = (early && !parseRange('22+, AJs+, KQs, AQo+').has(code)) || position === 'UTG';
      return advice('call', thin ? ['fold'] : [],
        `${what}. Good enough to call a normal raise${position === 'BB' ? ' from the big blind, where you get a discount' : ''}.`);
    }
    const edge = CALL_RAISE_EDGE.has(code) && !big;
    return advice('fold', edge ? ['call'] : [],
      `${what}. A raise shows strength, and this hand is often beaten by a better version of itself.`);
  }

  // Facing a re-raise.
  if (FOUR_BET.has(code)) return advice('raise', ['call'], `${what}. Raise again: you are almost always ahead.`);
  if (CALL_3BET.has(code)) {
    return advice('call', code === 'AQs' || code === 'JJ' ? ['fold'] : ['raise'],
      `${what}. Strong enough to call a re-raise, but play carefully if big cards beat you.`);
  }
  return advice('fold', code === 'TT' ? ['call'] : [],
    `${what}. A re-raise usually means a very strong hand. Let this one go, even if it looked good a moment ago.`);
}

export function grade(choice, { best, close }) {
  if (choice === best) return 'good';
  return close.includes(choice) ? 'close' : 'mistake';
}

// ---------- How strong is the hand on this board? ----------

export const LABELS = ['monster', 'good', 'marginal', 'draw', 'junk'];
export const LABEL_HELP = {
  monster: 'Very strong. Bet and raise to win a big pot.',
  good: 'Probably best. Bet for value, but be careful if raised.',
  marginal: 'Might be best. Keep the pot small.',
  draw: 'Not much yet, but can become very strong.',
  junk: 'Little chance unless everyone folds.',
};

export function findDraws(hole, board) {
  const out = { flush: false, openEnded: false, gutshot: false, outs: 0, text: [] };
  if (board.length >= 5 || board.length < 3) return out;
  const all = [...hole, ...board];
  const made = categoryOf(evaluate(all));
  if (made < CATEGORY.FLUSH) {
    for (let s = 0; s < 4; s++) {
      const n = all.filter((c) => suitOf(c) === s).length;
      if (n === 4 && hole.some((c) => suitOf(c) === s)) out.flush = true;
    }
  }
  if (made < CATEGORY.STRAIGHT) {
    const mask = all.reduce((m, c) => m | (1 << rankOf(c)), 0);
    const boardMask = board.reduce((m, c) => m | (1 << rankOf(c)), 0);
    let ways = 0;
    for (let r = 2; r <= 14; r++) {
      if (mask & (1 << r)) continue;
      const hi = straightHigh(mask | (1 << r));
      // Only count it if our cards make a better straight than the board alone would.
      if (hi && hi > straightHigh(boardMask | (1 << r))) ways++;
    }
    if (ways >= 2) out.openEnded = true;
    else if (ways === 1) out.gutshot = true;
  }
  if (out.flush) { out.outs += 9; out.text.push('flush draw'); }
  if (out.openEnded) { out.outs += out.flush ? 6 : 8; out.text.push('open-ended straight draw'); }
  if (out.gutshot) { out.outs += out.flush ? 3 : 4; out.text.push('inside straight draw'); }
  return out;
}

function boardDanger(board) {
  const suits = [0, 0, 0, 0];
  let mask = 0;
  for (const c of board) { suits[suitOf(c)]++; mask |= 1 << rankOf(c); }
  if (mask & (1 << 14)) mask |= 2;
  let run = 0;
  for (let hi = 14; hi >= 5; hi--) {
    let n = 0;
    for (let r = hi - 4; r <= hi; r++) if (mask & (1 << r)) n++;
    run = Math.max(run, n);
  }
  return { flush: Math.max(...suits), straight: run };
}

// Can a single card make a higher straight than ours with this board?
function oneCardBeats(board, mine) {
  const mask = board.reduce((m, c) => m | (1 << rankOf(c)), 0);
  for (let r = 2; r <= 14; r++) if (straightHigh(mask | (1 << r)) > mine) return true;
  return false;
}

const withArticle = (words) => `${/^[aeiou]/i.test(words) ? 'an' : 'a'} ${words}`;

// Returns { label, borderline: [labels also accepted as close], name, draws, note }
export function classify(hole, board) {
  const score = evaluate([...hole, ...board]);
  const cat = categoryOf(score);
  const draws = findDraws(hole, board);
  const danger = boardDanger(board);
  const holeRanks = hole.map(rankOf).sort((a, b) => b - a);
  const boardRanks = board.map(rankOf).sort((a, b) => b - a);
  const boardUnique = [...new Set(boardRanks)];
  const boardCount = (r) => boardRanks.filter((x) => x === r).length;
  const pocket = holeRanks[0] === holeRanks[1];
  const done = (label, name, borderline = [], note = '') => ({
    label, name, borderline: borderline.filter((l) => l !== label), draws, note,
  });
  const strongDraw = draws.outs >= 8;

  // The shared cards do all the work.
  if (board.length === 5 && evaluate(board) === score) {
    return done(cat >= CATEGORY.STRAIGHT ? 'marginal' : 'junk', 'only what is on the board', ['marginal', 'junk'],
      'Your cards add nothing: everyone has at least this.');
  }

  if (cat >= CATEGORY.FULL) {
    return done('monster', cat === CATEGORY.FULL ? 'a full house' : cat === CATEGORY.QUADS ? 'four of a kind' : 'a straight flush');
  }
  if (cat === CATEGORY.FLUSH) {
    const suit = [0, 1, 2, 3].find((s) => [...hole, ...board].filter((c) => suitOf(c) === s).length >= 5);
    const mine = Math.max(0, ...hole.filter((c) => suitOf(c) === suit).map(rankOf));
    if (danger.flush >= 4 && mine < 12) {
      return done(mine < 9 ? 'marginal' : 'good', 'a low flush', mine < 9 ? ['good'] : ['monster', 'marginal'],
        'Four of that suit are on the board, so any higher card of it beats you.');
    }
    return done('monster', 'a flush');
  }
  if (cat === CATEGORY.STRAIGHT) {
    if (danger.flush >= 3) return done('good', 'a straight on a flush-heavy board', ['monster', 'marginal'], 'A flush would beat you.');
    if (danger.straight >= 4 && oneCardBeats(board, (score >> 16) & 15)) {
      return done('good', 'a straight with four to it on the board', ['monster', 'marginal'], 'One higher card in another hand beats you.');
    }
    return done('monster', 'a straight');
  }
  const scary = danger.flush >= 4 || danger.straight >= 4;
  const scaryNote = 'The board makes flushes or straights easy, so one pair or trips lose value.';
  if (cat === CATEGORY.TRIPS) {
    const tripRank = (score >> 16) & 15;
    if (boardCount(tripRank) === 3) {
      const top = holeRanks[0];
      return done(top >= 13 ? 'marginal' : 'junk', 'three of a kind that is on the board', top >= 13 ? ['junk', 'good'] : ['marginal'],
        'Everyone shares the three of a kind; only your side cards count.');
    }
    if (scary) return done('good', 'three of a kind', ['monster', 'marginal'], scaryNote);
    if (danger.flush >= 3) return done('good', 'three of a kind', ['monster'], 'A flush is possible.');
    return done('monster', pocket ? 'a set (pocket pair plus one on the board)' : 'three of a kind', ['good']);
  }

  // Pairs that come from our own cards (a pair on the board belongs to everyone).
  const ownPairs = pocket
    ? (boardCount(holeRanks[0]) ? [] : [holeRanks[0]])
    : holeRanks.filter((r) => boardCount(r) === 1);

  if (cat === CATEGORY.TWO_PAIR && !pocket && ownPairs.length === 2) {
    if (scary) return done('marginal', 'two pair', ['good'], scaryNote);
    if (danger.flush >= 3) return done('good', 'two pair', ['monster'], 'A flush is possible.');
    return done('monster', 'two pair using both your cards', ['good']);
  }

  if (ownPairs.length) {
    const r = ownPairs[0];
    const higher = boardUnique.filter((x) => x > r).length;
    const paired = boardUnique.length < boardRanks.length;
    let res;
    if (pocket && higher === 0) {
      res = r >= 10 ? done('good', 'an overpair (higher than every board card)', paired ? ['marginal'] : [])
        : done('good', 'a low overpair', ['marginal']);
    } else if (!pocket && higher === 0) {
      const kicker = holeRanks.find((x) => x !== r);
      if (kicker >= 11 || (r === 14 && kicker >= 10)) res = done('good', 'top pair with a strong side card', []);
      else if (kicker >= 9) res = done('good', 'top pair with a middling side card', ['marginal']);
      else res = done('marginal', 'top pair with a weak side card', ['good']);
    } else if (higher === 1) {
      res = done('marginal', pocket ? 'a pair below the top board card' : 'second pair', []);
    } else {
      res = done('marginal', 'a low pair', ['junk']);
    }
    if (scary) return done('marginal', res.name, ['junk'], scaryNote);
    if (res.label === 'good' && danger.flush >= 3) res.borderline = [...res.borderline, 'marginal'];
    if (res.label === 'marginal' && strongDraw) {
      return done('draw', `${res.name} plus ${withArticle(draws.text.join(' and '))}`, ['marginal'], 'The draw is the stronger part of this hand.');
    }
    return res;
  }

  if (strongDraw) return done('draw', withArticle(draws.text.join(' and ')), []);
  const overs = !pocket && boardRanks.length && holeRanks[1] > boardRanks[0];
  if (draws.outs >= 4) {
    return done(overs ? 'draw' : 'junk', `${withArticle(draws.text.join(' and '))}${overs ? ' with two higher cards' : ''}`, overs ? ['junk'] : ['draw']);
  }
  if (pocket && boardUnique.length < boardRanks.length && holeRanks[0] > boardUnique[1]) {
    return done('marginal', 'a pocket pair on a paired board', ['junk']);
  }
  if (pocket) return done('junk', 'a small pocket pair under the board', ['marginal']);
  return done('junk', holeRanks[0] === 14 ? 'just ace high' : 'no pair', holeRanks[0] === 14 ? ['marginal'] : []);
}

// ---------- Opponents ----------

export const STYLES = {
  caller: { name: 'Calls a lot', tip: 'Rarely folds. Bet good hands big; bluff almost never.', fold: 0.22, bluff: 0.08, open: 0.5 },
  raiser: { name: 'Raises a lot', tip: 'Bets and raises with weak hands too. Call more; bluff less.', fold: 0.38, bluff: 0.35, open: 0.4 },
  tight: { name: 'Tight', tip: 'Folds most hands. Bluffs work; their big bets are real.', fold: 0.62, bluff: 0.05, open: 0.15 },
  solid: { name: 'Solid', tip: 'Balanced. Folds weak hands and bets strong ones.', fold: 0.46, bluff: 0.18, open: 0.24 },
};

// Rough starting-hand score (Chen formula), used to build "top X% of hands" ranges.
export function handScore(code) {
  const hi = RANKS.indexOf(code[0]) + 2, lo = RANKS.indexOf(code[1]) + 2;
  const base = hi === 14 ? 10 : hi === 13 ? 8 : hi === 12 ? 7 : hi === 11 ? 6 : hi / 2;
  if (hi === lo) return Math.max(base * 2, 5) + hi / 100;
  const gap = hi - lo - 1;
  let s = base + (code[2] === 's' ? 2 : 0) - [0, 1, 2, 4, 5][Math.min(gap, 4)];
  if (gap < 2 && hi < 12) s += 1;
  return s + hi / 100 + lo / 1000;
}

const RANKED = (() => {
  const list = [];
  for (let i = 12; i >= 0; i--) {
    for (let j = i; j >= 0; j--) {
      if (i === j) list.push({ code: RANKS[i] + RANKS[i], combos: 6 });
      else {
        list.push({ code: RANKS[i] + RANKS[j] + 's', combos: 4 });
        list.push({ code: RANKS[i] + RANKS[j] + 'o', combos: 12 });
      }
    }
  }
  list.sort((a, b) => handScore(b.code) - handScore(a.code));
  let seen = 0;
  for (const h of list) { h.percentile = seen / 1326; seen += h.combos; }
  return new Map(list.map((h) => [h.code, h.percentile]));
})();

// 0 = best starting hand, near 1 = worst.
export const percentile = (code) => RANKED.get(code);

// How likely an opponent holds these cards, given how they entered and what they did on this board.
// action: 'any' | 'call' | 'bet' | 'raise'
export function rangeFilter({ style = 'solid', preflop = 'open', action = 'any', board = [] }) {
  const s = STYLES[style];
  const width = preflop === '3bet' ? 0.07 : preflop === 'open' ? s.open : Math.min(0.75, s.open * 1.8);
  return (cards) => {
    const p = percentile(handCode(cards));
    let w = p <= width ? 1 : 0.04;
    if (!board.length || action === 'any') return w;
    const c = classify(cards, board);
    const strong = c.label === 'monster';
    const good = c.label === 'good';
    const draw = c.label === 'draw' || c.draws.outs >= 8;
    const pair = c.label === 'marginal';
    if (action === 'call') return w * (strong || good || draw ? 1 : pair ? (style === 'tight' ? 0.4 : 0.85) : style === 'caller' ? 0.25 : 0.05);
    if (action === 'bet') return w * (strong || good ? 1 : draw ? 0.6 : pair ? (style === 'raiser' ? 0.5 : 0.2) : s.bluff);
    // Raise: mostly very strong hands.
    return w * (strong ? 1 : good ? (style === 'raiser' ? 0.7 : 0.3) : draw ? 0.35 : pair ? s.bluff * 0.4 : s.bluff * 0.2);
  };
}

// ---------- Decisions after the flop ----------

const STREET = (board) => ['', '', '', 'flop', 'turn', 'river'][board.length];

// Someone has bet or raised into you.
// opponents: [{ style, preflop, action }] with the bettor first.
export function facingBetAdvice({ hole, board, pot, toCall, opponents, rng, iterations = 900 }) {
  const hand = classify(hole, board);
  const filters = opponents.map((o) => rangeFilter({ ...o, board }));
  const eq = equity(hole, board, filters, iterations, rng);
  const need = toCall / (pot + toCall);
  const river = board.length === 5;
  // Hands that are not strong yet often get pushed off before showdown; draws can win extra.
  let usable = eq;
  if (!river && hand.label === 'marginal') usable = eq * 0.85;
  if (!river && hand.label === 'draw') usable = eq * 1.05;
  const numbers = { equity: eq, need, pot, toCall };
  const math = `Calling costs ${toCall} to win ${pot}, so it pays off if you win more than ${odds(need).replace('about ', '')}. Against the hands they would bet like this, you win ${odds(eq)}.`;
  const what = `You have ${hand.name}.`;
  const strong = hand.label === 'monster' ? eq >= 0.6 : eq >= 0.75;
  let result;
  if (strong) result = advice('raise', ['call'], `${what} ${math} You are well ahead: raise for value.`);
  else if (usable - need > 0.06) result = advice('call', usable > 0.65 ? ['raise'] : [], `${what} ${math} That is a profitable call, so do not give it up.`);
  else if (usable - need < -0.06) result = advice('fold', [], `${what} ${math} Not enough. Folding saves money.`);
  else result = advice(usable >= need ? 'call' : 'fold', [usable >= need ? 'fold' : 'call'], `${what} ${math} It is nearly break-even, so either choice is fine.`);
  return { ...result, numbers, hand };
}

// Nobody has bet. Choose 'check', 'small' (about a third of the pot) or 'big' (about three quarters).
export function valueAdvice({ hole, board, pot, opponents, rng, iterations = 900 }) {
  const hand = classify(hole, board);
  const filters = opponents.map((o) => rangeFilter({ ...o, action: 'call', board }));
  const eq = equity(hole, board, filters, iterations, rng);
  const callers = opponents.filter((o) => o.style === 'caller').length;
  const allTight = opponents.every((o) => o.style === 'tight');
  const numbers = { equity: eq, pot };
  const what = `You have ${hand.name}. When they call, you still win ${odds(eq)}.`;
  const river = board.length === 5;
  let result;
  if (hand.label === 'monster' && eq >= 0.6) {
    result = advice('big', ['small'], `${what} Bet big: worse hands will pay, and checking wastes your best chances to win money.`);
  } else if (eq >= 0.62) {
    result = callers
      ? advice('big', ['small'], `${what} Someone here calls a lot, so charge them more.`)
      : allTight
        ? advice('small', ['big', 'check'], `${what} Tight players fold to big bets; a small one keeps worse hands in.`)
        : advice('small', ['big'], `${what} Bet to get paid by worse hands and make draws pay.`);
  } else if (eq >= 0.5) {
    result = advice('small', ['check'], `${what} A thin edge: a small bet is fine, and checking is too.`);
  } else {
    result = advice('check', river || eq < 0.35 ? [] : ['small'], `${what} When they call you are usually behind, so keep the pot small.`);
  }
  return { ...result, numbers, hand };
}

// Nobody has bet and your hand is weak or still drawing. Choose 'bet' (half pot) or 'check'.
export function bluffAdvice({ hole, board, pot, opponents, rng, iterations = 900 }) {
  const hand = classify(hole, board);
  const river = board.length === 5;
  const bet = Math.max(1, Math.round(pot / 2));
  // Chance that every opponent folds. Folding gets less likely on early streets with several players.
  const foldAll = opponents.reduce((p, o) => p * STYLES[o.style].fold, 1);
  const filters = opponents.map((o) => rangeFilter({ ...o, action: 'call', board }));
  const eqCalled = equity(hole, board, filters, iterations, rng);
  const draw = !river && hand.draws.outs >= 8;
  // Average money gained by betting, versus checking.
  const evBet = foldAll * pot + (1 - foldAll) * (eqCalled * (pot + 2 * bet) - bet);
  const eqCheck = equity(hole, board, opponents.map((o) => rangeFilter({ ...o, board })), iterations, rng);
  const evCheck = eqCheck * pot * (river ? 1 : 0.9);
  const edge = (evBet - evCheck) / pot;
  const need = bet / (pot + bet);
  const numbers = { equity: eqCalled, foldChance: foldAll, need, pot, bet };
  const folds = `A half-pot bluff pays off if everyone folds more than ${odds(need).replace('about ', '')}. Here expect them all to fold ${odds(foldAll)}.`;
  const outs = draw ? ` Your ${hand.draws.text.join(' and ')} gives a backup (${hand.draws.outs} cards help).` : river ? ' No more cards are coming.' : '';
  let best, close;
  if (opponents.length >= 3 && !draw) { best = 'check'; close = []; }
  else if (edge > 0.1) { best = 'bet'; close = []; }
  else if (edge < -0.1) { best = 'check'; close = []; }
  else { best = edge > 0 ? 'bet' : 'check'; close = [edge > 0 ? 'check' : 'bet']; }
  // Without a backup draw, do not recommend firing into someone who rarely folds.
  if (!draw && foldAll < need - 0.05) { best = 'check'; close = []; }
  const players = opponents.length > 1 ? ` With ${opponents.length} opponents, someone usually has something.` : '';
  const verdictText = best === 'bet'
    ? ' Betting makes sense. If you get raised, give it up unless your draw is worth the price.'
    : ' Save the chips and check.';
  return { ...advice(best, close, `You have ${hand.name}.${outs} ${folds}${players}${verdictText}`), numbers, hand };
}

// A random hole-card pair from a range filter (used to build drill spots).
export function sampleHand(exclude, filter, rng = Math.random) {
  const deck = newDeck(exclude);
  for (let i = 0; ; i++) {
    const a = deck[Math.floor(rng() * deck.length)];
    const b = deck[Math.floor(rng() * deck.length)];
    if (a !== b && (!filter || i > 300 || rng() < filter([a, b]))) return [a, b];
  }
}

export { STREET as streetName };
