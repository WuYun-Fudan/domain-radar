// src/report.mjs — 把采集结果与统计洞察组装成静态页面
import * as R from "./render.mjs";
import { keywords, classify, classifyDisease, dropQueryTerms, TOP_JOURNALS, whatItDoes } from "./text.mjs";
import { phaseShares, countryShares, num, compareWeeks, newKeywords, annualGrowth, summarize } from "./analyze.mjs";
import { METRICS_VERSION } from "./analyze.mjs";
import { missingWeeks } from "./store.mjs";

export const PHASE_LABELS = { EARLY_PHASE1: "I期(早期)", PHASE1: "I期", PHASE2: "II期", PHASE3: "III期", PHASE4: "IV期" };

const fmtN = x => (typeof x === "number" ? x.toLocaleString("en-US") : "—");

const link = (href, text) => {
  const u = R.safeUrl(href);
  return u ? '<a href="' + R.esc(u) + '" target="_blank" rel="noopener noreferrer">' + R.esc(text) + "</a>" : R.esc(text);
};

function tally(items, keyOf) {
  const o = {};
  for (const it of items || []) {
    const k = keyOf(it);
    if (!k) continue;
    o[k] = (o[k] || 0) + 1;
  }
  return o;
}

const toRows = obj => Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));

/* ---------- 派生统计 ---------- */
export function derive({ cfg, snapshot: S, history, weekLabel }) {
  const art = S.pubmedRecent || [];
  const oaTitles = S.oaTitles || [];

  const journalCnt = tally(art, a => a.journal);
  const topicCnt = tally(art, a => classify(a.title));
  const diseaseCnt = {};
  for (const a of art) for (const d of classifyDisease(a.title)) diseaseCnt[d] = (diseaseCnt[d] || 0) + 1;

  const kwRaw = keywords([...oaTitles, ...art.map(a => a.title)]);
  const queryAll = [cfg.queries.pubmed, cfg.queries.openalex].filter(Boolean).join(" ");
  const kwClean = dropQueryTerms(kwRaw, queryAll);
  const fallback = history.weeks.slice().reverse().find(w => (w.keywordsTop || []).length);
  const kw = kwClean.length ? kwClean : (fallback ? fallback.keywordsTop.map(k => ({ name: k.name || k.keyword, count: k.count || 0 })) : []);

  const current = { counts: { pubmedWeek: num(S.pubmedWeek), epmcWeek: num(S.epmcWeek), ctWeek: num(S.ctWeek) } };
  const weeksBefore = history.weeks.filter(w => w.week < weekLabel);
  const comparison = compareWeeks(current, weeksBefore);
  const movers = newKeywords(kw, weeksBefore);
  const currentYear = Number(String(weekLabel).slice(0, 4));
  const annual = annualGrowth(S.pubmedByYear || {}, currentYear);
  const phaseRows = phaseShares(S.ctPhases || {}, PHASE_LABELS, num(S.ctTotal));
  const countryRows = countryShares(S.oaByCountry || [], S.oaTotal || null);
  const missing = missingWeeks([...history.weeks.map(w => w.week), weekLabel]);

  const spotItems = art.filter(a => TOP_JOURNALS.test(a.journal || "")).map(a => ({
    journal: a.journal, date: a.date, title: a.title, tags: [classify(a.title)],
    href: "https://pubmed.ncbi.nlm.nih.gov/" + a.pmid + "/", note: whatItDoes(a.title)
  }));

  return {
    art, journalCnt, topicCnt, diseaseCnt, kw, kwIsSample: kwClean.length === 0 && kw.length > 0,
    kwSampleSize: oaTitles.length + art.length,
    comparison, movers, annual, phaseRows, countryRows, missing, spotItems,
    gdeltN: ((S.gdeltWeek && S.gdeltWeek.articles) || []).length,
    sponsors: toRows(tally(S.ctRecent || [], c => (c.sponsor || "").trim())).slice(0, 8)
  };
}

/* ---------- 历史快照（写入 history.json 的最小集） ---------- */
export function buildEntry({ weekLabel, S, derived, status }) {
  return {
    week: weekLabel,
    window: S.week,
    collectedAt: S.collectedAt,
    metricsVersion: METRICS_VERSION,
    datetype: S.pubmedDatetype || "edat",
    counts: {
      pubmedWeek: num(S.pubmedWeek) || 0,
      epmcWeek: num(S.epmcWeek) || 0,
      ctWeek: num(S.ctWeek) || 0,
      gdelt: derived.gdeltN,
      arxiv: (S.arxiv && S.arxiv.total) || 0
    },
    totals: {
      pubmedSinceStart: Object.values(S.pubmedByYear || {}).reduce((a, b) => a + b, 0),
      openalex: S.oaTotal || null,
      trials: num(S.ctTotal)
    },
    keywordsTop: derived.kw.slice(0, 10),
    journals: derived.journalCnt,
    topics: derived.topicCnt,
    diseases: derived.diseaseCnt,
    sources: status
  };
}

