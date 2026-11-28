import { DRILLS, ROUND_SIZE, makeSpot, gradeSpot } from './drills.js';
import { saveRecord } from './log.js';
import { el, cardRow, feedback, logTools } from './ui.js';
import { setCurrentCards } from './side.js';
import { seatHelp } from './seats.js';

export function drillView(root, skill) {
  let n = 0;
  const tally = { good: 0, close: 0, mistake: 0 };

  const next = () => {
    if (n === ROUND_SIZE) return summary();
    n++;
    const spot = makeSpot(skill);
    const result = el('div', {});
    const buttons = spot.choices.map((c) => el('button', { onclick: () => answer(c.id) }, c.label));

    function answer(choice) {
      const verdict = gradeSpot(spot, choice);
      tally[verdict]++;
      spot.choices.forEach((c, i) => {
        buttons[i].disabled = true;
        if (c.id === choice) buttons[i].classList.add('picked');
        if (c.id === spot.answer.best) buttons[i].classList.add('right');
      });
      const record = saveRecord({
        kind: 'drill', skill, hole: spot.hole, board: spot.board, position: spot.position,
        story: spot.story, question: spot.question, pot: spot.pot, toCall: spot.toCall, opponents: spot.opponents,
        decision: {
          choice, verdict, best: spot.answer.best, close: spot.answer.close,
          reason: spot.answer.reason, numbers: spot.answer.numbers,
        },
      });
      const best = spot.choices.find((c) => c.id === spot.answer.best).label;
      const go = el('button', { class: 'primary', onclick: next }, n === ROUND_SIZE ? 'See my score' : 'Next');
      result.replaceChildren(
        feedback(verdict, `best: ${best}`, spot.answer.reason),
        el('div', { class: 'row' }, go),
        logTools(record));
      go.focus({ preventScroll: true });
    }

    root.replaceChildren(
      el('h1', {}, DRILLS[skill].title),
      el('p', { class: 'dim small' }, `Spot ${n} of ${ROUND_SIZE}`),
      el('div', { class: 'panel' },
        spot.position ? seatHelp(spot.position) : null,
        el('p', {}, spot.story),
        spot.board.length ? [el('div', { class: 'label' }, 'Board'), cardRow(spot.board)] : null,
        el('div', { class: 'label' }, 'Your cards'), cardRow(spot.hole),
        el('p', {}, el('strong', {}, spot.question)),
        el('div', { class: 'choices' }, buttons),
        result));
    setCurrentCards([...spot.hole, ...spot.board]);
    window.scrollTo(0, 0);
  };

  const summary = () => {
    setCurrentCards([]);
    root.replaceChildren(
      el('h1', {}, 'Round done'),
      el('div', { class: 'panel' },
        el('p', {}, el('span', { class: 'good' }, `${tally.good} good`), ' · ',
          el('span', { class: 'close' }, `${tally.close} close`), ' · ',
          el('span', { class: 'mistake' }, `${tally.mistake} mistakes`)),
        el('div', { class: 'row' },
          el('button', { class: 'primary', onclick: () => drillView(root, skill) }, 'Another round'),
          el('a', { class: 'button', href: '#leaks' }, 'My leaks'),
          el('a', { class: 'button', href: '#home' }, 'All drills'))));
  };

  next();
}
