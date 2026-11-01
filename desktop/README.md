# Kotodama for Windows

The desktop version of Kotodama (言霊). It embeds your own x.com session and has three jobs:

1. It ranks the posts worth a reply.
2. It reads the conversation, including the thread and any images.
3. It drafts a reply in your voice and puts it in **X's own reply box**.

You press Reply on X. Kotodama never posts.

The approved design lives in [`../design/prototype/`](../design/prototype/). Start with [SCREENS.md](../design/prototype/SCREENS.md). The Chrome extension in the repo root is a separate product.

## Run it

```bash
cd desktop
npm install
npm run dev          # electron-vite dev server + Electron
npm run build        # production build into out/
npm start            # run the production build
npm run dist         # Windows installer (NSIS) into release/
npm test             # vitest
npm run typecheck
```

The scripts clear `ELECTRON_RUN_AS_NODE` before starting Electron. Some editors and agent shells built on Electron export that variable, and with it set Electron starts as plain Node and never opens a window. If you start Electron some other way, unset the variable first.

### Demo mode

`KOTODAMA_DEMO=1` starts with sample posts, voices and history, an offline demo AI, and local look-alike pages instead of x.com. It keeps its data in a separate folder (`%APPDATA%\Kotodama Demo`). `KOTODAMA_DEMO=fresh` starts the demo at onboarding.

```powershell
$env:KOTODAMA_DEMO='1'; npm start
```

### Screenshots

`KOTODAMA_SHOTS` runs the app in an invisible window at 1536×864, opens each deep link, saves a PNG of the window, and quits. The value is inline JSON or a path to a JSON file. The PNGs go to `KOTODAMA_SHOT_DIR`. The x.com views that are showing are captured too and drawn into their slots, so a shot looks like the real window.

The window is shown fully transparent, click-through, unfocused, always on top and off the taskbar, because Chromium doesn't paint hidden or covered windows. A view created after a hidden window opened, like X's reply box, would otherwise never get a frame. Animations are cut to their end state, so captures are deterministic.

```powershell
$env:KOTODAMA_DEMO='1'
$env:KOTODAMA_SHOT_DIR="$env:TEMP\kotodama-shots"
$env:KOTODAMA_SHOTS='[["desk","view=desk&post=first",3500],["settings-ai","view=settings&section=ai"]]'
npm run shots -- desk
```

`npm run shots -- <name>` builds into `.shots/<name>/` and runs that build with a throwaway profile and no single-instance lock. Several runs can go at once, next to a running Kotodama, and each starts from the same demo seed. `npm start` with the same variables also works, but it builds into the shared `out/` folder and uses the normal demo profile.

The deep-link keys `view`, `section` and `open` work everywhere. Screens add their own keys, for example `post=` on Desk and `step=` in onboarding.

## How it works

| Part | Where | What it does |
|---|---|---|
| Main process | `src/main/` | `app.ts` owns state (posts, queue, readings, drafts, Sent) and answers every renderer call (`ipc.ts`) |
| x.com | `src/main/x/`, `src/preload/x.ts` | Runs the persistent `persist:x` session. Columns, the hidden reader and the insert and login views are `WebContentsView`s. It captures X's own GraphQL responses passively over CDP and parses them in `parse.ts`. |
| AI | `src/main/ai/` | Reads the thread and images, drafts 3 replies, and runs the anti-slop pass, using Claude, OpenAI or Gemini. Keys are encrypted with DPAPI (`secrets.ts`). |
| Anti-slop | `src/shared/antislop/` | Finds generic AI phrasing in English and Indonesian, based on the `anti-slop-writing` and `anti-slop-writing-id` skills (v4.1). It builds the drafting rules and a rewrite brief, and applies mechanical fixes. |
| Queue | `src/main/queue/rank.ts` | Ranks posts locally. Posts you haven't opened never leave the PC. |
| UI | `src/renderer/` | React screens ported from the prototype. The styles in `styles/app.css` are the prototype's `proto.css`; each screen's own CSS is scoped to that screen. |
| Diagnostics | `src/main/log.ts` | Off by default (Settings > Privacy). When on, errors and warnings go to `logs\kotodama.log` in the profile folder. Never post text, drafts or keys. |

## Rules the code keeps

- **Kotodama never posts.** Insert opens X's Web Intent composer with the text, or types it into the reply box on the post page, and stops there. Nothing clicks Reply or Post.
- **Kotodama reads only what X loads for pages open in the app**: Deck columns, the post you opened, and the sign-in page. It never scrolls, paginates or calls X endpoints itself.
- **Everything from X is untrusted text.** It is sanitized and kept inside delimited data blocks in prompts, and rendered as text.
- **What leaves the PC:** the text and images of posts you open go to your AI provider, and nothing else.

## Data on this PC

Everything lives in `%APPDATA%\Kotodama` (demo runs: `%APPDATA%\Kotodama Demo`): settings, voices, Sent history, the posts columns loaded, the signed-in account's handle and avatar, and API keys encrypted with Windows DPAPI. The X session itself is the `persist:x` Chromium partition in the same folder. Signing out of X clears that partition.

## Status

- Built and checked in demo mode: every screen matches the prototype, and the Desk flow (open, read, draft, anti-slop, Insert into X's reply box) runs end to end. The real x.com sign-in page loads in the app.
- **Not yet tried with a real X account and a real API key.** That needs you: sign in to X inside the app, add a key in onboarding, then open a post from a column.
- Not done yet, and marked "later" in the UI: auto-update, the Bahasa Indonesia UI, Dark and Match Windows themes.
- The installer is not code-signed, so Windows SmartScreen warns on first run.
