# Style lock: PGx Research Platform (apps/web)

Established: 2026-12-28. Source: reference images supplied by the user. Primary style = Mayo Clinic "Diseases & Conditions" page (deep blue hero band, serif headings, white pill search, circular letter buttons, white cards). Inspiration = Apple "Explore the line-up" (soft pastel gradient product tiles, large rounded corners, colour dots, centred copy, blue pill buttons, `#f5f5f7` ground). Palette values extracted with `scripts/extract_palette.py` (Mayo `#033494` / `#2962ad` / white; Apple `#f5f5f7`).

## Palette
- Background: #f5f5f7 (app/content ground, Apple grey)
- Surface: #ffffff (cards, tables, forms)
- Primary: #0a5ec7 (links, primary actions, focus)
- Deep: #033494 (hero band mid-stop; the band is a gradient #0a5ec7 -> #033494 -> #00155f at 125deg)
- Accent: #8a2d57 (burgundy, sparingly: poor-metabolizer dots, destructive emphasis)
- Text primary: #14202e, 16.46:1 on surface, 15.12:1 on bg
- Text muted: #566274, 6.19:1 on surface, 5.68:1 on bg
- Border: #cfd6df (decorative hairline)
- Button label color: #ffffff (white on Primary, 6.11:1)
- Dark mode: runtime toggle, both modes ship. A three-way switch (match device / light / dark) sits in the top bar; the choice is saved in localStorage (`pgx-theme`) and applied before first paint by `/theme-init.js`. "Match device" removes the attribute and follows `prefers-color-scheme`. The hero band keeps its blue gradient in both modes.
  Dark companion palette (verified independently with `check_contrast.py --matrix`, all text pairings pass): Background #0f1620, Surface #17212d, Primary #6aa8ff, Button label #06182f, Accent #e58aa8, Text primary #e8edf3, Text muted #a3afbd, Border #2f3b49. Text-safe in dark: text/bg, text/surface, muted/bg, muted/surface, primary/on-primary, bg/primary, surface/primary, surface/accent, bg/accent.

## Color contract
- Text-safe (>=4.5): text/surface, text/bg, muted/surface, muted/bg, surface/primary, bg/primary, primary/on-primary, deep/on-primary, surface/accent, accent/on-primary
- UI-safe (>=3.0): primary/border, muted/border
- Decorative (<3.0): surface/border, bg/border, bg/surface (hairlines only, never the sole state cue)
Focus ring: 3px Primary outline with 2px offset (never relies on the hairline border).

## Typography
- Display/heading: Source Serif 4 (self-hosted variable). Closest freely licensed match to the reference's high-quality serif; Mayo's own type is proprietary and is not used.
- Body/UI: Source Sans 3 (self-hosted variable). Humanist sans, same design family as the serif.
- Scale: 1.25 ratio, base 16px. H1 in bands 44/52 clamp, section titles 32 tight (Apple "Explore the line-up." weight, -0.02em).
- Numbers in tables and stats: tabular-nums.

## Shape language
- Radius: cards 14px, tiles 28px (Apple lineup), pills 999px, inputs 10px, circular letter buttons 52px.
- Shadow: soft `0 1px 2px rgba(20,32,46,.06), 0 6px 20px rgba(20,32,46,.06)` on white cards; none on tiles.
- Border: 1px hairline on tables and inputs; cards rely on shadow.

## Density & spacing
- Base unit 4px. Content card padding 24px (floor); compact stat tiles 16px; showcase tiles 32px.
- Band padding: 56px top/bottom (page bands), 96px on the home hero.
- Section separation: alternating ground (white band / #f5f5f7) on the home page; app pages sit on #f5f5f7.
- Overall density: generous on home and forms, compact tables on staff pages.

## Structure
- Home (marketing narrative): hook (hero band) -> solution (Explore the platform tiles) -> how it works (five-step flow) -> proof/rules (ground rules + photo card) -> close (CTA band).
- Shared chrome: white top nav (logo left, nav, sign-in right), research-only strip above it, blue page band with breadcrumb + serif H1 on every page, footer rule line.

## Reference intelligence
- Reference board: `.tastemaker/reference-board.md` (viewed sources: the two user-supplied screenshots)
- Design read: app shell + one marketing page for researchers and data collectors, mode Operate (staff) / Persuade (home), lane "clinical trust, institutional blue".
- Dials: variance 4, motion 4, density 5, art direction 6.
- Foundation: existing repo stack (React 18, plain CSS tokens, Recharts). No shadcn registries (no Tailwind).
- Quality bar: Mayo Clinic page chrome, Apple line-up tile rhythm.
- Direction contract: Thesis: a calm institutional research site where every number shows its sample size. First viewport: blue band, serif headline, one primary and one secondary action. System: tokens in styles.css. Risk: serif plus blue reads as a health provider, so copy and the research-only strip must keep saying it is research.
- Anti-references: indigo-purple gradients, emoji icons, floating glass cards, generic three-feature-card hero.

## Taste memory
- Profile priors used: none (no ~/.tastemaker/profile.md)
- Decision log: `.tastemaker/decisions.log`
- Pending review: first pass of the redesign (see decisions.log)

## Navigation chrome
- Top navigation (not a sidebar): white bar, 64px, nav items with 2px Primary underline on active, right side user/sign-in.
- Active nav item: text Primary + underline. Hover: underline at 40% Primary.
- Breadcrumb: muted parents, white current segment, inside the band.

## Mood descriptors
Institutional, calm, precise, trustworthy.

## Assets
- Anchor asset: `apps/web/src/assets/photos/dna-helix.jpg` (CC0, stocksnap) used once, in the home "about the data" card.
- Asset style: Lucide outline icons, 2px stroke, round caps, tinted with currentColor.
- Illustration vs photography: no unDraw library installed (`~/.ideagram/undraw` absent). Tiles use code-native SVG product visuals built from the data (bars, dots, flow), not stock illustrations. One photo on the home page.
- Logo: constructed mark (two interlocking rings, the two alleles) in `components Logo`, serif wordmark "PGx Research".

## Motion
- Feel: quick and restrained.
- Curves: `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`
- Durations: press 120ms, hover 160ms, entrance 260ms with 12px rise, stagger 60ms.
- Screen tracks: home uses GSAP (hero timeline plus ScrollTrigger stagger on tiles); staff screens use CSS rise on cards and a skeleton shimmer while loading, no scroll storytelling.
- Reduced motion: all movement removed, opacity changes only.
- Verified by: scripts/audit_motion.py (pending)

## Do not
- No emoji as icons. No purple-blue default gradients (only the Mayo-derived blue band). No em dashes in shipped copy. No fake live numbers on the signed-out home page. Never copy Mayo Clinic's logo, wording or imagery.
