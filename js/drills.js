// Builds quiz spots. Each spot is plain data (so it can be logged), plus its answer.
import { newDeck, shuffle, pick, randInt, equity } from './cards.js';
import {
  POSITIONS, STYLES, LABELS, LABEL_HELP, handCode, percentile, classify, preflopAdvice,
  facingBetAdvice, valueAdvice, bluffAdvice, grade, streetName,
} from './strategy.js';
import { odds } from './words.js';

export const ROUND_SIZE = 10;
const BB = 2;
const STYLE_KEYS = Object.keys(STYLES);

export const DRILLS = {
  preflop: { title: 'Play or fold?', blurb: 'Which hands to play from each seat.' },
  strength: { title: 'How strong, really?', blurb: 'Judge your hand on this board.' },
  facing: { title: 'Facing a raise', blurb: 'Call, fold or raise when pushed.' },
  value: { title: 'Get paid', blurb: 'Win more with your good hands.' },
  bluff: { title: 'Bluff or give up?', blurb: 'When a bluff is worth it.' },
};

function deal(boardSize, rng) {
  const deck = shuffle(newDeck(), rng);
  return { hole: deck.slice(0, 2), board: deck.slice(2, 2 + boardSize) };
}

// Deal until the hand meets a condition.
function dealWhere(sizes, test, rng) {
  for (let i = 0; i < 4000; i++) {
    const d = deal(pick(sizes, rng), rng);
    if (test(d)) return d;
  }
  throw new Error('could not deal a matching spot');
}

const opponentsList = (n, rng) => Array.from({ length: n }, () => ({ style: pick(STYLE_KEYS, rng), preflop: 'call' }));
const describeOpponents = (list) => list.map((o) => STYLES[o.style].name.toLowerCase()).join(', ');

function preflopSpot(rng) {
  const situation = pick(['unopened', 'unopened', 'unopened', 'limped', 'limped', 'raised', 'raised', '3bet'], rng);
  // Lean toward hands that make a real decision; pure trash is too easy.
  const { hole } = dealWhere([0], (d) => {
    const p = percentile(handCode(d.hole));
    return p < 0.35 || rng() < 0.12;
  }, rng);
  let position, raiserPosition, raiseBB, limpers;
  if (situation === 'unopened') position = pick(['UTG', 'HJ', 'CO', 'BTN', 'SB'], rng);
  else if (situation === 'limped') { position = pick(['HJ', 'CO', 'BTN', 'SB', 'BB'], rng); limpers = 1 + randInt(position === 'HJ' ? 1 : 3, rng); }
  else if (situation === 'raised') {
    const at = 1 + randInt(5, rng);
    position = POSITIONS[at];
    raiserPosition = POSITIONS[randInt(at, rng)];
    raiseBB = pick([3, 3, 4, 5, 8], rng);
  } else {
    position = pick(['UTG', 'HJ', 'CO', 'BTN'], rng);
    raiseBB = 9;
  }
  const answer = preflopAdvice({ cards: hole, position, situation, raiseBB, raiserPosition, limpers });
  const story = {
    unopened: 'Everyone before you folded.',
    limped: `${limpers} player${limpers > 1 ? 's' : ''} just called the big blind (limped).`,
    raised: `The ${raiserPosition} seat raised to ${raiseBB} big blinds.`,
    '3bet': `You raised to 3 big blinds and another player re-raised to ${raiseBB}.`,
  }[situation];
  const callText = position === 'BB' && situation === 'limped' ? 'Check' : situation === 'unopened' ? 'Just call' : 'Call';
  return {
    skill: 'preflop', hole, board: [], position, story,
    question: 'Before the flop: what do you do?',
    choices: [
      ...(position === 'BB' && situation === 'limped' ? [] : [{ id: 'fold', label: 'Fold' }]),
      { id: 'call', label: callText },
      { id: 'raise', label: 'Raise' },
    ],
    answer,
  };
}

function strengthSpot(rng) {
  // Pick the target label first so every kind of hand shows up.
  const target = pick(LABELS, rng);
  const sizes = target === 'draw' ? [3, 4] : [3, 4, 5];
  const { hole, board } = dealWhere(sizes, (d) => {
    if (percentile(handCode(d.hole)) > 0.65 && rng() < 0.8) return false;
    return classify(d.hole, d.board).label === target;
  }, rng);
  const c = classify(hole, board);
  const eq = equity(hole, board, [null], 1500, rng);
  const reason = `This is ${c.name}: ${c.label}. ${c.note} ${LABEL_HELP[c.label]} Against one random hand you would win ${odds(eq)}; against someone betting hard it is usually much less.`;
  return {
    skill: 'strength', hole, board, story: `You are on the ${streetName(board)}.`,
    question: 'How strong is your hand here?',
    choices: LABELS.map((l) => ({ id: l, label: l[0].toUpperCase() + l.slice(1) })),
    answer: { best: c.label, close: c.borderline, reason: reason.replace(/\s+/g, ' '), numbers: { equity: eq } },
  };
}

