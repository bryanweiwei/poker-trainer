// Computer players. A bot only reads its own cards plus public information.
import { equity } from './cards.js';
import { classify, handCode, percentile, rangeFilter, STYLES } from './strategy.js';
import { legalActions, potSize } from './engine.js';

const PROFILE = {
  // enter/raise: share of best starting hands. bet/raiseMade: how often it applies pressure.
  caller: { enter: 0.6, raise: 0.05, bet: 0.35, bluff: 0.04, raiseMade: 0.2, stick: -0.12 },
  raiser: { enter: 0.45, raise: 0.28, bet: 0.8, bluff: 0.4, raiseMade: 0.6, stick: -0.03 },
  tight: { enter: 0.15, raise: 0.09, bet: 0.6, bluff: 0.04, raiseMade: 0.35, stick: 0.1 },
  solid: { enter: 0.25, raise: 0.17, bet: 0.7, bluff: 0.18, raiseMade: 0.45, stick: 0.02 },
};

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export function botAction(table, rng = Math.random) {
  const h = table.hand;
  const legal = legalActions(table);
  const seat = h.seats[legal.seat];
  const style = table.players[legal.seat].style;
  const P = PROFILE[style];
  const pot = potSize(h);
  const bb = table.bigBlind;
  const check = { type: 'check' };
  const passive = legal.canCheck ? check : { type: 'fold' };
  const call = legal.canCheck ? check : { type: 'call' };
  const raiseTo = (to) => (legal.canRaise ? { type: 'raise', to: clamp(Math.round(to), legal.minTo, legal.maxTo) } : call);

  if (!h.board.length) {
    const p = percentile(handCode(seat.hole)) + (rng() - 0.5) * 0.06;
    const raises = h.actions.filter((a) => a.type === 'raise').length;
    if (raises === 0) {
      const limpers = h.actions.filter((a) => a.type === 'call').length;
      if (p < P.raise) return raiseTo((3 + limpers) * bb + (style === 'raiser' && rng() < 0.25 ? 3 * bb : 0));
      const late = seat.position === 'BTN' || seat.position === 'CO' || seat.position === 'SB';
      if (p < P.enter * (late ? 1.2 : 1)) return call;
      return passive;
    }
    // Facing a raise: tighten as it gets more expensive.
    const price = h.currentBet / bb;
    if (p < (raises === 1 ? P.raise * 0.25 : 0.018)) return raiseTo(h.currentBet * 3);
    const limit = raises === 1 ? P.enter * clamp(1.9 / Math.sqrt(price), 0.25, 0.9) : 0.05;
    return p < limit ? call : passive;
  }

  const c = classify(seat.hole, h.board);
  const others = h.seats.filter((s, i) => i !== legal.seat && !s.folded).length;
  const strong = c.label === 'monster';
  const good = c.label === 'good';
  const draw = h.board.length < 5 && c.draws.outs >= 8;

  if (legal.toCall === 0) {
    const size = h.currentBet + pot * (rng() < 0.5 ? 0.5 : 0.75);
    if (strong && rng() < Math.min(0.95, P.bet + 0.15)) return raiseTo(size);
    if (good && rng() < P.bet) return raiseTo(size);
    if (draw && rng() < P.bet * 0.5) return raiseTo(size);
    if (!strong && !good && rng() < P.bluff / others) return raiseTo(h.currentBet + pot * 0.5);
    return check;
  }

  if (strong && rng() < P.raiseMade) return raiseTo(h.currentBet + (pot + legal.toCall) * 0.75);
  const filter = rangeFilter({ style: 'solid', preflop: 'call', action: 'bet', board: h.board });
  const eq = equity(seat.hole, h.board, [filter], 150, rng);
  const need = legal.toCall / (pot + legal.toCall);
  if (rng() < P.bluff * 0.12 && STYLES[style].bluff > 0.15) return raiseTo(h.currentBet * 3);
  if (strong || eq + (draw ? 0.08 : 0) >= need + P.stick) return call;
  return { type: 'fold' };
}
