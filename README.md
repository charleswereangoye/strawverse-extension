<p align="center">
  <img src="assets/banner.svg" alt="Senkaimon Banner" width="100%">
</p>

<h1 align="center">Senkaimon</h1>

<p align="center">
  Anime streaming and download extension built for <a href="https://github.com/TheYogMehta/StrawVerse"><b>StrawVerse</b></a> on Windows, Linux, macOS, and Android.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-1.1.0-e11d48?style=flat-square" alt="Version 1.1.0">
  <img src="https://img.shields.io/badge/StrawVerse-11.1.0%2B-8b5cf6?style=flat-square" alt="StrawVerse 11.1.0+">
  <img src="https://img.shields.io/badge/license-MIT-f59e0b?style=flat-square" alt="MIT License">
</p>

---

**Senkaimon** adds anime search, episode listing, Sub/Dub server selection, soft English captions, and multi-quality HLS stream resolution directly inside the StrawVerse app.

## Included Extensions

| Name | Type | Version | Description |
| :--- | :--- | :--- | :--- |
| **senkaimon** | Anime | `1.1.0` | Anime search, episode listing, Sub/Dub server resolution, soft English captions, and multi-quality (`480p`/`720p`/`1080p`) HLS streams with cross-site failover. |

## Installation in StrawVerse

1. Open **StrawVerse** and go to **Marketplace -> Repositories**.
2. Add this repository URL:
   ```text
   https://github.com/charleswereangoye/strawverse-extension
   ```
3. Open the **Anime** tab in Marketplace, find **senkaimon**, and click **Install**.

## Features

- Searches and fetches full show metadata, episode lists, and Sub/Dub servers across primary and mirror sources.
- Resolves multi-quality HLS (`.m3u8`) streams (`480p`, `720p`, `1080p`) and soft `.vtt` English subtitles for both Sub and Dub playback.
- Exports CDN domain aliases and `Referer` rules so StrawVerse downloads stay fast without hitting per-mirror rate limits.
- Built into a single self-contained CommonJS file (`extensions/Anime/senkaimon.js`) that passes StrawVerse's extension security checks.

## Project Structure

```text
strawverse-extension/
├── assets/banner.svg               # Centered header banner for GitHub README
├── extensions/Anime/senkaimon.js   # Built single-file extension loaded by StrawVerse
├── ico/
│   ├── senkaimon.ico               # Provider icon used by StrawVerse
│   ├── senkaimon.png               # Source icon artwork
│   └── senkaimon.svg               # Vector source for the Senkaimon gate icon
├── marketplace.json                # StrawVerse marketplace manifest
├── scripts/build.js                # Bundles src/ into extensions/Anime/senkaimon.js
├── src/
│   ├── config.js                   # Base URLs, headers, and domain rules
│   ├── parser.js                   # HTML parsers for search, info, episodes, and servers
│   ├── resolver.js                 # Stream and subtitle resolution
│   └── index.js                    # Extension entry point
└── tests/senkaimon.test.js         # Unit tests and StrawVerse sandbox checks
```

## Development

```bash
npm run build   # Rebuild extensions/Anime/senkaimon.js from src/
npm test        # Run unit tests
```
