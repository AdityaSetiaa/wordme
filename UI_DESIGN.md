# UI Design System — Vocabulary App

> Design specification for the standalone vocabulary application. This file is the visual and interaction source of truth for all screens. It does not define backend architecture or implementation phases.

## 1. Design direction

**Modern Editorial / Digital Dictionary.** The application should feel like a carefully typeset literary journal and a personal dictionary: quiet, warm, precise and focused on language. The word itself is the visual hero, not a dashboard metric, illustration or AI feature.

- Use expressive serif typography for vocabulary and major headings; use restrained sans-serif typography for controls and supporting information.
- Prefer open layouts, whitespace and thin dividers over nested cards.
- Use one accent colour for primary actions and selected states. Avoid gradients, glassmorphism, decorative illustrations, oversized shadows and gratuitous animations.
- Keep discovery focused on one word at a time. Make deeper explanations available on the word detail screen.
- Make the core learning experience equally usable on a small phone and desktop. Do not simply stretch the mobile layout across desktop.
- Every screen must reuse the same tokens and shared components. Never introduce a page-specific colour palette or navigation style.

## 2. Design tokens

Define semantic tokens once in `src/app/globals.css`. Expose them through Tailwind v4 `@theme inline` mappings where utility classes are needed. Components must reference semantic tokens rather than raw hex values.

### 2.1 Colours

| Token | Light | Dark | Purpose |
|---|---|---|---|
| `--canvas` | `#F5F1E8` | `#191B18` | App background |
| `--surface` | `#FFFDF8` | `#222520` | Cards, sheets, menus |
| `--surface-muted` | `#EDE9DF` | `#2B2E28` | Hover, subtle grouped content |
| `--text` | `#242620` | `#F2EFE6` | Primary text |
| `--text-muted` | `#626459` | `#B7B9AC` | Secondary text and metadata |
| `--text-subtle` | `#6E7064` | `#A5A899` | Supporting labels |
| `--border` | `#DDD8CC` | `#3D4137` | Dividers and decorative borders |
| `--control-border` | `#929386` | `#73786B` | Visible boundaries for inputs and controls |
| `--accent` | `#626C43` | `#B9C590` | Primary actions, active navigation, links |
| `--accent-hover` | `#505936` | `#CAD4A8` | Primary hover |
| `--accent-soft` | `#E6E9DA` | `#323C28` | Selected chips and subtle emphasis |
| `--on-accent` | `#FFFFFF` | `#202519` | Text on solid accent |
| `--bronze` | `#A68B65` | `#C3AA84` | Optional decorative editorial rule only |
| `--success` | `#386341` | `#A4C9A1` | Learned, correct answer |
| `--warning` | `#865C20` | `#E5BE7F` | Pending/retry states |
| `--danger` | `#A63D3D` | `#F0A3A3` | Destructive actions and errors |
| `--focus` | `#626C43` | `#B9C590` | Keyboard focus ring |

The olive accent is slightly darker than the initial concept (`#747D52`) to improve readability on solid buttons. Bronze must not be used for small text or ordinary controls. State colours must always be accompanied by a text label or icon, never colour alone. Verify WCAG AA contrast for final rendered combinations, including hover and focus states.

### 2.2 Typography

Use **Lora** for editorial and vocabulary headings and **Inter** for interface and body text. Load through `next/font` or self-host licensed font assets. Do not mix additional font families. Fallbacks: Georgia, serif; system-ui, sans-serif.

| Role | Mobile size / line height | Desktop size / line height | Weight | Family |
|---|---|---|---|---|
| Word hero | 40 / 48 px | 56 / 64 px | 500 | Lora |
| Page title | 30 / 38 px | 36 / 44 px | 500 | Lora |
| Section heading | 22 / 30 px | 24 / 32 px | 500 | Lora |
| Definition | 18 / 29 px | 20 / 32 px | 400 | Inter |
| Body | 15 / 24 px | 16 / 26 px | 400 | Inter |
| Example sentence | 16 / 26 px | 18 / 29 px | 400 italic | Lora |
| Control / button | 14 / 20 px | 14 / 20 px | 500 | Inter |
| Metadata | 12 / 18 px | 12 / 18 px | 400 | Inter |
| Eyebrow | 11 / 16 px | 11 / 16 px | 600 | Inter |
| Metric | 28 / 36 px | 32 / 40 px | 500 | Inter |

