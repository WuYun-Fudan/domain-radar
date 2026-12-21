// src/sources/pubmed.mjs — NCBI E-utilities
import { HttpError } from "../http.mjs";

const BASE = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";

function withIdentity(url, cfg) {
  const u = new URL(url);
  u.searchParams.set("tool", "domain-radar");
  if (cfg.contactEmail) u.searchParams.set("email", cfg.contactEmail);
  if (cfg.secrets.ncbi) u.searchParams.set("api_key", cfg.secrets.ncbi);
  return u.toString();
}

const dash = d => String(d).replace(/-/g, "/");

/** datetype: pdat=出版日期 / edat=入库日期。周度增量用 edat，月度合刊不会造成假尖峰 */
export async function esearch(client, cfg, { q, from, to, retmax = 0, sort = "", datetype = "pdat" }) {
  const u = BASE + "esearch.fcgi?db=pubmed&retmode=json&retmax=" + retmax +
    "&datetype=" + datetype + "&mindate=" + dash(from) + "&maxdate=" + dash(to) +
    "&term=" + encodeURIComponent(q) + (sort ? "&sort=" + encodeURIComponent(sort) : "");
  const j = await client.json(withIdentity(u, cfg), { retryQuota: true });
  const r = j && j.esearchresult;
  if (!r) throw new HttpError("PubMed 响应缺少 esearchresult", { kind: "parse" });
  return { count: Number(r.count) || 0, ids: r.idlist || [] };
}

export async function esummary(client, cfg, ids) {
  if (!ids || !ids.length) return [];
  const u = BASE + "esummary.fcgi?db=pubmed&retmode=json&id=" + ids.join(",");
  const j = await client.json(withIdentity(u, cfg), { retryQuota: true });
  return ids
    .map(id => j && j.result && j.result[id])
    .filter(x => x && x.uid)
    .map(x => ({ pmid: x.uid, title: x.title || "", journal: x.source || "", date: x.pubdate || "" }));
}

/** 年度发文量：历史年份基本不变，走缓存，只每次刷新当前年 */
async function annualSeries(client, cfg, cache, currentYear) {
  const cached = (cache && cache.get && cache.get("pubmed-annual")) || {};
  const years = {};
  const startYear = cfg.startYear;
  const out = { ...(cached.years || {}) };
  for (let y = startYear; y <= currentYear; y++) {
    if (typeof out[y] === "number" && y < currentYear) { years[y] = out[y]; continue; }   // 历史年份不重算
    try {
      const r = await esearch(client, cfg, { q: cfg.queries.pubmed, from: y + "-01-01", to: y + "-12-31" });
      years[y] = r.count;
    } catch (e) {
      // 单年失败不拖垮整条曲线：有缓存就用缓存，没有就跳过该年
      if (typeof out[y] === "number") years[y] = out[y];
    }
  }
  if (!Object.keys(years).length) throw new HttpError("年度序列全部失败", { kind: "quota" });
  // 只缓存已完结年份：当年还在增长，缓存下来会让明年拿到偏低的旧值
  if (cache && cache.set) {
    const complete = {};
    for (const [y, v] of Object.entries(years)) if (Number(y) < currentYear) complete[y] = v;
    cache.set("pubmed-annual", { years: complete, updatedAt: new Date().toISOString() });
  }
  return years;
}

export async function collect({ client, cfg, window, cache, recentLimit = 100 }) {
  const data = {}, errors = {};
  const Q = cfg.queries.pubmed;
  const metric = cfg.weeklyMetric === "pdat" ? "pdat" : "edat";
  const year = Number(window.end.slice(0, 4));

  try {
    data.pubmedWeek = (await esearch(client, cfg, { q: Q, from: window.start, to: window.end, datetype: metric })).count;
  } catch (e) { errors.pubmedWeek = e.message; }

  try {
    const { ids } = await esearch(client, cfg, { q: Q, from: window.start, to: window.end, retmax: recentLimit, sort: "pub+date", datetype: metric });
    data.pubmedRecent = await esummary(client, cfg, ids);
  } catch (e) { errors.pubmedRecent = e.message; }

  try {
    data.pubmedByYear = await annualSeries(client, cfg, cache, year);
  } catch (e) { errors.pubmedByYear = e.message; }

  data.pubmedDatetype = metric;
  return { data, errors };
}