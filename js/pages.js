// Home, leaks, hand log and cheat sheet.
import { DRILLS, ROUND_SIZE } from './drills.js';
import { summarize } from './progress.js';
import { allRecords, formatRecord, refOf } from './log.js';
import { STYLES, pct } from './strategy.js';
import { el, logTools } from './ui.js';

export function homeView(root) {
  root.replaceChildren(
    el('h1', {}, 'Pick a drill'),
    el('p', { class: 'dim' }, `${ROUND_SIZE} quick spots per round, with the reason after each answer.`),
    el('div', { class: 'tiles' },
      Object.entries(DRILLS).map(([key, d]) => el('a', { class: 'button tile', href: `#drill/${key}` },
        el('strong', {}, d.title), el('span', {}, d.blurb))),
      el('a', { class: 'button tile', href: '#table' },
        el('strong', {}, 'Play the table'), el('span', {}, 'Full hands against bots, with a coach.'))));
}

export function leaksView(root) {
  const s = summarize(allRecords());
  const rows = s.skills.map((k) => el('div', { class: 'panel' },
    el('strong', {}, DRILLS[k.skill].title),
    k.count
      ? [
        el('div', { class: 'bar' }, el('i', { style: `width:${Math.round(k.score * 100)}%` })),
        el('p', { class: 'small' }, `${pct(k.score)} over the last ${k.count} decision${k.count > 1 ? 's' : ''}: ${k.good} good, ${k.close} close, ${k.mistakes} mistakes.`),
        k.topMistake ? el('p', { class: 'small mistake' }, `Most common: ${k.topMistake.text} (${k.topMistake.times}×)`) : null,
        k.count < 20 ? el('p', { class: 'small dim' }, 'Still early: this score will move a lot.') : null,
      ]
      : el('p', { class: 'dim small' }, 'No answers yet.'),
    el('div', { class: 'row' }, el('a', { class: 'button', href: `#drill/${k.skill}` }, 'Practise'))));
  root.replaceChildren(
    el('h1', {}, 'My leaks'),
    s.total
      ? el('div', { class: 'panel' },
        s.common ? el('p', {}, `Biggest leak: ${s.common.text.toLowerCase()}.`) : el('p', {}, 'No mistakes recorded yet.'),
        el('div', { class: 'row' }, el('a', { class: 'button', href: `#drill/${s.next}` }, `Next: ${DRILLS[s.next].title}`)))
      : el('p', { class: 'dim' }, 'Play a drill or a few hands and your scores show up here.'),
    ...rows,
    el('p', { class: 'dim small' }, 'Scores cover this device only. Close answers count as half.'));
}

export function logView(root) {
  let onlyFlagged = false;
  let limit = 40;
  const draw = () => {
    const records = allRecords().filter((r) => !onlyFlagged || r.flagged).reverse();
    const list = records.slice(0, limit).map((r) => {
      const body = el('div', {});
      const mistakes = (r.kind === 'drill' ? [r.decision] : r.decisions).filter((d) => d.verdict === 'mistake').length;
      const what = r.kind === 'drill' ? DRILLS[r.skill].title : `Table hand${r.result ? ` (${r.result.net >= 0 ? '+' : ''}${r.result.net})` : ''}`;
      return el('div', {},
        el('button', {
          class: 'entry',
          onclick: () => {
            if (body.firstChild) body.replaceChildren();
            else body.replaceChildren(el('pre', {}, formatRecord(r)), logTools(r));
          },
        }, `${r.flagged ? '★ ' : ''}${refOf(r)} · ${what}${mistakes ? ` · ${mistakes} mistake${mistakes > 1 ? 's' : ''}` : ''}`),
        body);
    });
    const filter = el('input', { type: 'checkbox', checked: onlyFlagged });
    filter.addEventListener('change', () => { onlyFlagged = filter.checked; draw(); });
    root.replaceChildren(
      el('h1', {}, 'Hand log'),
      el('p', { class: 'dim small' }, 'On the laptop, ask Claude Code “explain hand 42” or “go through my flagged hands”. Away from it, use Copy for Claude on one entry, or export everything.'),
      el('div', { class: 'row' },
        el('button', { onclick: exportLog, disabled: !allRecords().length }, 'Export log'),
        el('label', { class: 'toggle' }, filter, 'Flagged only')),
      ...list,
      records.length > limit ? el('div', { class: 'row' }, el('button', { onclick: () => { limit += 40; draw(); } }, 'Show more')) : '',
      records.length ? '' : el('p', { class: 'dim' }, 'Nothing here yet.'));
  };
  draw();
}

function exportLog() {
  const records = allRecords().map(({ synced, ...r }) => r);
  const url = URL.createObjectURL(new Blob([JSON.stringify({ records })], { type: 'application/json' }));
  const a = el('a', { href: url, download: `poker-log-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

const SHEET = [
  ['Before the flop', [
    'Early seat: pairs 55+, strong aces, big suited cards. Fold the rest.',
    'Dealer button: play many more hands.',
    'First one in with a good hand? Raise, do not just call.',
    'A re-raise means real strength. JJ and AK are not automatic all-ins.',
  ]],
  ['After the flop', [
    'One pair is a medium hand, not a monster. Keep the pot sensible.',
    'Strong hand? Bet it, about ¾ of the pot against players who call.',
    'Facing a bet, ask three things: what do I have, what would they bet like this, and is the price cheap?',
    'A small bet is cheap to call. A bet as big as the pot needs you to win 1 time in 3.',
    'Waiting for one more card? A flush or open straight draw arrives about 1 time in 5.',
  ]],
  ['Bluffing', [
    'Do not bluff players who call a lot.',
    'Rarely bluff three or more players.',
    'Best bluffs have a backup draw.',
    'Raised after bluffing? Fold without regret unless the price is right.',
  ]],
];

export function sheetView(root) {
  const input = el('input', { type: 'number', min: 0, inputmode: 'numeric', placeholder: 'e.g. 50', 'aria-label': 'Loss limit for tonight' });
  input.value = localStorage.getItem('poker.limit') || '';
  const saved = el('p', {});
  const show = () => {
    saved.textContent = input.value
      ? `Tonight I stop after losing ${input.value}. No topping up past that.`
      : 'Set the most you are happy to lose, before you sit down.';
  };
  input.addEventListener('input', () => { localStorage.setItem('poker.limit', input.value); show(); });
  show();
  root.replaceChildren(
    el('h1', {}, 'Cheat sheet'),
    el('div', { class: 'panel' }, el('strong', {}, 'My loss limit'), el('div', { class: 'row' }, input), saved),
    ...SHEET.map(([title, lines]) => el('div', { class: 'panel' }, el('strong', {}, title), el('ul', {}, lines.map((l) => el('li', {}, l))))),
    el('div', { class: 'panel' }, el('strong', {}, 'Read the table'),
      el('ul', {}, Object.values(STYLES).map((s) => el('li', {}, `${s.name}: ${s.tip}`)))));
}
