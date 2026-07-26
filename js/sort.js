/**
 * Rearranging a deck you have already built.
 *
 * Pairing decides *which* Magic card goes with a playing card; this decides
 * *where* each one sits. The point is to get the cards you care about onto the
 * ranks you notice — aces and face cards — so the deck reads sensibly when it
 * is fanned in your hand.
 *
 * Optionally the four suits are given a Magic colour each first, and the sort
 * then runs *within* each suit. That has to cope with a mismatch: Magic has
 * five colours plus multicoloured plus colourless, which is seven groups for
 * four suits, and a suit only holds thirteen cards.
 *
 * Everything it sorts on (`cmc`, `rarity`, `type_line`, `colors`) is already
 * stored on each card, so this never touches the network.
 */

import { state, setCards } from './state.js';
import { SUITS, isExtra } from './deck.js';

/**
 * Rank importance, best first. Ace high on purpose — this is about which cards
 * catch your eye, not about ace-low game rules.
 */
const IMPORTANCE = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2'];
const rankOrder = new Map(IMPORTANCE.map((r, i) => [r, i]));
const suitOrder = new Map(SUITS.map((s, i) => [s.key, i]));

/** Scryfall's rarity values, scored so the scarcer ones land on higher ranks. */
const RARITY = { mythic: 5, rare: 4, special: 3, bonus: 3, uncommon: 2, common: 1 };

const rarityScore = (card) => RARITY[card.rarity] ?? 0;
const legendary = (card) => (/\bLegendary\b/.test(card.type_line ?? '') ? 1 : 0);
const byName = (a, b) => a.name.localeCompare(b.name);
const byCmc = (a, b) => b.cmc - a.cmc;

/** Ties fall through to mana value then name, so the result is stable. */
const then = (...comparators) => (a, b) => {
  for (const cmp of comparators) {
    const r = cmp(a, b);
    if (r !== 0) return r;
  }
  return 0;
};

export const SORT_KEYS = {
  cmc: {
    label: 'Mana value',
    note: 'Most expensive on the aces, lands and cheap spells down at the twos.',
    compare: then(byCmc, byName),
  },
  rarity: {
    label: 'Rarity',
    note: 'Mythics on the aces, then rares, uncommons and commons.',
    compare: then((a, b) => rarityScore(b) - rarityScore(a), byCmc, byName),
  },
  legendary: {
    label: 'Legendary first',
    note: 'Legendary cards take the aces and face cards, everything else follows.',
    compare: then((a, b) => legendary(b) - legendary(a), byCmc, byName),
  },
  name: {
    label: 'Card name',
    note: 'Alphabetical, A first.',
    compare: byName,
  },
};

/* ── colour groups ───────────────────────────────────────────────────────── */

export const COLOUR_NAMES = {
  W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green',
  M: 'Multicolour', C: 'Colourless',
};

/** Lands and artifacts have no colours, so they gather under 'C' by themselves. */
export function colourGroup(card) {
  const colors = card.colors ?? [];
  if (colors.length === 0) return 'C';
  if (colors.length > 1) return 'M';
  return colors[0];
}

/**
 * Which suit each colour would rather have, best first. Only a tie-breaker —
 * the deck's actual contents decide who gets to pick — but it means the common
 * cases come out looking deliberate: red on hearts, black on clubs.
 */
const AFFINITY = {
  W: ['D', 'C', 'S', 'H'],
  U: ['S', 'D', 'C', 'H'],
  B: ['C', 'S', 'D', 'H'],
  R: ['H', 'D', 'C', 'S'],
  G: ['C', 'H', 'D', 'S'],
  M: ['H', 'D', 'S', 'C'],
  C: ['D', 'S', 'C', 'H'],
};

/**
 * Assigns colour groups to suits, biggest group first so the colours you have
 * most of get their own suit. Anything left over once the four suits are taken
 * joins the smallest group's suit.
 *
 * @returns {Map<string, string>} colour group → suit key
 */
export function assignColoursToSuits(cards) {
  const counts = new Map();
  for (const card of cards) {
    const g = colourGroup(card);
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }

  const groups = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  const free = new Set(SUITS.map((s) => s.key));
  const load = new Map(SUITS.map((s) => [s.key, 0]));
  const map = new Map();

  for (const [group, n] of groups) {
    let suit;
    if (free.size) {
      // The biggest colours pick first, guided by affinity.
      suit = AFFINITY[group]?.find((s) => free.has(s)) ?? [...free][0];
      free.delete(suit);
    } else {
      // Out of suits. Join the emptiest one rather than piling every leftover
      // colour onto the same suit, which just forces them all to spill again.
      suit = [...load.entries()].sort((a, b) => a[1] - b[1] || suitOrder.get(a[0]) - suitOrder.get(b[0]))[0][0];
    }
    map.set(group, suit);
    load.set(suit, load.get(suit) + n);
  }
  return map;
}

