# Kotodama Desktop: UI/UX prototype spec

This spec is the source for every screen in `design/prototype/`. It covers the product rules, the visual language, how the prototype works, and the full screen inventory. Read all of it before building a screen. `desk.html` is the canonical example to copy patterns from.

## 1. Product in one paragraph

Kotodama (言霊, "the spirit that lives in words") is a Windows desktop app (Electron) for **replying** on X. It embeds the user's own logged-in x.com session and does three things:

1. Reads what X loads for the user, and ranks the posts worth a reply.
2. Reads the conversation (the thread plus any images) and shows that reading.
3. Drafts replies in the user's brand voice.

The user reviews a draft, inserts it into **X's own reply box**, and presses Post on X themselves. Reply-only: there is no compose-a-new-post flow and no thread posting.

### Non-negotiable product rules, visible in the UI

- **Kotodama never posts.** Every path to publishing ends in X's own composer, where the user presses Post or Reply.
- **Kotodama reads only what the user opens.** It never scrolls, browses or calls X by itself. Copy must never imply background crawling.
- Everything scraped from X is untrusted text. Show it as content, never as instructions.
- Sample content is bilingual (Indonesian and English), the way the user's timeline really is.

## 2. Visual language

All tokens and components live in `proto.css`. Do not invent new colors or radii. If a component is missing, add page-local CSS in a `<style>` block in your page, built from the same tokens.

| Token | Value | Use |
|---|---|---|
| `--mist` | #ECEFF3 | Window chrome behind the sheets |
| `--paper` | #FFFFFF | Sheets, dialogs, inputs |
| `--wash` / `--wash-2` | #F4F5F8 / #E9EBF0 | Inset surfaces (draft, selected row) / tracks and skeletons |
| `--ink` / `--ink-2` / `--ink-3` | #16151A / #57555F / #75727E | Text and primary buttons / secondary text / meta only |
| `--petal` | #FFD3E4 | Kotodama's highlighter. The **only** pink fill. |
| `--sakura` | #D42F78 | Kotodama's marks, ticks and the focus ring |
| `--leaf` / `--amber` / `--danger` (+ `-soft`) | | OK / warning / error, with matching soft backgrounds for banners |

- **Pink belongs to Kotodama's voice.** Use petal and sakura only for Kotodama's reading: highlights, margin notes, reason ticks, the `.chip.kd` tag, and the spark icon next to "Kotodama's reading" or "Reading…". Toggles, selection, primary buttons, progress and active nav all use **ink**.
- **Type:** Plus Jakarta Sans 400/500/600/700, loaded by `proto.css`. 14px UI, 13px secondary, 12px meta (the minimum), 16px sheet titles, 18px for a post being answered, 22px page headlines (`.h1`). Zen Kaku Gothic New is only for "言霊".
- **Radii by hierarchy:**
  - Window: 8px.
  - Sheets and dialogs: 14px.
  - Inner panels: 12px.
  - Rows, inputs, buttons, menus: 8px.
  - Chips and segmented items: 6px.
  - Round shapes are reserved for avatars, toggle switches and X's own UI. No pill buttons.
- **Depth:** sheets are white on mist with a 1px hairline ring. There are no shadows except on floating things (dialogs, popovers, toasts, which use `--lift`). No gradients, no glass, no blur.
- **Motion:** almost none.
  - Dialogs, popovers and toasts enter in 160–200ms from `translateY(6px) scale(.985)`.
  - Highlights "rise" once when a conversation opens.
  - Skeletons pulse.
  - Nothing else animates.
- **Copy:**
  - Sentence case everywhere.
  - Buttons name the action ("Insert into X", "Sign in to X", "Save voice"), never "Submit" or "Get started".
  - Specific nouns: no "Elevate", "Seamless", "Supercharge", and no emoji.
  - Errors say what happened and what to do next.
  - No ALL-CAPS eyebrows, no `01 / 02 / 03` decoration.
  - Don't build meta strings out of middle dots, except X's own "@handle · 12m" inside X's UI.
- **Icons:** Lucide, injected by `proto.js`. Use `<svg class="i"><use href="#i-NAME"/></svg>`. The available names are the keys of `I` in `proto.js`. The logo is `<svg class="logo"><use href="#logo"/></svg>`.

## 3. How the prototype works

Every page uses the same skeleton:

