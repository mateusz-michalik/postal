<p align="center">
  <img src="docs/postal-banner.png" alt="Postal — Stop going postal over your inbox." width="100%" />
</p>

<h1 align="center">
  <img src="src/renderer/src/assets/postal-icon.png" alt="Postal icon" width="32" align="absmiddle" />
  &nbsp;Postal
</h1>

<p align="center">
  <strong>Stop going postal over your 30,000-email inbox.</strong><br />
  A local-first, voice-powered Gmail sorting desk with smart email stacking, visual custom filters, offline Whisper recognition, and tactile drag-and-drop.
</p>

<p align="center">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-D95D39?style=flat-square" />
  <img alt="100% Local Whisper" src="https://img.shields.io/badge/voice-100%25%20offline%20Whisper-2E7D6B?style=flat-square" />
  <img alt="Electron + React + TypeScript" src="https://img.shields.io/badge/stack-Electron%20%2B%20React%20%2B%20TypeScript-3B6EA5?style=flat-square" />
</p>

---

### Why Postal?

If your Gmail inbox has quietly turned into a 30,000-message landfill of shipping updates, utility bills, newsletters, and actual important emails — cleaning it up 50 checkboxes at a time in Gmail's web UI is enough to make anyone go postal.

**Postal** turns inbox triage into a fast, tactile sorting desk:
- Similar emails are automatically gathered into **stacks** (e.g. all 28 Amazon *"order on the way"* emails for different items).
- Your Gmail labels (folders) line the **edges** of the screen.
- You glance at the stack in the middle, say **"shopping"**, **"kids"**, **"finances"**, or **"delete"** — or press `1`–`9` or drag and toss it into a folder — and watch the whole stack launch off your desk while syncing cleanly back to Gmail in the background.

<p align="center">
  <img src="docs/postal-demo.gif" alt="Postal 30-second feature showreel" width="100%" />
</p>

---

## Features

- **100% Offline Voice Commands (Local Whisper)** — Turn on always-listening mode and speak folder names or actions (`delete`, `archive`, `skip`, `undo`, `next`, `pull out`, `new folder <name>`). Uses local Voice Activity Detection + `onnx-community/whisper-tiny.en` right on your machine. Zero audio ever leaves your computer.
- **4-Mode Smart Email Stacking (`Strict` / `From` / `Brand` / `Smart`)** — Choose your balance of precision vs. speed right from the top bar:
  - **Strict** *(default)*: Thread-first grouping, then exact sender + normalized subject template (lowest outlier risk).
  - **From**: Groups all emails from the exact same `From` email address together regardless of subject line, keeping conversation threads unified.
  - **Brand**: Rolls up vendor subdomains/aliases by root domain while automatically keeping Promotions separate from Orders/Updates (and never colliding personal `gmail.com` senders).
  - **Smart**: Cross-vendor intent buckets (*Shipping & Delivery*, *Security Codes & Logins*, *Bills & Statements*, *Order Receipts*, *Promotions*, *Social*) with **Outlier Shields** that hold back threads, attachments on bulk buckets, labeled mail, and dispute/refund/warranty notices — plus 1-click per-sender pull-out inside **Inspect**.
- **Visual Filter Bar & Custom Stack Builder (`F`)** — Slice your inbox locally in milliseconds without memorizing Gmail search syntax. Combine include & exclude keywords (`comma = OR`, `space = AND`), `From` is / not, `Label` has / without / unlabelled, attachments (with / without), age presets or *Before year*, and unread-only — then sweep matches as **1 Stack** or **Keep stacks**.
- **Thumb Through & Pull Out Outliers** — Flip through any stack (`←` / `→` or **Inspect**) to catch that one warranty invoice hiding inside 27 shipping notices, hit **Pull out** (`E`) to set it aside for individual review, and file the rest in one breath.
- **Attachment Badges & Details** — See attachment counts, filenames, and file sizes directly on email cards, stack ribbons, and Inspect rows so you never accidentally trash an invoice or PDF.
- **Customizable `1`–`9` Folder Hotkeys & Drag-and-Drop Rails** — Click any folder's hotkey badge to pin your favorite folders `1`–`9` in order on the left rail, press `/` to jump-pick, or drag stacks directly onto edge folder pockets.
- **Preserves Existing Labels** — Moving an email into `Finances` adds the `Finances` label and removes `INBOX`, keeping existing sub-tags (like `tax-2025`) right where they are. Saying **archive** clears `INBOX` without touching existing labels.
- **Fast Local SQLite Cache & Incremental Gmail Sync** — Initial sync uses 25-per-request HTTP batching and caches Inbox metadata locally in SQLite; subsequent restarts use Gmail's `historyId` incremental sync (~1 second) and include one-click **Sign in again** without losing your local cache.
- **Safe Trash & Multi-Step Undo** — `"delete"` always moves mail to Gmail **Trash** (never permanent wipe), and `⌘Z` or saying `"undo"` reverses moves and trash actions both locally and in Gmail.
- **Instant Demo Inbox** — Opens straight into a realistic ~140-email Demo Inbox (complete with an outlier hidden inside a 28-email Amazon stack) so anyone can try voice, stacking, filters, and drag-and-drop in 10 seconds before connecting Gmail.

---

## Quick Start

Requires **Node.js 22.12+**.

```bash
git clone https://github.com/mateusz-michalik/postal.git
cd postal
npm install
npm run setup:electron   # one-time: downloads the Electron binary
npm run dev
```

> Since Electron 42, `npm install` no longer downloads the Electron binary itself, so run `npm run setup:electron` once after a fresh clone (and again after an Electron version bump). Without it, `npm run dev` fails with an "Electron uninstall" / "failed to install correctly" error.

