// Plain-English explanation of "your seat".
import { el } from './ui.js';

export const SEATS = [
  ['UTG', 'Under the gun', 'Left of the big blind. Acts first before the flop.', 'Only strong hands.'],
  ['HJ', 'Hijack', 'The next seat along.', 'Fairly strong hands.'],
  ['CO', 'Cutoff', 'Just before the dealer.', 'More hands.'],
  ['BTN', 'Dealer button', 'The dealer. Acts last after the flop.', 'The most hands.'],
  ['SB', 'Small blind', 'Left of the dealer. Puts in a small forced bet.', 'Be careful: you act early after the flop.'],
  ['BB', 'Big blind', 'Two left of the dealer. Puts in the bigger forced bet.', 'Check for free if nobody raised.'],
];

let open = false; // stays open while the table redraws

export function seatHelp(position) {
  const mine = SEATS.find((s) => s[0] === position);
  if (!mine) return null;
  const details = el('details', { open },
    el('summary', {}, 'What does my seat mean?'),
    el('p', { class: 'small' }, 'Your seat is where you sit compared with the dealer. The dealer moves one place left every hand, so your seat changes each time. Acting later is better, because you see what others do first.'),
    el('ol', { class: 'seats' }, SEATS.map(([key, name, where, play]) => el('li', { class: key === position ? 'mine' : '' },
      el('strong', {}, `${key} · ${name}`), el('div', { class: 'small' }, `${where} ${play}`)))),
    el('p', { class: 'small dim' }, 'Listed in the order players act before the flop. After the flop, the blinds go first and the dealer last. With more than six players, treat extra early seats like UTG.'));
  details.addEventListener('toggle', () => { open = details.open; });
  return el('div', { class: 'seat-help' },
    el('p', {}, el('strong', {}, `Your seat: ${mine[0]} (${mine[1].toLowerCase()}). `), `${mine[2]} What to play: ${mine[3].toLowerCase()}`),
    details);
}
