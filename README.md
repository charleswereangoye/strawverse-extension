# Senkaimon

**Senkaimon** is an anime streaming and download extension built for [StrawVerse](https://github.com/TheYogMehta/StrawVerse) (Windows, Linux, macOS, and Android). It adds anime search, episode listing, Sub/Dub server selection, and HLS stream resolution directly inside the StrawVerse app.

## Included Extensions

| Name | Type | Version | Description |
| :--- | :--- | :--- | :--- |
| **senkaimon** | Anime | `1.0.0` | Anime search, episode listing, Sub/Dub server resolution, and multi-quality HLS stream extraction with fallback support. |

## Installation in StrawVerse

1. Open **StrawVerse** and go to **Marketplace -> Repositories**.
2. Add this repository URL:
   ```text
   https://github.com/charleswereangoye/strawverse-extension
   ```
3. Open the **Anime** tab in Marketplace, find **senkaimon**, and click **Install**.

## Features

- Searches and fetches full show metadata, episode lists, and Sub/Dub servers.
- Resolves HLS (`.m3u8`) streams and subtitles while registering required `Referer` headers automatically.
- Falls back across multiple video servers and includes a secondary search fallback if the primary site is unreachable.
- Built into a single self-contained CommonJS file (`extensions/Anime/senkaimon.js`) that passes StrawVerse's extension security checks.

## Project Structure

```text
strawverse-extension/
├── extensions/Anime/senkaimon.js   # Built single-file extension loaded by StrawVerse
├── ico/
│   ├── senkaimon.ico               # Provider icon used by StrawVerse
│   └── senkaimon.png               # Source icon artwork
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
