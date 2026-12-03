# PRT 2026

High-fidelity snapshot of the published Framer runtime from
`https://sociable-seat-326545.framer.app/`.

The generated HTML preserves the Framer layout, responsive breakpoints,
interactions, animations, CMS-rendered case studies, and code-component
runtime. Framer-generated JavaScript, fonts, images, and other assets continue
to load from Framer's CDN so the snapshot matches the published build.

## Run locally

```bash
npm start
```

Open `http://localhost:4173`.

Included routes:

- `/`
- `/work/global-forest-watch-pro/`
- `/work/antecipag/`
- `/work/allegiant/`
- `/404.html`

SEO support files are included at `/robots.txt` and `/sitemap.xml`. Each case
study has unique metadata, social sharing imagery, and JSON-LD structured data.
The local server also returns correct 404 responses, supports HEAD requests,
compresses text responses, and adds baseline security headers.

`Import_3D_OBJ_FBX.tsx` is retained as the editable Framer code component that
was previously synchronized through GitHub Link.
