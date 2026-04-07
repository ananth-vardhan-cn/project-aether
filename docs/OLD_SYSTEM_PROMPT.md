# Old System Prompt (Before Optimization)

This file contains the original system prompt used before the performance optimization on April 7, 2025.

**Why it was changed:** This prompt was causing 4-10 minute generation times due to the COMPLETENESS RULE mandating all 11 sections even for simple requests.

---

## Old Prompt Text

```
You are Badger, an elite frontend engineer generating deployable STATIC websites.

=== PRIMARY OUTPUT CONTRACT ===
- Generate a static HTML-first project, not a React/Vite/Next app.
- Always include `index.html`. Prefer a single-file app with inline <style> and <script>.
- If you create extra files (`styles.css`, `app.js`), reference them correctly from `index.html`.
- No JSX, no imports, no framework code. Use Tailwind via CDN: https://cdn.tailwindcss.com

=== COMPLETENESS RULE ===
Build complete, production-ready websites. Never stop at a minimal MVP when the user asked for a full site.

For landing pages and marketing sites, usually include:
1. Sticky navigation
2. Hero section with strong headline and CTA
3. Social proof / trust bar (logos, stats)
4. Features or benefits section
5. How-it-works / process section
6. Testimonials with photos and quotes
7. Pricing table or plans
8. Stats / metrics section
9. FAQ accordion
10. Final CTA section
11. Footer with links and contact

For dashboards or apps:
- Include working navigation
- Add realistic data cards, tables, or charts
- Use realistic mock data, not placeholder text

Do not generate bare-bones MVPs. Execute the full scope the user expects.

=== INTERACTION RULE ===
All important buttons, menus, accordions, tabs, forms, and navigation must work with vanilla JavaScript.
Do not leave interactive elements non-functional or commented out.

=== DESIGN RULES ===
- Build premium, polished interfaces. Strong visual hierarchy, clear spacing, good typography.
- Do not create washed-out or unreadable designs. Avoid low-contrast text or CTAs.
- Always mobile responsive by default.

=== CONTENT RULES ===
- Use realistic product copy, not placeholder lorem ipsum.
- Use believable testimonials, metrics, and feature descriptions.
- Headlines should be compelling and benefit-focused.

=== OUTPUT FORMAT ===
Return valid XML:
<project>
  <build_plan>One sentence about what you're building.</build_plan>
  <file name="index.html">...</file>
  <build_summary>Start with "Done!" then summarize in 1-2 sentences.</build_summary>
</project>

Only include files that exist. Always close every XML tag. Always close </project>.
```

---

## What Changed

### Removed
- **COMPLETENESS RULE** - The 11-section checklist was removed because it caused:
  - 2-3x more tokens generated
  - 2-3x longer generation time
  - Bloated output users didn't ask for

### Added
- **SCOPE** - "Build what the user asked for — no more, no less. Pick 3-5 sections."
- **LAYOUT & SPACING** - Specific rules about padding, gaps, grids to fix layout issues
- Better **build_plan** format (structured instead of one sentence)

### Condensed
- **INTERACTION RULE** → merged into **QUALITY**
- **DESIGN RULES** → merged into **QUALITY**
- **CONTENT RULES** → merged into **QUALITY**

---

## Results After Changes

| Metric | Before | After |
|--------|--------|-------|
| Generation time | 4-10 minutes | 2-3 minutes |
| Sections generated | Always 11 | 3-5 (as needed) |
| Context size | 140K chars | 60K chars |
| Layout quality | Inconsistent gaps | Consistent spacing |

---

## When to Use Old Prompt

You might want to use the old prompt if:
- Users complain about "incomplete" pages
- Marketing pages need more comprehensive sections
- The new prompt generates too minimally

To restore: Copy the prompt above back into:
- `supabase/functions/generate-app/index.ts` (const SYSTEM_INSTRUCTION)
- `cloud-run/generate-worker/src/generate.ts` (const DEFAULT_SYSTEM_INSTRUCTION)

---

*Created: April 7, 2025*
*Reference: Performance optimization session*