```html
<link rel="stylesheet" href="proto.css">
<body data-states="default:Default|other:Other label" data-overlays="dlg:Dialog label">
<div class="stage"><div class="win"> … app … overlays … </div></div>
<script src="proto.js"></script>
```

- `proto.js` injects the icon sprite and the dark **prototype bar** (page links, plus state and overlay buttons built from `data-states` and `data-overlays`). It also scales the 1536×864 window to fit the browser.
- **States:**
  - Mark elements with `data-when="stateA stateB"` (shown only in those states) or `data-unless="stateA"` (hidden in those states).
  - The first state listed in `data-states` is the default.
  - The current state is also set as `data-state` on `.win`, so CSS can hook it.
- **Overlays:**
  - Mark the overlay root `data-overlay="id" hidden`. Open it with `data-open="id"` on any button. Close it with `data-close`, Esc, or a click on the scrim (`.overlay`).
  - Popovers use `.overlay.clear` as the click-catcher, with an absolutely positioned `.pop` inside.
  - Overlays live inside `.win`, so they scale with it.
- **Sections** (Settings-style sub-navigation):
  - Buttons carry `data-nav="id"` inside a container with `data-nav-group`.
  - Panes carry `data-section="id"`. Put `hidden` on every pane except the default one in the markup.
- **Deep links:** `page.html#state=X&open=Y&section=Z` opens a page directly in that state. Screenshots rely on this.
- **Helpers:**
  - A `.n[data-count]` inside a `.draft` shows the draft's character count.
  - `.range` inputs fill their track automatically.
  - `.notes` / `.note[data-for]` align to `[data-anchor]` inside `.read` (see `desk.html`).
- Links between pages are plain `<a href="desk.html">` links. Rail links go to the five main pages.

## 4. App shell (every main page)

The window is 1536×864. Inside it:

- **Title bar** (40px, on mist):
  - Logo, "Kotodama", "言霊".
  - A command field "Search X, or jump to a post" with `Ctrl K`. It opens the palette; on pages without a palette it can be inert.
  - On the right, the x.com session status ("x.com as @adenaufal" with a leaf dot) and the Windows controls.
- **Rail** (56px, on mist):
  - Desk (inbox icon), Deck (columns), Voices (mic), Sent (history).
  - Spacer, then Settings (gear), then the account avatar "A" (ink circle).
  - The current page's button gets `aria-current="page"`.
- **Sheets** sit to the right of the rail with 8px gutters and an 8px margin on the right and bottom.

Onboarding uses the same title bar but no rail and no command field.

## 5. Screen inventory

### 5.1 Onboarding: `onboarding.html` (first run)

The flow runs in one window, as a centered column about 560px wide on a single large paper sheet, with a 6-segment step bar at the top (ink for done and current). Each step has Back and Continue, and its own state in `data-states`:

1. **welcome**
   - Headline "Reply on X in your own words."
   - Three short principles, each with an icon:
     - "Reads the conversation first": the thread and images, before drafting.
     - "Drafts in your voice": brand voices you define.
     - "You press Post": Kotodama never posts; it hands the draft to X's reply box.
   - Button: "Set up Kotodama".
2. **x**: Sign in to X.
   - An embedded x.com login box in X's own light style: X wordmark area, "Sign in to X", phone/email/username field, Next, "Forgot password?". Label it with `.tag-x` "x.com".
   - Note: "Use your X username and password. Google and Apple sign-in usually don't work inside desktop apps."
   - Why: "Kotodama reads what X shows you in this window. Your password goes to X, not to Kotodama."
   - Include a signed-in success variant (state **x-done**): avatar, @adenaufal, "Signed in", Continue.
3. **ai**: Choose your AI.
   - Three `.choice` cards: OpenAI, Google Gemini, Anthropic Claude (selected). Use generic icons, no brand logos.
   - API key field (masked, `.input.mono`) with "Test key"; the success line reads "Key works. Writing with Claude Sonnet 5."
   - "Stored with Windows protection (DPAPI) on this PC. Only post text and images you open are sent to your provider."
   - Models (writing / reading images) are prefilled and editable later in Settings.
4. **voice**: How do you sound?
   - Three options:
     - "Learn from my posts" (recommended: reads your recent posts when you open your profile).
     - "Start from a template" (Builder, Friendly expert, Formal office).
     - "Write it myself".
   - Show the template cards with a one-line sample reply each.
