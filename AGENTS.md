# AGENTS.md — Pipdeck

Conventions for anyone (human or agent) working in this repo.

## What this is

A static site that lets you pair each card of a standard 52-card playing deck
with a Magic: The Gathering card, then export print-ready proxies at true card
size. One printed card is both the Ace of Spades and, say, Lightning Bolt —
so the same physical deck plays poker with people who do not know Magic, and
Magic with people who do.

## Hard rules

**No build step.** Plain HTML, CSS and native ES modules. No bundler, no
framework, no `package.json`, no transpiling. `output_location` in the Azure
workflow is `""` because the repo root *is* the site. If you find yourself
wanting a build step, that is a signal to simplify the code instead.

**No dependencies at all, currently.** There is no `vendor/` directory and
nothing is loaded from a CDN — a CDN would force `script-src` open in the CSP,
and the whole point of the config below is that it stays tight. If a third-party
script ever genuinely earns its place, commit it to `vendor/` rather than
linking it.

This is why `js/pdf.js` contains a small PDF writer instead of using jsPDF. The
document Pipdeck produces is only images on a grid plus a few hairlines: JPEG
data embeds directly with `/DCTDecode`, and the browser's own
`CompressionStream('deflate')` provides `/FlateDecode` for the lossless path.
That was a better trade than a 350 kB vendored blob.

**CSP is enforced.** `staticwebapp.config.json` sets a real (not report-only)
Content-Security-Policy. Adding any new external host — an image source, an API,
a font — means editing that file in the same commit, or the feature will work
locally and break in production. Current allowances:

- `connect-src`: `https://api.scryfall.com`
- `img-src`: `https://cards.scryfall.io`, `https://svgs.scryfall.io`, plus
  `data:` and `blob:` for canvas previews and generated PDFs
- no inline scripts, no inline styles, no `eval`

**UI language is English.** Magic's card text and Scryfall's search syntax are
English, so mixing languages in the interface reads badly. Comments and commit
messages in English too.

## Scryfall

Read <https://scryfall.com/docs/api> before touching `js/scryfall.js`.

- Every request goes through the queue in `js/scryfall.js`. Nothing else calls
  `fetch` against Scryfall directly — the API asks for 50–100 ms between
  requests and one serialised queue is how we honour that.
- Resolving many cards uses `POST /cards/collection` (up to 75 identifiers per
  request), never a loop of single lookups.
- Resolved cards are cached in IndexedDB by Scryfall id. Do not refetch what is
  already cached.
- Card **data** is free to use. Card **art is not** — it belongs to Wizards and
  the illustrators. The footer attribution and the per-card artist credit are
  not decoration; leave them in. Never add bulk downloading, resale, or anything
  that would take this outside personal-use proxying under the Fan Content
  Policy.

### Scryfall gotchas, found the hard way

- **`/cards/collection` rejects full split and double-faced names.** Send
  `"Fire"`, not `"Fire // Ice"` — even though `/cards/named?exact=` accepts the
  full name happily. Arena exports the full name, so this hits nearly every
  pasted decklist. `firstFace()` in `js/scryfall.js` handles it.
- **Results come back in a different order than you asked for**, and Scryfall
  deduplicates identifiers that resolve to the same card. Match returned cards
  back to your entries by name and printing, never by array position.
- **A name-only lookup can return a longer name**: ask for "Delver of Secrets",
  get "Delver of Secrets // Insectile Aberration". Fall back to a first-face
  prefix match before declaring an entry unresolved.
- **The `png` image has rounded, transparent corners.** Flatten it onto white
  before encoding to JPEG or those corners print black.

## Print geometry

These numbers are load-bearing. A Magic card is **63 × 88 mm**. Scryfall's `png`
image is **744 × 1040 px**, which is exactly 300 dpi at that size — so it is the
only image size to use for export (`large` and `normal` are too small).

Pip *position* is user-controlled and stored in millimetres (`pipInsetX`,
`pipInsetTop`, `pipInsetBottom`), because millimetres are what you can check
against a printed sheet with a ruler. The canvas converts with `mmX`/`mmY`; the
DOM gets the same numbers as percentages of the card. Pip *size* stays a
fraction of card width, scaled by `pipSize`.

The badge sizes itself to its text — measured with `ctx.measureText` on canvas,
by layout in the DOM. Those two disagree by a few tenths of a millimetre. That
is expected and fine: the PDF is the truth, the DOM is a guide.

Pip geometry lives in two places that must agree:

- `PIP` and `FRAME` in `js/cardface.js` — fractions of card width (or height,
  for `FRAME.strip`), used by the canvas path
- `css/card.css` — the same fractions as `cqw` units, used by the DOM path

Change them together, and check the result in both the deck grid and a generated
PDF. Where the two bases differ, convert explicitly and leave the arithmetic in
a comment — the frame strip font is `FRAME.strip * 1040 * FRAME.font / 744`,
which is why the CSS says `7.37cqw` rather than something rounder.

**The `cqw` trap.** An element cannot be its own query container. `cqw` used on
`.card-face` itself silently resolves against the *viewport*, not the card — it
does not error, it just produces a wrong number that looks fine on a big preview
and absurd on a thumbnail. This shipped once: `border-radius: 4.4cqw` came out
at 19 px on a 93 px card instead of 4 px.

So: on `.card-face` itself use `%` or `px`; only its descendants may use `cqw`.
For border-radius, `4.4% / 3.15%` gives the same circular ~2.8 mm corner and is
self-referential-safe. Where a descendant is needed purely to make `cqw` work —
the dashed empty-slot edge — use a `::before`.

## File map

| Path | Role |
|---|---|
| `js/deck.js` | Suits, ranks, slot creation. Pure data, no DOM. |
| `js/state.js` | The single state object, localStorage, pub/sub. All mutations live here. |
| `js/deck-view.js` | Renders the deck grid, handles drag and drop. |
| `js/cardface.js` | One card face → DOM element or print-resolution canvas. |
| `js/scryfall.js` | API client: queue, cache, endpoints. |
| `js/search.js` | Search dialog. |
| `js/decklist.js` | Decklist text → identifiers. Pure, unit-testable. |
| `js/pairing.js` | Bulk pairing dialog. |
| `js/sort.js` | Rearranging an already-paired deck. Pure comparators plus one level of undo. |
| `js/pdf.js` | Minimal PDF writer, page layout, crop marks. |
| `js/export-ui.js` | Export dialog: pip tuning, preview, progress. |
| `js/ui.js` | Toasts, download, small helpers. |

## Testing

There is no test runner. Verify by hand:

1. Serve the repo root over HTTP (`python -m http.server 8080`) — `file://`
   will not work, ES modules need a real origin.
2. Pair a card, reload, confirm it persisted.
3. Paste a 60-card decklist and check the network panel: it should be **one**
   `/cards/collection` request, not sixty.
4. Export a PDF and measure a card in the PDF viewer: it must be exactly
   63 × 88 mm.
5. CSP violations are the usual local-vs-hosted breakage, and a plain
   `http.server` will not catch them. Serve the site with the headers from
   `staticwebapp.config.json` applied, then listen for violations:

   ```js
   addEventListener('securitypolicyviolation', e =>
     console.warn(e.violatedDirective, e.blockedURI));
   ```

   The trap to watch for is `style-src 'self'`: assigning `el.style.width` is
   fine, but an inline `style="..."` attribute injected through `innerHTML` is
   blocked. Build nodes and set `textContent` instead — which you want anyway,
   since card names and pasted decklist text are not yours.

## Changelog

Every user-visible change gets a line in `CHANGELOG.md` under `## Unreleased`.