- Use uppercase only for short eyebrows, with letter spacing `0.08em`.
- Word headings use normal letter spacing or `-0.025em` at display sizes; never force uppercase.
- Allow long words and phrases to wrap using `overflow-wrap: anywhere` as a fallback. Do not truncate the vocabulary hero. At 320 px widths allow a responsive minimum hero size of 32 px.
- Use tabular numerals for metrics, dates and counters. Avoid font weights above 600.
- Keep long-form reading sections at approximately 60–70 characters per line.

### 2.3 Spacing, shape and elevation

| Property | Values |
|---|---|
| Spacing scale | 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 px |
| Mobile page gutter | 20 px; 16 px below 360 px |
| Tablet gutter | 32 px |
| Desktop gutter | 40 px |
| Section separation | 32 px mobile / 40 px desktop |
| Card padding | 20 px mobile / 24 px desktop |
| Compact control radius | 8 px |
| Card radius | 12 px |
| Dialog / bottom sheet radius | 16 px |
| Chips | Full pill radius |
| Border | 1 px solid semantic border |
| Elevation | None for normal cards; `0 8px 24px rgb(0 0 0 / 0.10)` for overlays only |
| Icon size | 20 px standard; 16 px inline; 24 px navigation |
| Minimum touch target | 44 × 44 px |

### 2.4 Motion

Use 120–180 ms transitions for hover and selection; 200–240 ms for dialogs and sheets. Use ease-out for entrances. A newly discovered word may fade in over 180 ms without layout shift. No bouncing, floating cards or parallax. Respect `prefers-reduced-motion` by removing nonessential animations. Do not animate the word letter-by-letter.

## 3. Responsive application shell

| Viewport | Navigation | Content |
|---|---|---|
| 320–639 px | Fixed bottom navigation, compact top bar | Single column, full available width |
| 640–1023 px | Bottom navigation | Centered main column, max 760 px |
| 1024–1279 px | Fixed/sticky left sidebar, 224 px | Main content, max 960 px |
| 1280 px and above | Left sidebar, 240 px | Main content, max 1120 px; optional contextual column |

- Desktop sidebar: wordmark at top; primary navigation below; Settings and theme at the bottom. Nav rows are 44 px tall with 8 px vertical spacing and 12 px internal horizontal padding.
- Mobile top bar: 56 px high; screen title or small wordmark, contextual action on right. Detail and practice pages use a back button rather than a duplicate title.
- Mobile bottom navigation: five evenly sized destinations, 64 px plus `env(safe-area-inset-bottom)`. Reserve matching space in the page. Each item has an icon above a 11–12 px text label.
- Destinations: Today (`/`), Discover (`/discover`), Library (`/library`), Practice (`/practice`), Settings (`/settings`). Progress lives under Today; do not add a sixth bottom tab.
- Active navigation uses accent text/icon and a subtle accent-soft background. Keep inactive items neutral. Preserve route and scroll context when returning from details.
- Use a single main scroll area. Avoid horizontal page scrolling, including at 320 px. Only category rails may scroll horizontally when necessary; indicate overflow naturally and keep focusable controls reachable.
- On narrow detail pages, a sticky bottom action bar may sit above navigation; during practice, temporarily hide bottom navigation for a focused session and show an explicit exit control. Never cover content.

## 4. Shared component specifications

| Component | Specification |
|---|---|
| Primary button | Solid accent, on-accent text, 48 px height, 16 px horizontal padding; 8 px radius; full width only for main mobile actions |
| Secondary button | Transparent/surface, control border, primary text, same height as primary |
| Tertiary button | Text or icon with accessible label; no decorative container; 44 px minimum target |
| Icon button | 44 × 44 px target, 20 px icon, soft hover background; focus ring visible |
| Input / select | 48 px min height, surface, control border, 12 px padding, persistent label; placeholder is not a label |
| Textarea | 120 px min height, 12 px padding, resizable vertically on desktop |
| Category chip | 36 px visible height with 44 px hit area; neutral outline; selected state accent-soft and accent text, check icon where useful |
| Segmented control | 44 px min height, muted track, two equal options; selected surface/accent state; keyboard accessible |
| Vocabulary card | Surface, 1 px border, 12 px radius, 20–24 px padding; no shadow |
| Metadata line | POS, difficulty, rarity and style separated by middle dots; wrap naturally; omit missing data |
| Example block | 2 px accent rule on left, 16 px inset, italic serif sentence; no extra card unless grouping several examples |
| List row | 64–80 px minimum, thin bottom divider, word and short definition on left; trailing favorite or chevron action |
| Toggle | 44 px touch target; visible on/off state and persistent descriptive label |
| Dialog / sheet | Desktop max 440 px; mobile bottom sheet with safe-area padding; focus trap, Escape close and return focus |
| Toast | Compact surface with border, icon and message; announce through polite live region; errors requiring action remain inline |

