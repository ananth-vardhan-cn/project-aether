# UI Kit Replacement Notes (ElevenLabs UI -> Marketplace/Studio)

This document explains:
1) why "copy the UI kit and tell the app to use it" usually fails,
2) what was needed to make the kit apply consistently (tokens, fonts, theme plumbing, primitives),
3) what was implemented in this repo so you can redo it elsewhere.

Scope: UI only (look/feel). No business logic changes intended.

Last updated: 2026-03-07

---

## 1) Why the UI kit replacement wasn't working initially

### A) Tokens existed, but the app wasn't actually using them
- The UI kit expects semantic CSS variables and semantic utilities, e.g. `--background`, `--foreground`, `--primary`, `--border` and Tailwind like `bg-background`, `text-foreground`, `border-border`, etc.
- The app had its own variables and direct usage like `bg-[color:var(--surface)]`, `text-[color:var(--muted)]`, `border-[color:var(--line)]`, plus bespoke "glass" utilities.
- Result: even if you paste kit tokens, existing components still render from legacy variables/classes, so the kit can't become pixel-consistent.

### B) Tailwind wasn't wired to semantic colors
- Without Tailwind semantic mappings, you end up mixing:
  - raw `var(--*)`-based classes,
  - hard-coded colors,
  - and a few kit utilities.
- That mixture never becomes consistent/pixel-perfect.

### C) Fonts weren't part of the system
- UI kits are heavily typography-driven.
- If the kit expects specific fonts but the app still uses system fonts (or different weights), it won't match.

### D) Theme mode wasn't applied before paint (FOUC)
- The app needs the light/dark mode to be applied on `<html>` before paint so semantic tokens resolve correctly from the first frame.
- If applied after React loads, you get flash/jank and sometimes wrong tokens during initial render.

### E) Primitives weren't shared
- Pixel-perfect kits depend on shared primitives (Button/Input/Dialog/etc).
- If each feature rolls its own markup/classes, you get small but visible drift: radius, borders, focus rings, hover states, spacing.

### F) Token name collisions
- Common collisions: `--muted`, `--accent`, etc.
- If both systems define the same variable name with different meaning, colors look "random".

---

## 2) What was needed (real requirements)

### Foundation
1. Define kit tokens (CSS variables).
2. Wire Tailwind semantic utilities to those tokens (Tailwind v4 `@theme inline`), so `bg-background`, `text-foreground`, etc work everywhere.
3. Load kit fonts and apply globally.
4. Implement theme mode selection:
   - resolve light/dark on `<html>`,
   - persist the chosen mode in `localStorage`,
   - apply the mode before paint.
5. Standardize primitives:
   - Button/Input/Label/Textarea/Card/Badge/Separator/Dialog/DropdownMenu/Switch (add more only when needed).

### Migration strategy (how you avoid breaking features)
6. Convert incrementally:
   - swap legacy `var(--*)` classes for semantic kit utilities,
   - replace bespoke controls with primitives,
   - keep handlers/state/api calls identical.
7. Keep a temporary bridge:
   - map legacy vars (e.g. `--line`, `--surface`) onto kit vars so old code keeps working while you migrate.

---

## 3) What was implemented in this repo

### A) Tokens + Tailwind semantic mapping
- `marketplace_3/marketplace-ui/app/globals.css`
  - Kit semantic tokens + Tailwind v4 `@theme inline` mapping.
  - Legacy vars preserved but mapped onto kit tokens (bridge for safe migration).
  - "glass" utilities updated to use kit tokens so existing glass surfaces don't look off.

### B) Theme system
- `marketplace_3/marketplace-ui/app/layout.tsx`
  - resolves the persisted light/dark mode before paint and writes the cookie used by the server-rendered shell.
- `marketplace_3/marketplace-ui/components/theme-toggle.tsx`
  - light/dark mode switcher persisted in `localStorage`.
- `marketplace_3/marketplace-ui/app/globals.css`
  - semantic tokens plus the current editorial light-theme overrides for marketplace/studio surfaces.

What changed:
- The old preset color theme system (`theme-default`, `theme-blue`, etc.) was removed.
- The app now supports only light/dark mode, with component/page-specific styling driven from the global token layer.

### C) Fonts
- `marketplace_3/marketplace-ui/public/fonts/*`
- `marketplace_3/marketplace-ui/lib/fonts.ts`
- `marketplace_3/marketplace-ui/app/layout.tsx`

### D) Kit primitives
- `marketplace_3/marketplace-ui/components/ui/*`
  - Button/Input/Label/Textarea/Card/Badge/Separator/Dialog/DropdownMenu/Switch
