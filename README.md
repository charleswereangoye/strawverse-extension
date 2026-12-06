# Senkaimon Extension

A Bleach-themed anime provider extension (`senkaimon`) for [StrawVerse](https://github.com/TheYogMehta/StrawVerse).

## Install in StrawVerse

1. Open StrawVerse and go to **Marketplace -> Repositories**.
2. Add this repository URL:
   ```text
   https://github.com/charleswereangoye/senkaimon-extension
   ```
3. Find **senkaimon** under the **Anime** tab and click **Install**.

## Project Structure

```text
senkaimon-extension/
├── extensions/Anime/senkaimon.js   # Built single-file extension loaded by StrawVerse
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
