# Healthy360 — working notes

Monorepo. `apps/universal` is the product (Expo SDK 57, NativeWind 4, Tailwind 3.4, expo-router);
`apps/api` is the backend; everything shared lives in `packages/*`.

```
bash scripts/test-changed.sh   targeted tests for this branch's changes (run before every push)
pnpm build:tokens              regenerate the token preset after editing packages/design-tokens
pnpm gen:i18n-keys             regenerate keys.generated.ts after adding catalogue strings
pnpm i18n:check                assert en / ar / en-XA catalogues agree
```

### Testing — targeted here, full suite in the cloud

- **Never run the full suite on this machine**: no `pnpm check`, no `pnpm test`, no bare
  `php artisan test`. It runs once per PR in a Claude cloud session (`scripts/cloud-ci.sh`, driven
  by the "Healthy360 CI" scheduled task, `scripts/cloud-ci-task.md`). GitHub Actions no longer runs
  it.
- **Before every push**: `bash scripts/test-changed.sh`, then `git pull --rebase` (the cloud run may
  have pushed a fix to the branch), then push.
- **PRs go into `dev` as drafts** (`gh pr create --draft --base dev`) while work continues. When
  the branch is done, `gh pr ready <n>` starts the cloud run. It fixes what it can on the branch
  and comments a ✅/❌ table on the PR. Adding the `run-tests` label reruns it.
- Merging into `dev` and `dev → main` run no tests, only `deploy.yml`.

---

## The current design — start every new design here

`HealthZone.dc.html` and the `design_handoff_*` folders were **removed** on 2026-10-01
(`ca701b61`). The design now lives on Claude Design canvases. Never start a new design, or a
redesign, from HealthZone, from a handoff folder, or from an older canvas of the same page. Start
from the newest accepted boards of the same surface:

- **Web shop:** canvas `https://claude.ai/artifact/GhjeZA43xWecYNiiouEBFv`, one "Shop · <page>"
  page per app page. Its look is the floating rounded navbar, Inter + Space Grotesk, and soft
  mint cards. Local copies of the boards are in `apps/universal/public/design/` (`Accepted-*`),
  which is git-excluded and must never be committed.
- **Kitchen admin:** the board to copy is `apps/universal/public/design/Orders-main.dc.html`
  (local, git-excluded). Copy its chrome and its parts:
    - the chrome: the pill top bar only. The boards still draw the **old** sidebar (a floating
      green icon rail and a 240px page panel); replace it with the one described under
      "The admin sidebar" below;
    - the parts: figures, the tool row, tables with uppercase headers, the canopy and tiles.
    - Then apply the Phase C top bar (`https://claude.ai/artifact/LpdLj8aQCAyUfvqWW43oZV`, option A):
      round icon buttons, bell with a red count, ع, moon, then Workspaces. The trail is ⌂ / Module ⌄ /
      a soft green "current page" pill.
    - A ready-made copy of all of this is `project/Main.dc.html` on the batch planner canvas
      (`https://claude.ai/artifact/6xqpu7FfNx111T4qiCRDQu`); its sidebar is the old one too.
    - Table columns are all left-aligned; row actions sit behind a 3-dots menu.
    - New admin designs go on that module's own canvas (the list is in the auto-memory note
      "Admin to design canvases").
