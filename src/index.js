const {
  BASE_URL,
  MIRROR_BASE_URL,
  FALLBACK_BASE_URL,
  DEFAULT_TIMEOUT_MS,
  USER_AGENT,
  HEADER_RULES,
  SUBREQUEST_HEADERS,
  DOMAIN_ALIASES,
  BYPASS_DOMAINS,
} = require("./config");
const {
  extractNumericId,
  slugToSearchQuery,
  pickBestSearchMatch,
  parseSearchResults,
  parseYomiSearchResults,
  parseAnimeInfo,
  parseEpisodeList,
  parseServerList,
} = require("./parser");
const { resolveServer } = require("./resolver");

const MAX_CACHE_ENTRIES = 200;
const titleByIdCache = new Map();
const episodeNumByKeyCache = new Map();
const mirrorEpisodesCache = new Map();

function setCache(map, key, value) {
  if (!key) return;
  if (map.size >= MAX_CACHE_ENTRIES && !map.has(key)) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) map.delete(firstKey);
  }
  map.set(key, value);
}

function recordAnimeMeta(id, title, jpTitle = "") {
  if (!id || !title) return;
  const cleanId = String(id);
  setCache(titleByIdCache, cleanId, {
    title: String(title).trim(),
    jpTitle: String(jpTitle || "").trim(),
  });
}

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
    const parsed = parseSearchResults(html, page, BASE_URL);
    if (parsed.results.length > 0) {
      for (const item of parsed.results) {
        recordAnimeMeta(item.id, item.title, item.jpTitle);
      }
      return parsed;
    }
  } catch (_) {}

  // Secondary mirror search on anikototv.to
  try {
    const mirrorHtml = await fetchPage(
      `${MIRROR_BASE_URL}/search?keyword=${encodeURIComponent(query)}&page=${page}`,
      { Referer: `${MIRROR_BASE_URL}/` },
    );
    const parsedMirror = parseSearchResults(mirrorHtml, page, MIRROR_BASE_URL);
    if (parsedMirror.results.length > 0) {
      parsedMirror.results = parsedMirror.results.map((item) => {
        const scopedId = `anikoto:${item.id}`;
        recordAnimeMeta(scopedId, item.title, item.jpTitle);
        return { ...item, id: scopedId };
      });
      return parsedMirror;
    }
  } catch (_) {}

  // Catalog fallback to yomi.to if primary and mirror are unreachable
  try {
    const fallbackHtml = await fetchPage(
      `${FALLBACK_BASE_URL}/browse?search=${encodeURIComponent(query)}`,
      { Referer: `${FALLBACK_BASE_URL}/` },
    );
    const parsedYomi = parseYomiSearchResults(fallbackHtml, page);
    for (const item of parsedYomi.results) {
      recordAnimeMeta(item.id, item.title);
    }
    return parsedYomi;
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
    const parsed = parseSearchResults(html, page, BASE_URL);
    if (parsed.results.length > 0) {
      for (const item of parsed.results) {
        recordAnimeMeta(item.id, item.title, item.jpTitle);
      }
      return parsed;
    }
  } catch (_) {}

  try {
    const mirrorUrl = keyword
      ? `${MIRROR_BASE_URL}/search?keyword=${encodeURIComponent(keyword)}&page=${page}`
      : `${MIRROR_BASE_URL}/filter?keyword=&type=Latest+Updated&page=${page}&sort=latest-updated`;
    const mirrorHtml = await fetchPage(mirrorUrl, {
      Referer: `${MIRROR_BASE_URL}/`,
    });
    const parsedMirror = parseSearchResults(mirrorHtml, page, MIRROR_BASE_URL);
    parsedMirror.results = parsedMirror.results.map((item) => {
      const scopedId = `anikoto:${item.id}`;
      recordAnimeMeta(scopedId, item.title, item.jpTitle);
      return { ...item, id: scopedId };
    });
    return parsedMirror;
  } catch (_) {
    return { results: [], hasNextPage: false, currentPage: page };
  }
}

