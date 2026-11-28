# Postal

A **local-first, voice-powered desktop app** for clearing massive Gmail inboxes (like 27,000+ unsorted emails) without losing your mind.

Look at an email stack in the center of your desk, say **"shopping"**, **"finances"**, **"kids"**, or **"delete"** — and watch the entire stack fly off into the right folder while syncing back to Gmail in the background.

---

## Features

- **100% Offline Local Voice (Whisper)** — Toggle always-listening mode on and speak folder names or actions (`delete`, `archive`, `skip`, `undo`, `next`, `pull out`). Audio is processed entirely on your computer via local Whisper (`onnx-community/whisper-tiny.en`) with built-in Voice Activity Detection — no audio ever leaves your machine.
- **Smart Email Stacking** — Automatically clusters similar emails into tactile card stacks (e.g. 28 Amazon *"order on the way"* emails for different items, monthly bank statements, electricity bills, Uber receipts).
- **Thumb & Pull Out Outliers** — Flip through any stack (`←` / `→` or **Inspect**) to spot an email that doesn't belong (like a warranty invoice hidden inside shipping notices), then hit **Pull out** (`E`) to pop it aside for individual review while moving the rest of the stack in one go.
- **Combine by Sender** — Click **Group all from sender** (`G`) to sweep newsletters or promo blasts from one sender even when every subject line is different.
- **Drag-and-Drop Edge Folders + Keyboard Shortcuts** — Folders sit along the left and right edges of the screen. Drag a stack onto any folder, click it, speak its name, press `1–9`, or press `/` to jump-pick.
- **Preserves Existing Labels** — Moving an email to `Kids` adds the `Kids` label and removes `INBOX`, leaving existing sub-tags (like `isaiah` or `zoe`) untouched. Saying **archive** removes `INBOX` while keeping existing labels.
- **Safe Delete & Multi-Step Undo** — Deleting always moves mail to Gmail **Trash** (never permanent delete), and `⌘Z` / `"undo"` reverses moves and trash actions both locally and in Gmail.
- **Built-in Demo Inbox** — Launches straight into a realistic ~140-email Demo Inbox so you can test voice, stacking, outlier extraction, and drag-and-drop immediately before connecting Gmail.

---

## Quick Start (Development)

Requires **Node.js 20+**.

```bash
git clone <your-repo-url> postal
cd postal
npm install
npm run dev
```

Postal opens right into **Demo Inbox** mode. Click **Start Voice** (or press `Space`) to download the ~40 MB local Whisper model once and try saying `"shopping"`, `"kids"`, `"delete"`, or `"undo"`.

### Run Tests & Build Desktop Packages

```bash
npm test            # Unit & SQLite persistence tests
npm run typecheck   # Strict TypeScript check
npm run build       # Production Electron bundle

# Build distributable desktop installers
npm run dist:mac    # macOS .dmg & .zip
npm run dist:win    # Windows .exe
npm run dist:linux  # Linux .AppImage
```

> **macOS note for unsigned open-source builds:** If you share an unsigned `.dmg`, macOS Gatekeeper will warn on first launch. Users can right-click `Postal.app` → **Open** (or run `xattr -cr /Applications/Postal.app`).

---

## Connecting Your Gmail (3-Minute Setup)

Because Postal is 100% local and open-source with **no central server**, you connect directly to Google using your own free Google Cloud OAuth Desktop credentials:

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a new project (e.g. `Postal Mail`).
2. Navigate to **APIs & Services → Library**, search for **Gmail API**, and click **Enable**.
3. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External** (or Internal for Workspace), enter an app name (`Postal`), and your email.
   - Under **Scopes**, add `https://www.googleapis.com/auth/gmail.modify`.
   - Under **Test users**, add your own Gmail address (leaving the app in *Testing* mode avoids Google's paid verification process and works indefinitely for your account).
4. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Desktop app**.
   - Click **Create** and **Download JSON** (`credentials.json`).
5. In Postal, click **Connect Gmail** → **Import credentials.json** → **Sign in with Google**.

Postal encrypts your credentials and refresh token using your OS Keychain (`Electron safeStorage`), caches Inbox metadata locally in SQLite so sorting 27k+ emails is instant, and syncs all moves/trash actions back to Gmail in batches.

---

## Voice Commands & Shortcuts

| Action | Voice | Keyboard |
| --- | --- | --- |
| Move stack to folder | `"shopping"`, `"move to kids"`, etc. | `1`–`9` or `/` / `K` |
| Move stack to Trash | `"delete"`, `"trash"`, `"bin"`, `"spam"` | `D` or `Backspace` |
| Archive (keep existing labels) | `"archive"`, `"keep"` | `A` |
| Skip stack for later | `"skip"`, `"later"` | `S` |
| Undo last action | `"undo"` | `⌘Z` / `Ctrl+Z` / `Z` |
| Thumb through current stack | `"next"` / `"previous"` | `←` / `→` |
| Pull outlier out of stack | `"pull out"`, `"eject"` | `E` |
| Group/split all from sender | — | `G` |
| Toggle offline Whisper mic | — | `Space` or `M` |
| Create new folder | *(manual only)* | `N` |

---

## Privacy & Security

- **Local-only mail cache:** All email metadata is cached locally in your OS application data directory (`postal-cache.sqlite`).
- **Offline voice:** Whisper runs locally via ONNX Runtime after downloading the model once. Zero audio leaves your machine.
- **Minimal Gmail scope:** Only requests `gmail.modify` (labels & Trash — never permanent deletion).
- **Encrypted tokens:** OAuth secrets and refresh tokens are encrypted via OS Keychain / DPAPI (`safeStorage`).

---

## License

[MIT](./LICENSE)