/** Suit key → the colour groups sharing it, for showing the plan in the UI. */
export function suitColourPlan(cards = state.deck.filter((s) => s.card).map((s) => s.card)) {
  const map = assignColoursToSuits(cards);
  const plan = new Map(SUITS.map((s) => [s.key, []]));
  for (const [group, suit] of map) plan.get(suit)?.push(group);
  return plan;
}

/* ── slot ordering ───────────────────────────────────────────────────────── */

/** Best rank first. Across suits when ungrouped, within a suit when grouped. */
function byImportance(a, b) {
  if (isExtra(a) !== isExtra(b)) return isExtra(a) ? 1 : -1;
  if (isExtra(a)) return Number(a.rank) - Number(b.rank);
  const r = rankOrder.get(a.rank) - rankOrder.get(b.rank);
  return r !== 0 ? r : suitOrder.get(a.suit) - suitOrder.get(b.suit);
}

/* ── the sort ────────────────────────────────────────────────────────────── */

/** One level of undo, because sorting rewrites all 52 slots at once. */
let previous = null;

/**
 * @param {object} opts
 * @param {keyof SORT_KEYS} opts.key
 * @param {boolean} [opts.bestHigh]      true: best cards on the aces
 * @param {boolean} [opts.groupColours]  true: give each Magic colour a suit
 * @returns {number} how many cards were placed
 */
export function sortDeck({ key, bestHigh = true, groupColours = true }) {
  const spec = SORT_KEYS[key];
  if (!spec) return 0;

  const cards = state.deck.filter((s) => s.card).map((s) => s.card);
  if (!cards.length) return 0;

  previous = state.deck.map((s) => [s.id, s.card]);

  const order = (list) => {
    const sorted = [...list].sort(spec.compare);
    return bestHigh ? sorted : sorted.reverse();
  };

  const pairs = groupColours && new Set(cards.map(colourGroup)).size > 1
    ? groupedPairs(cards, order)
    : flatPairs(cards, order);

  setCards(pairs);
  return cards.length;
}

/** Best cards on the aces, spread across all four suits. */
function flatPairs(cards, order) {
  const sorted = order(cards);
  const targets = [...state.deck].sort(byImportance);
  return targets.map((slot, i) => [slot.id, sorted[i] ?? null]);
}

/** Each colour on its own suit, sorted within that suit. */
function groupedPairs(cards, order) {
  const assignment = assignColoursToSuits(cards);
  // 'J' is the joker/extra slots, which take whatever does not fit elsewhere.
  const keys = [...SUITS.map((s) => s.key), 'J'];

  const capacity = new Map(keys.map((k) => [k, state.deck.filter((s) => s.suit === k).length]));
  const buckets = new Map(keys.map((k) => [k, []]));

  for (const card of cards) {
    const suit = assignment.get(colourGroup(card)) ?? keys[0];
    buckets.get(suit).push(card);
  }

  // A colour can easily outnumber the thirteen cards a suit holds. Order each
  // bucket first so the cards that spill are the least important ones.
  const overflow = [];
  for (const k of keys) {
    const list = order(buckets.get(k));
    const cap = capacity.get(k);
    overflow.push(...list.splice(cap));
    buckets.set(k, list);
  }

  for (const card of overflow) {
    const target = keys
      .map((k) => ({ k, free: capacity.get(k) - buckets.get(k).length }))
      .filter((x) => x.free > 0)
      .sort((a, b) => b.free - a.free)[0];
    if (target) buckets.get(target.k).push(card);
  }

  const pairs = [];
  for (const k of keys) {
    const list = buckets.get(k);
    const isHome = (card) => assignment.get(colourGroup(card)) === k;
    // A suit's own colours get its good ranks; cards that only spilled in here
    // go to the bottom, rather than an adopted card taking the ace.
    const ordered = [...order(list.filter(isHome)), ...order(list.filter((c) => !isHome(c)))];
    const slots = state.deck.filter((s) => s.suit === k).sort(byImportance);
    slots.forEach((slot, i) => pairs.push([slot.id, ordered[i] ?? null]));
  }
  return pairs;
}

export function undoSort() {
  if (!previous) return false;
  setCards(previous);
  previous = null;
  return true;
}