Postal launches right into **Demo Inbox** mode. Click **Start Voice** (or press `Space`) to download the ~40 MB local Whisper model once and try saying `"shopping"`, `"kids"`, `"delete"`, or `"undo"`.

### Tests & Building Desktop Installers

```bash
npm test            # Unit & SQLite persistence tests
npm run typecheck   # Strict TypeScript check
npm run build       # Production Electron bundle

# Build distributable desktop installers
npm run dist:mac    # macOS .dmg & .zip
npm run dist:win    # Windows .exe
npm run dist:linux  # Linux .AppImage
```

> **macOS note for unsigned open-source builds:** If you share an unsigned `.dmg`, macOS Gatekeeper will show a one-time warning on first launch. Users can right-click `Postal.app` → **Open** (or run `xattr -cr /Applications/Postal.app`).

---

## Connecting Your Gmail (3-Minute Setup)

Because Postal is 100% local and open-source with **no central server**, you connect directly to Gmail using your own free Google Cloud OAuth Desktop credentials (no billing or credit card required):

1. Go to [Google Cloud Console](https://console.cloud.google.com/), create a new project (e.g. `Postal Mail`), and **make sure that project is selected** in the top-left project dropdown.
2. In the left menu, go to **APIs & Services → Library**, search for **Gmail API**, and click **Enable**.
3. Go to **APIs & Services → OAuth consent screen** (this opens the newer **Google Auth Platform → Overview** UI):
   - Click **Get started**.
   - **App Information**: App name `Postal`, User support email = your Gmail → **Next**.
   - **Audience**: Select **External** (or *Internal* if on Google Workspace) → **Next**.
   - **Contact Information**: Enter your email → **Next** → agree to the policy → **Create**.
4. In the **Google Auth Platform** left sidebar, click **Audience**:
   - Under **Test users**, click **+ Add users**, add your Gmail address, and click **Save**.
   - *(Optional tip)* Apps left in **Testing** status expire OAuth refresh tokens every **7 days** (Postal shows a one-click **Sign in again** button that refreshes your token without wiping your local cache). To avoid weekly re-sign-in, click **Publish App** (**Testing → In production**) — no Google verification is needed for personal use.
5. In the left sidebar, click **Data Access**:
   - Click **Add or remove scopes**, search for and check both:
     - `https://www.googleapis.com/auth/gmail.modify` *(if it doesn't show up, make sure Gmail API was enabled in Step 2 or paste it under **Manually add scopes**)*
     - `https://www.googleapis.com/auth/userinfo.email`
   - Click **Update**, then scroll down and click **Save** on the Data Access page.
6. In the left sidebar, click **Clients → + Create client**:
   - Application type: **Desktop app** (e.g. `Postal Desktop`).
   - Click **Create**, then click **Download JSON** (`client_secret_....json`).
7. In Postal, click **Connect Gmail** → **Import credentials.json** (select the downloaded JSON file) → **Sign in with Google**.
   - When Google shows *"Google hasn't verified this app"* (completely normal — you own this private OAuth app), click **Advanced → Go to Postal (unsafe)**, tick the Gmail permission checkbox, and click **Continue**.

<details>
<summary><strong>Quick troubleshooting</strong></summary>

- **`Error 403: access_denied` during sign-in:** Your Gmail address hasn't been added under **Google Auth Platform → Audience → Test users** (required while Publishing status is *Testing*).
- **`Gmail API 403: Gmail API has not been used in project...`:** Make sure **Gmail API** is enabled under **APIs & Services → Library** for the exact same Google Cloud project you created the OAuth client in.
- **`Token has been expired or revoked` after 7 days:** Click **Sign in again** in Postal's top bar (keeps your local email cache intact), or switch **Audience → Publishing status** from *Testing* to *In production*.

</details>

Postal encrypts your credentials and refresh token using your OS Keychain (`Electron safeStorage`), caches Inbox metadata locally in SQLite so sorting 30,000+ emails is instant, and syncs all moves/trash actions back to Gmail in batches.

---

## Voice Commands & Shortcuts

| Action | Voice | Keyboard |
| --- | --- | --- |
| Move stack to folder | `"shopping"`, `"move to kids"`, etc. | `1`–`9` (customizable) or `/` / `K` |
| Move stack to Trash | `"delete"`, `"trash"` (say it twice for stacks of more than 10 emails) | `D` or `Backspace` |
| Archive (keep existing labels) | `"archive"`, `"keep"` | `A` |
| Skip stack for later | `"skip"`, `"later"` | `S` |
| Undo last action | `"undo"` | `⌘Z` / `Ctrl+Z` / `Z` |
| Thumb through current stack | `"next"` / `"previous"` | `←` / `→` |
| Pull outlier out of stack | `"pull out"`, `"eject"` | `E` |
| Group/split all from sender | — | `G` |
| Open Filter Bar / Custom Stack | — | `F` |
| Toggle offline Whisper mic | — | `Space` or `M` |
| Create new folder (& move stack) | `"new folder <name>"`, `"create folder <name>"` | `N` |

---

## Privacy & Security

- **Local-only mail cache:** Email metadata lives locally in your OS application data directory (`postal-cache.sqlite`).
- **100% offline voice:** Local Whisper runs via ONNX Runtime after downloading the model once. Zero audio leaves your computer.
- **Minimal Gmail scope:** Requests `gmail.modify` only (labels & Trash — never permanent deletion).
- **Encrypted tokens:** OAuth secrets and refresh tokens are encrypted via OS Keychain / DPAPI (`safeStorage`).

See [SECURITY.md](./SECURITY.md) for reporting vulnerabilities and [CONTRIBUTING.md](./CONTRIBUTING.md) if you'd like to contribute.

---

## License

[MIT](./LICENSE)
