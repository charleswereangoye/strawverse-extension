const cheerio = require("cheerio");
const crypto = require("crypto");
const { URL } = require("url");
const {
  BASE_URL,
  MIRROR_BASE_URL,
  DEFAULT_TIMEOUT_MS,
  USER_AGENT,
} = require("./config");

function getHttpClient() {
  return global.axios || require("axios");
}

function normalizeEmbedId(pathname) {
  const clean = String(pathname || "").replace(/\/+$/, "");
  const parts = clean.split("/").filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : null;
}

function filterSubtitles(tracks, baseEmbedUrl = null) {
  if (!Array.isArray(tracks)) return [];
  return tracks
    .filter(
      (t) =>
        t &&
        t.file &&
        String(t.kind || "").toLowerCase() !== "thumbnails" &&
        String(t.label || "").toLowerCase() !== "thumbnails",
    )
    .map((t) => {
      let sUrl = String(t.file);
      if (sUrl.startsWith("//")) {
        sUrl = `https:${sUrl}`;
      } else if (
        baseEmbedUrl &&
        !sUrl.startsWith("http://") &&
        !sUrl.startsWith("https://")
      ) {
        try {
          sUrl = new URL(sUrl, baseEmbedUrl).href;
        } catch (_) {}
      }
      return {
        url: sUrl,
        lang: t.label || t.language || t.lang || "English",
        kind: t.kind || "captions",
      };
    });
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
      const m3u8Match = String(unpacked).match(
        /https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/i,
      );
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

function decryptMegaplayEnc(encStr) {
  if (!encStr || typeof encStr !== "string") return null;
  try {
    const key = Buffer.alloc(32);
    Buffer.from("i?LMTAx0Q6,:}50U", "utf8").copy(key, 0, 0, 16);
    const iv = Buffer.alloc(16);
    Buffer.from("W0;27ToaUpl_P%'c", "utf8").copy(iv, 0, 0, 16);
    let base64 = encStr.replace(/-/g, "+").replace(/_/g, "/");
    const pad = base64.length % 4;
    if (pad) {
      base64 += "====".slice(pad);
    }
    const decipher = crypto.createDecipheriv("aes-256-cbc", key, iv);
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(base64, "base64")),
      decipher.final(),
    ]).toString("utf8");
    return JSON.parse(decrypted);
  } catch (_) {
    return null;
  }
}

