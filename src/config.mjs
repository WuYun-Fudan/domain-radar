// src/config.mjs — 配置与环境变量（无第三方依赖，自己解析 .env）
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

/** 解析 KEY=VALUE 形式的 .env 文本 */
export function parseEnv(text) {
  const out = {};
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 1) continue;
    const key = line.slice(0, i).trim();
    let val = line.slice(i + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    out[key] = val;
  }
  return out;
}

/** 读取 .env 并注入 process.env（不覆盖已存在的变量） */
export function loadEnv(rootDir) {
  const file = path.join(rootDir, ".env");
  if (!existsSync(file)) return {};
  const env = parseEnv(readFileSync(file, "utf8"));
  for (const [k, v] of Object.entries(env)) if (!process.env[k]) process.env[k] = v;
  return env;
}

export const ALL_SOURCE_NAMES = ["pubmed", "openalex", "clinicaltrials", "europepmc", "gdelt", "sec", "arxiv"];

const DEFAULTS = {
  domain: "未命名领域",
  startYear: 1980,
  contactEmail: "",
  weeklyMetric: "edat",
  criticalSources: ["pubmed", "openalex", "clinicaltrials"],
  retry: { attempts: 3, baseDelayMs: 800 },
  requestTimeoutMs: 25000
};

export function loadConfig(rootDir) {
  loadEnv(rootDir);
  const raw = JSON.parse(readFileSync(path.join(rootDir, "config.json"), "utf8"));
  const cfg = { ...DEFAULTS, ...raw, retry: { ...DEFAULTS.retry, ...(raw.retry || {}) } };
  cfg.queries = raw.queries || {};
  cfg.contactEmail = process.env.CONTACT_EMAIL || cfg.contactEmail || "";
  cfg.secrets = {
    openalex: process.env.OPENALEX_API_KEY || "",
    ncbi: process.env.NCBI_API_KEY || ""
  };
  // 数据源开关：不同领域适用的源不一样（例如方法学领域没有临床试验）
  cfg.sources = { gdelt: false, ...(raw.sources || {}) };
  if (raw.enableGdelt === true) cfg.sources.gdelt = true;
  cfg.criticalSources = (cfg.criticalSources || []).filter(s => s !== "gdelt" && s !== "sec" && s !== "arxiv" && s !== "europepmc" && cfg.sources[s] !== false);
  cfg.enabledSources = ALL_SOURCE_NAMES.filter(s => cfg.sources[s] !== false && (s !== "gdelt" || cfg.sources.gdelt === true));
  return cfg;
}

/** 组装 User-Agent：真实联系邮箱能显著降低被限流的概率 */
export function userAgent(cfg) {
  const mail = cfg.contactEmail || "no-reply@example.com";
  return `DomainRadar/1.0 (+https://github.com/; mailto:${mail})`;
}