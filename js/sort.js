/**
 * Rearranging a deck you have already built.
 *
 * Pairing decides *which* Magic card goes with a playing card; this decides
 * *where* each one sits. The point is to get the cards you care about onto the
 * ranks you notice — aces and face cards — so the deck reads sensibly when it
 * is fanned in your hand.
 *
 * Everything it sorts on (`cmc`, `rarity`, `type_line`) is already stored on
 * each card, so this never touches the network.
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

/** Ties fall through to mana value then name, so the result is stable. */
const then = (...comparators) => (a, b) => {
  for (const cmp of comparators) {
    const r = cmp(a, b);
    if (r !== 0) return r;
  }
  return 0;
};

const byCmc = (a, b) => b.cmc - a.cmc;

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

/** Slot order: best rank first, spread across all four suits at each rank. */
function byImportance(a, b) {
  if (isExtra(a) !== isExtra(b)) return isExtra(a) ? 1 : -1;
  if (isExtra(a)) return Number(a.rank) - Number(b.rank);
  const r = rankOrder.get(a.rank) - rankOrder.get(b.rank);
  return r !== 0 ? r : suitOrder.get(a.suit) - suitOrder.get(b.suit);
}

/** One level of undo, because sorting rewrites all 52 slots at once. */
let previous = null;

/**
 * @param {keyof SORT_KEYS} key
 * @param {boolean} bestHigh  true: best cards on aces. false: reverse.
 * @returns {number} how many cards were placed
 */
export function sortDeck(key, bestHigh = true) {
  const spec = SORT_KEYS[key];
  if (!spec) return 0;

  const cards = state.deck.filter((s) => s.card).map((s) => s.card);
  if (!cards.length) return 0;

  previous = state.deck.map((s) => [s.id, s.card]);

  cards.sort(spec.compare);
  if (!bestHigh) cards.reverse();

  // Empty slots fall to the bottom ranks: `cards` simply runs out.
  const targets = [...state.deck].sort(byImportance);
  setCards(targets.map((slot, i) => [slot.id, cards[i] ?? null]));
  return cards.length;
}

export function canUndoSort() {
  return previous !== null;
}

export function undoSort() {
  if (!previous) return false;
  setCards(previous);
  previous = null;
  return true;
}