/* ---------- 通用卡片 ---------- */
function statusCard({ status, errors, sources }) {
  const disabled = Object.entries(sources || {}).filter(([, v]) => v === false).map(([k]) => k);
  const rows = Object.entries(status).map(([name, st]) => {
    const prefix = { pubmed: "pubmed", openalex: "oa", clinicaltrials: "ct", europepmc: "epmc", gdelt: "gdelt", sec: "sec", arxiv: "arxiv" }[name] || name;
    const key = Object.keys(errors || {}).find(k => k.toLowerCase().startsWith(prefix));
    const label = { ok: "正常", partial: "部分字段失败", failed: "失败" }[st] || st;
    return [R.esc(name), R.esc(label), R.esc(key ? errors[key] : "")];
  }).concat(disabled.map(name => [R.esc(name), R.esc("已停用"), R.esc("该领域不适用，可在 config.json 的 sources 中开启")]));
  return R.table(["数据源", "状态", "说明"], rows, { title: "采集状态", note: "数据源失败时对应卡片自动降级，并在注脚标明口径", id: "status" });
}

function weeklySeriesCard(history, missing) {
  const points = history.weeks.map(w => ({ x: w.week.replace(/^\d{4}-/, ""), y: (w.counts && w.counts.pubmedWeek) || 0 }));
  return R.line([{ name: "每周新入库文献", points }], {
    title: "周度新增文献",
    note: "按入库日期（edat）统计，避免月度合刊把某些周放大 3–4 倍" + (missing.length ? " · 缺周：" + missing.join("、") : "")
  });
}

function annualTrendCard(S, annual) {
  const oa = Object.fromEntries((S.oaByYear || []).map(g => [String(g.key), g.count]));
  const pubmedSeries = { name: "PubMed（出版年）", points: annual.map(r => ({ x: String(r.year), y: r.count })) };
  const oaSeries = { name: "OpenAlex（出版年）", points: annual.map(r => ({ x: String(r.year), y: oa[String(r.year)] || 0 })) };
  const hasOa = Object.keys(oa).length > 0;
  return R.line(hasOa ? [pubmedSeries, oaSeries] : [pubmedSeries], {
    title: "年度发文趋势", dualAxis: hasOa, height: 210, id: "trend",
    note: "两源口径与覆盖不同（OpenAlex 早期收录稀疏），左右刻度互相独立，勿跨线比高低" +
      (annual.some(r => r.partial) ? " · 当年未完结，仅作进行中参考" : "")
  });
}

