# Aura Pivot Status (Handoff)

This file is a "where we are at" snapshot of the **Aura-like (HTML-first)** pivot for Aether Studio: what is implemented in this repo today, what was removed, how to verify, and the prioritized next steps.

If you start a new Codex/chat session, use this file + `marketplace-ui/aether/AURA_PIVOT_GUIDE.md` to resume quickly.

---

## 1) North Star (Current Direction)

**Aether Studio = HTML-first static site generator + lightweight visual editor** for non-coders/designers.

### Canonical output
- Static website files: **`index.html`** (+ optional additional `.html`, `.css`, `.js`, images).
- Preview runs in an **iframe** (not Sandpack/React).
- Design Mode edits the DOM and persists back into `Project.files`.
- Export is a **ZIP of static files** (deploy anywhere).

---

## 2) What's Implemented (Done)

### Studio: Preview / Design / Code modes
File: `marketplace-ui/aether/components/PreviewWindow.tsx`

- Default is **Preview** with full-width iframe (right sidebar hidden in Preview).
- Modes:
  - `preview`: iframe preview only
  - `design`: iframe + right sidebar editing controls
  - `code`: file browser (read-only) for all generated files

### Studio: Design Mode v1 (visual editing)
File: `marketplace-ui/aether/components/PreviewWindow.tsx`

- Click-to-select elements and show selection info in the right sidebar.
- Edit:
  - Leaf text
  - Link `href`
  - Image `src` + `alt`
  - Duplicate / delete selected elements
  - Undo (snapshot-based)
- Strips editor artifacts before saving (removes injected scripts/styles and editor data attributes).

### Studio: Multi-page editing (multiple `.html`)
File: `marketplace-ui/aether/components/PreviewWindow.tsx`

- Page selector lists all `.html` files.
- Switching pages changes what the iframe renders.
- Edits persist back to the selected HTML file.

### Studio: Multi-file preview support (CSS/JS referenced by HTML)
File: `marketplace-ui/aether/components/PreviewWindow.tsx`

- iframe `srcDoc` can't fetch relative assets like `styles.css` / `app.js`.
- Solution: at render-time, local CSS/JS references are inlined into `data:` URLs for preview.
- On save, original `href`/`src` values are restored so the project remains multi-file.

### Studio: Image upload pipeline
File: `marketplace-ui/aether/components/PreviewWindow.tsx`

- Uploads to Supabase Storage public bucket: `aether-assets`
- Path: `projects/<projectId>/<random>.<ext>`
- Updates selected `<img src>` to the public URL.
- Requires auth + a `projectId`.

### Studio: Smart Export menu
File: `marketplace-ui/aether/components/PreviewWindow.tsx`

- Always: Download HTML (current page), Copy HTML (current page)
- If multiple files / multiple `.html`: Download ZIP

### Export ZIP is static-site ZIP
File: `marketplace-ui/aether/lib/exportProject.ts`

- Zips `Project.files` as-is (static deployable artifact).

### File helpers for HTML-first projects
File: `marketplace-ui/aether/lib/siteFiles.ts`

- Normalizes file paths (strips `./` and leading `/`).
- Picks primary HTML (prefers `index.html`, else first `.html`).
- Safe helper to update a file (`setFileContent`).

### Generation handling: HTML-first + back-compat
File: `marketplace-ui/aether/App.tsx`

- Prompt wrapper pushes "static site (HTML/CSS/JS)" output.
- Preview derives from HTML files.
- Back-compat: if generation returns `previewCode` but no `.html` file, synthesize `index.html` from `previewCode`.

### Marketplace preview: HTML-first + multi-file assets
Files:
- `marketplace-ui/components/marketplace-template-viewer.tsx`
- `marketplace-ui/app/api/marketplace/[slug]/preview/route.ts`
- `marketplace-ui/app/api/marketplace/[slug]/asset/[...path]/route.ts`

