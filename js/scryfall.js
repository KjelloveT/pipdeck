/**
 * Scryfall API client.
 *
 * Everything that touches api.scryfall.com goes through here. Two reasons:
 * Scryfall asks for 50–100 ms between requests, which needs one shared gate,
 * and every card we resolve gets cached in IndexedDB so a reload or a repeated
 * decklist paste costs nothing.
 *
 * Docs: https://scryfall.com/docs/api
 */

const API = 'https://api.scryfall.com';
const MIN_GAP_MS = 100;
const COLLECTION_MAX = 75;   // hard limit of POST /cards/collection

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ── rate-limited request gate ───────────────────────────────────────────── */

let chain = Promise.resolve();
let lastRequestAt = 0;

/** Serialises requests and keeps at least MIN_GAP_MS between them. */
function enqueue(task) {
  const result = chain.then(async () => {
    const wait = lastRequestAt + MIN_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();
    return task();
  });
  // Keep the chain alive even when one request rejects.
  chain = result.then(() => {}, () => {});
  return result;
}

export class ScryfallError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'ScryfallError';
    this.status = status;
    this.code = code;
  }
}

async function request(path, { method = 'GET', body = null, retries = 3 } = {}) {
  return enqueue(async () => {
    for (let attempt = 0; ; attempt += 1) {
      let res;
      try {
        res = await fetch(API + path, {
          method,
          headers: {
            Accept: 'application/json',
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch (err) {
        throw new ScryfallError('Could not reach Scryfall. Check your connection.', 0, 'network');
      }

      if (res.status === 429 && attempt < retries) {
        const retryAfter = Number(res.headers.get('Retry-After')) || 0;
        await sleep(retryAfter ? retryAfter * 1000 : 500 * 2 ** attempt);
        lastRequestAt = Date.now();
        continue;
      }

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new ScryfallError(
          data?.details ?? `Scryfall returned ${res.status}.`,
          res.status,
          data?.code,
        );
      }
      return data;
    }
  });
}

/* ── IndexedDB cache ─────────────────────────────────────────────────────── */

const DB_NAME = 'pipdeck';
const DB_VERSION = 1;
let dbPromise = null;

function openDb() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('cards')) db.createObjectStore('cards', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('lookups')) db.createObjectStore('lookups', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((err) => {
    // Private browsing or a blocked DB: run without a cache rather than fail.
    console.warn('IndexedDB unavailable, running without a card cache:', err);
    return null;
  });
  return dbPromise;
}

async function idbGet(store, key) {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    const req = db.transaction(store, 'readonly').objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(undefined);
  });
}

async function idbPut(store, value) {
  const db = await openDb();
  if (!db) return;
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
}

/** Cache a resolved card under its id and under every key that found it. */
async function cache(card, ...keys) {
  await idbPut('cards', card);
  for (const key of keys) if (key) await idbPut('lookups', { key, id: card.id });
}

async function cached(key) {
  const hit = await idbGet('lookups', key);
  return hit ? idbGet('cards', hit.id) : undefined;
}

const nameKey = (name) => `name:${name.trim().toLowerCase()}`;
const printKey = (set, cn) => `print:${String(set).toLowerCase()}:${String(cn).toLowerCase()}`;

/**
 * `/cards/collection` rejects full split and double-faced names — send it
 * "Fire", not "Fire // Ice", even though `/cards/named` accepts both. Arena
 * exports the full name, so decklists hit this constantly.
 */
const firstFace = (name) => String(name).split('//')[0].trim();

/* ── shaping Scryfall's payload into what we store ───────────────────────── */

/**
 * Double-faced cards carry their images per face rather than at the top level.
 * Split, flip and adventure cards keep the top-level image.
 */
function faceImages(json) {
  if (json.image_uris?.png) return { front: json.image_uris.png, back: null };
  const faces = json.card_faces ?? [];
  return {
    front: faces[0]?.image_uris?.png ?? null,
    back: faces[1]?.image_uris?.png ?? null,
  };
}

/** Trims a Scryfall card to the fields Pipdeck actually uses. */
export function toCard(json) {
  const img = faceImages(json);
  const front = json.card_faces?.[0] ?? json;
  const back = img.back ? json.card_faces[1] : null;

  return {
    id: json.id,
    oracle_id: json.oracle_id ?? json.card_faces?.[0]?.oracle_id ?? null,
    name: json.name,
    set: json.set,
    set_name: json.set_name,
    collector_number: json.collector_number,
    type_line: json.type_line ?? front.type_line ?? '',
    oracle_text: json.oracle_text ?? front.oracle_text ?? '',
    mana_cost: json.mana_cost ?? front.mana_cost ?? '',
    cmc: typeof json.cmc === 'number' ? json.cmc : 0,
    colors: json.colors ?? front.colors ?? [],
    artist: json.artist ?? front.artist ?? '',
    rarity: json.rarity ?? '',
    scryfall_uri: json.scryfall_uri ?? '',
    image_png: img.front,
    back: back
      ? {
          name: back.name,
          type_line: back.type_line ?? '',
          oracle_text: back.oracle_text ?? '',
          artist: back.artist ?? json.artist ?? '',
          image_png: img.back,
        }
      : null,
  };
}

