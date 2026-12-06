const { URL } = require("url");
const { BASE_URL, DEFAULT_TIMEOUT_MS, USER_AGENT } = require("./config");

function getHttpClient() {
  return global.axios || require("axios");
}

function normalizeEmbedId(pathname) {
  const clean = String(pathname || "").replace(/\/+$/, "");
  const parts = clean.split("/").filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : null;
}

function filterSubtitles(tracks) {
  if (!Array.isArray(tracks)) return [];
  return tracks
    .filter(
      (t) =>
        t &&
        t.file &&
        String(t.kind || "").toLowerCase() !== "thumbnails" &&
        String(t.label || "").toLowerCase() !== "thumbnails",
    )
    .map((t) => ({
      url: t.file,
      lang: t.label || t.lang || "English",
      kind: t.kind || "captions",
    }));
}

function extractStreamFromHtml(html) {
  if (!html || typeof html !== "string") return null;

  const directMatch = html.match(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/i);
  if (directMatch) return directMatch[0];

  const packerMatch = /(eval)(\(f.*?)(<\/script>)/s.exec(html);
  if (packerMatch) {
    try {
      // Unpack standard Dean Edwards p,a,c,k,e,d embed blocks
      const unpacked = eval(packerMatch[2].replace("eval", ""));
      const m3u8Match = String(unpacked).match(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/i);
      if (m3u8Match) return m3u8Match[0];
    } catch (_) {}
  }

  return null;
}

function registerStreamHeaders(streamUrl, referer) {
  if (!streamUrl || !referer) return;
  try {
    const domain = new URL(streamUrl).hostname;
    if (typeof global.registerSubrequestHeaders === "function") {
      global.registerSubrequestHeaders(domain, { Referer: referer });
    }
    if (typeof global.setDynamicReferer === "function") {
      global.setDynamicReferer(domain, referer);
      if (typeof global.setFallbackReferer === "function") {
        global.setFallbackReferer(referer);
      }
    }
  } catch (_) {}
}

async function resolveEchoVideoEmbed(embedUrl) {
  const client = getHttpClient();
  const urlObj = new URL(embedUrl);
  const sourceId = normalizeEmbedId(urlObj.pathname);
  if (!sourceId) return null;

  const apiUrl = `${urlObj.origin}/embed-1/getSources?id=${encodeURIComponent(sourceId)}`;
  const res = await client.get(apiUrl, {
    headers: {
      "User-Agent": USER_AGENT,
      Referer: embedUrl,
      Accept: "application/json",
    },
    timeout: DEFAULT_TIMEOUT_MS,
  });

  const payload = res?.data;
  if (!payload) return null;

  let streamUrl = null;
  if (typeof payload.sources === "string") {
    streamUrl = payload.sources;
  } else if (Array.isArray(payload.sources) && payload.sources[0]?.file) {
    streamUrl = payload.sources[0].file;
  } else if (payload.sources?.file) {
    streamUrl = payload.sources.file;
  }

  if (!streamUrl) return null;

  const playerReferer = `${urlObj.origin}/`;
  let finalUrl = streamUrl;

  // Unwrap single-variant master playlists so relative paths (e.g. /cdns/...)
  // do not break players/proxies that mishandle root-relative HLS URIs.
  if (finalUrl.includes(".m3u8")) {
    try {
      const m3u8Res = await client.get(finalUrl, {
        headers: {
          "User-Agent": USER_AGENT,
          Referer: playerReferer,
        },
        timeout: DEFAULT_TIMEOUT_MS,
        responseType: "text",
      });
      const body = typeof m3u8Res?.data === "string" ? m3u8Res.data : "";
      if (body.includes("#EXT-X-STREAM-INF")) {
        const variantLines = body
          .split("\n")
          .map((l) => l.trim())
          .filter((l) => l && !l.startsWith("#"));
        if (variantLines.length === 1) {
          finalUrl = new URL(variantLines[0], finalUrl).href;
        }
      }
    } catch (_) {}
  }

  registerStreamHeaders(finalUrl, playerReferer);

  return {
    url: finalUrl,
    isM3U8: streamUrl.includes(".m3u8") || finalUrl.includes(".m3u8"),
    headers: { Referer: playerReferer },
    subtitles: filterSubtitles(payload.tracks),
    intro: payload.intro || null,
    outro: payload.outro || null,
  };
}

async function resolveGenericEmbed(embedUrl) {
  const client = getHttpClient();
  const urlObj = new URL(embedUrl);
  const res = await client.get(embedUrl, {
    headers: {
      "User-Agent": USER_AGENT,
      Referer: `${BASE_URL}/`,
    },
    timeout: DEFAULT_TIMEOUT_MS,
  });

  const streamUrl = extractStreamFromHtml(res?.data);
  if (!streamUrl) return null;

  const playerReferer = `${urlObj.origin}/`;
  registerStreamHeaders(streamUrl, playerReferer);

  return {
    url: streamUrl,
    isM3U8: streamUrl.includes(".m3u8"),
    headers: { Referer: playerReferer },
    subtitles: [],
  };
}

async function resolveAniwavesServer(server) {
  if (!server || !server.linkId) return null;
  const client = getHttpClient();

  const sourceRes = await client.get(
    `${BASE_URL}/ajax/sources?id=${encodeURIComponent(server.linkId)}`,
    {
      headers: {
        "User-Agent": USER_AGENT,
        Referer: `${BASE_URL}/`,
        "X-Requested-With": "XMLHttpRequest",
      },
      timeout: DEFAULT_TIMEOUT_MS,
    },
  );

  const embedUrl =
    sourceRes?.data?.result?.url ||
    sourceRes?.data?.url ||
    (typeof sourceRes?.data?.result === "string"
      ? sourceRes.data.result
      : null);

  if (!embedUrl || !embedUrl.startsWith("http")) return null;

  const resolved = embedUrl.includes("vhscdn.to") || embedUrl.includes("/embed-1/")
    ? await resolveEchoVideoEmbed(embedUrl)
    : await resolveGenericEmbed(embedUrl);

  if (!resolved || !resolved.url) return null;

  return {
    url: resolved.url,
    isM3U8: resolved.isM3U8,
    quality: server.name || "auto",
    type: server.type || "sub",
    isDub: server.type === "dub",
    isHsub: server.type === "hsub",
    headers: resolved.headers,
    subtitles: resolved.subtitles || [],
  };
}

module.exports = {
  normalizeEmbedId,
  filterSubtitles,
  extractStreamFromHtml,
  resolveAniwavesServer,
};