- **Colours and fonts** always come from `packages/design-tokens` (the Wellness Green mood board,
  Option 02 — the user's decision on 2026-09-29). See "Palette and type" below.

When a request says "design X" or "implement X" with no other qualifier, it means **in that
current look**. Do not ask which design.

### It is a reference, never production code

The same rule the wellness-green handoff states, and it still applies: **do not copy HTML,
inline styles or hex literals out of the design file into the app.** Recreate each screen in
React Native + NativeWind using `@healthy360/design-system` components and the generated token
preset. Reach for a token before a literal, every time.

---

## Naming a screen

These ids come from the retired HealthZone file. They are still the short way to name a screen
and say where it is built; the look comes from "The current design" above.

| id           | Design screen            | Implement in                                                                            |
| ------------ | ------------------------ | --------------------------------------------------------------------------------------- |
| `home`       | Customer landing         | `marketplace/screens/discover-screen.tsx` — the only home; `/` and `/customer` redirect |
| `catalog`    | Menu / browse grid       | `catalogue/screens/meals-screen.tsx`                                                    |
| `meal`       | Meal detail              | `catalogue/screens/meal-detail-screen.tsx`                                              |
| `cart`       | Basket                   | `commerce/screens/cart-screen.tsx`                                                      |
| `checkout`   | Checkout                 | `commerce/screens/checkout-screen.tsx`                                                  |
| `track`      | Order tracking           | `guest/screens/guest-order-screen.tsx` — confirm target                                 |
| `account`    | Account                  | `account/screens/account-screen.tsx`                                                    |
| `mobile`     | Narrow-viewport customer | responsive pass, not a separate file                                                    |
| `discover`   | Discover                 | `marketplace/screens/discover-screen.tsx`                                               |
| `storefront` | Kitchen storefront       | `marketplace/screens/kitchen-profile-screen.tsx`, `kitchen-menu-screen.tsx`             |
| `plans`      | Weekly plans             | `catalogue/screens/plans-screen.tsx`                                                    |
| `guest`      | Guest checkout           | `guest/screens/guest-checkout-screen.tsx`                                               |
| `dash`       | Operations today         | `kitchen-admin/screens/kitchen-home-screen.tsx`                                         |
| `orders`     | Orders                   | `kitchen-admin/screens/orders-screen.tsx`                                               |
| `kitchen`    | Kitchen board            | `kitchen-admin/screens/production-screen.tsx`                                           |
| `kds`        | Kitchen display          | `kds/kds-tickets-screen.tsx`                                                            |
| `desk`       | Order desk               | `kitchen-admin/screens/order-desk-screen.tsx` (+ `-sale`, `-cash-report`, `-calendar`)  |
| `catmgr`     | Catalogue manager        | `kitchen-admin/screens/recipes-screen.tsx`, `products-screen.tsx`, `plans-screen.tsx`   |
| `inventory`  | Inventory & stock        | `kitchen-admin/screens/stock-screen.tsx`, `ingredients-screen.tsx`                      |
| `adminmeals` | Meals & recipes          | `kitchen-admin/screens/recipes-screen.tsx`                                              |
| `production` | Production plan          | `kitchen-admin/screens/production-screen.tsx`                                           |
| `quotes`     | Quotations               | `kitchen-admin/screens/quotations-screen.tsx`, `business/screens/quotations-screen.tsx` |
| `corp`       | Corporate programmes     | `business/screens/corporate-dashboard-screen.tsx`, `corporate-catalogue-screen.tsx`     |
| `costs`      | Cost report              | `kitchen-admin/screens/cost-report-screen.tsx`                                          |

The design also titles `recipes`, `qc`, `suppliers`, `procure`, `stock`, `pricelists`, `zones`
and `branch` but renders them through a generic fallback rather than drawing them. Their real
screens all exist under `kitchen-admin/screens/`; they inherit the retheme and need no bespoke
design.

## Naming the chrome

| Say                      | Means                                                               | Implement in                                                  |
| ------------------------ | ------------------------------------------------------------------- | ------------------------------------------------------------- |
| customer header / navbar | Logo, Menu/Kitchens/Weekly plans/Offers, search, account, cart pill | `shell/marketplace-shell.tsx`, `consumer-shell.tsx`           |
| admin sidebar / rail     | one green labelled sidebar; modules open in place, with counts      | `design-system/src/shell/workspace-sidebar.tsx`               |
| admin topbar             | pill bar: ☰, trail, search (Ctrl K), bell, ع, theme, Workspaces    | `shell/area-shell.tsx`, `kitchen-admin/kitchen-ops-shell.tsx` |

### The admin sidebar (since 2026-12-26)

One sidebar on Kitchen, Corporate and Platform admin (`WorkspaceSidebar`, drawn by the design
system's `AppShell`). It replaced the icon rail and its separate page panel; never bring those back.

- **Place:** flush to the start edge at full height, 256px wide. Not floating, no rounded corners.
- **Order:** logo with the area's name, Overview, a "Modules" heading, the modules, then the account
  at the foot.
- **Modules open in place**, one at a time, following the page the reader is on. The current module
  is the white pill with green text and a marker on the screen edge; the current page is a soft tint
  on the green.
- **☰ in the top bar** shrinks it to 72px of icons; pointing at an icon opens its pages beside it.
  The choice is remembered. With no choice yet it opens from 1440px.
- **Account:** name, then role and branch in full (they wrap, never "…"). The role is in words from
  `invitations:invite.role.*`; add a new role's English and Arabic name there.
- **Colour:** the `sidebar` tokens, which are the platform green. Never a darker green of its own.
- **Phones** keep their own menu; this sidebar is for wide screens.

> **Trap — the black bar at the top of the design is not product chrome.** The
> `HEALTHZONE / PROTOTYPE` rail with the customer/admin screen buttons is the canvas's own screen
> switcher. It exists so the prototype is navigable in one file. Never implement it. The real
> customer header starts below it; the theme toggle in its right corner is already built at
> `shell/theme-toggle.tsx`.

---

## Palette and type — one place each

- **A colour:** edit `palette` in `packages/design-tokens/src/colour.ts` — it mirrors the mood
  board's `:root` variables by name — then `pnpm build:tokens`. Ramps, theme roles, `gradients`
  and `chartColours` read it by name, so one edit reaches every screen. Literals further down that
  file are tints, dark counterparts and AA-darkened stops, edited in place.
- **A font:** edit `typefaces` in `packages/design-tokens/src/typography.ts` (family name as Google
  Fonts spells it, and weights), add its `@expo-google-fonts/*` package to
  `packages/design-tokens/package.json`, then `pnpm build:tokens`. That regenerates
  `generated/fonts.ts`, which `apps/universal/src/brand-fonts.ts` registers — on the web under the
  real family name and weight, because expo-font's own loader registers loader keys the CSS never
  asks for (that is why the app rendered the system font until 2026-09-29).
- Type roles: **Inter** for body, UI, labels and data; **Space Grotesk** for `h1`–`h3`,
  `font-display` and `Text variant="display"` (KPIs, numeric emphasis). `global.css` binds them;
  Arabic is IBM Plex Sans Arabic everywhere.
- **No colour literal outside the token package.** ESLint rejects a hex or `rgb()` string in
  `apps/universal` and `packages/design-system` (tests exempt); `rgb(var(--h360-…))` is fine.
- `colour.test.ts` contrast-tests every background/foreground pair at WCAG AA in both themes and is
  the gate on any palette change.

## The shelved HealthZone retheme

> **Shelved 2026-09-29.** Colour and type follow the mood board above. What follows is kept for
> reference only — do not apply the table, the five decisions or the type section.

HealthZone is warm off-white and lime, not mint and emerald. Type is **Schibsted Grotesk**
throughout — body _and_ display — with **IBM Plex Mono** for numerics, micro-labels and
uppercase eyebrow text.

The design's CSS variables (`HealthZone.dc.html` lines 18–39) map onto the existing roles:

| Role                   | Light     | Dark      | From            |
| ---------------------- | --------- | --------- | --------------- |
| `surfaceBase`          | `#f6f4ee` | `#14170f` | `--bg`          |
| `surfaceRaised`        | `#ffffff` | `#1c201a` | `--card`        |
| `surfaceSunken`        | `#f1f0ea` | `#171b14` | `--surface3`    |
| `textPrimary`          | `#171a17` | `#f2f1ea` | `--ink`         |
| `textSecondary`        | `#5c6159` | `#a9afa1` | `--muted`       |
| `textDisabled`         | `#8a8f82` | `#8f9584` | `--muted2`      |
| `borderSubtle`         | `#efede4` | `#242a1f` | `--line-soft`   |
| `borderDefault`        | `#e3e0d6` | `#2a3024` | `--line`        |
| `borderStrong`         | `#ddd9cd` | `#39402f` | `--line-strong` |
| `focusRing`            | `#171a17` | `#f2f1ea` | `--ink`         |
| `brandSurface`         | `#cbeb6b` | `#cbeb6b` | lime CTA fill   |
| `brandSurfaceSubtle`   | `#edf7cf` | `#21301a` | `--ok-bg`       |
| `onBrandSurfaceSubtle` | `#3f5c1e` | `#c9e894` | `--ok-fg`       |
| `accentSurface`        | `#2f6b3a` | `#9bd75c` | `--accent-deep` |
| `surfaceCanopy`        | `#1e2a1c` | `#1e2a1c` | hero panel      |
| `surfaceCanopyDeep`    | `#12140f` | `#12140f` | bar / footer    |
| `onCanopy`             | `#fbfaf5` | `#fbfaf5` | `--surface2`    |
| `onCanopyMuted`        | `#c3cbb8` | `#c3cbb8` | hero body copy  |

Semantic roles come straight across: `success` ← `--ok-*`, `warning` ← `--warn-*`,
`danger` ← `--bad-*`, `info` ← `--info-*`, each as bg / border / fg.

### Five things that are genuine decisions, not transcription

Resolve these deliberately — do not guess a value into the token file.

1. **`textOnBrand` flips to dark.** HealthZone's primary button is lime `#cbeb6b` carrying
   near-black `#171a17` text, not white. White on lime fails badly. Every call site assuming a
   white-on-brand label needs checking.
2. **`brandSurface` is the same lime in both themes** — the design does not lighten it for dark,
   because dark text on lime already works on either page. Confirm before mirroring the old
   light/dark split.
3. **There is no violet.** HealthZone has no AI accent, so `accentSurface`, `accentSubtle` and
   wellness-green's "violet is AI" rule (its §4 Rule 5) have no successor. The virtual dietitian
   still needs to mark machine turns — decide what carries that before touching
   `virtual-dietitian/`. Its origin labels differ on tone, glyph _and_ wording and are asserted
   by test; do not collapse them to colour.
4. **A fourth surface.** The design uses `--surface2` `#fbfaf5`, a warm off-white between card and
   page, for the admin topbar and hero overlay cards. Either add a role or snap it to
   `surfaceRaised`. Pick one and apply it consistently.
5. **`--faint` `#a6aa9e` is not a text colour.** It fails AA on `--bg`. The design uses it for
   placeholders and inert glyphs. Never map it to `textDisabled`.

### Type

`fontFamilies.latin` moves Inter → Schibsted Grotesk (400/500/600/700/800), and
`displayFamilies.latin` moves Space Grotesk → Schibsted Grotesk 700/800. Arabic stays IBM Plex
Sans Arabic — Schibsted Grotesk carries no Arabic glyphs, and the per-script line-height
multiplier (1.5 latin / 1.75 arabic) stays as it is.

**IBM Plex Mono is a new family role.** There is no mono token today. It carries prices, KPI
values, counts, table numerics and the uppercase `.12em` eyebrow labels. Add it rather than
faking it with letter-spacing.

Register both in `apps/universal/app/_layout.tsx` and `apps/universal/package.json`.
`displayLetterSpacing` is already `-0.02em` and is still right.

**Sizes snap to the scale.** The design hand-writes 9.5, 11.5, 12.5, 13.5, 14.5, 19, 21 and 23px.
Those are mood-board artefacts. Snap to the nearest token — `text-xs` 12, `text-sm` 14,
`text-base` 16, `text-xl` 20, `text-2xl` 24. Do not add half-steps to the scale.

---

## Invariants — do not regress these

- **Logical utilities only.** `ms`/`me`, `ps`/`pe`, `start`/`end`, `text-start`/`text-end`.
  Physical utilities and NativeWind's `rtl:`/`ltr:` variants are banned by the root ESLint config.
- **Dark mode is in scope now** and shipped — `hooks/use-theme.ts` and `shell/theme-toggle.tsx`.
  Every new token needs both values. The mood board draws light only; the dark values are
  `themeDark` in `colour.ts`, contrast-tested like the light ones.
- **Contrast is a test, not a review note.** `colour.test.ts` fails the build on an AA violation.
- **i18n**: no literal user-facing strings. Add to `packages/i18n/catalogues/{en,ar,en-XA}/` and
  run `pnpm gen:i18n-keys`.
- **44px minimum touch target on the customer surfaces** (`min-touch`). It is no longer a global
  invariant: the kitchen admin is a desk surface driven with a mouse, so the Catalogue sizes from
  `control.ts` (32px default) and `MIN_TOUCH_TARGET` is retired as a token. The `min-h-touch` /
  `min-w-touch` utilities are still emitted — a generator test keeps them alive — and every phone
  surface still uses them. Do not apply them in `kitchen-admin/`, and do not delete them elsewhere
  without a sweep that reasons about the phone.
- **RTL**: assert geometry, not classes. The Playwright suite that used to hold this line is
  gone — it could only run against the demo world — so the rule now lives in the Jest tests and
  in review. Logical utilities are still enforced by ESLint, which is the half a machine can
  still check.
- Documented behaviour survives the redesign: `/meals` has **no filter panel** at any width — the
  shelves are a row of tabs and the filters are menu buttons (Diet, Calories, Allergies, Kitchen,
  More) that open a `Popover` from `lg` and a bottom `Drawer` below it, with what is applied listed
  as removable chips (`catalogue/meal-filter-bar.tsx`); `plan-card.tsx` is deliberately not one
  pressable target; the KDS board has no Cancel;
  both register consents are required; the virtual dietitian's acknowledgement checkbox is a real
  gate.
- **"No slider" is now "no slider on native".** `number-stepper.tsx` rejected a drag rail for three
  reasons — a gesture dependency, a bespoke keyboard implementation, and a 360px hit target. A web
  `<input type="range">` costs none of the three, so `SliderField` is platform-split
  (`forms/slider-field.web.tsx` / `.native.tsx`): a real range input on the web, the stepper on
  native. Do not add a gesture-driven rail to either.
- **`web:` is how a web-only CSS behaviour is expressed** when there is no structural difference to
  branch on. NativeWind registers the variant on the web preset only, so the classes are never
  generated for native. The sticky meals filter bar is the reference use. A _structural_ difference still
  branches in JavaScript on `useBreakpoint` or `Platform.OS`.
- **The web scroll port is not the document.** `body` is `overflow: hidden`; the shell's
  `ScrollView` (`div[data-testid="…-shell-content"]`) is what scrolls. Sticky offsets resolve
  against it, so `top-0` pins just under the top bar — never translate a design's `top:130px`
  literally.

## Sequencing — canvas structure, token palette

**Build the current canvas boards' structure in the tokens' palette and type.** Layout, density,
sizing, hierarchy and composition come from the boards named in "The current design"; every
colour and font comes from the tokens.

This works because screens refer to colour _semantically_ (`surfaceCanopy`, `brandSurface`,
`textSecondary`), never as hex. **Never reach for a HealthZone hex** — or any hex: a literal is
a place a palette change does not reach, and ESLint rejects it.

- Apply HealthZone's sizes, weights and hierarchy, snapped to the token scale — in Inter / Space
  Grotesk, not in its Schibsted Grotesk.
- IBM Plex Mono is not coming back. Figures line up on `tabular-nums` in Inter.

### The structural layer already exists

**Where components live, and which one to use, is `.claude/rules/components.md`** — shared parts go
in `packages/design-system`, never in a feature folder; check `/showcase-components` before building.
Every "pick a value" dropdown is `Select` (`trigger="pill"` on a toolbar); every button is `Button`
or `IconButton`; a status label is `Badge`; a tick is `Checkbox`; a choice is `ChoiceChips` or
`ChoiceRow`; tabs are `Tabs` strip (page views) or segmented (toggles); steps are `Tabs` pills (a form's
sections) or `StatusSteps` (a record's progress); a day is `DatePicker` (`trigger="pill"` on a toolbar); a table is `DataTable` (`lines` for a form's own rows); a list's toolbar is `LensBar` (`FigureChips` for counts alone); any other page opens with `PageHeader`. The admin look comes from `AreaLookScope look="desk"` in the area's layout.

The wellness-green handoff's component phase shipped. Use these rather than rebuilding:

| Need                                                                    | Use                                                                    |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Grid card with a baseline-pinned footer                                 | `Card` `footer` / `interactive` — `design-system/src/content/card.tsx` |
| 4:3 card media                                                          | `aspect="card"` — `content/avatar.tsx`                                 |
| Listing opening — trail, title, count, one trailing control             | `apps/universal/src/ui/listing-header.tsx`                             |
| Page opening with weight — the canopy band (`/kitchens`, `/dietitians`) | `apps/universal/src/ui/page-hero.tsx`                                  |
| Storefront opening — canopy panel beside a photo                        | `apps/universal/src/ui/storefront-hero.tsx`                            |
| Account menu / any popover with a button trigger                        | `Popover` `triggerVariant="button"` `align="end"`                      |
| One-row filter/sort/count bar                                           | admin: `LensBar` (design system); shop: `marketplace/toolbar-row.tsx`  |
| Machine-generated content band                                          | `ui/ai-surface.tsx`                                                    |

Then: shells → screens. Update `screens/components-showcase-screen.tsx` in the same commit as any
component change — a component change that has not reached `/showcase-components` is not done.
