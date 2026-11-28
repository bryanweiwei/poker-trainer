import { DRILLS, ROUND_SIZE, makeSpot, gradeSpot } from './drills.js';
import { saveRecord } from './log.js';
import { el, cardRow, feedback, logTools } from './ui.js';
import { setCurrentCards } from './side.js';
import { seatHelp } from './seats.js';
import { stepsFor, stepRight } from './think.js';

const thinkFirst = () => localStorage.getItem('poker.think') !== 'off';

export function drillView(root, skill) {
  let n = 0;
  const tally = { good: 0, close: 0, mistake: 0 };

  const next = () => {
    if (n === ROUND_SIZE) return summary();
    n++;
    const spot = makeSpot(skill);
    const result = el('div', {});
    const buttons = spot.choices.map((c) => el('button', { onclick: () => answer(c.id) }, c.label));
    const steps = thinkFirst() ? stepsFor(spot) : [];
    const thinking = [];
    const stepsBox = el('div', {});
    const decide = el('div', {},
      el('p', {}, el('strong', {}, spot.question)),
      el('div', { class: 'choices' }, buttons));

    // One question at a time; the action buttons appear after the last one.
    function ask(i) {
      decide.hidden = i < steps.length;
      if (i >= steps.length) return;
      const s = steps[i];
      const note = el('p', { class: 'small', role: 'status' });
      const options = s.options.map((o) => el('button', {
        onclick: () => {
          const right = stepRight(s, o.id);
          thinking.push({ ask: s.ask, choice: o.label, right, why: s.why });
          s.options.forEach((x, k) => {
            options[k].disabled = true;
            if (x.id === o.id) options[k].classList.add('picked');
            if (x.id === s.answer) options[k].classList.add('right');
          });
          note.replaceChildren(el('strong', { class: right ? 'good' : 'mistake' }, right ? 'Yes. ' : 'Not quite. '), s.why);
          ask(i + 1);
        },
      }, o.label));
      stepsBox.append(el('div', { class: 'step' },
        el('p', {}, el('strong', {}, `${i + 1}. ${s.ask}`)), el('div', { class: 'choices' }, options), note));
    }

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
        thinking,
        decision: {
          choice, verdict, best: spot.answer.best, close: spot.answer.close,
          reason: spot.answer.reason, numbers: spot.answer.numbers,
        },
      });
      const best = spot.choices.find((c) => c.id === spot.answer.best).label;
      const go = el('button', { class: 'primary', onclick: next }, n === ROUND_SIZE ? 'See my score' : 'Next');
      result.replaceChildren(
        feedback(verdict, `best: ${best}`, spot.answer.reason, spot.answer.numbers),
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
        stepsBox,
        decide,
        result),
      skill === 'strength' ? '' : thinkToggle());
    ask(0);
    setCurrentCards([...spot.hole, ...spot.board]);
    window.scrollTo(0, 0);
  };

  function thinkToggle() {
    const box = el('input', { type: 'checkbox', checked: thinkFirst() });
    box.addEventListener('change', () => localStorage.setItem('poker.think', box.checked ? 'on' : 'off'));
    return el('label', { class: 'toggle' }, box, 'Think it through first (from the next spot)');
  }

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
