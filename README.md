# 2026 Portfolio

**Home** (`index.html`) — Single-page landing with:

- **Hero** — Landing intro and primary CTA
- **Case studies** — Three cards linking to dedicated case study pages
- **About** — Short bio and personality
- **Bento grid** — Quick visual highlights of previous work
- **Contact** — Email and social links

**Case studies** (`/work/risk-scoring`, `/work/vendor-questionnaires`, `/work/living-trip`) — Each page includes:

1. **Hook hero** — Staggered entrance animation (eyebrow, title, subtitle)
2. **Context** — Problem statement with a **stats sidebar** (e.g. key metrics) to anchor the problem
3. **My role** — 3-column grid (Role, Team, Duration)
4. **Key decisions** — Numbered accordion with **process pills** (Research, Ideation, Design, Validation)
5. **Final design** — Three mocked screens: Risk Matrix, Aggregation Hierarchy, Weighting Config
6. **Impact** — 3-card grid for outcomes/metrics
7. **Takeaway** — Full-width editorial pull quote

## Design playground

Hero, About, and Contact ideas are **on by default** for every visitor (home and case study pages). Case studies stay off. Add `?playground` for a floating panel that can still toggle any idea off. The Product Shot section is not part of the playground.

- Mode is remembered in `localStorage` (`?playground=0` turns it off)
- Live defaults do **not** add query params. With the panel open, active ideas sync to `?pg=hero,cases`. Idea CSS is scoped to `html.pg-<id>` (do not require `html.playground`)
- Each idea is a pair of files: `js/playground/<id>.js` + `css/playground/<id>.css`

## Run locally

Open `index.html` in a browser, or use a simple server:

```bash
# Python 3
python -m http.server 8000

# Node (npx)
npx serve .
```

Then visit `http://localhost:8000`.

## Customize

1. **Copy** — Replace “Your Name”, taglines, and bio in `index.html`.
2. **Case studies** — Home: update card titles, descriptions, and add project images. Case study pages: edit copy in each section; replace Final design placeholders with your screen mocks (Risk Matrix, Aggregation Hierarchy, Weighting Config); add/remove accordion items or pills as needed.
3. **Bento** — Replace `.placeholder` spans with `<img>` tags or background images in `css/styles.css` for each `.bento__item`.
4. **Contact** — Set `href` and text for email and LinkedIn/Twitter in the contact section.
5. **Theme** — Edit CSS variables in `css/styles.css` (`:root`) for colors, spacing, and fonts.

## Structure

```
├── index.html           # Home (hero, case cards, about, bento, contact)
├── work/
│   ├── risk-scoring/index.html
│   ├── vendor-questionnaires/index.html
│   └── living-trip/index.html
├── case-study-1.html    # Redirects to /work/risk-scoring
├── case-study-2.html    # Redirects to /work/vendor-questionnaires
├── case-study-3.html    # Redirects to /work/living-trip
├── css/
│   ├── styles.css       # Global + home styles
│   ├── case-study.css   # Case study page sections
│   ├── playground.css   # Playground panel
│   └── playground/      # Per-idea CSS (hero, cases, about, contact)
├── js/
│   ├── main.js          # Header scroll behavior
│   ├── case-study.js    # Key decisions accordion
│   ├── playground.js    # Playground host + panel
│   └── playground/      # Per-idea JS
└── images/              # Project and bento images
```
