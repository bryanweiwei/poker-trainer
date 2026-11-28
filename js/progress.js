// Turns the log into scores and "what to work on next".
export const SKILLS = ['preflop', 'strength', 'facing', 'value', 'bluff'];

export function mistakeKind(skill, d) {
  const { choice, best } = d;
  if (skill === 'strength') {
    const order = ['junk', 'draw', 'marginal', 'good', 'monster'];
    return order.indexOf(choice) > order.indexOf(best) ? 'You rated hands stronger than they were' : 'You rated hands weaker than they were';
  }
  if (choice === 'fold') return skill === 'preflop' ? 'You folded hands worth playing' : 'You folded when calling or raising was better';
  if (best === 'fold') return skill === 'preflop' ? 'You played hands you should fold' : 'You paid off bets you should fold to';
  if (skill === 'preflop') return best === 'raise' ? 'You called when you should raise' : 'You raised when calling was better';
  if (skill === 'facing') return best === 'raise' ? 'You only called with hands strong enough to raise' : 'You raised when calling was better';
  if (skill === 'value') {
    if (choice === 'check') return 'You checked good hands and missed money';
    if (best === 'check') return 'You bet hands that were not strong enough';
    return choice === 'small' ? 'You bet too small with strong hands' : 'You bet too big';
  }
  return choice === 'bet' ? 'You bluffed in bad spots' : 'You passed up good bluffs';
}

export function decisionsFrom(records) {
  const out = [];
  for (const r of records) {
    if (r.kind === 'drill') out.push({ skill: r.skill, ...r.decision });
    else for (const d of r.decisions || []) out.push({ ...d });
  }
  return out;
}

// A "close" answer counts as half. Looks at the most recent 60 decisions per skill.
export function summarize(records, recent = 60) {
  const all = decisionsFrom(records);
  const skills = SKILLS.map((skill) => {
    const list = all.filter((d) => d.skill === skill).slice(-recent);
    const good = list.filter((d) => d.verdict === 'good').length;
    const close = list.filter((d) => d.verdict === 'close').length;
    const kinds = {};
    for (const d of list) {
      if (d.verdict !== 'mistake') continue;
      const k = mistakeKind(skill, d);
      kinds[k] = (kinds[k] || 0) + 1;
    }
    const top = Object.entries(kinds).sort((a, b) => b[1] - a[1])[0];
    return {
      skill, count: list.length, good, close, mistakes: list.length - good - close,
      score: list.length ? (good + close / 2) / list.length : null,
      topMistake: top ? { text: top[0], times: top[1] } : null,
    };
  });
  // Next: any barely-tried skill first, otherwise the weakest.
  const untried = skills.find((s) => s.count < 10);
  const weakest = [...skills].sort((a, b) => a.score - b.score)[0];
  const common = skills.map((s) => s.topMistake).filter(Boolean).sort((a, b) => b.times - a.times)[0] || null;
  return { skills, total: all.length, next: (untried || weakest).skill, common };
}