async function AnimeInfo(id) {
  const rawId = String(id || "");
  try {
    if (rawId.startsWith("anikoto:")) {
      const cleanId = rawId.slice("anikoto:".length);
      const html = await fetchPage(`${MIRROR_BASE_URL}/watch/${cleanId}`, {
        Referer: `${MIRROR_BASE_URL}/`,
      });
      const info = parseAnimeInfo(html, rawId, MIRROR_BASE_URL);
      recordAnimeMeta(rawId, info.title, info.jpTitle);
      return info;
    }

    if (rawId.startsWith("yomi:")) {
      const cleanId = rawId.slice("yomi:".length);
      const html = await fetchPage(`${FALLBACK_BASE_URL}/anime/${cleanId}`, {
        Referer: `${FALLBACK_BASE_URL}/`,
      });
      const info = parseAnimeInfo(html, rawId, FALLBACK_BASE_URL);
      recordAnimeMeta(rawId, info.title, info.jpTitle);
      return info;
    }

    const html = await fetchPage(`${BASE_URL}/watch/${rawId}`);
    const info = parseAnimeInfo(html, rawId, BASE_URL);
    recordAnimeMeta(rawId, info.title, info.jpTitle);
    return info;
  } catch (_) {
    return { id: rawId, title: rawId };
  }
}

async function fetchMirrorEpisodesBySlug(mirrorSlug, scopedAnimeId) {
  const watchHtml = await fetchPage(`${MIRROR_BASE_URL}/watch/${mirrorSlug}`, {
    Referer: `${MIRROR_BASE_URL}/`,
  });
  const info = parseAnimeInfo(watchHtml, mirrorSlug, MIRROR_BASE_URL);
  if (!info.dataId) return [];

  const data = await fetchPage(
    `${MIRROR_BASE_URL}/ajax/episode/list/${info.dataId}`,
    {
      Referer: `${MIRROR_BASE_URL}/`,
      "X-Requested-With": "XMLHttpRequest",
    },
  );

  const episodes = parseEpisodeList(
    data?.result || "",
    scopedAnimeId || `anikoto:${mirrorSlug}`,
  );
  for (const ep of episodes) {
    setCache(episodeNumByKeyCache, ep.id, ep.number);
  }
  return episodes;
}

async function resolveMirrorEpisodes(animeId) {
  if (!animeId) return [];
  const rawId = String(animeId);
  if (mirrorEpisodesCache.has(rawId)) {
    return mirrorEpisodesCache.get(rawId);
  }

  try {
    if (rawId.startsWith("anikoto:")) {
      const mirrorSlug = rawId.slice("anikoto:".length);
      const eps = await fetchMirrorEpisodesBySlug(mirrorSlug, rawId);
      if (eps.length > 0) setCache(mirrorEpisodesCache, rawId, eps);
      return eps;
    }

    let meta = titleByIdCache.get(rawId);
    if (!meta && !rawId.startsWith("yomi:")) {
      const info = await AnimeInfo(rawId);
      if (info && info.title && info.title !== rawId) {
        meta = { title: info.title, jpTitle: info.jpTitle || "" };
      }
    }

    const slugQuery = slugToSearchQuery(rawId);
    const searchQueries = [meta?.title, meta?.jpTitle, slugQuery].filter(
      Boolean,
    );
    const uniqueQueries = [...new Set(searchQueries)];

    let candidates = [];
    for (const q of uniqueQueries) {
      try {
        const searchHtml = await fetchPage(
          `${MIRROR_BASE_URL}/search?keyword=${encodeURIComponent(q)}&page=1`,
          { Referer: `${MIRROR_BASE_URL}/` },
        );
        const parsed = parseSearchResults(searchHtml, 1, MIRROR_BASE_URL);
        if (parsed.results.length > 0) {
          candidates = parsed.results;
          break;
        }
      } catch (_) {}
    }

    if (candidates.length === 0) return [];

    const best = pickBestSearchMatch(candidates, [
      meta?.title,
      meta?.jpTitle,
      slugQuery,
    ]);
    if (!best || !best.id) return [];

    const episodes = await fetchMirrorEpisodesBySlug(
      best.id,
      `anikoto:${best.id}`,
    );
    if (episodes.length > 0) {
      setCache(mirrorEpisodesCache, rawId, episodes);
    }
    return episodes;
  } catch (_) {
    return [];
  }
}

