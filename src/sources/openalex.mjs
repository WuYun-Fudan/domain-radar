// src/sources/openalex.mjs — OpenAlex works 检索与分组统计
const API = "https://api.openalex.org/works";

function buildUrl(cfg, params) {
  const u = new URL(API);
  u.searchParams.set("filter", "title_and_abstract.search:" + cfg.queries.openalex);
  for (const [k, v] of Object.entries(params || {})) u.searchParams.set(k, String(v));
  if (cfg.contactEmail) u.searchParams.set("mailto", cfg.contactEmail);
  if (cfg.secrets.openalex) u.searchParams.set("api_key", cfg.secrets.openalex);
  return u.toString();
}

/** 从 https://openalex.org/countries/CN 取出 CN */
export function codeFromKey(key) {
  const m = /\/([A-Za-z]{2})$/.exec(String(key || ""));
  return m ? m[1].toUpperCase() : "";
}

async function group(client, cfg, dim, n = 0) {
  const perPage = n ? Math.min(n, 200) : 200;
  const j = await client.json(buildUrl(cfg, { group_by: dim, "per-page": perPage }));
  const groups = (j.group_by || [])
    .map(g => ({ key: g.key, name: g.key_display_name || String(g.key || ""), count: Number(g.count) || 0 }))
    .filter(g => g.key && g.key !== "unknown" && g.name.length <= 120)
    .slice(0, n || 200);
  return { groups, total: (j.meta && j.meta.count) || null };
}

/** 取近 N 天标题（游标翻页），用于关键词与阅读样本 */
async function titles(client, cfg, days = 90, maxPages = 2) {
  const from = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const to = new Date().toISOString().slice(0, 10);
  const out = [];
  let cursor = "*";
  for (let page = 0; page < maxPages; page++) {
    const u = new URL(API);
    u.searchParams.set("filter", "title_and_abstract.search:" + cfg.queries.openalex +
      ",from_publication_date:" + from + ",to_publication_date:" + to);
    u.searchParams.set("select", "display_name");
    u.searchParams.set("per-page", "200");
    u.searchParams.set("cursor", cursor);
    if (cfg.contactEmail) u.searchParams.set("mailto", cfg.contactEmail);
    if (cfg.secrets.openalex) u.searchParams.set("api_key", cfg.secrets.openalex);
    const j = await client.json(u.toString());
    const results = j.results || [];
    out.push(...results.map(x => x.display_name).filter(Boolean));
    cursor = j.meta && j.meta.next_cursor;
    if (!cursor || results.length === 0) break;
  }
  return out;
}

export async function collect({ client, cfg }) {
  const data = {}, errors = {};
  const job = async (name, fn) => { try { return await fn(); } catch (e) { errors[name] = e.message; return null; } };

  const byYear = await job("oaByYear", () => group(client, cfg, "publication_year"));
  if (byYear) {
    data.oaByYear = byYear.groups.filter(g => /^\d{4}$/.test(String(g.key)));
    data.oaTotal = byYear.total;
  }
  const bySource = await job("oaBySource", () => group(client, cfg, "primary_location.source.id", 10));
  if (bySource) data.oaBySource = bySource.groups;
  const byInst = await job("oaByInst", () => group(client, cfg, "institutions.id", 10));
  if (byInst) data.oaByInst = byInst.groups;

  const byCountry = await job("oaByCountry", () => group(client, cfg, "institutions.country_code", 10));
  if (byCountry) {
    data.oaByCountry = byCountry.groups.map(g => ({ code: codeFromKey(g.key), name: g.name, count: g.count }));
    // 分组合计与全库总数一致，直接作为占比分母，避免“Top N 内部占比”误导
    data.oaTotal = data.oaTotal || byCountry.total;
  }

  const journalBig = await job("oaByJournalBig", () => group(client, cfg, "primary_location.source.id", 12));
  if (journalBig) data.oaByJournalBig = journalBig.groups;
  const topicBig = await job("oaByTopicBig", () => group(client, cfg, "primary_topic.field.id", 12));
  if (topicBig) data.oaByTopicBig = topicBig.groups;
  const kwBig = await job("oaByKeywordsBig", () => group(client, cfg, "keywords.id", 12));
  if (kwBig) data.oaByKeywordsBig = kwBig.groups;

  const tt = await job("oaTitles", () => titles(client, cfg));
  if (tt) data.oaTitles = tt;
  return { data, errors };
}