### Component states

All interactive components require default, hover (pointer devices), pressed, focus-visible, disabled and loading states where applicable. Use a 2 px focus ring and 2 px offset; do not remove outlines without a replacement. Disabled controls remain legible and cannot be activated. Loading buttons retain their dimensions and show a small spinner plus label. Do not silently disable an action without explaining the reason when it is not obvious.

- Favorite uses a consistent heart or bookmark icon throughout the app; choose **bookmark** for the final system. Selected state uses a filled icon plus an accessible pressed state.
- Learned is a separate action with check icon and text. It is not equivalent to bookmarking or seeing a word.
- Pronunciation control uses `volume-2`; while playing, indicate playback and permit stopping. Hide if audio is unavailable, or provide a clearly labelled fallback only if supported.
- Use Lucide icons consistently, stroke width 1.75–2. Do not mix emoji with interface icons.

## 5. Page specifications

### 5.1 Today — `/`

Purpose: return to learning immediately, without a dense analytics dashboard.

**Order:** date/eyebrow → editorial heading (“A word at a time.”) → word of the day → daily review/goal → recently discovered → compact progress link.

- Word of the day is the largest surface: max 720 px reading width, category/POS line, word hero, IPA and audio, concise definition, one example, bookmark action and “Explore word” link/button.
- On desktop ≥1280 px use a 2:1 grid (main reading area + 280–320 px progress column, 24 px gap). On mobile stack everything in reading order.
- Show at most three secondary metrics (collected, learned, streak) in a restrained inline row or single grouped panel; no oversized dashboard tiles.
- Show daily goal as a 6 px progress bar with explicit text (e.g. “3 of 10 words”). Show review count separately.
- Recently discovered: maximum five rows; link to Library. Show a real empty state before any word is discovered.
- If word of the day is unavailable, show a retry action or “Discover a word”, not invented vocabulary.

### 5.2 Discover — `/discover`

Purpose: find a new word quickly and understand its basic meaning.

**Order:** title → Explore / AI discovery switch → category rail → difficulty/style filters → discovery card → primary New word action.

- Explore is the default mode. Categories use the existing vocabulary settings; Random is a mode, not a stored category.
- Default category options: Random, Positive, Sad, Confident, Intimate, Sarcasm, General. Sexual, Vulgar, Cuss and Insult appear only when explicitly enabled. Do not reclassify words just to match the current filter.
- Difficulty options: Easy, Medium, Hard, Advanced, C2+, Rare, Very rare; include an All levels filter representing allowed settings. Styles: Everyday, Formal, Literary, Poetic, Archaic, Technical; respect enabled preferences.
- Filters share a row on wider screens; at narrow widths wrap into two columns or use a labelled filter sheet. Do not display long dropdowns in a cramped horizontal rail.
- Card contains metadata, word hero, optional pronunciation/audio, primary definition and one sense-matched example, plus bookmark and “Full word details”. Use a single card, not separate cards for each field.
- New word is the only dominant action. Keep it in a stable location below the card; disable it while discovery is in flight. Do not automatically discover a word just because the page mounts, unless explicitly chosen as a product behaviour later.
- Before first discovery, show a short prompt and primary button in the card area. For an exhausted pool, explain the filter limitation and provide “Adjust filters”. For no categories/levels/styles, link to the relevant Settings section.
- On provider failure, preserve the last successful word and show an inline retry. Distinguish network failure from exhaustion.

### 5.3 AI discovery — `/discover/ai`

Purpose: discover vocabulary by natural-language intention rather than random selection.

- Keep the same Discover header and mode switch, with the AI tab active. The mode may navigate to this dedicated route; do not create two conflicting state systems.
- Prompt field label: “What would you like to explore?” Example placeholder: “Words describing subtle forms of sadness”.
- Provide three short suggested prompts as clickable chips below the field. Selecting one fills the prompt; it does not automatically submit.
- Secondary settings: difficulty, word count (5/10/15), selected dictionary sources. Default to 5 results and approved sources. Place advanced source controls in an expandable section.
- Primary action: “Discover words”. Show actual stages when available: Finding candidates → Checking dictionaries → Preparing examples. Do not fake percentages or intermediate stages.
- Results appear as a list with word, part of speech, concise meaning, one example and source indicator. Each row links to details and has an explicit save/bookmark control. On mobile stack text and actions rather than using a wide table.
- Visually distinguish dictionary-sourced facts from AI-generated explanations/examples. Use small muted labels, not colourful AI badges. Never claim a generated example is a dictionary quotation.
- Partial results remain visible if a source or enrichment step fails. Empty results should suggest changing the prompt. Show unavailable sources without breaking the whole screen.