async function fetchEpisode(idOrDataId, page = 1) {
  const animeId = String(idOrDataId || "");
  try {
    if (animeId.startsWith("anikoto:")) {
      const episodes = await resolveMirrorEpisodes(animeId);
      return {
        episodes,
        totalPages: episodes.length > 0 ? 1 : 0,
        total: episodes.length,
        currentPage: page,
      };
    }

    if (!animeId.startsWith("yomi:")) {
      let numericId = extractNumericId(animeId);
      if (!numericId) {
        const info = await AnimeInfo(animeId);
        numericId = info.dataId || extractNumericId(info.id);
      }

      if (numericId) {
        const data = await fetchPage(
          `${BASE_URL}/ajax/episode/list/${numericId}`,
          { "X-Requested-With": "XMLHttpRequest" },
        );
        const episodes = parseEpisodeList(data?.result || "", animeId);
        if (episodes.length > 0) {
          for (const ep of episodes) {
            setCache(episodeNumByKeyCache, ep.id, ep.number);
          }
          return {
            episodes,
            totalPages: 1,
            total: episodes.length,
            currentPage: page,
          };
        }
      }
    }

    // Fallback to mirror episode list (including for yomi: catalog items)
    const mirrorEpisodes = await resolveMirrorEpisodes(animeId);
    return {
      episodes: mirrorEpisodes,
      totalPages: mirrorEpisodes.length > 0 ? 1 : 0,
      total: mirrorEpisodes.length,
      currentPage: page,
    };
  } catch (_) {
    return { episodes: [], totalPages: 0, total: 0, currentPage: page };
  }
}

