/**
 * Decklist text → card identifiers.
 *
 * Pure functions, no DOM and no network, so this is the one part of the app
 * that is easy to reason about in isolation.
 *
 * Handles what people actually paste:
 *   4 Lightning Bolt
 *   4x Lightning Bolt
 *   4 Lightning Bolt (M10) 146
 *   1 Delver of Secrets (ISD) 51 *F*
 *   SB: 3 Pyroblast
 *   Fire // Ice
 *   Deck / Sideboard / Commander section headers, // and # comments
 */

/** Section headers that appear on a line of their own in Arena and MTGO lists. */
const SECTION = /^(deck|sideboard|maybeboard|commander|companion|about|main ?deck|creatures?|lands?|spells?|instants?|sorceries|artifacts?|enchantments?|planeswalkers?)\b\s*:?\s*(\(\d+\))?$/i;

/** Trailing Arena/Moxfield annotations: *F*, *E*, [Foil], and so on. */
const ANNOTATION = /\s*(\*[A-Za-z]+\*|\[[^\]]*\])\s*$/g;

/** "(m10) 146" or "(m10) 146a" at the end of a line. */
const PRINTING = /\s*\(([A-Za-z0-9]{2,6})\)\s+([A-Za-z0-9★†-]+)\s*$/;

/** "4 ", "4x ", "4 x " — Arena and MTGO both leave the count first. */
const COUNT = /^(\d{1,3})\s*[xX]?\s+(.+)$/;

/**
 * @typedef {{count: number, name: string, set: string|null,
 *            collectorNumber: string|null, section: string, raw: string}} Entry
 */

/**
 * @param {string} text
 * @returns {{entries: Entry[], ignored: string[]}}
 */
export function parseDecklist(text) {
  const entries = [];
  const ignored = [];
  let section = 'deck';

  for (const rawLine of String(text).split(/\r?\n/)) {
    const raw = rawLine.trim();
    if (!raw) continue;

    // Comments, but only at the start of a line — "Fire // Ice" is a card name.
    if (raw.startsWith('//') || raw.startsWith('#')) continue;

    // Old MTGO sideboard prefix.
    const sbMatch = raw.match(/^SB:\s*/i);
    let line = sbMatch ? raw.slice(sbMatch[0].length) : raw;
    if (sbMatch) section = 'sideboard';

    if (SECTION.test(line)) {
      section = line.toLowerCase().replace(/[^a-z ]/g, '').trim();
      continue;
    }

    line = line.replace(ANNOTATION, '').trim();
    if (!line) continue;

    const counted = line.match(COUNT);
    // A line with no count is still a card — plenty of lists are just names.
    const count = counted ? Number(counted[1]) : 1;
    let name = counted ? counted[2].trim() : line;

    let set = null;
    let collectorNumber = null;
    const printing = name.match(PRINTING);
    if (printing) {
      set = printing[1].toLowerCase();
      collectorNumber = printing[2];
      name = name.slice(0, printing.index).trim();
    }

    if (!name || count < 1) {
      ignored.push(raw);
      continue;
    }
    entries.push({ count, name, set, collectorNumber, section, raw });
  }

  return { entries, ignored };
}

/** One identifier per distinct card, with the total number of copies wanted. */
export function uniqueIdentifiers(entries) {
  const map = new Map();
  for (const entry of entries) {
    const key = entry.set && entry.collectorNumber
      ? `${entry.set}/${entry.collectorNumber}`
      : entry.name.toLowerCase();
    const existing = map.get(key);
    if (existing) existing.count += entry.count;
    else map.set(key, { ...entry });
  }
  return [...map.values()];
}

export const totalCards = (entries) => entries.reduce((sum, e) => sum + e.count, 0);
