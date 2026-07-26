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

### Changed
- Pips now default to the **top-right and bottom-left** corners.
- Pip placement is adjustable: pick which corner the first badge sits in, and
  whether there are two badges in opposite corners or only one.
- New **framed** layout as an alternative to the overlay: the Magic art is
  shrunk and the pips get their own strips above and below it, so nothing on the
  card is covered at all.
- The deck grid now previews the chosen pip settings, so you can see the effect
  without reopening the export dialog.

### Fixed
- **PDF export ignored the pip placement.** `generatePdf` forwarded only four of
  the export options to the renderer, so `pipLayout`, `pipCount` and `pipCorner`
  were dropped and silently replaced by defaults. It now forwards the whole
  options object, which is also what stops the next added option from
  disappearing the same way.
- **Dialogs clipped their own content with no way to scroll.** On a short screen
  this hid the action buttons entirely, so you could not get past the export or
  decklist step. The dialog body is now a scroll region, and the textarea shrinks
  on short screens instead of crowding the buttons out.
- Card corners were far too round. `border-radius` was given in `cqw`, but an
  element cannot be its own query container, so the unit resolved against the
  viewport instead of the card — 19 px of rounding on a 93 px card. The same bug
  made the dashed edge on empty slots much too thick.

### Notes
- The PDF is written directly rather than through a library. The document is
  only images on a grid plus hairlines, so `/DCTDecode` and `CompressionStream`
  cover it — no dependency, and exact control over the millimetres.
