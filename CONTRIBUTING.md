# Contributing to Postal

Thank you for your interest in contributing to **Postal**!

## Local Development

Requires **Node.js 20+**.

```bash
git clone https://github.com/mateusz-michalik/postal.git
cd postal
npm install
npm run dev
```

Postal starts in **Demo Inbox** mode so you can develop and test stacking, filters, hotkeys, drag-and-drop, and offline Whisper voice commands without connecting a live Gmail account.

## Before Opening a Pull Request

Please make sure all checks pass locally:

```bash
npm test
npm run typecheck
npm run build
```

## Guidelines

- **Local-first & privacy-first:** Never add telemetry, cloud relays, or server-side mail/audio processing.
- **Safety with user mail:** Always preserve existing non-`INBOX` Gmail labels on moves, and never permanently delete emails (always use Gmail Trash).
- **Keep PRs focused:** Add or update unit tests in `tests/` when changing clustering, filtering, sync/batching, voice matching, or SQLite persistence.
- **Never commit secrets:** Keep `credentials.json`, `client_secret*.json`, and `*.sqlite` files out of git.
