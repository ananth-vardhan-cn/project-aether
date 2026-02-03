# Aura.build Colors Tab - Findings and Implementation Notes (Aether)

This document summarizes what Aura's **Colors** tool is doing under the hood (as observed via the editor + DevTools), why it behaves differently than our earlier approach in Aether, and the concrete model needed to implement "Aura mode" precisely (including gradients and custom colors).

Scope: **Colors tab only** (Theme presets + Found colors + picker behavior). Fonts/assets are out of scope here.

---

## 1) High-level behavior (what Aura feels like)

Aura's Colors tool behaves like a **class-rewrite engine**:

- It scans the preview site DOM for color-related **Tailwind class tokens**.
- It groups them into a "Found colors" list with:
  - the exact token string (e.g. `text-neutral-400`, `hover:text-white`)
  - a category (Text / Background / Border / Hover / Gradient)
  - a usage count ("Used N times")
- When you change a found entry, Aura updates **all occurrences of that exact entry** across the preview site.

This is why:
- It feels "global".
- "Used N times" matches what changes on the page.
- Only the row you clicked changes (no guessing or cascading to similar tokens).

---

## 2) Where "Found colors" come from (preview DOM, not the editor UI DOM)

Aura's editor UI and the preview site are separate DOM trees. In the observed session:

- The preview was in `iframe[0]` with `href: about:srcdoc`.
- Counts and queries must target the preview document, not the parent editor page.

DevTools snippet (run in the top window console):

```js
const d = document.querySelectorAll('iframe')[0].contentDocument;
```

Aura's "Used N times" for a simple token matches:

```js
d.querySelectorAll('[class~="text-red-600"]').length
```

---

## 3) Token types Aura tracks

Aura treats "found colors" as **exact class tokens** (strings). It does not infer "semantics" beyond grouping/filtering.

### 3.1 Simple tokens (most entries)

Examples:
- `text-pink-500`
- `bg-neutral-950/80`
- `border-neutral-800`
- `hover:text-white`
- `hover:bg-orange-500`

Notes:
- Variants are part of the token (e.g. `hover:` stays inside the token).
- Aura only changes the exact entry you clicked (confirmed by you: "only exact entry i clicked").

### 3.2 Custom colors (Tailwind arbitrary values)

Aura supports custom colors by generating Tailwind **arbitrary value** tokens, e.g.:

- `text-[#123456]`
- `text-[#0102ee]`

Observed outcome after edits:

```js
{
  hex123456: d.querySelectorAll('[class~="text-[#123456]"]').length, // 17
  hex0102ee: d.querySelectorAll('[class~="text-[#0102ee]"]').length, // 32
}
```

This confirms Aura keeps the system **class-based**, even for exact custom colors.

### 3.3 Gradients (composite recipes)

Aura surfaces gradients as a **single composite "recipe" entry**, not separate rows for `from-*`, `via-*`, `to-*`.

Observed found gradient recipes (each "Used 1 time"):
- `bg-gradient-to-r from-orange-500 to-transparent`
- `bg-gradient-to-br from-neutral-800/30 to-transparent`
- `bg-gradient-to-br from-[#253b5f]/10 to-transparent`
- `bg-gradient-to-br from-orange-900/40 via-neutral-900 to-neutral-900`

To prove the recipe model in DevTools:

```js
const d = document.querySelectorAll('iframe')[0].contentDocument;
const gradients = [...d.querySelectorAll('[class*="bg-gradient-to-"]')]
  .map(el => el.className.split(/\s+/)
    .filter(t =>
      t.startsWith('bg-gradient-to-') ||
      t.startsWith('from-') ||
      t.startsWith('via-') ||
      t.startsWith('to-')
    )
    .join(' ')
  )
  .reduce((acc, s) => (acc[s] = (acc[s] || 0) + 1, acc), {});
gradients;
```

Result (example):

```js
{
  "bg-gradient-to-r from-orange-500 to-transparent": 1,
  "bg-gradient-to-br from-neutral-800/30 to-transparent": 1,
  "bg-gradient-to-br from-[#253b5f]/10 to-transparent": 1,
  "bg-gradient-to-br from-orange-900/40 via-neutral-900 to-neutral-900": 1
}
```

Aura can add/remove the `via-*` stop and change `to-transparent` into a concrete stop.

---

## 4) How Aura applies changes (confirmed mechanisms)

### 4.1 Simple token edits = global exact-token replace

Observed:
- A row effectively moved from `text-neutral-400` (used 17) to `text-red-600` (used 17).

```js
// after change
d.querySelectorAll('[class~="text-neutral-400"]').length // 0
d.querySelectorAll('[class~="text-red-600"]').length    // 17
```

Aura does not modify other tokens unless you click them.

### 4.2 Custom color edits = global replace to an arbitrary token

Observed:
- `text-red-600` became `text-[#123456]` globally (still used 17).

### 4.3 Gradient edits = recipe rewrite on matching elements

Observed element class list after edits:

`absolute inset-0 bg-gradient-to-br from-orange-900/40 via-neutral-900 to-neutral-900`

Key point:
- Aura changes gradient direction/stops by rewriting class tokens.
- It does not require inline styles for gradients.

### 4.4 What "Used N times" means

For simple tokens:
- `Used N times` == number of elements in preview DOM whose `classList` contains that exact token.

