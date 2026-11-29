# Vendored third-party code

## hanzi-writer.min.js

- **Package**: `hanzi-writer` v3.7.3 (MIT License, (c) David Chanin — https://chanind.github.io/hanzi-writer)
- **File**: `dist/hanzi-writer.min.js` from the official npm tarball
  `https://registry.npmjs.org/hanzi-writer/-/hanzi-writer-3.7.3.tgz`
- **Integrity**: tarball sha512 matches the `dist.integrity` published in the npm registry
  (`sha512-fdOFrb1cXWL/pV/oplJkcdziCvjJzhhf+qoIBm5IpVGxPBZEu4eLB6ZG5RJDbKXyNbNlyx8oIpa3XrcUBcSXpg==`);
  the extracted file's sha256 matches the hash published by jsDelivr
  (`F7EaHgJbeAy1GNSbMPqsx3Dfp/vDh6o4duPlwb0x5kI=`). License text: `hanzi-writer.LICENSE.md`.
- **Usage**: classic `<script src="vendor/hanzi-writer.min.js">` exposes the global
  `HanziWriter` (used by `write-extras.js` for the stroke-order guide).

## Stroke data (not vendored)

Per-character stroke data is **not** bundled (the full set is tens of MB). At runtime the
app fetches one JSON per character from
`https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/<char>.json` (package
`hanzi-writer-data` v2.0.1, derived from the KanjiVG project, CC BY-SA 3.0 —
https://kanjivg.tagaini.net/) and caches it in `localStorage`
(`zht-vocab-stroke-data-v1`). Offline/uncached characters fall back to the plain
trace watermark.
