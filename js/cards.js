// Cards are integers 0..51: rank = floor(c / 4) + 2 (2..14), suit = c % 4.
export const RANKS = '23456789TJQKA';
export const SUITS = 'shdc';
export const SUIT_SYMBOLS = ['♠', '♥', '♦', '♣'];

export const rankOf = (c) => (c >> 2) + 2;
export const suitOf = (c) => c & 3;
export const rankChar = (r) => RANKS[r - 2];
export const cardStr = (c) => rankChar(rankOf(c)) + SUITS[suitOf(c)];
export const cardsStr = (cs) => cs.map(cardStr).join(' ');
export const parseCard = (s) => RANKS.indexOf(s[0].toUpperCase()) * 4 + SUITS.indexOf(s[1].toLowerCase());
export const parseCards = (s) => s.trim().split(/\s+/).filter(Boolean).map(parseCard);

export const randInt = (n, rng = Math.random) => Math.floor(rng() * n);
export const pick = (arr, rng = Math.random) => arr[randInt(arr.length, rng)];

export function shuffle(arr, rng = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(i + 1, rng);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function newDeck(exclude = []) {
  const used = new Set(exclude);
  const d = [];
  for (let c = 0; c < 52; c++) if (!used.has(c)) d.push(c);
  return d;
}

// Small seeded generator, so tests are repeatable.
export function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const CATEGORY = {
  HIGH: 0, PAIR: 1, TWO_PAIR: 2, TRIPS: 3, STRAIGHT: 4,
  FLUSH: 5, FULL: 6, QUADS: 7, STRAIGHT_FLUSH: 8,
};
export const CATEGORY_NAMES = [
  'high card', 'one pair', 'two pair', 'three of a kind', 'straight',
  'flush', 'full house', 'four of a kind', 'straight flush',
];

// Highest card of a straight in a rank bitmask (bit r = rank r), or 0. A also counts as 1.
export function straightHigh(mask) {
  if (mask & (1 << 14)) mask |= 1 << 1;
  for (let hi = 14; hi >= 5; hi--) {
    const need = 0x1f << (hi - 4);
    if ((mask & need) === need) return hi;
  }
  return 0;
}

const counts = new Uint8Array(15);
const suitCount = new Uint8Array(4);
const suitMask = new Int32Array(4);

const pack = (cat, a = 0, b = 0, c = 0, d = 0, e = 0) =>
  (cat << 20) | (a << 16) | (b << 12) | (c << 8) | (d << 4) | e;

// Best poker hand from up to 7 cards, as one comparable number (higher wins).
export function evaluate(cards) {
  counts.fill(0);
  suitCount.fill(0);
  suitMask.fill(0);
  let mask = 0;
  for (let i = 0; i < cards.length; i++) {
    const r = (cards[i] >> 2) + 2;
    const s = cards[i] & 3;
    counts[r]++;
    suitCount[s]++;
    suitMask[s] |= 1 << r;
    mask |= 1 << r;
  }

  let flushMask = 0;
  for (let s = 0; s < 4; s++) if (suitCount[s] >= 5) flushMask = suitMask[s];
  if (flushMask) {
    const sf = straightHigh(flushMask);
    if (sf) return pack(CATEGORY.STRAIGHT_FLUSH, sf);
  }

  let quad = 0, trip1 = 0, trip2 = 0, pair1 = 0, pair2 = 0;
  for (let r = 14; r >= 2; r--) {
    const n = counts[r];
    if (n === 4) quad = r;
    else if (n === 3) { if (!trip1) trip1 = r; else if (!trip2) trip2 = r; }
    else if (n === 2) { if (!pair1) pair1 = r; else if (!pair2) pair2 = r; }
  }

  // Highest `n` ranks present, skipping up to two used ranks.
  const kickers = (n, x = 0, y = 0) => {
    const out = [];
    for (let r = 14; r >= 2 && out.length < n; r--) {
      if (counts[r] && r !== x && r !== y) out.push(r);
    }
    return out;
  };

  if (quad) return pack(CATEGORY.QUADS, quad, ...kickers(1, quad));
  if (trip1 && (trip2 || pair1)) return pack(CATEGORY.FULL, trip1, Math.max(trip2, pair1));
  if (flushMask) {
    const top = [];
    for (let r = 14; r >= 2 && top.length < 5; r--) if (flushMask & (1 << r)) top.push(r);
    return pack(CATEGORY.FLUSH, ...top);
  }
  const st = straightHigh(mask);
  if (st) return pack(CATEGORY.STRAIGHT, st);
  if (trip1) return pack(CATEGORY.TRIPS, trip1, ...kickers(2, trip1));
  if (pair1 && pair2) return pack(CATEGORY.TWO_PAIR, pair1, pair2, ...kickers(1, pair1, pair2));
  if (pair1) return pack(CATEGORY.PAIR, pair1, ...kickers(3, pair1));
  return pack(CATEGORY.HIGH, ...kickers(5));
}

export const categoryOf = (score) => score >> 20;

// Chance (0..1, ties split) that `hero` wins at showdown.
// `opponents` is a list of filters: (cards) => weight 0..1, or null for any two cards.
export function equity(hero, board, opponents, iterations = 600, rng = Math.random) {
  const base = newDeck([...hero, ...board]);
  const deck = base.slice();
  let total = 0;
  const hands = opponents.map(() => [0, 0]);
  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < base.length; i++) deck[i] = base[i];
    let used = 0;
    // Partial Fisher-Yates: draw a random card from the unused part of the deck.
    const draw = () => {
      const j = used + randInt(deck.length - used, rng);
      const c = deck[j];
      deck[j] = deck[used];
      deck[used] = c;
      used++;
      return c;
    };
    for (let o = 0; o < opponents.length; o++) {
      const filter = opponents[o];
      for (let attempt = 0; ; attempt++) {
        const a = draw(), b = draw();
        if (!filter || attempt >= 60 || rng() < filter([a, b])) {
          hands[o][0] = a;
          hands[o][1] = b;
          break;
        }
        used -= 2;
      }
    }
    const full = board.slice();
    while (full.length < 5) full.push(draw());
    const mine = evaluate([...hero, ...full]);
    let ties = 1, lost = false;
    for (const h of hands) {
      const s = evaluate([h[0], h[1], ...full]);
      if (s > mine) { lost = true; break; }
      if (s === mine) ties++;
    }
    if (!lost) total += 1 / ties;
  }
  return total / iterations;
}
