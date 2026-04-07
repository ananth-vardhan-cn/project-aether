# Aether “Aura Route” Pivot Guide (HTML-First)

This document captures the product + technical direction we pivoted to, what is already implemented in this repo, and the remaining work to complete the first “Aura-like” experience.

It’s written so you can hand it to another model (or resume later) without losing context.

---

## 1) What We’re Building (North Star)

**Goal:** Aether Studio becomes an **HTML-first static site generator + lightweight visual editor**, focused on **non-coders**.

**Core UX (Aura-like):**
- User describes a site/app in natural language.
- Aether generates a **deployable static site** (HTML/CSS/JS files).
- User can **edit the generated output visually** (text/images/links) without touching code.
- User can **export a ZIP** and deploy anywhere (Netlify, Vercel static, Cloudflare Pages, S3, etc).

**Not in scope for MVP (deferred):**
- Multi-page “site builder” UX (page routing, nav builder, etc) beyond “multiple HTML files exist”.
- Full design tooling (drag layout, styling controls, component library, constraints).
- Hosting/publishing to a custom domain.
- Multi-account key rotation, advanced provider auth, anti-gravity OAuth, etc.

---

## 2) Key Product Decisions (The Pivot)

### Output Format Decision
**Canonical artifact is `index.html`** (and optionally other static files).
- `index.html` is treated as “the app”.
- CSS and JS should prefer being embedded in the same file for simplicity.
- If the model outputs extra files, they must be referenced correctly from `index.html`.

### Preview Decision
**Preview runs as HTML in an iframe** (not React/Sandpack).
- Editing happens on the DOM inside the iframe.
- The parent page persists edits back into the project files.

### Export Decision
**Export ZIP contains the project files as-is.**
- No React/Vite scaffolding.
- No dependency extraction.

---

## 3) Repository Reality Check (Important)

This repo (`marketplace-ui/`) contains the **frontend + marketplace site**.

The Supabase Edge Function that actually generates content:
- Function name: `generate-app`
- Client call site: `marketplace-ui/aether/services/gemini-proxy.ts`

**The Edge Function source is not in this repo**, so changes to generation behavior must be done either:
- by changing the prompt the client sends, or
- by editing/deploying the function code in your Supabase functions repo (wherever it lives).

---

## 4) What’s Already Implemented (In This Repo)

### 4.1 HTML-first Preview + Design Mode v1
File: `marketplace-ui/aether/components/PreviewWindow.tsx`

Implemented:
- HTML preview rendered via `<iframe srcDoc=...>`.
- “Design Mode” bridge injected into the iframe that:
  - assigns stable element ids (`data-aether-studio-id`)
  - intercepts clicks to select elements
  - posts selection info back to the parent via `postMessage`
  - receives commands from parent to mutate DOM (text/attrs/duplicate/delete)
  - sends updated HTML back to parent so it can be persisted
- **Editable controls (MVP):**
  - Edit leaf text
  - Edit link `href`
  - Edit image `src` + `alt`
  - Duplicate and delete selected elements
  - Undo (snapshot-based)
- “Code” view: read-only file list + file contents.

Persistence:
- Parent updates `Project.files` by replacing `index.html` (or first HTML file).

### 4.2 Preview Source of Truth + Helper Utilities
File: `marketplace-ui/aether/lib/siteFiles.ts`

Utilities:
- Normalize file paths (`./` and leading `/`).
- Find primary HTML (prefer `index.html`, else first `.html`).
- Derive `previewCode` from `files`.
- Set/update file content safely.

### 4.3 Export ZIP is Static-Site ZIP
File: `marketplace-ui/aether/lib/exportProject.ts`

Export now:
- Zips `Project.files` as-is.
- Downloads `projectname.zip`.

### 4.4 Client Prompt Shift Toward Static Sites
File: `marketplace-ui/aether/App.tsx`

Changes:
- User prompt is wrapped with instructions to output **static HTML/CSS/JS** (Aura-style).
- `previewCode` is derived from the generated `files` using `getPreviewHtml(...)`.
- Auto-fix prompt is updated to “static site” semantics.
- Added `handleFilesChange(...)` to persist Design Mode edits back to Supabase project storage.

### 4.5 Removed Marketplace “Components/Templates/Bundles”
Removed entirely:
- `/components`, `/templates`, `/bundles` routes and all supporting code/data/registry.
- Navigation and homepage updated to focus on Build + Marketplace + Images.

---

## 5) How Generation Works End-to-End (Current)

### Frontend flow
- Studio uses `generateAppCodeStream(...)` (file: `marketplace-ui/aether/services/gemini-proxy.ts`).
- That invokes Supabase Edge Function:
  - `supabase.functions.invoke('generate-app', { body: { prompt, sessionId, provider, modelId, currentFiles } })`
- Response is expected to contain:
  - `files`: array of `{ name, content, type }`
  - `previewCode` (optional legacy field; now treated as fallback)
  - optionally: build plan/summary/token counts

### Supabase dependencies
- Authentication must be configured (Studio requires user to be signed in to generate).
- `generation_sessions` table is used for realtime progress updates.
  - If session creation fails, client falls back to “non-realtime mode” (still calls `generate-app`).
- Edge Function `generate-app` must have a valid app-managed Gemini credential and must tolerate transient model errors (503 overloads, 429 quotas, etc).

---

## 6) Current Known Gaps vs. “Aura-like” Experience