function facingSpot(rng) {
  const want = pick(['monster', 'good', 'marginal', 'marginal', 'draw', 'junk'], rng);
  const { hole, board } = dealWhere(want === 'draw' ? [3, 4] : [3, 4, 5], (d) => {
    if (percentile(handCode(d.hole)) > 0.5) return false;
    return classify(d.hole, d.board).label === want;
  }, rng);
  const style = pick(STYLE_KEYS, rng);
  const action = pick(['bet', 'bet', 'raise'], rng);
  const potBefore = (4 + randInt(16, rng)) * BB;
  const size = pick([0.33, 0.5, 0.75, 1, 1.5], rng);
  let pot, toCall, story;
  if (action === 'bet') {
    toCall = Math.max(BB, Math.round(potBefore * size));
    pot = potBefore + toCall;
    story = `The pot was ${potBefore}. A player who ${STYLES[style].name.toLowerCase().replace('tight', 'is tight').replace('solid', 'is solid')} bets ${toCall}.`;
  } else {
    const myBet = Math.max(BB, Math.round(potBefore / 2));
    const raiseTo = myBet * pick([3, 4], rng);
    toCall = raiseTo - myBet;
    pot = potBefore + myBet + raiseTo;
    story = `The pot was ${potBefore}. You bet ${myBet}, and a player who ${STYLES[style].name.toLowerCase().replace('tight', 'is tight').replace('solid', 'is solid')} raises to ${raiseTo}.`;
  }
  const opponents = [{ style, preflop: 'call', action }];
  const answer = facingBetAdvice({ hole, board, pot, toCall, opponents, rng, iterations: 1500 });
  return {
    skill: 'facing', hole, board, story, pot, toCall, opponents,
    question: `${toCall} to call. Pot is now ${pot}.`,
    choices: [{ id: 'fold', label: 'Fold' }, { id: 'call', label: `Call ${toCall}` }, { id: 'raise', label: 'Raise' }],
    answer,
  };
}

function valueSpot(rng) {
  const want = pick(['monster', 'monster', 'good', 'good', 'marginal'], rng);
  const { hole, board } = dealWhere([3, 4, 5], (d) => {
    if (percentile(handCode(d.hole)) > 0.5) return false;
    return classify(d.hole, d.board).label === want;
  }, rng);
  const opponents = opponentsList(pick([1, 1, 2], rng), rng);
  const pot = (4 + randInt(20, rng)) * BB;
  const answer = valueAdvice({ hole, board, pot, opponents, rng, iterations: 1500 });
  return {
    skill: 'value', hole, board, pot, opponents,
    story: `Checked to you on the ${streetName(board)}. Opponents: ${describeOpponents(opponents)}.`,
    question: `Pot is ${pot}. What do you do?`,
    choices: [
      { id: 'check', label: 'Check' },
      { id: 'small', label: `Small bet (${Math.max(1, Math.round(pot / 3))})` },
      { id: 'big', label: `Big bet (${Math.round(pot * 0.75)})` },
    ],
    answer,
  };
}

function bluffSpot(rng) {
  const want = pick(['junk', 'junk', 'draw'], rng);
  const { hole, board } = dealWhere(want === 'draw' ? [3, 4] : [3, 4, 5], (d) => {
    if (percentile(handCode(d.hole)) > 0.55) return false;
    return classify(d.hole, d.board).label === want;
  }, rng);
  const opponents = opponentsList(pick([1, 1, 1, 2, 3], rng), rng);
  const pot = (4 + randInt(20, rng)) * BB;
  const answer = bluffAdvice({ hole, board, pot, opponents, rng, iterations: 1500 });
  return {
    skill: 'bluff', hole, board, pot, opponents,
    story: `Checked to you on the ${streetName(board)}. Opponents: ${describeOpponents(opponents)}.`,
    question: `Pot is ${pot}. Bluff or give up?`,
    choices: [{ id: 'check', label: 'Check' }, { id: 'bet', label: `Bet ${Math.max(1, Math.round(pot / 2))}` }],
    answer,
  };
}

const BUILDERS = { preflop: preflopSpot, strength: strengthSpot, facing: facingSpot, value: valueSpot, bluff: bluffSpot };

export const makeSpot = (skill, rng = Math.random) => BUILDERS[skill](rng);
export const gradeSpot = (spot, choice) => grade(choice, spot.answer);