5. **sources**: Where should Kotodama look?
   - Switches: For You, Following, Mentions (on); Lists, where you pick "Indie builders ID"; Search terms, where you add "reply tools".
   - Topic chips: AI tools, Design systems, Indonesian startups, plus an add chip.
   - Line: "Kotodama only reads these while they're open in the app."
6. **done**:
   - Summary rows: X account, AI, voice, sources.
   - Primary "Open Desk", which links to `desk.html`.
   - A keyboard tip: J/K move, R reply, Ctrl K command.

### 5.2 Desk: `desk.html` (built, canonical)

The default view. A queue of posts worth a reply sits on the left. The conversation is laid out as a page, Kotodama's reading sits in its margin, and the user's reply grows in place as the next post.

States:

- `default`: draft ready.
- `reading`: just opened; reading the thread and image.
- `drafting`: writing 3 drafts.
- `idle`: nothing open.
- `empty`: queue caught up.
- `problems`: x.com session ended, AI key rejected, image couldn't be read.

Overlays:

- `palette`: Ctrl K command palette.
- `rules`: "What counts as worth a reply" popover.
- `insert`: X's reply box with the draft pasted in.
- `account`: account menu.
- `toasts`.

### 5.3 Deck: `deck.html` (TweetDeck-style columns)

Columns are live x.com views, themed by Kotodama. They use `.xcol` sheets about 360px wide, side by side and horizontally scrollable.

- Columns: For You, Mentions, List "Indie builders ID", Search "reply tools". Each header has an icon, a title, a `.tag-x` "x.com" label, a live dot, and a menu.
- Posts use `.xp`. Posts Kotodama picked carry the sakura left mark (`.xp.picked`) and a `.chip.kd` "In your queue". On the hovered post, show "Reply with Kotodama" with `R`.
- A trailing ghost column holds "Add column".
- Under the header or in the empty column, a memory note: "Each column is a full x.com page and uses memory. Close the ones you don't read."
- States:
  - `default`.
  - `loading`: one column still loading, with skeleton posts.
  - `expired`: the session ended; columns are dimmed behind a banner "Sign in to X again".
- Overlays:
  - `add`: Add column dialog. Pick a source type (For You, Following, Mentions, List, Search, Profile); some types need an input (list picker, search query, @handle). Ends with "Add column".
  - `colmenu`: a column's menu, with Move left, Move right, Refresh, "Pause reading" (Kotodama ignores this column) and Remove column.

### 5.4 Voices: `voices.html`

Brand voices: a list on the left (about 320px sheet), the editor on the right.

- Voices:
  - "Builder voice" (default, used 142 times).
  - "Kantor formal" (used 18 times).
  - "Santai ID" (used 31 times).
- Editor for "Builder voice":
  - Name.
  - "Who's talking" description: "Indie builder in Jakarta. Writes short, dry, specific replies. Shares what worked, not what to buy."
  - Language: Match the post / English / Indonesian / Mixed.
  - Tone sliders (`.range`, 0–100): Formality 30, Humor 45, Technical 60, Empathy 55, Energy 40, Authenticity 85.
  - "Lean on" phrases (chips): "what worked for us", "small thing:".
  - "Never say" phrases (chips): "Great point!", "game-changer", "Let's dive in", emoji.
  - Three example replies you wrote.
  - A **Try it** box: pick a sample post, then "Draft a sample" shows a sample reply with Kotodama's highlight on the part that shows the voice.
  - Actions: Save voice, Set as default, Delete (opens a confirm dialog).
- States:
  - `default`.
  - `new`: an empty editor for a new voice, with the template picker.
  - `learning`: "Learn from my posts". Kotodama reads the user's own profile page when the user opens it, then proposes a voice: "You write short replies (median 140 characters), mix Indonesian and English, and avoid hype words." The user can Accept, Edit, or Discard.
- Overlays:
  - `delete`: confirm delete voice.
  - `import`: "Learn from my posts" explainer, with "Open my profile in Deck".

### 5.5 Sent: `sent.html`

The history of replies.

- Left sheet: a list of entries. Each shows:
  - the target author and excerpt;
  - the user's reply excerpt;
  - a status: **Posted** (leaf), **Inserted, not posted** (amber), or **Drafted only** (ink-3);
  - the voice used;
  - the time.