### Gap A — Sharing: public preview is still React/Sandpack-based
File: `marketplace-ui/aether/components/SharedProjectView.tsx`

Problem:
- It tries to run Sandpack React when `project.files.length > 0`.
- With HTML-first output (`index.html`), Sandpack is the wrong renderer.

Fix (next recommended step):
- Render shared projects using the same method as Studio:
  - find `index.html` (or first `.html`)
  - render via iframe `srcDoc`
  - optionally add “Download ZIP” button

### Gap B — Publishing story vs. Marketplace
Current state:
- Studio has `PublishPanel` which zips project files and calls `/api/marketplace` upload.
- Marketplace pages are operational and accept zip packs.

Open questions:
- Do you want “Publish” to mean:
  1) “Publish as a Marketplace template pack” (current behavior), or
  2) “Publish as a live hosted site” (deferred; requires hosting infra), or
  3) both (later).

### Gap C — Editing capabilities (Design Mode v1 is minimal)
Implemented:
- Text/image/link edits, duplicate/delete, undo.

Not implemented:
- Style controls (colors, spacing, typography).
- Layout manipulation/dragging.
- Asset upload pipeline (image uploads to storage and rewrites `src`).
- Component-level semantics (buttons/cards/sections).

### Gap D — Multi-page UX
Current:
- Multiple files can exist, but editor only targets the primary HTML.

Future:
- Add “Pages” list (one per `.html`) and allow switching the iframe to edit that file.
- Add link validation and internal navigation.

---

## 7) Implementation Plan (Suggested Milestones)

### Milestone 0 — Stabilize (done)
- HTML-first preview + editor v1.
- Export ZIP as static site.
- Prompt wrapper pushes generation to static HTML.
- Remove Components/Templates/Bundles from marketplace UI.

### Milestone 1 — Fix public sharing (next)
Objective: shared links render correctly for HTML-first sites.

Steps:
1) Update `SharedProjectView.tsx`:
   - Remove Sandpack usage for `project.files`.
   - Use `findPrimaryHtml(...)` / `getPreviewHtml(...)` and render iframe `srcDoc`.
2) Ensure `get-public-project` function returns:
   - `files` with correct `index.html` content
   - and/or `previewCode` fallback
3) QA:
   - Share link works logged-out.
   - No React runtime errors for HTML-first projects.

### Milestone 2 — Better “Publish” alignment (optional but valuable)
Objective: “Publish” in Studio feels coherent in the Aura route.

Options:
- A) Keep current: Publish uploads a zip pack to `/marketplace`.
- B) Rename to “Upload pack” and direct users to Marketplace listing afterwards.
- C) Add “Deploy” later (hosting).

### Milestone 3 — Multi-file editing (single vs multi page)
Objective: allow editing when multiple HTML files exist.

Steps:
1) Add a “Pages” dropdown listing all `.html` files.
2) When user switches page, update iframe to that page’s HTML.
3) Persist edits back to the selected file (not always `index.html`).

### Milestone 4 — Asset pipeline (designer-friendly images)
Objective: user can upload an image and set it as `<img src="...">`.

Steps:
1) Add upload UI in Design panel.
2) Upload to storage (Supabase Storage or similar).
3) Replace selected `src` with the hosted URL.
4) Handle caching and deleting unused assets later.

Status:
- Implemented v1 upload-to-Supabase Storage in Studio Design panel for `<img>` elements.
- Uses a public bucket named `aether-assets` and uploads under `projects/<projectId>/<random>.<ext>`.

### Milestone 5 — Style editing (true “Aura feel”)
Objective: basic design controls with guardrails.

Minimum set:
- Font size, weight, color
- Background color
- Spacing (padding/margin)
- Border radius

Implementation approach:
- Option 1: mutate inline styles directly (fast, messy).
- Option 2: generate a `style` block and attach classnames (cleaner).
- Option 3: store a “design patch map” and reapply (more complex).

---

## 8) Operational Notes (Debugging + Verification)

### Verifying pivot locally
From `marketplace-ui/`:
- `npm run dev`
- Open `http://localhost:3000/studio`
  - generate a project
  - click elements and edit text/link/image
  - switch to Code view and confirm `index.html` changed
  - export ZIP and open it in a browser

### Public share prerequisites
Public share pages (`/share/<shareId>`) are served by a Next.js server route:
- API: `GET /api/share/<shareId>` (file: `marketplace-ui/app/api/share/[shareId]/route.ts`)

This route uses a **server-only Supabase service role key** to read public projects:
- Set `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SERVICE_KEY`) in your deployment environment.
- Do **not** expose it as `NEXT_PUBLIC_*`.

If the key is missing, the share page will fail with a 500 and an explanatory error.

### If generation fails
Common causes:
- Supabase not configured in env (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
- Not signed in (Studio currently requires auth to generate).
- Edge Function `generate-app` error:
  - 503 “model overloaded” (Gemini capacity issue) → retry/backoff needed
  - 429 quota/rate limit → slow down or change model

### Security constraints
- iframe uses sandboxing; editing uses `postMessage`.
- We strip injected editor artifacts (`data-aether-studio-*`) before persisting HTML.

---

## 9) What To Do Next (Recommended)

**Do Milestone 1 now:** update public sharing view to render HTML-first sites (no Sandpack).

Reason:
- It’s the biggest visible mismatch after the pivot.
- It reduces user confusion (“it worked in Studio but not in the share link”).
