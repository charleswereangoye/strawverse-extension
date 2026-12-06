const {
  BASE_URL,
  FALLBACK_BASE_URL,
  DEFAULT_TIMEOUT_MS,
  USER_AGENT,
  HEADER_RULES,
  SUBREQUEST_HEADERS,
  BYPASS_DOMAINS,
} = require("./config");
const {
  extractNumericId,
  parseSearchResults,
  parseYomiSearchResults,
  parseAnimeInfo,
  parseEpisodeList,
  parseServerList,
} = require("./parser");
const { resolveAniwavesServer } = require("./resolver");

function getHttpClient() {
  return global.axios || require("axios");
}

async function fetchPage(url, extraHeaders = {}) {
  const client = getHttpClient();
  const res = await client.get(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Referer: `${BASE_URL}/`,
      ...extraHeaders,
    },
    timeout: DEFAULT_TIMEOUT_MS,
  });
  return res?.data;
}

async function SearchAnime(query, filters = {}) {
  const page = filters?.page || 1;
  try {
    const html = await fetchPage(
      `${BASE_URL}/filter?keyword=${encodeURIComponent(query)}&page=${page}`,
    );
    const parsed = parseSearchResults(html, page);
    if (parsed.results.length > 0) {
      return parsed;
    }
  } catch (_) {}

  // Fallback to yomi.to search if primary site is unreachable
  try {
    const fallbackHtml = await fetchPage(
      `${FALLBACK_BASE_URL}/browse?search=${encodeURIComponent(query)}`,
      { Referer: `${FALLBACK_BASE_URL}/` },
    );
    return parseYomiSearchResults(fallbackHtml, page);
  } catch (_) {
    return { results: [], hasNextPage: false, currentPage: page };
  }
}

async function fetchRecentEpisodes(filters = {}) {
  const page = filters?.page || 1;
  const keyword = filters?.keyword ? String(filters.keyword).trim() : "";

  try {
    const url = keyword
      ? `${BASE_URL}/filter?keyword=${encodeURIComponent(keyword)}&page=${page}`
      : `${BASE_URL}/updated?page=${page}`;
    const html = await fetchPage(url);
    return parseSearchResults(html, page);
  } catch (_) {
    return { results: [], hasNextPage: false, currentPage: page };
  }
}

async function AnimeInfo(id) {
  try {
    const cleanId = String(id || "").replace(/^yomi:/, "");
    const isYomi = String(id || "").startsWith("yomi:");
    if (isYomi) {
      const html = await fetchPage(`${FALLBACK_BASE_URL}/anime/${cleanId}`, {
        Referer: `${FALLBACK_BASE_URL}/`,
      });
      return parseAnimeInfo(html, id);
    }

    const html = await fetchPage(`${BASE_URL}/watch/${cleanId}`);
    return parseAnimeInfo(html, cleanId);
  } catch (_) {
    return { id, title: id };
  }
}

async function fetchEpisode(idOrDataId, page = 1) {
  try {
    let numericId = extractNumericId(idOrDataId);
    let animeId = String(idOrDataId || "");

    if (!numericId) {
      const info = await AnimeInfo(animeId);
      numericId = info.dataId || extractNumericId(info.id);
    }

    if (!numericId) {
      return { episodes: [], totalPages: 0, total: 0, currentPage: page };
    }

    const data = await fetchPage(`${BASE_URL}/ajax/episode/list/${numericId}`, {
      "X-Requested-With": "XMLHttpRequest",
    });

    const html = data?.result || "";
    const episodes = parseEpisodeList(html, animeId);
    return {
      episodes,
      totalPages: 1,
      total: episodes.length,
      currentPage: page,
    };
  } catch (_) {
    return { episodes: [], totalPages: 0, total: 0, currentPage: page };
  }
}

async function fetchEpisodeSources(episodeIdStr, category = null) {
  try {
    const [, dataIds] = String(episodeIdStr || "").split("|");
    if (!dataIds) return { sources: [], subtitles: [] };

    const data = await fetchPage(
      `${BASE_URL}/ajax/server/list?servers=${dataIds}`,
      { "X-Requested-With": "XMLHttpRequest" },
    );

    const servers = parseServerList(data?.result || "", null);
    if (servers.length === 0) return { sources: [], subtitles: [] };

    const requested = category ? String(category).toLowerCase() : null;
    const filtered = requested
      ? servers.filter((s) => s.type === requested)
      : servers;
    const targetServers = filtered.length > 0 ? filtered : servers;

    const sources = targetServers.map((s) => ({
      quality: s.name,
      name: s.name,
      linkId: s.linkId,
      lang: s.type || requested || "sub",
      type: s.type || requested || "sub",
      isDub: s.type === "dub",
      isSub: s.type === "sub",
      isHsub: s.type === "hsub",
      isUnresolved: true,
      rawServer: s,
    }));

    return { sources, subtitles: [] };
  } catch (_) {
    return { sources: [], subtitles: [] };
  }
}

async function processServer(server) {
  try {
    return await resolveAniwavesServer(server);
  } catch (_) {
    return null;
  }
}

module.exports = {
  name: "senkaimon",
  version: "1.0.0",
  baseUrl: BASE_URL,
  headerRules: HEADER_RULES,
  subrequestHeaders: SUBREQUEST_HEADERS,
  bypassDomains: BYPASS_DOMAINS,
  SearchAnime,
  AnimeInfo,
  fetchEpisode,
  fetchEpisodeSources,
  processServer,
  fetchRecentEpisodes,
};