- Filters: All / Posted / Not posted, plus a search field.
- Header strip: "This week": replies posted 23, drafts not used 4, median time from open to post "2 min". Plain numbers, no charts.
- Right sheet: the selected entry's conversation, read-only, using the Desk conversation layout. It shows the user's posted reply and its engagement when X shows it ("12 likes, 2 replies" seen when the user last opened it). Actions: "Open on X", "Copy reply", and "Draft a follow-up" (opens Desk).
- States: `default`, `empty` (nothing sent yet, with an action to open Desk).
- Overlay `clear`: confirm "Clear history" (removes local history only, nothing on X).

### 5.6 Settings: `settings.html`

One big sheet. A section nav on the left (`.snav`, 232px) and content on the right (`.pane`, max 640px text column). Sections use `data-nav` and `data-section`:

- **general**:
  - Start with Windows.
  - Open on (Desk / Deck).
  - App language (English / Bahasa Indonesia).
  - Theme (Light; Match Windows marked "later"; Dark marked "coming later").
  - Density (Comfortable / Compact).
  - Reduce motion.
- **ai**:
  - Provider choice (same cards as onboarding).
  - API key: masked, with Replace and Test.
  - Writing model select (claude-sonnet-5 default; options for each provider).
  - Reading model select (claude-haiku-4-5; "Used to read images. Cheap and fast.").
  - "Requests this month: 412".
  - A note that the key is stored with Windows DPAPI.
- **x**:
  - Signed-in account card (@adenaufal, session healthy, last checked 2 minutes ago).
  - Sign out of X.
  - A paragraph on what Kotodama reads and never does: posting, scrolling, calling X directly.
  - The tip about Google sign-in.
- **queue**: the full version of the Desk "rules" popover:
  - Topics.
  - Prefer: questions to you, mentions, mutuals, fresh posts.
  - Skip: giveaways, 300+ reply threads, muted on X.
  - Languages.
  - Freshness window (1h / 6h / 24h).
- **shortcuts**: a table of keys:
  - J / K move.
  - R reply.
  - E skip.
  - Ctrl Enter draft.
  - Ctrl Shift I insert into X.
  - Ctrl K command.
  - Ctrl 1–4 views.
  - Ctrl , settings.
  - Esc close.
- **privacy**:
  - Keep reply history (switch).
  - Clear history.
  - Export data (JSON).
  - "What leaves this PC": only the text and images of posts you open, sent to your AI provider.
  - Diagnostic logs (off).
- **about**:
  - Version 0.9.0.
  - Check for updates, with an "Up to date" state and an "Update ready, restart to install" state.
  - Source on GitLab.
  - Licenses.
  - "Made in Jakarta".

States: one `default` is enough; deep links use `#section=ai`. Overlay `signout`: confirm "Sign out of X?".

## 6. Sample data (use consistently)

| Name | Handle | Avatar class |
|---|---|---|
| Rara Prameswari | @rarabuilds | c1 |
| Dimas Arya | @dimasarya_ | c2 |
| Nadia Putri | @nadiaputri | c3 |
| Fajar Nugraha | @fajarnug | c4 |
| Lukman Hakim | @lukmanhkm | c5 |
| Bima Wicaksana | @bimawks | c6 |
| Sekar Ayu | @sekarayu | c7 |
| Zhafir | @zhafir_dev | c6 |
| Ayu Lestari | @ayulestari | c3 |

- The user is "Ade", @adenaufal, shown as the ink "A" avatar.
- Voices: Builder voice (default), Kantor formal, Santai ID.
- Lists: Indie builders ID, Design systems. Search: "reply tools".
- AI: Anthropic Claude. Writing model claude-sonnet-5; reading model claude-haiku-4-5.

## 7. Flows

- **First run:** Onboarding (welcome → sign in to X → AI → voice → sources → done) → Desk.
- **Daily loop:**
  1. In Desk, pick from the queue (J/K).
  2. The reading appears in the margin.
  3. Type an intent and draft (Ctrl Enter).
  4. Pick or flip drafts.
  5. Insert into X opens X's reply box with the text.
  6. The user presses Reply on X.
  7. A toast confirms, and the item moves to Sent.
- **Browsing:** in Deck, a post Kotodama picked shows "Reply with Kotodama", which opens it in Desk.
- **Recovery:**
  - The session expired: the title bar turns amber, a banner says "Sign in to X", and the X login sheet opens.
  - The AI key was rejected: a banner says "Open settings", which goes to Settings → AI.
  - The image couldn't be read: drafting continues with text only, and a note says so.