- `marketplace_3/marketplace-ui/lib/utils.ts`: `cn()` helper for consistent class merging.

### E) Studio status (Aether)
- Studio (`/studio`, `marketplace_3/marketplace-ui/aether/*`) is now migrated to kit tokens/primitives (UI-only).
- Remaining `var(--*)` references under `aether/` are intentional kit-token usage (e.g. landing gradient spots) rather than legacy styling.

### F) Validation
- Validate with the normal project CLI in your local environment.
- `npm run test` currently passes.
- Build/lint status may vary if local backup/report folders are included in TypeScript globbing.

---

## 4) How to redo this in another repo (playbook)

### Step 1 - Tokens + semantic Tailwind mapping
1. Add kit tokens to global CSS.
2. Add Tailwind v4 `@theme inline` mappings:
   - `--color-background: var(--background);`
   - `--color-foreground: var(--foreground);`
   - `--color-border: var(--border);`
   - etc.
3. If the app already has legacy token names, temporarily map them:
   - `--line: var(--border);`
   - `--surface: var(--card);`
   - etc.

### Step 2 - Fonts
1. Add fonts (local or remote).
2. Apply globally at the layout/root.

### Step 3 - Theme mode before paint
1. Render `<html>` with the current light/dark mode when possible.
2. Inline pre-paint script reads the persisted mode and toggles the `dark` class before hydration.
3. Provide a light/dark toggle UI if needed.

### Step 4 - Primitives
1. Port kit primitives.
2. Ensure dependencies are installed.
3. Replace the most repeated UI first (headers, dialogs, forms, search bars).

### Step 5 - Convert screens incrementally
For each screen:
1. Replace raw `var(--*)` usage with semantic kit utilities.
2. Replace bespoke controls with primitives.
3. Keep logic/handlers/state/api unchanged.

---

## 5) Mapping reference (legacy -> kit)

- `bg-[color:var(--bg)]` -> `bg-background`
- `text-[color:var(--text)]` -> `text-foreground`
- `bg-[color:var(--surface)]` -> `bg-card` (or `bg-background` depending on intent)
- `bg-[color:var(--surface-muted)]` -> `bg-muted`
- `border-[color:var(--line)]` -> `border-border`
- `text-[color:var(--muted)]` -> `text-muted-foreground`
- `bg-[color:var(--accent)]` -> `bg-primary`
- Accent button text -> `text-primary-foreground`

"Glass":
- Remove glass and use `bg-card border-border shadow-*`, OR
- keep `glass-strong` temporarily but ensure it uses kit tokens (as done here).

---

## 6) What's left (next work)

Marketplace (non-Studio) status:
- Core screens have been migrated off legacy `var(--*)` styling to semantic kit utilities/primitives:
  - `marketplace_3/marketplace-ui/app/marketplace/page.tsx`
  - `marketplace_3/marketplace-ui/app/marketplace/[slug]/page.tsx`
  - `marketplace_3/marketplace-ui/components/marketplace-browser.tsx`
  - `marketplace_3/marketplace-ui/components/marketplace-template-viewer.tsx`
  - `marketplace_3/marketplace-ui/app/components/page.tsx`
  - `marketplace_3/marketplace-ui/components/components-browser.tsx`
  - `marketplace_3/marketplace-ui/components/component-detail-view.tsx`
  - `marketplace_3/marketplace-ui/components/images-browser.tsx`
  - `marketplace_3/marketplace-ui/app/docs/[slug]/page.tsx`

Next work (only if you want to push even closer to pixel-perfect kit):
- Replace any remaining bespoke one-off layouts with shared kit primitives/patterns (segmented controls, filters, etc.).
- Reduce use of raw `<img>` tags (optional; lint-only concern) by migrating to `next/image` where appropriate.

Helpful checks:
- Find legacy usage: `rg -n \"var\\(--\" marketplace_3/marketplace-ui -g'*.ts*'`
- Build: `npm run build`
- Lint: `npm run lint`

---

## 7) Consequences / trade-offs

### Option 1: Hard replace everything now
Pros:
- Fastest route to pixel-perfect.
Cons:
- Large diffs; higher chance of small UI regressions; harder to review.

### Option 2: Bridge + incremental (recommended)
Pros:
- Safer; features stay stable; you can ship gradually.
Cons:
- Temporary duplication: legacy mappings + new primitives until the migration is complete.

This repo followed Option 2 during the migration. The old preset theme picker has since been removed, but the bridge/incremental migration approach is still reflected in the token layer and shared primitives rollout.
