# Contributing to Postal

Thank you for your interest in contributing to **Postal**!

## Local Development

Requires **Node.js 22.12+**.

```bash
git clone https://github.com/mateusz-michalik/postal.git
cd postal
npm install
npm run setup:electron   # one-time: downloads the Electron binary
npm run dev
```

Electron 42+ no longer downloads its binary during `npm install`, so `npm run setup:electron` is needed once after cloning and again after any Electron version bump (CI runs it after `npm ci`). If `npm run dev` or `npm test` reports that Electron "failed to install correctly", run it again.

On npm 11+, dependency install scripts are blocked unless approved. The packages that need them (`esbuild`, `onnxruntime-node`, `sharp`) are pre-approved in `package.json` under `allowScripts`; if you add a dependency with an install script, approve it with `npm install-scripts approve <pkg>`.

Postal starts in **Demo Inbox** mode so you can develop and test stacking, filters, hotkeys, drag-and-drop, and offline Whisper voice commands without connecting a live Gmail account.

## Before Opening a Pull Request

Please make sure all checks pass locally:

```bash
npm test
npm run typecheck
npm run build
```

To check the production renderer (it gets a strict Content-Security-Policy that `npm run dev` doesn't apply), run `npm run build && npm run preview` and watch the DevTools console for CSP warnings.

## Guidelines

- **Local-first & privacy-first:** Never add telemetry, cloud relays, or server-side mail/audio processing.
- **Safety with user mail:** Always preserve existing non-`INBOX` Gmail labels on moves, and never permanently delete emails (always use Gmail Trash).
- **Keep PRs focused:** Add or update unit tests in `tests/` when changing clustering, filtering, sync/batching, voice matching, or SQLite persistence.
- **Never commit secrets:** Keep `credentials.json`, `client_secret*.json`, and `*.sqlite` files out of git.
