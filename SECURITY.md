# Security Policy

## Architecture & Data Boundaries

Postal is designed as a **100% local-first desktop app** with no backend servers:

- **Gmail OAuth:** Users bring their own Google Cloud Desktop OAuth client (`gmail.modify` + `userinfo.email`). Credentials and refresh tokens are encrypted using the OS keychain via Electron's `safeStorage`.
- **Mail Cache:** Inbox metadata is stored locally in SQLite inside the OS application data directory (`postal-cache.sqlite`).
- **Offline Voice:** Speech recognition runs locally via `@huggingface/transformers` (`onnx-community/whisper-tiny.en`). Audio is never sent over the network.
- **No Permanent Deletion:** Postal only moves emails to Gmail Trash or updates labels.

## Reporting a Vulnerability

If you discover a security issue in Postal (such as OAuth token handling, Electron preload/IPC isolation, or XSS in rendered email content), please **do not open a public issue**.

Instead, use GitHub's **Private Vulnerability Reporting** ("Report a vulnerability" under the **Security** tab of this repository) or contact the maintainer directly with reproduction steps and impact details.