/* ── endpoints ───────────────────────────────────────────────────────────── */

/** Names only — cheap enough to call on every keystroke (debounced). */
export async function autocomplete(query) {
  if (query.trim().length < 2) return [];
  const data = await request(`/cards/autocomplete?q=${encodeURIComponent(query)}`);
  return data?.data ?? [];
}

/** Full Scryfall search syntax: `t:goblin c:r`, `set:neo`, and so on. */
export async function search(query, { unique = 'cards' } = {}) {
  if (!query.trim()) return [];
  try {
    const data = await request(
      `/cards/search?q=${encodeURIComponent(query)}&unique=${unique}&order=name`,
    );
    const cards = (data?.data ?? []).map(toCard).filter((c) => c.image_png);
    for (const card of cards) await cache(card, nameKey(card.name));
    return cards;
  } catch (err) {
    // "No cards found" is a 404 here, which is a normal empty result, not a fault.
    if (err instanceof ScryfallError && err.status === 404) return [];
    throw err;
  }
}

export async function byName(name, { exact = true } = {}) {
  const key = nameKey(name);
  const hit = await cached(key);
  if (hit) return hit;

  const param = exact ? 'exact' : 'fuzzy';
  const json = await request(`/cards/named?${param}=${encodeURIComponent(name)}`);
  const card = toCard(json);
  await cache(card, key, nameKey(card.name));
  return card;
}

export async function byId(id) {
  const hit = await idbGet('cards', id);
  if (hit) return hit;
  const card = toCard(await request(`/cards/${id}`));
  await cache(card, nameKey(card.name));
  return card;
}

/**
 * Resolves many cards at once.
 *
 * @param {{name?: string, set?: string, collectorNumber?: string}[]} entries
 * @param {(done: number, total: number) => void} [onProgress]
 * @returns {Promise<{found: Map<number, object>, notFound: number[]}>}
 *   `found` maps the index in `entries` to a card; `notFound` lists the
 *   indices that Scryfall could not resolve.
 */
export async function resolveMany(entries, onProgress) {
  const found = new Map();
  const notFound = [];
  const pending = [];

  // Cache first — a repeated paste of the same list should hit the network zero times.
  for (const [i, entry] of entries.entries()) {
    const key = entry.set && entry.collectorNumber
      ? printKey(entry.set, entry.collectorNumber)
      : nameKey(entry.name ?? '');
    const hit = await cached(key);
    if (hit) found.set(i, hit);
    else pending.push({ index: i, entry, key });
  }

  onProgress?.(entries.length - pending.length, entries.length);

  for (let start = 0; start < pending.length; start += COLLECTION_MAX) {
    const batch = pending.slice(start, start + COLLECTION_MAX);
    const identifiers = batch.map(({ entry }) =>
      entry.set && entry.collectorNumber
        ? { set: entry.set.toLowerCase(), collector_number: String(entry.collectorNumber) }
        : { name: firstFace(entry.name) },
    );

    let data;
    try {
      data = await request('/cards/collection', { method: 'POST', body: { identifiers } });
    } catch (err) {
      // A whole failed batch means those entries are unresolved, not that the
      // rest of the list should be abandoned.
      for (const { index } of batch) notFound.push(index);
      console.warn('Collection batch failed:', err);
      continue;
    }

    const cards = (data?.data ?? []).map(toCard);
    // Scryfall does not return results in request order, so match them back up.
    const byNameKey = new Map();
    const byPrintKey = new Map();
    for (const card of cards) {
      byNameKey.set(nameKey(card.name), card);
      byPrintKey.set(printKey(card.set, card.collector_number), card);
      await cache(card, nameKey(card.name), printKey(card.set, card.collector_number));
    }

    for (const { index, entry, key } of batch) {
      // A list that says "Delver of Secrets" gets back
      // "Delver of Secrets // Insectile Aberration", so fall back to a
      // first-face match before declaring the entry unresolved.
      const card = byPrintKey.get(key)
        ?? byNameKey.get(nameKey(entry.name ?? ''))
        ?? byNameKey.get(nameKey(firstFace(entry.name ?? '')))
        ?? cards.find((c) =>
          c.name.toLowerCase().startsWith(`${firstFace(entry.name ?? '').toLowerCase()} //`));
      if (card) {
        found.set(index, card);
        await cache(card, key);
      } else {
        notFound.push(index);
      }
    }

    onProgress?.(found.size + notFound.length, entries.length);
  }

  notFound.sort((a, b) => a - b);
  return { found, notFound };
}

/** A random card with an image — used by "fill empty slots randomly". */
export async function randomCard(query = '') {
  const q = query ? `?q=${encodeURIComponent(query)}` : '';
  const card = toCard(await request(`/cards/random${q}`));
  await cache(card, nameKey(card.name));
  return card;
}
