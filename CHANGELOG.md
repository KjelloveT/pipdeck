# Changelog

## Unreleased

### Added
- 52-card deck grid with suit rows, and a card face that lays the suit and rank
  pips over the Magic art — one printed card is both a playing card and a Magic
  card. The same geometry drives the on-screen preview and the print canvas.
- Card search against Scryfall: autocomplete for plain names, full Scryfall
  query syntax when you type operators, and an "other printings" view for
  choosing which art you print.
- Decklist paste for Arena, MTGO and plain-text lists, with set and collector
  number pinning the exact printing. A 60-card list resolves in a single
  request.
- Pairing screen: auto-pair by decklist order, mana value or name, a draggable
  card pool with per-card placed counts, and an overflow tray that offers to add
  the extra slots a 60-card list needs.
- Extra slots beyond the standard 52, which print with a joker pip.
- Print-ready PDF export at exactly 63 × 88 mm, nine cards to an A4 or Letter
  page, with crop marks, tunable pip size and opacity, and optional backs for
  double-faced cards.
- Deck state persisted to `localStorage`, plus save and load to a JSON file.
- Resolved cards cached in IndexedDB, so reopening the site or re-pasting a list
  costs no requests.
- Azure Static Web Apps deployment with a strict Content-Security-Policy.

### Notes
- The PDF is written directly rather than through a library. The document is
  only images on a grid plus hairlines, so `/DCTDecode` and `CompressionStream`
  cover it — no dependency, and exact control over the millimetres.
