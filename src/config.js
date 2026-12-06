const BASE_URL = "https://aniwaves.tv";
const MIRROR_BASE_URL = "https://anikototv.to";
const FALLBACK_BASE_URL = "https://yomi.to";
const DEFAULT_TIMEOUT_MS = 15000;

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const HEADER_RULES = [
  {
    match: ["aniwaves.tv", "aniwaves.ru", "static.aniwaves.tv"],
    headers: { Referer: "https://aniwaves.tv/" },
  },
  {
    match: ["anikototv.to", "anikoto"],
    headers: { Referer: "https://anikototv.to/" },
  },
  {
    match: ["yomi.to"],
    headers: { Referer: "https://yomi.to/" },
  },
];

const SUBREQUEST_HEADERS = [
  {
    match: ["play.vhscdn.to", "vhscdn.to", "dragonbyte.cc", ".store"],
    headers: { Referer: "https://play.vhscdn.to/" },
  },
  {
    match: [
      "megaplay",
      "imgnex.top",
      "bcdn",
      "shiora.top",
      "crystaldrift.world",
      "nexabloom.top",
    ],
    headers: { Referer: "https://megaplay.buzz/" },
  },
];

const DOMAIN_ALIASES = {
  "dragonbyte.cc": "vhscdn-echo",
  roburnt: "vhscdn-echo",
  dpopdrop: "vhscdn-echo",
  "vhscdn.to": "vhscdn-echo",
  "crystaldrift.world": "megaplay-cdn",
  "shiora.top": "megaplay-cdn",
  "nexabloom.top": "megaplay-cdn",
};

const BYPASS_DOMAINS = [
  "aniwaves",
  "anikototv",
  "vhscdn.to",
  "dragonbyte.cc",
  "megaplay",
  "vidplay",
  "vidstream",
  "shiora.top",
  "crystaldrift.world",
];

module.exports = {
  BASE_URL,
  MIRROR_BASE_URL,
  FALLBACK_BASE_URL,
  DEFAULT_TIMEOUT_MS,
  USER_AGENT,
  HEADER_RULES,
  SUBREQUEST_HEADERS,
  DOMAIN_ALIASES,
  BYPASS_DOMAINS,
};
