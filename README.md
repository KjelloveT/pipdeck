# Pipdeck

**One deck, two games.**

Take a standard 52-card playing deck and pair every card with a Magic: The
Gathering card. Export print-ready proxies at true card size, where each printed
card carries the Magic art *and* the suit and rank pips in the corners.

The result is a single deck of cards you can carry around: play poker, whist or
rummy with people who have never heard of Magic, and when you meet someone who
has, play a game of Magic with the same cards.

## What it does

- A grid of all 52 cards. Click any one to search Scryfall and pair a Magic card
  with it.
- Paste an existing decklist (Arena, MTGO or plain text) and pair the whole
  thing at once — auto-pair by decklist order or by mana value, then drag
  individual cards where you want them.
- Sort the deck by mana value, rarity, legendary status or name, so the cards
  worth noticing land on the aces and face cards — optionally giving each Magic
  colour its own suit first. Drag any two cards onto each other to swap them by
  hand.
- Expand past 52 with extra slots if your deck needs 60.
- Export a PDF laid out nine cards to a page at exactly 63 × 88 mm, with crop
  marks. Print, cut, sleeve.

Everything runs in the browser. There is no account, no server, no database and
no dependencies — your deck lives in `localStorage`, and you can save it to a
file.

## Running it locally

ES modules need a real HTTP origin, so `file://` will not work:

```bash
python -m http.server 8080
```

Then open <http://localhost:8080>.

## Deploying

The repo root is the site — there is no build step. It deploys to Azure Static
Web Apps on every push to `main`.

**[DEPLOY.md](DEPLOY.md) has the step-by-step**, from an empty GitHub account to
a live URL.

Security headers, including a strict Content-Security-Policy, are set in
`staticwebapp.config.json`.

## Printing notes

- Print at **100% / actual size**. "Fit to page" will silently shrink the cards
  and they will no longer match a real Magic card.
- Anything from 200 gsm upwards feels right. Thinner paper works fine if you are
  sleeving the proxies in front of a real card.
- A corner rounder makes a surprising difference.

## Credits and legal

Card data and images come from [Scryfall](https://scryfall.com).

Pipdeck is unofficial Fan Content permitted under the Wizards of the Coast Fan
Content Policy. It is not approved or endorsed by Wizards. Magic: The Gathering,
its card images and their artwork are © Wizards of the Coast LLC and the
respective illustrators.

Proxies made with this tool are for personal, non-commercial use — playtesting
and kitchen-table games. Do not sell them, and do not use them in sanctioned
events.
