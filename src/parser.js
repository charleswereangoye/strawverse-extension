const cheerio = require("cheerio");
const { BASE_URL, FALLBACK_BASE_URL } = require("./config");

function extractNumericId(slugOrId) {
  if (!slugOrId) return null;
  const raw = String(slugOrId).trim();
  if (/^\d+$/.test(raw)) return raw;
  const match = raw.match(/-(\d+)$/);
  return match ? match[1] : null;
}

function slugToSearchQuery(slugOrId) {
  if (!slugOrId) return "";
  return String(slugOrId)
    .replace(/^(yomi|anikoto):/, "")
    .replace(/-\d+$/, "")
    .replace(/-[a-z0-9]{5}$/i, "")
    .replace(/-/g, " ")
    .trim();
}

function normalizeTitleForMatch(str) {
  if (!str) return "";
  return String(str)
    .toLowerCase()
    .replace(/\b(\d+)(?:st|nd|rd|th)\s+season\b/g, "$1")
    .replace(/\bseason\s+(\d+)\b/g, "$1")
    .replace(/\bpart\s+(\d+)\b/g, "part $1")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pickBestSearchMatch(results, candidateTitles = []) {
  if (!Array.isArray(results) || results.length === 0) return null;

  const normalizedTargets = candidateTitles
    .map(normalizeTitleForMatch)
    .filter(Boolean);
  if (normalizedTargets.length === 0) return results[0];

  const targetNumbers = new Set();
  const targetHasSpecial = normalizedTargets.some((t) =>
    /\b(ova|ona|special|specials|movie|recap)\b/.test(t),
  );
  for (const t of normalizedTargets) {
    const nums = t.match(/\b\d+\b/g) || [];
    nums.forEach((n) => targetNumbers.add(n));
  }

  let bestItem = null;
  let bestScore = -Infinity;

  for (const item of results) {
    const candidates = [item.title, item.jpTitle, slugToSearchQuery(item.id)]
      .map(normalizeTitleForMatch)
      .filter(Boolean);

    let itemScore = -Infinity;
    for (const cand of candidates) {
      for (const target of normalizedTargets) {
        if (cand === target) {
          itemScore = Math.max(itemScore, 1000);
          continue;
        }

        const candTokens = new Set(cand.split(" ").filter(Boolean));
        const targetTokens = new Set(target.split(" ").filter(Boolean));
        let overlap = 0;
        for (const tok of targetTokens) {
          if (candTokens.has(tok)) overlap += 1;
        }
        const union = new Set([...candTokens, ...targetTokens]).size || 1;
        let score = (overlap / union) * 100;

        const candNums = cand.match(/\b\d+\b/g) || [];
        if (targetNumbers.size > 0) {
          const allTargetNumsPresent = [...targetNumbers].every((n) =>
            candNums.includes(n),
          );
          score += allTargetNumsPresent ? 40 : -60;
        } else if (candNums.length > 0) {
          score -= 35;
        }

        const candHasSpecial = /\b(ova|ona|special|specials|movie|recap)\b/.test(
          cand,
        );
        if (candHasSpecial !== targetHasSpecial) {
          score -= 50;
        }

        itemScore = Math.max(itemScore, score);
      }
    }

    if (itemScore > bestScore) {
      bestScore = itemScore;
      bestItem = item;
    }
  }

  return bestItem || results[0];
}

function normalizeImageUrl(src, baseUrl = BASE_URL) {
  if (!src) return null;
  if (src.startsWith("//")) return `https:${src}`;
  if (src.startsWith("/")) return `${baseUrl}${src}`;
  return src;
}

function parseSearchResults(html, page = 1, baseUrl = BASE_URL) {
  if (!html || typeof html !== "string") {
    return { results: [], hasNextPage: false, currentPage: page };
  }

  const $ = cheerio.load(html);
  const results = [];
  const seen = new Set();

  $("div.item").each((_, el) => {
    const link = $(el).find("a.name.d-title, .info a.name, .name.d-title").first();
    const href =
      link.attr("href") || $(el).find("a[href*='/watch/']").first().attr("href");
    if (!href) return;

    const id = href
      .replace(/^.*\/watch\//, "")
      .replace(/^\/+/, "")
      .split("?")[0];
    if (!id || seen.has(id)) return;
    seen.add(id);

    const title =
      link.text().trim() ||
      link.attr("data-jp") ||
      $(el).find("img").attr("alt") ||
      id;

    const img = normalizeImageUrl(
      $(el).find(".poster img").attr("src") || $(el).find("img").attr("src"),
      baseUrl,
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
      jpTitle: link.attr("data-jp") || "",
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

function parseAnimeInfo(html, id, baseUrl = BASE_URL) {
  const info = {
    id,
    title: id,
    jpTitle: "",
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

  const titleEl = $('h1[itemprop="name"], h1.title').first();
  info.title = titleEl.text().trim() || id;
  info.jpTitle = titleEl.attr("data-jp") || "";

  info.image = normalizeImageUrl(
    $('img[itemprop="image"]').attr("src") ||
      $(".poster img").first().attr("src"),
    baseUrl,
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

  $("a[data-num], a[data-number], a[data-ids], li a[data-ids]").each((_, el) => {
    const numRaw =
      $(el).attr("data-num") || $(el).attr("data-number") || $(el).text().trim();
    const num = parseFloat(numRaw);
    const dataIds = $(el).attr("data-ids");
    if (!Number.isFinite(num) || !dataIds || seen.has(dataIds)) return;
    seen.add(dataIds);

    const epTitle =
      $(el).attr("title") || $(el).find(".d-title").text().trim() || "";

    const langs = [];
    if ($(el).attr("data-sub") === "1") langs.push("sub");
    if ($(el).attr("data-dub") === "1") langs.push("dub");
    if (langs.length === 0) langs.push("sub", "dub");

    episodes.push({
      id: `${animeId}|${dataIds}`,
      number: num,
      title: epTitle,
      isFiller: $(el).hasClass("filler"),
      langs,
    });
  });

  episodes.sort((a, b) => a.number - b.number);
  return episodes;
}

function isSupportedAniwavesServerName(name) {
  const n = String(name || "").toLowerCase();
  // Filter out non-HTTP SPA embeds (BYFMS / DGHG) that waste failover time
  if (n.includes("byfms") || n.includes("dghg")) return false;
  return true;
}

function parseServerList(ajaxResultHtml, requestedCategory = null, filterUnsupported = false) {
  if (!ajaxResultHtml || typeof ajaxResultHtml !== "string") return [];
  const $ = cheerio.load(ajaxResultHtml);
  const servers = [];
  const seen = new Set();

  $(
    ".psps-links .item, .psps-links li, .type-server li, [data-type] li, li[data-link-id], li[data-id], .server-item",
  ).each((_, el) => {
    const parentWithType = $(el).closest("[data-type]");
    let rawType =
      $(el).attr("data-type") ||
      (parentWithType.length ? parentWithType.attr("data-type") : "");

    if (!rawType) {
      const classBlob = [
        $(el).attr("class") || "",
        $(el).parent().attr("class") || "",
        $(el).closest("[class]").attr("class") || "",
      ].join(" ");
      if (classBlob.includes("dub")) rawType = "dub";
      else if (classBlob.includes("hsub")) rawType = "hsub";
      else if (classBlob.includes("sub")) rawType = "sub";
    }

    const type = (rawType || "sub").toLowerCase();

    if (requestedCategory && type !== String(requestedCategory).toLowerCase()) {
      return;
    }

    const linkId = $(el).attr("data-link-id") || $(el).attr("data-id");
    const name = $(el).text().trim() || $(el).find("a").text().trim() || "Server";
    if (!linkId) return;
    const dedupeKey = `${type}:${linkId}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);

    if (filterUnsupported && !isSupportedAniwavesServerName(name)) return;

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
  slugToSearchQuery,
  normalizeTitleForMatch,
  pickBestSearchMatch,
  normalizeImageUrl,
  parseSearchResults,
  parseYomiSearchResults,
  parseAnimeInfo,
  parseEpisodeList,
  isSupportedAniwavesServerName,
  parseServerList,
};
