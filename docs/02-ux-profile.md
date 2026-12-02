# UX Profile — GRID X | جريد اكس

> Copied from the claude.ai project (`claude/ux-profile.md`), 2026-10-25.

## Aesthetic reference

- **Standard:** Stripe
- **Notes:** Operations + finance admin for an electrical O&M contractor. Arabic, full RTL, light background by default (dark theme optional). Balanced density: readable financial tables with tabular figures, clear type hierarchy, calm whitespace. Tokens: navy `#0B5CAD` = the single interactive accent; cyan `#1CAAE8` = brand and data only (never a button colour); neutrals `#F3F6FA` / `#FFFFFF` / `#142033`; IBM Plex Sans Arabic for UI and numbers, Montserrat 800 for the GRID X wordmark only; 8px / 12px radii; 1px borders first, soft shadow only on popovers and modals. The rotated-tile mark from the logo is the only decorative motif.

## Banned anti-aesthetics

- Gratuitous glassmorphism (`backdrop-filter` without a hard edge)
- Pastel pill badges for ordinary metadata — exception: small status badges that carry meaning
- Decorative gradients, blob/mesh backgrounds, neon glowing borders
- Multi-colour or rainbow gradients on buttons
- Cartoon empty-state illustrations; huge centred illustrations with no action
- Nested scroll regions
- Icons inside inputs unless functional (search, clear, password reveal)
- Soft shadow as the only separator — a border is required
- Disabled primary submit as the only sign of an incomplete form
- Marketing-style headlines or large hero banners inside the system
- Colour as the only signal of status — always pair with a text label

## Accessibility target

- **Level:** WCAG 2.1 AA. Contrast ≥ 4.5:1 for normal text; ≥ 3:1 for large text, borders, chart marks — in both themes.
- 44×44px minimum targets; 48px controls and 16px input text on the technician mobile portal. Visible 2px navy focus ring. Honour `prefers-reduced-motion`.

## Brand tone and microcopy voice

- Formal Modern Standard Arabic; calm, precise, institutional — no exclamation marks, no sales language.
- Buttons start with a verb (احفظ، اعتمد المستخلص، سجّل التحصيل), never «موافق» or «إرسال» alone.
- Errors state what happened and how to fix it, without blaming the user.
- Amounts always show the currency (ر.س) and keep numbers left-to-right inside RTL text. Mark demo data clearly as بيانات تجريبية.

## Icon library

- Inline `Icon` component (`IC` map in `src/ui-core.js`), Lucide-style 24px grid, 1.8 stroke. If the system moves to a real codebase, switch to `lucide-react` (same geometry). No mixing sets; no emoji as UI icons.

## Rules

1. Read this profile before creating or editing any UI, CSS, or microcopy.
2. Never introduce items on the banned list.
3. Destructive actions always use an explicit confirmation dialog.
4. Layouts must work at 375px and 1280px with no horizontal page scroll.
