/**
 * The playing-card side of the deck: suits, ranks, slots.
 *
 * A slot is one physical card. It always has a playing-card identity (suit +
 * rank) and may also carry a Magic card. Slot ids are stable so that pairings
 * survive reordering and reloads.
 */

export const SUITS = [
  { key: 'S', name: 'Spades',   glyph: '♠', color: 'black' },
  { key: 'H', name: 'Hearts',   glyph: '♥', color: 'red'   },
  { key: 'D', name: 'Diamonds', glyph: '♦', color: 'red'   },
  { key: 'C', name: 'Clubs',    glyph: '♣', color: 'black' },
];

/** Extra slots beyond the standard 52 print with a joker pip. */
export const JOKER = { key: 'J', name: 'Joker', glyph: '★', color: 'black' };

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

const SUIT_BY_KEY = new Map([...SUITS, JOKER].map((s) => [s.key, s]));

export function suitOf(slot) {
  return SUIT_BY_KEY.get(slot.suit) ?? JOKER;
}

/** "Ace of Spades", "Joker 3" — used for labels and screen readers. */
export function slotName(slot) {
  if (slot.suit === 'J') return `Joker ${slot.rank}`;
  const long = { A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' }[slot.rank] ?? slot.rank;
  return `${long} of ${suitOf(slot).name}`;
}

/** Compact label used on the card face and in tight UI: "A♠". */
export function slotPip(slot) {
  return slot.suit === 'J' ? JOKER.glyph : `${slot.rank}${suitOf(slot).glyph}`;
}

function makeSlot(suit, rank) {
  return { id: `${suit}-${rank}`, suit, rank, card: null };
}

/** The standard 52, ordered spades, hearts, diamonds, clubs, ace low. */
export function createDeck() {
  return SUITS.flatMap((s) => RANKS.map((r) => makeSlot(s.key, r)));
}

/** Next free joker id, so repeated add/remove never collides. */
export function makeExtraSlot(deck) {
  let n = 1;
  const taken = new Set(deck.map((s) => s.id));
  while (taken.has(`J-${n}`)) n += 1;
  return makeSlot('J', String(n));
}

export const isExtra = (slot) => slot.suit === 'J';
export const standardSlots = (deck) => deck.filter((s) => !isExtra(s));
export const extraSlots = (deck) => deck.filter(isExtra);