### 5.4 Word details — `/word/[id]`

Purpose: understand a word in depth and learn to use it correctly.

- Max reading width 720 px. On desktop ≥1280 px a 260–280 px optional side column may hold metadata and related words; keep the main definition first in DOM order.
- Header: back, bookmark, overflow menu. Next line: category/style eyebrow, hero word, POS, IPA/audio. Display CEFR only where supported, with approximation marker where applicable; C2+ is an app classification, not an official CEFR level.
- Main reading order:
  1. **Definition** — dictionary-grounded meaning. If several senses exist, use numbered senses with POS and matching examples.
  2. **Understanding** — plain-English explanation, distinct from dictionary definition.
  3. **In context** — one to three examples per selected sense; label context (Everyday, Professional, Literary) only when relevant.
  4. **Usage and connotation** — register, emotional tone, common contexts and cautions, if available.
  5. **Related words** — synonyms and antonyms as separate groups, clickable only when their destination is available.
  6. **Nuance** — compare closely related words in compact rows, not a wide table on mobile.
  7. **Origin and other senses** — optional, expandable if lengthy.
  8. **Sources** — named dictionary links and explicit AI-generated attribution for enriched fields.
- Use open sections with 1 px dividers only where necessary. Omit missing optional fields entirely rather than displaying blank placeholders or repeated “N/A”.
- Bottom actions: secondary Bookmark and primary Mark learned (or “Mark as learning”/“Unmark learned” when appropriate). The header bookmark and bottom bookmark must share state. On mobile the action area can stick above navigation without obscuring content.
- Overflow menu separates “Remove from library” (keeps seen history) from “Forget word” (permits rediscovery). Confirm destructive actions, explain the distinction. For unknown or stale IDs show a safe not-found state and return to Library/Discover.

### 5.5 Library — `/library`

Purpose: find, revisit and manage collected words.

- Header: title, collected count, optional export action in overflow menu.
- Search input full width on mobile, max 440 px on desktop; search spelling and definitions, prioritize spelling matches.
- Primary filters: All, Bookmarked, Learned, Learning. Secondary category and sort controls: newest, alphabetical, oldest. Preserve search and filters when navigating to word details and back.
- Default presentation is a clean list with serif word title (20 px), one or two lines of definition, small metadata and trailing bookmark. Do not use a masonry grid or duplicate full detail cards.
- On desktop use a centered list up to 900 px; an optional split view may be introduced later, but standard route-based details are the initial design.
- Distinguish empty library from no matching search results. Empty library CTA: “Discover a word”. No matches CTA: clear search/filters.
- Use pagination or incremental rendering for long collections. Preserve keyboard and screen reader navigation. Avoid jumpy scrolling during loading.

### 5.6 Practice — `/practice`

Purpose: active recall, not passive browsing.

- Overview: review due count and primary “Start review”; below, compact modes: Flashcards, Guess the meaning, Sentence completion, Synonym matching. Mark unavailable modes honestly; do not make nonfunctional controls look ready.
- Session routes: `/practice/flashcards`, `/practice/sentences`; use the same session shell for future modes.
- Session shell: close/back action, progress (`3 / 12`), thin progress bar, centered task area (max 560 px), bottom response actions. Hide main navigation during active practice on mobile.
- Flashcard front: word, optional IPA/POS, reveal meaning button. Back: definition, example, and recall ratings; if spaced repetition is implemented, Again / Hard / Good / Easy are labelled buttons. Do not claim a scheduling algorithm before it is connected.
- Sentence completion uses a readable sentence with a clearly marked blank, 3–4 accessible answer options or a text input, and explicit submit. Feedback explains the correct meaning and shows the full sentence.
- Correct and incorrect states use success/danger accents sparingly alongside text and icons. Keep answers legible in both themes. Never rely on red/green only.
- Completion screen: reviewed count, correct/incorrect where meaningful, next review if available, “Finish” and optional “Practice again”. Exiting mid-session asks for confirmation only when progress would be lost.

### 5.7 Progress — `/progress`

- Entry point from Today. Title, timeframe filter, key counts (collected, learned, due), vocabulary growth chart, consistency and category distribution.
- Use simple line or bar charts, single olive series where possible, minimal gridlines, readable values and accessible tabular summaries. Avoid decorative gauges and pie charts for many categories.
- Do not present mock streaks, fabricated historical growth or percentages with unclear denominators as real data. Empty history gets an explanation and discovery/practice link.

