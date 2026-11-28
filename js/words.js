// Chances in everyday words.
const STEPS = [
  [0.04, 'almost never'], [0.1, 'about 1 time in 15'], [0.14, 'about 1 time in 8'], [0.18, 'about 1 time in 6'],
  [0.225, 'about 1 time in 5'], [0.29, 'about 1 time in 4'], [0.365, 'about 1 time in 3'], [0.45, 'about 2 times in 5'],
  [0.55, 'about half the time'], [0.63, 'about 3 times in 5'], [0.71, 'about 2 times in 3'], [0.775, 'about 3 times in 4'],
  [0.85, 'about 4 times in 5'], [0.95, 'about 9 times in 10'],
];
export const odds = (x) => STEPS.find(([limit]) => x < limit)?.[1] ?? 'nearly always';
