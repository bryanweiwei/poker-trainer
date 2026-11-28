// "Think first": the questions a good player asks before choosing an action.
import { LABELS, LABEL_HELP, OPEN, handCode, classify } from './strategy.js';
import { odds } from './words.js';

const cap = (s) => s[0].toUpperCase() + s.slice(1);
// Neighbouring answers also count when the figure sits close to the dividing line.
const near = (x, cuts, ids) => cuts.flatMap((cut, i) => (Math.abs(x - cut) <= 0.03 ? [ids[i], ids[i + 1]] : []));
const step = (ask, options, answer, why, also = []) => ({
  ask, options: options.map(([id, label]) => ({ id, label })), answer, also, why,
});

function handStep(hand) {
  return step('What do you have?', LABELS.map((l) => [l, cap(l)]), hand.label,
    `You have ${hand.name}. ${LABEL_HELP[hand.label]}`, hand.borderline);
}

export function stepsFor(spot) {
  const { skill, answer } = spot;
  const n = answer.numbers;
  if (skill === 'preflop') {
    const code = handCode(spot.hole);
    const kind = OPEN.UTG.has(code) ? 'strong' : OPEN.BTN.has(code) ? 'okay' : 'weak';
    return [step('Ignoring your seat, how good are these two cards?',
      [['strong', 'Strong: play from any seat'], ['okay', 'Okay: only from late seats'], ['weak', 'Weak: usually fold']], kind,
      { strong: 'These are worth playing even when many players act after you.', okay: 'Fine when few players are left to act, risky early.', weak: 'These miss most flops or make second-best hands.' }[kind])];
  }
  if (skill === 'facing') {
    const price = n.need < 0.23 ? 'cheap' : n.need < 0.33 ? 'fair' : 'expensive';
    const chance = n.equity < 0.28 ? 'rarely' : n.equity < 0.55 ? 'sometimes' : 'usually';
    return [
      handStep(answer.hand),
      step(`Is the price cheap? It costs ${n.toCall} to win ${n.pot}.`,
        [['cheap', 'Cheap'], ['fair', 'Middling'], ['expensive', 'Expensive']], price,
        `Compare ${n.toCall} with ${n.pot}: calling only has to work ${odds(n.need)}.`,
        near(n.need, [0.23, 0.33], ['cheap', 'fair', 'expensive'])),
      step('Think about what they would bet like this. How often do you beat it?',
        [['rarely', 'Rarely'], ['sometimes', 'Sometimes'], ['usually', 'Usually']], chance,
        `You would win ${odds(n.equity)}. You need to win ${odds(n.need)}.`,
        near(n.equity, [0.28, 0.55], ['rarely', 'sometimes', 'usually'])),
    ];
  }
  if (skill === 'value') {
    const who = n.equity >= 0.62 ? 'worse' : n.equity >= 0.45 ? 'mixed' : 'better';
    return [
      handStep(answer.hand),
      step('If you bet and they call, what do they usually have?',
        [['worse', 'Worse than mine'], ['mixed', 'About half and half'], ['better', 'Better than mine']], who,
        `When they call, you win ${odds(n.equity)}. Betting makes money when worse hands call.`,
        near(n.equity, [0.45, 0.62], ['better', 'mixed', 'worse'])),
    ];
  }
  if (skill === 'bluff') {
    const fold = n.foldChance >= 0.4 ? 'likely' : n.foldChance >= 0.25 ? 'maybe' : 'unlikely';
    const draws = (answer.hand || classify(spot.hole, spot.board)).draws;
    const backup = spot.board.length < 5 && draws.outs >= 8 ? 'yes' : 'no';
    return [
      step('Look at who is left. Will they all fold to a bet?',
        [['likely', 'Quite likely'], ['maybe', 'Maybe'], ['unlikely', 'Unlikely']], fold,
        `Expect everyone to fold ${odds(n.foldChance)}. More players and players who call a lot make it less likely.`,
        near(n.foldChance, [0.25, 0.4], ['unlikely', 'maybe', 'likely'])),
      step('If someone calls, do you have a real backup?',
        [['yes', 'Yes, a strong draw'], ['no', 'No, not really']], backup,
        backup === 'yes' ? `A ${draws.text.join(' and ')} means ${draws.outs} cards can rescue you.`
          : spot.board.length === 5 ? 'No more cards are coming.' : 'Few cards can turn this into a winner.'),
    ];
  }
  return [];
}

export const stepRight = (s, choice) => choice === s.answer || s.also.includes(choice);