### 5.8 Settings — `/settings`

- Use grouped rows with thin dividers, not a wall of individual cards. Section headings: Appearance, Discovery preferences, Sources, Learning, Data.
- Appearance: System / Light / Dark; default System. Store preference and apply theme without flashing the wrong background on navigation.
- Discovery: categories, difficulty tiers and styles using accessible switches/checkboxes. Sensitive categories remain opt-in; label them explicitly. Empty selections are valid, with explanation that discovery requires at least one eligible category, level and style.
- Sources: list approved dictionaries with description and enabled state; separate source availability from user preferences. Never expose API secrets in UI.
- Learning: daily goal and revision preferences, where implemented.
- Data: export collection if supported, clear vocabulary history, and other destructive actions. Destructive section uses danger text only for destructive controls, with confirmation explaining affected data. Clearing vocabulary data must not imply deletion of unrelated app data.
- Keep settings changes visible immediately, with saved/error feedback. If a save fails, revert optimistic UI or clearly show unsaved state. Disable duplicate submissions while saving.

## 6. Application-wide content and state rules

| State | Required behaviour |
|---|---|
| Loading | Skeleton matching final layout; static or subtle pulse; keep navigation responsive |
| Empty | One concise explanation and one relevant action; no unnecessary illustration |
| Offline | Clear offline indicator; cached Library/detail reading only when actually available; explain unavailable discovery and mutations |
| Error | Plain-language message, retry where safe; retain previously loaded content |
| Missing pronunciation / example | Omit optional control/section; never generate a false source attribution |
| Partial AI results | Display verified items, label missing enrichment and permit retry |
| Saved / learned | Update visible state consistently across screens; use status text and icon |
| Destructive action | Confirm meaningful data loss, retain focus, report outcome accurately |

Copy should be concise and useful. Use sentence case for controls: “New word”, “Mark learned”, “Discover words”, “Try again”. Avoid “Unlock your potential”, gamified hype, irrelevant greetings and AI marketing language. Do not append decorative punctuation to the actual word spelling.

## 7. Accessibility and implementation acceptance

- Target WCAG 2.2 AA. Verify text contrast (4.5:1 normal text, 3:1 large text), actionable component boundaries and focus indicators as applicable.
- Use semantic headings, landmarks, labelled form controls, actual links for navigation and buttons for actions. Provide skip-to-content on desktop.
- All controls must work by keyboard; visible focus, logical tab order, accessible names for icon-only buttons, proper dialog focus handling and aria-live announcements for dynamic results.
- Test at 320, 375, 390, 768, 1024, 1280 and 1440 px widths, both themes, and 200% zoom. Ensure no clipped words, overlapping navigation, inaccessible filters or horizontal page overflow.
- Test safe areas on mobile, long vocabulary words, multi-word expressions, multiple senses, missing audio/examples, disabled filters, loading/error/empty/offline states and long libraries.
- Use reusable components such as `AppShell`, `PageHeader`, `WordHeading`, `PronunciationButton`, `BookmarkButton`, `CategoryChip`, `FilterBar`, `WordCard`, `ExampleBlock`, `WordListRow`, `EmptyState`, `ErrorState`, `PracticeShell` and `ConfirmDialog`.
- Keep mock data in a dedicated fixture/service module during UI-only development. Clearly distinguish fixture data from live data. Do not embed provider-specific response parsing or database access in presentational components.
- Do not add extra routes, animations, colour systems or component libraries to solve one-off layout problems. If a design decision is not covered, choose the simpler editorial option and extend this specification only when a genuinely reusable pattern is needed.

## 8. Final visual checklist

- [ ] The word, definition and sentence are more prominent than controls or statistics.
- [ ] All screens use the same typography, spacing, semantic colours and icon style.
- [ ] Light and dark themes are coherent and readable.
- [ ] Mobile navigation and desktop sidebar behave consistently.
- [ ] Discover supports random/category exploration and a distinct AI prompt flow.
- [ ] Library and word details preserve context on navigation.
- [ ] Dictionary facts and AI-generated enrichment are visually distinguished.
- [ ] Learning status, bookmarks and seen history are separate concepts.
- [ ] All empty, loading, error, offline and destructive states are designed.
- [ ] No unnecessary cards, gradients, oversized shadows or invented data.
- [ ] Lint, type checking, production build and responsive/accessibility checks pass before the UI phase is accepted.
