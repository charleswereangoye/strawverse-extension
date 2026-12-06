const BASE_URL = "https://aniwaves.tv";
const FALLBACK_BASE_URL = "https://yomi.to";
const DEFAULT_TIMEOUT_MS = 10000;

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const HEADER_RULES = [
  {
    match: ["aniwaves.tv", "aniwaves.ru", "static.aniwaves.tv"],
    headers: { Referer: "https://aniwaves.tv/" },
  },
  {
    match: ["yomi.to"],
    headers: { Referer: "https://yomi.to/" },
  },
];

const SUBREQUEST_HEADERS = [
  {
    match: ["play.vhscdn.to", "vhscdn.to", "dragonbyte.cc"],
    headers: { Referer: "https://play.vhscdn.to/" },
  },
  {
    match: ["mfw09.org", "playmogo.com"],
    headers: { Referer: "https://aniwaves.tv/" },
  },
];

const BYPASS_DOMAINS = [
  "aniwaves",
  "vhscdn.to",
  "dragonbyte.cc",
  "mfw09.org",
  "playmogo.com",
];

module.exports = {
  BASE_URL,
  FALLBACK_BASE_URL,
  DEFAULT_TIMEOUT_MS,
  USER_AGENT,
  HEADER_RULES,
  SUBREQUEST_HEADERS,
  BYPASS_DOMAINS,
};