- Marketplace template preview uses an iframe.
- Preview route injects `<base href="/api/marketplace/<slug>/asset/">` so relative assets work.
- Asset route serves referenced files with correct content-type.

### Share route added (so links don't dump users into build page)
Files:
- `marketplace-ui/app/share/[shareId]/page.tsx`
- `marketplace-ui/app/share/[shareId]/share-client.tsx`
- `marketplace-ui/app/page.tsx` (redirect `/?share=` -> `/share/<id>`)
- `marketplace-ui/app/api/share/[shareId]/route.ts`
- `marketplace-ui/aether/components/SharedProjectView.tsx`

- Dedicated `/share/<shareId>` route exists.
- Public share depends on server env (see below).

### Removed: Components / Templates / Bundles sections
- Routes + supporting registry/data/logic for `components`, `templates`, and `bundles` removed.
- Navigation/home updated accordingly.

---

## 3) How To Verify Locally (Quick Checklist)

From `marketplace-ui/`:
- `npm run dev`

Studio: `http://localhost:3000/studio`
- Generate a project.
- Confirm default is Preview (full-width).
- Switch to Design:
  - click an element, edit text/link/image, apply, confirm it persists
  - use undo
  - if multiple `.html`, switch pages and edit another page
- Switch to Code:
  - confirm files exist and the correct HTML file changed
- Export:
  - confirm menu options match single vs multi-file structure

Multi-file preview check:
- Make sure `index.html` references `styles.css` and/or `app.js`
- Confirm styles/scripts load in Studio Preview/Design.

Marketplace preview check:
- Open a marketplace item with assets (css/js/images).
- Preview tab should render correctly (assets load).

---

## 4) Deployment Notes (When You Deploy Later)

Public share API route:
- File: `marketplace-ui/app/api/share/[shareId]/route.ts`
- Requires server-only env var: `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SERVICE_KEY`)
- Do not expose service role key as `NEXT_PUBLIC_*`.

---

## 5) Next Steps Roadmap (What Still Needs Implementing)

### P0 - Reliability & polish (recommended next)
- Retry/backoff for transient model errors (`503` overloaded, `429` quota).
- Better error UI + "retry" button while preserving partial files.
- Autosave indicator + saved status.
- Selection guardrails (better detection of non-editable nodes; improved "has children" UX).

### P1 - Style editing v1 (closest to Aura feel)
Add design controls with guardrails:
- Typography: size/weight/line-height/color
- Spacing: padding/margin (basic)
- Background: color + gradient presets
- Borders: radius + border
- Shadows: presets

### P2 - Sections / layers / insert
To feel like a builder:
- Page outline (sections list / layers)
- Move section up/down
- Duplicate section
- Insert section library (hero/features/testimonials/pricing/faq/footer)

### P3 - Asset manager
Upgrade from "upload -> set `<img src>`" to:
- Asset library per project
- Replace image from library
- Delete assets (optional: unused cleanup later)
- Favicons/social images

### P4 - Code workflow improvements (optional but helpful)
- Editable code view
- Search/replace
- Better undo/version history across sessions
- Prettify/minify on export (optional)

### P5 - AI editing loops (high leverage)
Selection-aware AI actions:
- "Rewrite this section copy (keep layout)"
- "Restyle this page (keep content)"
- Validator + auto-fix pass for broken HTML/CSS/JS

### P6 - Site/page management
- Create/rename/delete pages
- Nav builder + internal link tooling
- Page settings (title/meta/og)
- 404 / robots / sitemap (later)

### P7 - Sharing & publishing productization
- Share: ensure `/share/<id>` works logged-out in deployed env.
- Publishing: decide meaning of "Publish" (Marketplace pack vs hosted site vs both).
- Publish metadata (title/description/tags/preview image) + versioning.

---

## 6) Recommended Next Work (If You Want My Pick)

For fastest "Aura-like" value:
1) P1 Style editing v1
2) P2 Sections/layers + insert section library
3) P0 Reliability polish as you go

