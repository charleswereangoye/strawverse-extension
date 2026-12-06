const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const {
  extractNumericId,
  slugToSearchQuery,
  pickBestSearchMatch,
  parseSearchResults,
  parseAnimeInfo,
  parseEpisodeList,
  isSupportedAniwavesServerName,
  parseServerList,
} = require("../src/parser");
const {
  normalizeEmbedId,
  filterSubtitles,
  extractStreamFromHtml,
} = require("../src/resolver");

test("extractNumericId and slugToSearchQuery parse slugs cleanly", () => {
  assert.strictEqual(extractNumericId("80637"), "80637");
  assert.strictEqual(
    extractNumericId("boku-no-hero-academia-3rd-season-80637"),
    "80637",
  );
  assert.strictEqual(extractNumericId("no-number-here"), null);
  assert.strictEqual(
    slugToSearchQuery("boku-no-hero-academia-3rd-season-80637"),
    "boku no hero academia 3rd season",
  );
  assert.strictEqual(
    slugToSearchQuery("anikoto:my-hero-academia-3-a1b2c"),
    "my hero academia 3",
  );
});

test("pickBestSearchMatch selects exact season match over base season or specials", () => {
  const candidates = [
    { id: "my-hero-academia-1", title: "My Hero Academia" },
    { id: "my-hero-academia-3-specials", title: "My Hero Academia Season 3 Specials" },
    { id: "my-hero-academia-3", title: "My Hero Academia 3", jpTitle: "Boku no Hero Academia 3rd Season" },
  ];

  const match = pickBestSearchMatch(candidates, [
    "My Hero Academia Season 3",
    "Boku no Hero Academia 3rd Season",
  ]);
  assert.strictEqual(match.id, "my-hero-academia-3");
});

test("parseSearchResults extracts anime items and deduplicates slugs", () => {
  const html = `
    <div class="item">
      <div class="ani poster"><a href="/watch/bleach-100"><img src="//cdn.example.com/bleach.jpg" alt="Bleach"></a>
        <div class="meta"><span class="ep-status sub">366</span><span class="ep-status dub">366</span><span class="right">TV</span></div>
      </div>
      <div class="info"><a class="name d-title" href="/watch/bleach-100" data-jp="Bleach">Bleach</a></div>
    </div>
    <div class="item">
      <div class="ani poster"><a href="/watch/bleach-100"><img src="//cdn.example.com/bleach.jpg"></a></div>
      <div class="info"><a class="name d-title" href="/watch/bleach-100">Bleach</a></div>
    </div>
    <ul class="pagination"><li class="active"><a href="#">1</a></li><li><a href="?page=2">2</a></li></ul>
  `;

  const parsed = parseSearchResults(html, 1);
  assert.strictEqual(parsed.results.length, 1);
  assert.strictEqual(parsed.results[0].id, "bleach-100");
  assert.strictEqual(parsed.results[0].title, "Bleach");
  assert.strictEqual(parsed.results[0].image, "https://cdn.example.com/bleach.jpg");
  assert.strictEqual(parsed.results[0].sub, 366);
  assert.strictEqual(parsed.results[0].dub, 366);
  assert.strictEqual(parsed.hasNextPage, true);
});

test("parseAnimeInfo extracts title, image, description, and genres", () => {
  const html = `
    <div id="watch-main" data-id="80637">
      <img itemprop="image" src="https://static.example.com/poster.jpg" />
      <h1 itemprop="name" class="title d-title">My Hero Academia Season 3</h1>
      <div itemprop="description">Heroes train harder than ever.</div>
      <div class="bmeta"><div class="meta">Type: TV Status: Completed <a href="/genre/action">Action</a></div></div>
    </div>
  `;
  const info = parseAnimeInfo(html, "boku-no-hero-academia-3rd-season-80637");
  assert.strictEqual(info.dataId, "80637");
  assert.strictEqual(info.title, "My Hero Academia Season 3");
  assert.strictEqual(info.type, "TV");
  assert.strictEqual(info.status, "Completed");
  assert.deepStrictEqual(info.genres, ["Action"]);
});

