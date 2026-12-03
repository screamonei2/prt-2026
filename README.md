# Nei Santos — Product Design Portfolio

Independent, self-hosted portfolio built with semantic HTML, modern CSS and
small progressive-enhancement JavaScript.

The project owns and serves its complete runtime:

- local images and galleries;
- local Inter and Bebas Neue webfonts;
- responsive layout and navigation;
- reveal, cursor, parallax and page-transition interactions;
- accessible image lightbox;
- unique metadata and structured data for every case study;
- local `robots.txt` and `sitemap.xml`.

No site-builder runtime, CDN, tracking endpoint or remote code is required.

## Run locally

```bash
npm start
```

Open `http://localhost:4173`.

## Routes

- `/`
- `/work/global-forest-watch-pro/`
- `/work/antecipag/`
- `/work/allegiant/`
- `/404.html`

## Structure

- `assets/css/styles.css` — shared visual system and responsive layout
- `assets/js/main.js` — interactions and progressive enhancement
- `assets/images/` — locally hosted project imagery
- `assets/fonts/` — locally hosted webfonts
- `server.mjs` — dependency-free local static server