For gradient recipes:
- `Used N times` == number of elements whose class list yields the same recipe (direction + from (+ via) + to (+ optional radial token)).

---

## 5) Theme presets vs Found colors (different operations)

Aura has two different behaviors:

1) **Theme presets**: broad palette-base swaps across the site (e.g. Neutral -> Blue -> Emerald).
2) **Found colors edits**: exact-entry edit (exact token replace / recipe rewrite).

Tradeoff to keep in mind:
- Arbitrary tokens like `text-[#...]` remain editable in Found colors.
- They are not inherently "theme preset swappable" because presets generally swap known palette bases (`neutral`, `blue`, etc.).

---

## 6) "Aura mode" implementation model

### 6.1 Data model for a Colors report

You want two found-item types:

1) **Token item**
   - `className`: exact token string (e.g. `hover:text-white`, `bg-neutral-950/80`, `text-[#123456]`)
   - `kind`: `text | background | border | gradient` (for filtering; gradient here is "background-ish")
   - `count`: number of occurrences
   - `swatch`: derived from computed styles (color or gradient)
   - `valueLabel`: the right-side pill label (e.g. `neutral-400`, `white`, `[#123456]`)

2) **Gradient recipe item**
   - `className`: canonical recipe string:
     - direction + from + (optional via) + to
     - plus optional radial token `bg-[radial-gradient(...)]` if present
   - `count`: number of elements matching that recipe
   - `swatch`: derived from computed `background-image`
   - `valueLabel`: typically "Gradient" in the list

### 6.2 Counting rules

Token item count:
- Count elements whose `classList.contains(className)` is true (exact match).

Gradient recipe count:
- Count elements where `gradientRecipeFromElement(el)` equals the recipe string.

### 6.3 Change rules (must match Aura)

#### Simple token replace
- Replace that exact token everywhere it appears:
  - remove old token
  - add new token
- Do not touch sibling variants or related tokens.

Examples:
- `text-indigo-500 -> text-pink-500`
- `hover:text-white -> hover:text-red-600`
- `text-red-600 -> text-[#123456]`

#### Gradient recipe edit
- Find elements matching the recipe string.
- Rewrite:
  - direction token
  - from/via/to tokens (including adding/removing `via-*`)
- Keep other unrelated classes intact.

Examples:
- Direction change: `bg-gradient-to-t -> bg-gradient-to-br`
- Stop change: `from-orange-900/10 -> from-orange-900/40` (optionally add `via-*`, change `to-*`)

---

## 7) Picker UI requirements (to match the Aura screenshots)

Aura's picker has two tabs:

1) **Solid**
   - Tailwind palette chooser (rows: Cyan/Sky/Blue/Indigo/Violet/Purple/...)
   - Shade dots per row
   - Opacity dropdown (e.g. 100%)
   - Custom color mode (hex + RGB inputs)
   - Output tokens:
     - palette: `text-blue-800` / `bg-cyan-500/20`
     - custom: `text-[#RRGGBB]` / `bg-[#RRGGBB]` / `border-[#RRGGBB]`

2) **Linear**
   - Gradient direction selector
   - From/Via/To stop editors, each with opacity controls
   - Output recipe:
     - `bg-gradient-to-br from-... via-... to-...`

The picker is anchored to the right-side value pill on each Found row.

---

## 8) Manual checks (examples we observed)

Simple token swap:
- Before: `text-red-600` used 17 times
- After:  `text-[#123456]` used 17 times

```js
d.querySelectorAll('[class~="text-red-600"]').length    // 0 after change
d.querySelectorAll('[class~="text-[#123456]"]').length // 17
```

Gradient rewrite:
- Element classes changed to:
  - `absolute inset-0 bg-gradient-to-br from-orange-900/40 via-neutral-900 to-neutral-900`
- Found gradient recipe appears as:
  - `bg-gradient-to-br from-orange-900/40 via-neutral-900 to-neutral-900` (Used 1 time)

---

## 9) How this maps to Aether (what we implemented / where it lives)

The Aura-mode behavior corresponds directly to:

- Preview-side scanner + mutator: `marketplace-ui/aether/lib/designBridge.ts`
  - `getColorsReport()` builds Found items (token entries + composite gradient recipe entries).
  - `replaceColorClass(fromClass, toValue)` rewrites exact class tokens globally.
  - `updateGradientRecipe({ fromRecipe, toRecipe })` rewrites matching gradient recipes.
- Editor UI: `marketplace-ui/aether/components/SelectionToolsModal.tsx`
  - Found list reads from `colorsReport.found`.
  - Clicking a Found row opens the Solid/Linear picker and applies changes immediately.
- Bridge wiring: `marketplace-ui/aether/components/PreviewWindow.tsx`
  - Posts commands into the preview iframe and refreshes the report.

---

## 10) Notes / edge cases

- Variants:
  - Aura treats `hover:text-*` as separate tokens. Do not auto-update `text-*` when `hover:text-*` changes (and vice versa).
- Selector escaping:
  - `[class~="text-[#123456]"]` works, but `.text-[#...]` would require escaping.
- Radial gradients:
  - Aura can use `bg-[radial-gradient(...)]` plus from/via/to tokens.
  - Include that radial token in the recipe match string.