test("parseEpisodeList and parseServerList extract episodes and filter unsupported servers", () => {
  const epHtml = `
    <ul>
      <li><a data-num="2" data-ids="80637&eps=2" title="Ep 2">2</a></li>
      <li><a data-num="1" data-ids="80637&eps=1" title="Ep 1" class="filler">1</a></li>
    </ul>
  `;
  const eps = parseEpisodeList(epHtml, "boku-no-hero-academia-3rd-season-80637");
  assert.strictEqual(eps.length, 2);
  assert.strictEqual(eps[0].number, 1);
  assert.strictEqual(eps[0].isFiller, true);
  assert.strictEqual(eps[0].id, "boku-no-hero-academia-3rd-season-80637|80637&eps=1");
  assert.deepStrictEqual(eps[0].langs, ["sub", "dub"]);

  const srvHtml = `
    <div class="type" data-type="sub"><ul><li data-link-id="abc">Vidplay</li></ul></div>
    <div class="type" data-type="dub"><ul><li data-link-id="def">BYFMS</li><li data-link-id="ghi">Vidplay</li></ul></div>
  `;
  assert.strictEqual(isSupportedAniwavesServerName("BYFMS"), false);
  assert.strictEqual(isSupportedAniwavesServerName("DGHG"), false);
  assert.strictEqual(isSupportedAniwavesServerName("Vidplay"), true);
  assert.strictEqual(parseServerList(srvHtml).length, 3);
  assert.deepStrictEqual(parseServerList(srvHtml, "dub", true), [
    { name: "Vidplay", linkId: "ghi", type: "dub", lang: "dub" },
  ]);
});

test("resolver helpers extract embed IDs, filter thumbnails, and find m3u8 URLs", () => {
  assert.strictEqual(normalizeEmbedId("/embed-1/abc123/"), "abc123");
  assert.deepStrictEqual(
    filterSubtitles(
      [
        { file: "https://cdn/sprite.vtt", label: "Thumbnails", kind: "thumbnails" },
        { file: "/subs/en.vtt", label: "English", kind: "captions" },
      ],
      "https://megaplay.buzz/stream/s-2/12345/sub",
    ),
    [{ url: "https://megaplay.buzz/subs/en.vtt", lang: "English", kind: "captions" }],
  );
  assert.strictEqual(
    extractStreamFromHtml('const src = "https://cdn.example.com/master.m3u8?v=1";'),
    "https://cdn.example.com/master.m3u8?v=1",
  );
});

test("built single-file extension exists, loads cleanly, and avoids forbidden modules", () => {
  const builtPath = path.resolve(__dirname, "..", "extensions", "Anime", "senkaimon.js");
  assert.ok(fs.existsSync(builtPath), "extensions/Anime/senkaimon.js must exist");
  const code = fs.readFileSync(builtPath, "utf8");

  for (const forbidden of [
    "child_process",
    "cluster",
    "worker_threads",
    "fs",
    "electron",
    "vm",
    "sqlite3",
    "better-sqlite3",
  ]) {
    const re = new RegExp(`require\\(['"]${forbidden}['"]\\)`);
    assert.ok(!re.test(code), `Built extension must not require ${forbidden}`);
  }

  delete require.cache[require.resolve(builtPath)];
  const ext = require(builtPath);
  assert.strictEqual(ext.name, "senkaimon");
  assert.strictEqual(ext.version, "1.1.0");
  assert.ok(ext.domainAliases && typeof ext.domainAliases === "object");
  assert.strictEqual(typeof ext.SearchAnime, "function");
  assert.strictEqual(typeof ext.AnimeInfo, "function");
  assert.strictEqual(typeof ext.fetchEpisode, "function");
  assert.strictEqual(typeof ext.fetchEpisodeSources, "function");
  assert.strictEqual(typeof ext.processServer, "function");
  assert.strictEqual(typeof ext.fetchRecentEpisodes, "function");
});