/* ---------- 页面 ---------- */
export function renderPages({ cfg, snapshot: S, history, derived, weekLabel, genAt, errors, status }) {
  const d = derived;
  const startYear = cfg.startYear;
  const sumPubmed = Object.values(S.pubmedByYear || {}).reduce((a, b) => a + b, 0);
  const oaTotal = S.oaTotal || null;

  const deltaOf = key => {
    const row = (d.comparison.vsLastWeek || {})[key];
    if (!row || !row.arrow || row.ratio == null || !Number.isFinite(row.ratio)) return null;
    return {
      arrow: row.arrow,
      pct: Math.abs((row.ratio - 1) * 100),
      dir: row.arrow === "↑" ? "up" : row.arrow === "↓" ? "down" : "flat",
      sub: row.lastWeek == null ? "上周无数据" : "上周 " + fmtN(row.lastWeek)
    };
  };

  const summary = summarize({
    comparison: d.comparison, keywordMovers: d.movers, annual: d.annual,
    phaseRows: d.phaseRows, countryRows: d.countryRows,
    errors: Object.keys(errors || {}), missing: d.missing
  });

  // 不同领域适用范围不同：没有临床试验的领域（方法学、工程、社科等）不展示试验相关指标
  const hasTrials = (cfg.sources || {}).clinicaltrials !== false;
  const kpiItems = [
    { label: "本周新入库文献（PubMed）", value: fmtN(num(S.pubmedWeek)), sub: S.week.start + " ~ " + S.week.end, delta: deltaOf("pubmed") }
  ];
  if (hasTrials) kpiItems.push({ label: "本周新启动试验", value: fmtN(num(S.ctWeek)), sub: "StartDate 落在本周；月首批量登记会使单周偏高", delta: deltaOf("trials") });
  if ((cfg.sources || {}).europepmc !== false) kpiItems.push({ label: "本周 EuropePMC 收录", value: fmtN(num(S.epmcWeek)), sub: "同窗口", delta: deltaOf("epmc") });
  kpiItems.push({ label: startYear + " 年起累计文献", value: fmtN(sumPubmed), sub: "PubMed Title/Abstract" });
  if (hasTrials) kpiItems.push({ label: "相关临床试验总数", value: fmtN(num(S.ctTotal)), sub: "标题或干预名命中" });
  if ((cfg.sources || {}).gdelt !== false) kpiItems.push({ label: "本周新闻样本", value: fmtN(d.gdeltN), sub: "GDELT" });

  const kpis = '<div id="top" style="grid-column:1/-1">' +
    R.banner(summary, "本周自动解读") +
    R.kpiCards(kpiItems) + "</div>";

  const bigJournal = R.sharebar((S.oaByJournalBig || []).map(g => ({ name: g.name, count: g.count })), {
    title: "📰 期刊分布（全库累计）", base: oaTotal, id: "full",
    note: oaTotal ? "OpenAlex 全库 " + fmtN(oaTotal) + " 篇的分组统计" : "OpenAlex 本次未取到，暂用逐周累计样本"
  });
  const bigTopic = R.sharebar((S.oaByTopicBig || []).map(g => ({ name: g.name, count: g.count })), {
    title: "🧪 研究主题构成（全库累计）", base: oaTotal, note: "OpenAlex 主题体系（primary_topic.field）"
  });
  const bigKeyword = R.sharebar(dropQueryTerms((S.oaByKeywordsBig || []).map(g => ({ name: g.name, count: g.count })), [cfg.queries.pubmed, cfg.queries.openalex].filter(Boolean).join(" ")), {
    title: "🔑 高频关键词（全库累计）", base: oaTotal,
    note: "OpenAlex 关键词分组统计；已剔除检索式本身的词，避免“热点=检索词”的循环"
  });

  const aggField = field => {
    const o = {};
    for (const w of history.weeks) for (const [k, v] of Object.entries(w[field] || {})) o[k] = (o[k] || 0) + v;
    return toRows(o);
  };
  const diseaseRows = aggField("diseases");
  const weeklyJournal = toRows(d.journalCnt);
  const weeklyTopic = toRows(d.topicCnt);


  const litRows = d.art.map(p => [R.esc(p.date), link("https://pubmed.ncbi.nlm.nih.gov/" + p.pmid + "/", p.pmid), R.esc(R.trunc(p.title, 92)), R.esc(p.journal)]);
  const trialRows = (S.ctRecent || []).map(c => [R.esc(c.start), link("https://clinicaltrials.gov/study/" + c.nct, c.nct), R.esc(R.trunc(c.title, 76)), R.esc(c.phase), R.esc(R.trunc(c.sponsor, 24))]);
  const phasedSum = d.phaseRows.reduce((a, b) => a + b.count, 0);
  const trialPhaseCard = R.sharebar(d.phaseRows.map(p => ({ name: p.label, count: p.count })), {
    title: "试验期相占比", base: num(S.ctTotal),
    note: phasedSum === 0
      ? "该领域没有标注期相的试验（观察性研究与非临床领域通常不标期相）"
      : "占比分母为全部相关试验 " + fmtN(num(S.ctTotal)) + "；其中有 " + fmtN(phasedSum) + " 项标注了期相，其余未标注"
  });
  const sponsorCard = R.sharebar(d.sponsors, { title: "🏛 近期启动试验牵头方", note: "ClinicalTrials.gov 近期启动样本" });
  const trialTable = R.table(["启动", "编号", "标题", "期相", "牵头方"], trialRows, { title: "近期启动的临床试验" });

  const newsRows = ((S.gdeltWeek && S.gdeltWeek.articles) || []).slice(0, 12).map(a => [R.esc((a.seendate || "").slice(0, 8)), link(a.url || "", R.trunc(a.title || "", 70)), R.esc(a.domain || "")]);
  const arxivRows = ((S.arxiv && S.arxiv.entries) || []).map(a => [R.esc(a.date), link(a.link, R.trunc(a.title, 84))]);

  const cards = [
    kpis,
    R.badges(d.movers, { title: "🆕 新晋高频关键词", note: "本期首次进入榜单的词（对比本周之前的所有周）" }),
    (d.spotItems.length ? R.spotlight(d.spotItems, { title: "⭐ 顶刊聚焦 · 本周重点文献" }) : ""),
    bigJournal,
    bigTopic,
    bigKeyword,
    R.sharebar(diseaseRows.slice(0, 10), { title: "🩺 疾病/适应症构成（逐周累计样本）", note: "按标题词典归类，一篇可计入多类" }),
    R.sharebar(weeklyJournal, { title: "📄 本周发文期刊（样本）", note: "本周入库最新 " + d.art.length + " 篇", base: d.art.length, maxN: 8, id: "week" }),
    R.sharebar(weeklyTopic, { title: "🧪 本周文章主题（样本）", note: "标题规则归类，一篇只计一类", base: d.art.length }),
    R.sharebar(d.kw.slice(0, 10), { title: "🔑 高频关键词（标题样本）", base: d.kwSampleSize, note: d.kwIsSample ? "OpenAlex 本次样本不足，沿用最近一期榜单" : "近90天 OpenAlex 标题 + 本周文献标题，共 " + d.kwSampleSize + " 条；占比=含该词的标题比例" }),
    ...(hasTrials ? [trialPhaseCard] : []),
    R.sharebar(d.countryRows.slice(0, 5).map(c => ({ name: c.name, count: c.count })), { title: "国家/地区研究占比 Top5", base: oaTotal, note: "按 OpenAlex 论文归属国" }),
    ...(hasTrials ? [sponsorCard] : []),
    annualTrendCard(S, d.annual),
    weeklySeriesCard(history, d.missing),
    R.hbar((S.oaBySource || []).map(g => ({ name: g.name, count: g.count })), { title: "期刊/来源 Top 10（OpenAlex）" }),
    R.hbar((S.oaByInst || []).map(g => ({ name: g.name, count: g.count })), { title: "机构 Top 10（OpenAlex）" }),
    R.hbar(d.countryRows.slice(0, 10).map(c => ({ name: c.name, count: c.count })), { title: "国家/地区 Top 10（OpenAlex）" }),
    R.hbar(Object.entries(S.secByYear || {}).map(([y, c]) => ({ name: y + "年", count: c })), { title: "上市公司披露文件年度提及（SEC）" }),
    R.line([{
      name: "新闻热度指数",
      points: ((S.gdeltTimeline && S.gdeltTimeline.timeline && S.gdeltTimeline.timeline[0] && S.gdeltTimeline.timeline[0].data) || [])
        .filter((x, i) => i % 3 === 0)
        .map(x => ({ x: String(x.date).slice(4, 6) + "/" + String(x.date).slice(6, 8), y: Number(x.value) || 0 }))
    }], { title: "全球新闻热度（近90天，GDELT）", note: "GDELT 为可选源，接口限流较严" }),
    R.table(["日期", "PMID", "标题", "期刊"], litRows, { title: "本周新文献（" + S.week.start + " ~ " + S.week.end + "）", maxN: 30, id: "detail" }),
    ...(hasTrials ? [trialTable] : []),
    R.table(["日期", "标题", "来源"], newsRows, { title: "本周新闻样本（GDELT）" }),
    R.table(["日期", "标题"], arxivRows, { title: "arXiv 最新（方法/工具）" }),
    statusCard({ status, errors, sources: cfg.sources })
  ];

  const subline = "领域：" + cfg.domain + " · 统计窗口 " + S.week.start + " ~ " + S.week.end +
    " · 周标签 " + weekLabel + " · 生成于 " + genAt + " · 每周自动更新";
  const footer = "数据源：PubMed E-utilities / OpenAlex / EuropePMC / ClinicalTrials.gov v2 / GDELT / SEC EDGAR / arXiv（均为公开免费接口）· 纯静态页面，可离线查看";

  const NAV = [
    { id: "top", label: "速览" }, { id: "full", label: "全库分布" }, { id: "week", label: "本周" },
    { id: "trend", label: "趋势" }, { id: "detail", label: "明细" }, { id: "status", label: "采集状态" }
  ];
  const indexHtml = R.page(cfg.domain + " · 领域雷达（累计视图）", cards, { subline, footer, nav: NAV });

  const weeklyCards = [
    R.banner(summary, "本周速览"),
    R.badges(d.movers, { title: "🆕 新晋高频关键词" }),
    (d.spotItems.length ? R.spotlight(d.spotItems, { title: "⭐ 顶刊聚焦" }) : ""),
    R.sharebar(weeklyJournal, { title: "📰 本周发文期刊", note: "样本 " + d.art.length + " 篇", maxN: 8 }),
    R.sharebar(weeklyTopic, { title: "🧪 本周主题构成", note: "标题规则归类" }),
    R.sharebar(diseaseRows.slice(0, 10), { title: "🩺 本周疾病/适应症", note: "一篇可计入多类" }),
    R.sharebar(d.kw.slice(0, 10), { title: "🔑 高频关键词", base: d.kwSampleSize, note: "标题样本 " + d.kwSampleSize + " 条" }),
    R.table(["日期", "PMID", "标题", "期刊"], litRows, { title: "本周新文献", maxN: 30 }),
    ...(hasTrials ? [trialTable] : []),
    R.table(["日期", "标题", "来源"], newsRows, { title: "本周新闻样本" }),
    statusCard({ status, errors, sources: cfg.sources })
  ];
  const weeklyHtml = R.page(cfg.domain + " · 周报 " + weekLabel, weeklyCards, { subline, footer });

  return { indexHtml, weeklyHtml, summary };
}
