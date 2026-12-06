const cheerio = require("cheerio");
const { BASE_URL, FALLBACK_BASE_URL } = require("./config");

function extractNumericId(slugOrId) {
  if (!slugOrId) return null;
  const raw = String(slugOrId).trim();
  if (/^\d+$/.test(raw)) return raw;
  const match = raw.match(/-(\d+)$/);
  return match ? match[1] : null;
}

function normalizeImageUrl(src, baseUrl = BASE_URL) {
  if (!src) return null;
  if (src.startsWith("//")) return `https:${src}`;
  if (src.startsWith("/")) return `${baseUrl}${src}`;
  return src;
}

function parseSearchResults(html, page = 1) {
  if (!html || typeof html !== "string") {
    return { results: [], hasNextPage: false, currentPage: page };
  }

  const $ = cheerio.load(html);
  const results = [];
  const seen = new Set();

  $("div.item").each((_, el) => {
    const link = $(el).find("a.name.d-title, .info a.name").first();
    const href =
      link.attr("href") || $(el).find("a[href*='/watch/']").first().attr("href");
    if (!href || !href.includes("/watch/")) return;

    const id = href.replace(/^.*\/watch\//, "").replace(/^\/+/, "");
    if (!id || seen.has(id)) return;
    seen.add(id);

    const title =
      link.text().trim() ||
      link.attr("data-jp") ||
      $(el).find("img").attr("alt") ||
      id;

    const img = normalizeImageUrl(
      $(el).find(".poster img").attr("src") || $(el).find("img").attr("src"),
    );

    const subCount =
      parseInt($(el).find(".ep-status.sub").text().trim(), 10) || 0;
    const dubCount =
      parseInt($(el).find(".ep-status.dub").text().trim(), 10) || 0;
    const totalCount =
      parseInt($(el).find(".ep-status.total").text().trim(), 10) || 0;
    const type = $(el).find(".meta .right").text().trim() || "TV";

    results.push({
      id,
      title,
      image: img,
      type,
      sub: subCount,
      dub: dubCount,
      episodes: totalCount || Math.max(subCount, dubCount) || null,
    });
  });

  const hasNextPage =
    $(".pagination a[rel='next']").length > 0 ||
    $(".pagination li.active").next("li").find("a").length > 0;

  return { results, hasNextPage, currentPage: Number(page) || 1 };
}

function parseYomiSearchResults(html, page = 1) {
  if (!html || typeof html !== "string") {
    return { results: [], hasNextPage: false, currentPage: page };
  }

  const $ = cheerio.load(html);
  const results = [];
  const seen = new Set();

  $("a[href*='/anime/']").each((_, el) => {
    const href = $(el).attr("href") || "";
    const id = href.replace(/^.*\/anime\//, "").split("?")[0];
    if (!id || seen.has(id)) return;
    seen.add(id);

    const title =
      $(el).find("h3, h2, .title").first().text().trim() ||
      $(el).text().trim() ||
      id;
    const img = normalizeImageUrl(
      $(el).find("img").attr("src"),
      FALLBACK_BASE_URL,
    );

    results.push({
      id: `yomi:${id}`,
      title,
      image: img,
      type: "TV",
    });
  });

  return { results, hasNextPage: false, currentPage: Number(page) || 1 };
}

function parseAnimeInfo(html, id) {
  const info = {
    id,
    title: id,
    image: null,
    description: "",
    type: "TV",
    status: "Unknown",
    genres: [],
    episodes: 0,
  };

  if (!html || typeof html !== "string") return info;
  const $ = cheerio.load(html);

  info.dataId =
    $("#watch-main").attr("data-id") ||
    $("[data-id]").first().attr("data-id") ||
    extractNumericId(id);

  info.title =
    $('h1[itemprop="name"]').text().trim() ||
    $("h1.title").first().text().trim() ||
    id;

  info.image = normalizeImageUrl(
    $('img[itemprop="image"]').attr("src") ||
      $(".poster img").first().attr("src"),
  );

  info.description =
    $('[itemprop="description"]').text().trim() ||
    $(".synopsis .content, .synopsis").first().text().trim() ||
    "";

  const metaText = $(".bmeta .meta").text();
  const typeMatch = metaText.match(/Type:\s*([^\s:]+)/i);
  if (typeMatch) info.type = typeMatch[1].trim();

  const statusMatch = metaText.match(/Status:\s*([^\s:]+)/i);
  if (statusMatch) info.status = statusMatch[1].trim();

  $(".bmeta a[href*='/genre/'], .genres a").each((_, el) => {
    const g = $(el).text().trim();
    if (g && !info.genres.includes(g)) info.genres.push(g);
  });

  return info;
}

function parseEpisodeList(ajaxResultHtml, animeId) {
  if (!ajaxResultHtml || typeof ajaxResultHtml !== "string") return [];
  const $ = cheerio.load(ajaxResultHtml);
  const episodes = [];
  const seen = new Set();

  $("a[data-num], li a[data-ids]").each((_, el) => {
    const numRaw = $(el).attr("data-num") || $(el).text().trim();
    const num = parseFloat(numRaw);
    const dataIds = $(el).attr("data-ids");
    if (!Number.isFinite(num) || !dataIds || seen.has(dataIds)) return;
    seen.add(dataIds);

    const epTitle =
      $(el).attr("title") || $(el).find(".d-title").text().trim() || "";

    episodes.push({
      id: `${animeId}|${dataIds}`,
      number: num,
      title: epTitle,
      isFiller: $(el).hasClass("filler"),
      langs: ["sub", "dub"],
    });
  });

  episodes.sort((a, b) => a.number - b.number);
  return episodes;
}

function parseServerList(ajaxResultHtml, requestedCategory = null) {
  if (!ajaxResultHtml || typeof ajaxResultHtml !== "string") return [];
  const $ = cheerio.load(ajaxResultHtml);
  const servers = [];

  $("[data-type] li[data-link-id]").each((_, el) => {
    const type = (
      $(el).closest("[data-type]").attr("data-type") || "sub"
    ).toLowerCase();
    if (requestedCategory && type !== String(requestedCategory).toLowerCase()) {
      return;
    }

    const linkId = $(el).attr("data-link-id");
    const name = $(el).text().trim() || "Server";
    if (!linkId) return;

    servers.push({
      name,
      linkId,
      type,
      lang: type,
    });
  });

  return servers;
}

module.exports = {
  extractNumericId,
  normalizeImageUrl,
  parseSearchResults,
  parseYomiSearchResults,
  parseAnimeInfo,
  parseEpisodeList,
  parseServerList,
};
