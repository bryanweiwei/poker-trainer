import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, categoryOf, equity, parseCards, seededRng, CATEGORY } from '../js/cards.js';
import { classify, preflopAdvice, facingBetAdvice, handCode, parseRange, LABELS } from '../js/strategy.js';
import { DRILLS, makeSpot, gradeSpot } from '../js/drills.js';
import { createTable, startHand, act, legalActions, buildPots } from '../js/engine.js';
import { botAction } from '../js/bots.js';
import { coachSpot, gradeAction } from '../js/coach.js';
import { formatRecord } from '../js/log.js';
import { stepsFor, stepRight } from '../js/think.js';
import { odds } from '../js/words.js';
import { RANKINGS, rankingIndex } from '../js/side.js';

const score = (s) => evaluate(parseCards(s));

test('every five-card hand falls in the right category', () => {
  const totals = new Array(9).fill(0);
  const h = [0, 0, 0, 0, 0];
  for (let a = 0; a < 48; a++) for (let b = a + 1; b < 49; b++) for (let c = b + 1; c < 50; c++)
    for (let d = c + 1; d < 51; d++) for (let e = d + 1; e < 52; e++) {
      h[0] = a; h[1] = b; h[2] = c; h[3] = d; h[4] = e;
      totals[categoryOf(evaluate(h))]++;
    }
  assert.deepEqual(totals, [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);
});

test('ties and tricky hands', () => {
  assert.equal(categoryOf(score('As 2h 3d 4c 5s')), CATEGORY.STRAIGHT);
  assert.ok(score('2s 3h 4d 5c 6s') > score('As 2h 3d 4c 5s'));
  assert.ok(score('As Ah Kd 7c 2s') > score('Ad Ac Qd 7h 2c'));
  assert.equal(score('As Kh Qd Jc 9s 2d 3c'), score('Ad Kc Qh Js 9d 2h 4c'));
  assert.ok(score('Ks Kh Kd 2c 2s 3d 3c') > score('Qs Qh Qd Ac As 3h 4c'));
  assert.equal(categoryOf(score('Ks Kh Kd Qc Qs Qd 2c')), CATEGORY.FULL);
  assert.ok(score('As Ah Kd Kc Qs Qd 2c') > score('Ac Ad Kh Ks Js Jd 3c'));
});

test('win chances match known matchups', () => {
  // Heads-up against a fixed hand: sample boards with both hands removed.
  const versus = (hero, villain) => {
    const rng = seededRng(7);
    const v = parseCards(villain), me = parseCards(hero);
    const deck = Array.from({ length: 52 }, (_, i) => i).filter((c) => !v.includes(c) && !me.includes(c));
    let won = 0;
    const N = 40000;
    for (let i = 0; i < N; i++) {
      const d = deck.slice();
      const board = Array.from({ length: 5 }, () => d.splice(Math.floor(rng() * d.length), 1)[0]);
      const a = evaluate([...me, ...board]), b = evaluate([...v, ...board]);
      won += a > b ? 1 : a === b ? 0.5 : 0;
    }
    return won / N;
  };
  assert.ok(Math.abs(versus('As Ah', 'Ks Kh') - 0.826) < 0.01);
  assert.ok(Math.abs(versus('As Kh', 'Qs Qd') - 0.43) < 0.012);
  const rng = seededRng(3);
  assert.ok(Math.abs(equity(parseCards('As Ah'), [], [null], 30000, rng) - 0.852) < 0.012);
  assert.equal(equity(parseCards('As Ks'), parseCards('Qs Js Ts 2h 3d'), [null, null], 200, rng), 1);
});

test('hand strength on a board', () => {
  const label = (hole, board) => classify(parseCards(hole), parseCards(board)).label;
  assert.equal(label('7s 7h', '7d Kc 2s'), 'monster');
  assert.equal(label('As Kh', 'Kd 8c 3s'), 'good');
  assert.equal(label('Ks 4h', 'Kd 8c 3s'), 'marginal');
  assert.equal(label('9s 9h', 'Kd 8c 3s'), 'marginal');
  assert.equal(label('Ah 7h', 'Kh 8h 3s'), 'draw');
  assert.equal(label('Ah 2c', 'Kd 8c 3s'), 'junk');
  assert.equal(label('2h 3c', 'Kd Kc 8s 8d 8h'), 'marginal'); // everyone shares the full house
  assert.equal(label('2h 3c', 'Kd Jc 8s 6d 4h'), 'junk');
  assert.equal(label('As Kd', 'Kh 9h 7h 2h'), 'marginal');
  assert.equal(label('Ks Jd', 'Ts Qs 8h 9c'), 'monster'); // two-card straight above any one-card straight
  assert.equal(label('8s 2d', 'Ts Qs Jh 9c'), 'good');
});

test('starting hand advice', () => {
  const best = (cards, extra) => preflopAdvice({ cards: parseCards(cards), ...extra }).best;
  assert.equal(best('As Ah', { position: 'UTG', situation: 'unopened' }), 'raise');
  assert.equal(best('7s 2h', { position: 'BTN', situation: 'unopened' }), 'fold');
  assert.equal(best('7s 2h', { position: 'BB', situation: 'limped' }), 'call');
  assert.equal(best('Ks 9s', { position: 'BTN', situation: 'unopened' }), 'raise');
  assert.equal(best('Ks 9h', { position: 'UTG', situation: 'unopened' }), 'fold');
  assert.equal(best('5s 5h', { position: 'BTN', situation: 'raised', raiseBB: 3, raiserPosition: 'UTG' }), 'call');
  assert.equal(best('Ts Th', { position: 'CO', situation: '3bet', raiseBB: 9 }), 'fold');
  assert.deepEqual([...parseRange('TT+, AQs+')].sort(), ['AA', 'AKs', 'AQs', 'JJ', 'KK', 'QQ', 'TT']);
  assert.equal(handCode(parseCards('2s As')), 'A2s');
});

test('facing a bet uses the price', () => {
  const rng = seededRng(5);
  const base = { opponents: [{ style: 'solid', preflop: 'call', action: 'bet' }], rng };
  const nuts = facingBetAdvice({ ...base, hole: parseCards('As Ks'), board: parseCards('Qs Js Ts 2h 3d'), pot: 40, toCall: 20 });
  assert.equal(nuts.best, 'raise');
  const air = facingBetAdvice({ ...base, hole: parseCards('2c 4d'), board: parseCards('Qs Js 9s 8h Kd'), pot: 40, toCall: 40 });
  assert.equal(air.best, 'fold');
});

test('every drill spot is answerable and consistent', () => {
  const rng = seededRng(11);
  for (const skill of Object.keys(DRILLS)) {
    const seen = new Set();
    const rounds = skill === 'preflop' ? 3000 : 400;
    for (let i = 0; i < rounds; i++) {
      const spot = makeSpot(skill, rng);
      const ids = spot.choices.map((c) => c.id);
      assert.ok(ids.includes(spot.answer.best), `${skill}: ${spot.answer.best} not offered`);
      assert.equal(gradeSpot(spot, spot.answer.best), 'good');
      assert.ok(!spot.answer.close.includes(spot.answer.best));
      assert.ok(spot.answer.reason.length > 20 && !/undefined|NaN/.test(spot.answer.reason + spot.story + spot.question), spot.answer.reason);
      const cards = [...spot.hole, ...spot.board];
      assert.equal(new Set(cards).size, cards.length);
      seen.add(spot.answer.best);
    }
    const expected = skill === 'strength' ? LABELS.length : skill === 'bluff' ? 2 : 3;
    assert.equal(seen.size, expected, `${skill} only produced ${[...seen]}`);
  }
});

test('side pots', () => {
  const seat = (committed, folded = false) => ({ committed, folded });
  assert.deepEqual(buildPots([seat(50), seat(100), seat(200), seat(30, true)]), [
    { amount: 180, eligible: [0, 1, 2] }, { amount: 100, eligible: [1, 2] }, { amount: 100, eligible: [2] },
  ]);
});

test('all-in showdown pays each pot to the right player', () => {
  const table = createTable({ players: [{ stack: 50 }, { stack: 100 }, { stack: 200 }] });
  // Button is seat 0, so cards go to seats 1, 2, 0 in turn.
  const deck = parseCards('Ks Qs As Kh Qh Ah 2c 7d 9h 3s 4c');
  startHand(table, { deck });
  while (!table.hand.done) {
    const l = legalActions(table);
    act(table, l.canRaise ? { type: 'raise', to: l.maxTo } : { type: l.canCheck ? 'check' : 'call' });
  }
  // Seat 0 (AA) wins the main pot, seat 1 (KK) the side pot, seat 2 gets the unmatched chips back.
  assert.deepEqual(table.players.map((p) => p.stack), [150, 100, 100]);
});

test('a short all-in does not reopen raising', () => {
  const table = createTable({ players: [{ stack: 200 }, { stack: 200 }, { stack: 15 }] });
  startHand(table, { rng: seededRng(1) });
  act(table, { type: 'raise', to: 10 }); // seat 0
  act(table, { type: 'call' });          // seat 1
  act(table, { type: 'raise', to: 15 }); // seat 2 all-in, less than a full raise
  assert.equal(legalActions(table).seat, 0);
  assert.equal(legalActions(table).canRaise, false);
});

test('thousands of bot hands finish and keep every chip', () => {
  const rng = seededRng(99);
  const styles = ['solid', 'caller', 'raiser', 'tight', 'solid', 'caller'];
  for (const count of [2, 3, 6]) {
    const table = createTable({ players: styles.slice(0, count).map((style) => ({ style })) });
    for (let n = 0; n < 1500; n++) {
      // Random stack sizes make side pots common.
      if (n % 10 === 0) for (const p of table.players) p.stack = 2 + Math.floor(rng() * 300);
      for (const p of table.players) if (p.stack < 2) p.stack = 200;
      const before = table.players.reduce((s, p) => s + p.stack, 0);
      startHand(table, { rng });
      let steps = 0;
      while (!table.hand.done) {
        assert.ok(++steps < 200, 'hand got stuck');
        const l = legalActions(table);
        assert.ok(table.players[l.seat].stack > 0);
        // Mix in random legal actions, including odd raise sizes.
        let a = botAction(table, rng);
        if (rng() < 0.15 && l.canRaise) a = { type: 'raise', to: l.minTo + Math.floor(rng() * (l.maxTo - l.minTo + 1)) };
        act(table, a);
      }
      assert.equal(table.players.reduce((s, p) => s + p.stack, 0), before);
      assert.equal(table.hand.results.net.reduce((s, x) => s + x, 0), 0);
      assert.ok(table.players.every((p) => p.stack >= 0));
    }
  }
});

test('coach grades every table decision without seeing other cards', () => {
  const rng = seededRng(21);
  const table = createTable({ players: [{ style: 'solid' }, { style: 'caller' }, { style: 'raiser' }, { style: 'tight' }, { style: 'solid' }, { style: 'caller' }] });
  let decisions = 0;
  for (let n = 0; n < 250; n++) {
    startHand(table, { rng });
    while (!table.hand.done) {
      const l = legalActions(table);
      if (l.seat === 0) {
        const advice = coachSpot(table, { rng: seededRng(n) });
        // Changing hidden cards must not change the advice.
        const seats = table.hand.seats;
        const saved = seats.map((s) => s.hole);
        const deck = table.hand.deck;
        seats.forEach((s, i) => { if (i) s.hole = [deck[i * 2], deck[i * 2 + 1]]; });
        assert.deepEqual(coachSpot(table, { rng: seededRng(n) }), advice);
        seats.forEach((s, i) => { s.hole = saved[i]; });
        assert.ok(advice.reason && !/undefined|NaN/.test(advice.reason), advice.reason);
        const action = botAction(table, rng);
        const g = gradeAction(advice, action, { pot: 10 });
        assert.ok(['good', 'close', 'mistake'].includes(g.verdict));
        decisions++;
        act(table, action);
      } else act(table, botAction(table, rng));
    }
  }
  assert.ok(decisions > 200);
});

test('an oversized raise is marked down', () => {
  const advice = { skill: 'preflop', best: 'raise', close: [] };
  assert.equal(gradeAction(advice, { type: 'raise', to: 6 }, { pot: 3 }).verdict, 'good');
  assert.equal(gradeAction(advice, { type: 'raise', to: 200 }, { pot: 3 }).verdict, 'close');
});

test('a logged hand reads back on its own', () => {
  const text = formatRecord({
    kind: 'hand', num: 4, time: '2026-11-28T10:00:00Z', heroSeat: 0, blinds: [1, 2],
    players: [{ name: 'You', position: 'BTN', stack: 200, hole: parseCards('As Ks') }, { name: 'Ana', position: 'BB', stack: 200, hole: [], style: 'caller' }],
    board: [], actions: [{ street: 'preflop', seat: 0, type: 'raise', to: 6, potBefore: 3 }],
    decisions: [{ choice: 'raise', verdict: 'good', best: 'raise', close: [], reason: 'Strong.' }], result: null,
  });
  assert.match(text, /hand #4/);
  assert.match(text, /As Ks/);
  assert.match(text, /Coach: good/);
});

test('hand rankings panel highlights the right row', () => {
  RANKINGS.forEach(([name, , example], i) => assert.equal(rankingIndex(parseCards(example)), i, name));
  assert.equal(rankingIndex(parseCards('7s 7h')), 8);
  assert.equal(rankingIndex(parseCards('As 7h')), 9);
  assert.equal(rankingIndex([]), -1);
});

test('thinking steps are answerable and explanations avoid percentages', () => {
  const rng = seededRng(31);
  for (const skill of Object.keys(DRILLS)) {
    for (let i = 0; i < 150; i++) {
      const spot = makeSpot(skill, rng);
      assert.ok(!spot.answer.reason.includes('%'), spot.answer.reason);
      const steps = stepsFor(spot);
      assert.equal(steps.length > 0, skill !== 'strength');
      for (const s of steps) {
        assert.ok(s.options.some((o) => o.id === s.answer), `${skill}: ${s.answer}`);
        assert.ok(stepRight(s, s.answer));
        assert.ok(!/undefined|NaN|%/.test(s.ask + s.why), s.why);
      }
    }
  }
  assert.equal(odds(0.25), 'about 1 time in 4');
  assert.equal(odds(0.99), 'nearly always');
});