async function resolveMegaplayServer(server) {
  const rawLinkId = String(server?.rawLinkId || server?.linkId || "").replace(
    /^anikoto:/,
    "",
  );
  if (!rawLinkId) return null;

  const client = getHttpClient();
  const linkRes = await client.get(
    `${MIRROR_BASE_URL}/ajax/server?get=${encodeURIComponent(rawLinkId)}`,
    {
      headers: {
        "User-Agent": USER_AGENT,
        Referer: `${MIRROR_BASE_URL}/`,
        "X-Requested-With": "XMLHttpRequest",
      },
      timeout: DEFAULT_TIMEOUT_MS,
    },
  );

  let iframeUrl =
    linkRes?.data?.result?.url ||
    linkRes?.data?.url ||
    (typeof linkRes?.data?.result === "string" ? linkRes.data.result : null);

  if (!iframeUrl && typeof linkRes?.data?.result === "string") {
    const srcMatch = linkRes.data.result.match(/src=["']([^"']+)["']/);
    if (srcMatch) iframeUrl = srcMatch[1];
  }
  if (!iframeUrl || typeof iframeUrl !== "string") return null;
  if (iframeUrl.startsWith("//")) iframeUrl = `https:${iframeUrl}`;
  if (!iframeUrl.startsWith("http")) return null;

  const iframeRes = await client.get(iframeUrl, {
    headers: {
      "User-Agent": USER_AGENT,
      Referer: `${MIRROR_BASE_URL}/`,
      "X-Requested-With": "XMLHttpRequest",
    },
    timeout: DEFAULT_TIMEOUT_MS,
  });

  const iframeHtml = typeof iframeRes?.data === "string" ? iframeRes.data : "";
  const $iframe = cheerio.load(iframeHtml);
  let playerDbId =
    $iframe("#megaplay-player").attr("data-id") ||
    $iframe("[data-id]").attr("data-id");
  if (!playerDbId) {
    const idMatch = iframeHtml.match(/data-id=["']([^"']+)["']/);
    if (idMatch) playerDbId = idMatch[1];
  }
  if (!playerDbId) return null;

  const typeMatch =
    iframeHtml.match(/type\s*:\s*'([^']+)'/) ||
    iframeUrl.match(/\/stream\/[^/]+\/([^/?]+)/);
  const streamType = typeMatch ? typeMatch[1] : "";

  const ciduMatch = iframeHtml.match(/cidu\s*:\s*'([^']+)'/);
  const cidu = ciduMatch ? ciduMatch[1] : "";

  let sParam = "";
  try {
    sParam = new URL(iframeUrl).searchParams.get("s") || "";
  } catch (_) {}
  if (!sParam) sParam = "bcdn";

  const domainName = new URL(iframeUrl).origin;
  const playerReferer = `${domainName}/`;

  const sourcesRes = await client.get(
    `${domainName}/stream/getSources?id=${encodeURIComponent(playerDbId)}${streamType ? `&type=${encodeURIComponent(streamType)}` : ""}${cidu ? `&cidu=${encodeURIComponent(cidu)}` : ""}${sParam ? `&s=${encodeURIComponent(sParam)}` : ""}`,
    {
      headers: {
        "User-Agent": USER_AGENT,
        Referer: playerReferer,
        "X-Requested-With": "XMLHttpRequest",
      },
      timeout: DEFAULT_TIMEOUT_MS,
    },
  );

  let rawSrc = sourcesRes?.data?.sources;
  if (!rawSrc && sourcesRes?.data?.enc) {
    rawSrc = decryptMegaplayEnc(sourcesRes.data.enc);
  }
  if (!rawSrc) return null;

  let m3u8Url =
    typeof rawSrc === "string"
      ? rawSrc
      : rawSrc.file ||
        rawSrc.url ||
        (Array.isArray(rawSrc)
          ? rawSrc[0]?.file ||
            rawSrc[0]?.url ||
            (typeof rawSrc[0] === "string" ? rawSrc[0] : null)
          : null);

  if (!m3u8Url) return null;
  if (m3u8Url.includes("cdn.imgnex.top")) {
    m3u8Url = m3u8Url.replace("://cdn.imgnex.top", "://ncdn.imgnex.top");
  }

  registerStreamHeaders(m3u8Url, playerReferer);
  registerStreamHeaders(iframeUrl, playerReferer);

  const subtitles = filterSubtitles(sourcesRes?.data?.tracks, iframeUrl);
  for (const sub of subtitles) {
    if (sub.url) registerStreamHeaders(sub.url, playerReferer);
  }

  return {
    url: m3u8Url,
    isM3U8: true,
    quality: server.name || "auto",
    type: server.type || "sub",
    isDub: server.type === "dub",
    isHsub: server.type === "hsub",
    headers: { Referer: playerReferer },
    subtitles,
  };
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
  registerStreamHeaders(streamUrl, playerReferer);

  return {
    url: streamUrl,
    isM3U8: true,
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
  const rawLinkId = String(server?.rawLinkId || server?.linkId || "").replace(
    /^aniwaves:/,
    "",
  );
  if (!rawLinkId) return null;
  const client = getHttpClient();

  const sourceRes = await client.get(
    `${BASE_URL}/ajax/sources?id=${encodeURIComponent(rawLinkId)}`,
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

  const resolved =
    embedUrl.includes("vhscdn.to") || embedUrl.includes("/embed-1/")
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

async function resolveServer(server) {
  if (!server) return null;
  const isMirror =
    server.source === "anikoto" ||
    String(server.linkId || "").startsWith("anikoto:");

  const resolved = isMirror
    ? await resolveMegaplayServer(server)
    : await resolveAniwavesServer(server);

  if (!resolved || !resolved.url) return null;

  // Attach soft English .vtt captions onto Dub streams when the Dub embed omits tracks
  if (
    server.type === "dub" &&
    (!resolved.subtitles || resolved.subtitles.length === 0) &&
    server.subFallbackServer
  ) {
    try {
      const subServer = server.subFallbackServer;
      const subResolved =
        subServer.source === "anikoto" ||
        String(subServer.linkId || "").startsWith("anikoto:")
          ? await resolveMegaplayServer(subServer)
          : await resolveAniwavesServer(subServer);
      if (subResolved && Array.isArray(subResolved.subtitles) && subResolved.subtitles.length > 0) {
        resolved.subtitles = subResolved.subtitles;
      }
    } catch (_) {}
  }

  return resolved;
}

module.exports = {
  normalizeEmbedId,
  filterSubtitles,
  extractStreamFromHtml,
  decryptMegaplayEnc,
  resolveMegaplayServer,
  resolveAniwavesServer,
  resolveServer,
};