function extractEpisodeNumber(episodeIdStr, dataIds) {
  if (episodeNumByKeyCache.has(episodeIdStr)) {
    return episodeNumByKeyCache.get(episodeIdStr);
  }
  const epsMatch = String(dataIds || "").match(/(?:^|&)eps=(\d+(?:\.\d+)?)/i);
  if (epsMatch) {
    const parsed = parseFloat(epsMatch[1]);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function scoreServer(server) {
  const n = String(server?.name || "").toLowerCase();
  if (server?.source === "anikoto") {
    if (n.includes("vidplay")) return 30;
    if (
      n.includes("hd-1") ||
      n.includes("hd 1") ||
      n.includes("megacloud") ||
      n.includes("megaplay") ||
      n.includes("hd-2") ||
      n.includes("hd 2")
    ) {
      return 25;
    }
    if (n.includes("vidstream-1") || n.includes("vidstream 1") || n === "vidstream") {
      return 18;
    }
    return 14;
  }
  if (n.includes("vidplay")) return 12;
  return 8;
}

function filterServersByCategory(servers, requestedCategory) {
  if (!requestedCategory) return servers;
  const cat = String(requestedCategory).toLowerCase();

  if (cat === "sub" || cat === "softsub") {
    const soft = servers.filter((s) => s.type === "sub" || s.type === "softsub");
    const hard = servers.filter((s) => s.type === "hsub" || s.type === "hardsub");
    return [...soft, ...hard];
  }

  if (cat === "hsub" || cat === "hardsub") {
    const hard = servers.filter((s) => s.type === "hsub" || s.type === "hardsub");
    const soft = servers.filter((s) => s.type === "sub" || s.type === "softsub");
    return [...hard, ...soft];
  }

  if (cat === "dub") {
    return servers.filter((s) => s.type === "dub");
  }

  return servers.filter((s) => s.type === cat);
}

async function fetchEpisodeSources(episodeIdStr, category = null) {
  try {
    const rawStr = String(episodeIdStr || "");
    const [animeId, dataIds] = rawStr.split("|");
    if (!dataIds) return { sources: [], subtitles: [] };

    const isDirectMirror = animeId.startsWith("anikoto:");
    let epNum = extractEpisodeNumber(rawStr, dataIds);

    if (epNum === null && !isDirectMirror && animeId) {
      const epList = await fetchEpisode(animeId, 1);
      const found = (epList.episodes || []).find((e) => e.id === rawStr);
      if (found) epNum = found.number;
    }

    const fetchAniwavesTask = isDirectMirror
      ? Promise.resolve([])
      : fetchPage(`${BASE_URL}/ajax/server/list?servers=${dataIds}`, {
          "X-Requested-With": "XMLHttpRequest",
        })
          .then((data) =>
            parseServerList(data?.result || "", null, true).map((s) => ({
              ...s,
              source: "aniwaves",
              rawLinkId: s.linkId,
              linkId: `aniwaves:${s.linkId}`,
              displayName: `Echo-${s.name}`,
            })),
          )
          .catch(() => []);

    const fetchMirrorTask = (async () => {
      let mirrorDataIds = isDirectMirror ? dataIds : null;
      if (!mirrorDataIds && epNum !== null && animeId) {
        const mirrorEps = await resolveMirrorEpisodes(animeId);
        const matchEp = mirrorEps.find((e) => e.number === epNum);
        if (matchEp) {
          mirrorDataIds = String(matchEp.id).split("|")[1] || null;
        }
      }
      if (!mirrorDataIds) return [];

      const mirrorRes = await fetchPage(
        `${MIRROR_BASE_URL}/ajax/server/list?servers=${mirrorDataIds}`,
        {
          Referer: `${MIRROR_BASE_URL}/`,
          "X-Requested-With": "XMLHttpRequest",
        },
      );
      return parseServerList(mirrorRes?.result || "", null, false).map((s) => ({
        ...s,
        source: "anikoto",
        rawLinkId: s.linkId,
        linkId: `anikoto:${s.linkId}`,
        displayName: s.name,
      }));
    })().catch(() => []);

    const [aniwavesServers, mirrorServers] = await Promise.all([
      fetchAniwavesTask,
      fetchMirrorTask,
    ]);

    const combined = [...mirrorServers, ...aniwavesServers].sort(
      (a, b) => scoreServer(b) - scoreServer(a),
    );
    if (combined.length === 0) return { sources: [], subtitles: [] };

    const subFallbackServer =
      combined.find(
        (s) =>
          s.source === "anikoto" && (s.type === "sub" || s.type === "softsub"),
      ) ||
      combined.find((s) => s.type === "sub" || s.type === "softsub") ||
      null;

    const targetServers = filterServersByCategory(combined, category);
    if (targetServers.length === 0) return { sources: [], subtitles: [] };

    const requested = category ? String(category).toLowerCase() : null;
    const sources = targetServers.map((s) => {
      const serverType = s.type || requested || "sub";
      const label = s.displayName || s.name;
      const rawServer =
        serverType === "dub" && subFallbackServer
          ? { ...s, name: label, subFallbackServer }
          : { ...s, name: label };

      return {
        quality: label,
        name: label,
        linkId: s.linkId,
        lang: serverType,
        type: serverType,
        isDub: serverType === "dub",
        isSub: serverType === "sub",
        isHsub: serverType === "hsub",
        isUnresolved: true,
        rawServer,
      };
    });

    return { sources, subtitles: [] };
  } catch (_) {
    return { sources: [], subtitles: [] };
  }
}

async function processServer(server) {
  try {
    return await resolveServer(server);
  } catch (_) {
    return null;
  }
}

module.exports = {
  name: "senkaimon",
  version: "1.1.0",
  baseUrl: BASE_URL,
  headerRules: HEADER_RULES,
  subrequestHeaders: SUBREQUEST_HEADERS,
  domainAliases: DOMAIN_ALIASES,
  bypassDomains: BYPASS_DOMAINS,
  SearchAnime,
  AnimeInfo,
  fetchEpisode,
  fetchEpisodeSources,
  processServer,
  fetchRecentEpisodes,
};
