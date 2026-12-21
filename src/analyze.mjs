// src/analyze.mjs — 统计与洞察（纯函数，无 I/O）
const round = (n, d = 2) => (Number.isFinite(n) ? Math.round(n * 10 ** d) / 10 ** d : null);
export const num = x => (typeof x === "number" && Number.isFinite(x) ? x : null);

const firstNumber = (...vals) => {
  for (const v of vals) if (typeof v === "number" && Number.isFinite(v)) return v;
  return null;
};

/** 从周记录中稳健取出三个核心指标（兼容历史快照的多种写法） */
export function metricsOf(week) {
  const w = week || {};
  const c = w.counts || {};
  return {
    pubmed: firstNumber(c.pubmedWeek, c.pubmed, w.pubmedWeek, w.pubmedCount),
    epmc: firstNumber(c.epmcWeek, c.epmc, c.europepmc, w.epmcWeek),
    trials: firstNumber(c.ctWeek, c.trials, c.trialStarts, w.trialStarts)
  };
}

export const METRICS = ["pubmed", "epmc", "trials"];
/* 指标口径版本：改动统计口径（如 pdat→edat、检索范围）时递增，跨版本的历史周不参与环比 */
export const METRICS_VERSION = 2;

export function ratio(cur, base) {
  if (cur == null || base == null) return null;
  if (base === 0) return cur > 0 ? Infinity : null;
  return round(cur / base, 2);
}

export function arrowOf(r) {
  if (r == null) return "";
  if (r === Infinity) return "↑";
  if (r > 1.05) return "↑";
  if (r < 0.95) return "↓";
  return "→";
}

/**
 * 周环比：weeksBefore 必须是“早于本周”的历史（不含本周），否则会自己比自己，恒为 1×。
 */
export function compareWeeks(current, weeksBefore) {
  const cur = metricsOf(current);
  const all = Array.isArray(weeksBefore) ? weeksBefore : [];
  const prev = all.filter(w => (w.metricsVersion || 1) === METRICS_VERSION);
  if (!prev.length) {
    return {
      note: all.length ? "历史周采集口径与本周不同，暂不计算环比" : "首周无对比",
      current: cur, vsLastWeek: {}, vs4wAvg: {}, samples: 0
    };
  }
  const lastWeek = prev[prev.length - 1];
  const window4 = prev.slice(-4);
  const vsLastWeek = {}, vs4wAvg = {};
  for (const key of METRICS) {
    const prevVal = metricsOf(lastWeek)[key];
    const rPrev = ratio(cur[key], prevVal);
    vsLastWeek[key] = { lastWeek: prevVal, ratio: rPrev, arrow: arrowOf(rPrev) };

    const vals = window4.map(w => metricsOf(w)[key]).filter(v => v != null);
    const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    const rAvg = ratio(cur[key], avg);
    vs4wAvg[key] = { avg: avg == null ? null : round(avg, 1), ratio: rAvg, arrow: arrowOf(rAvg), samples: vals.length };
  }
  return { note: "", current: cur, vsLastWeek, vs4wAvg, samples: window4.length };
}

const keywordName = k => (k && (k.name || k.keyword)) || String(k || "");

/** 本周首次进入榜单的关键词：对比对象是“本周之前”的历史，不能包含本周自己 */
export function newKeywords(currentKeywords, weeksBefore) {
  const cur = (currentKeywords || []).map(keywordName).filter(Boolean);
  const seen = new Set();
  for (const w of weeksBefore || []) {
    for (const k of w.keywordsTop || []) seen.add(keywordName(k));
  }
  return cur.filter(k => !seen.has(k)).map(keyword => ({ keyword }));
}

/**
 * 年度同比：只对“完整年”计算增速。当年尚未结束，直接与上一整年比会低估增速。
 */
export function annualGrowth(byYear, currentYear) {
  const rows = Object.entries(byYear || {})
    .map(([year, count]) => ({ year: Number(year), count: Number(count) }))
    .filter(r => Number.isFinite(r.year) && Number.isFinite(r.count))
    .sort((a, b) => a.year - b.year);
  return rows.map((r, i) => {
    const prev = i > 0 ? rows[i - 1] : null;
    const partial = r.year >= currentYear;
    const growth = prev && !partial && prev.count > 0 ? round(((r.count - prev.count) / prev.count) * 100, 1) : null;
    return { ...r, growth, partial };
  });
}

/** 期相占比：分母为各期相之和 */
export function phaseShares(phases, labels = {}, base = null) {
  const entries = Object.entries(phases || {}).map(([k, v]) => ({ phase: k, label: labels[k] || k, count: Number(v) || 0 }));
  const sum = entries.reduce((a, b) => a + b.count, 0);
  // 分母优先用“全部相关试验数”：只有部分试验标注了期相，用已标注之和会让占比虚高
  const total = Number(base) > 0 ? Number(base) : sum;
  return entries
    .map(e => ({ ...e, share: total ? round((e.count / total) * 100, 1) : null }))
    .sort((a, b) => b.count - a.count);
}

/** 国家占比：分母为全库命中总数（不是 Top N 之和） */
export function countryShares(countries, total) {
  return (countries || [])
    .map(c => ({ ...c, share: total ? round((c.count / total) * 100, 1) : null }))
    .sort((a, b) => b.count - a.count);
}

/** 生成“本周自动解读”的要点列表 */
export function summarize({ comparison, keywordMovers, annual, phaseRows, countryRows, errors, missing }) {
  const out = [];
  const c = comparison.current || {};
  const bits = [];
  if (c.pubmed != null) bits.push("PubMed 新入库 " + c.pubmed + " 篇");
  if (c.epmc != null) bits.push("EuropePMC " + c.epmc + " 条");
  if (c.trials != null) bits.push("新启动试验 " + c.trials + " 项");
  if (bits.length) out.push("本周收录：" + bits.join("、") + "。");

  const pw = comparison.vsLastWeek || {};
  const trendBits = METRICS
    .filter(k => pw[k] && pw[k].ratio != null && Number.isFinite(pw[k].ratio))
    .map(k => ({
      pubmed: "文献", epmc: "EuropePMC", trials: "试验"
    }[k] + pw[k].arrow + " " + Math.round(Math.abs(pw[k].ratio - 1) * 100) + "%"));
  if (trendBits.length) out.push("环比上周：" + trendBits.join("，") + "。");
  else if (comparison.note) out.push(comparison.note + "。");

  const complete = (annual || []).filter(r => !r.partial && r.growth != null);
  if (complete.length) {
    const last = complete[complete.length - 1];
    out.push("最近一个完整年（" + last.year + "）发文同比 " + (last.growth >= 0 ? "+" : "") + last.growth + "%。");
  }
  const topPhase = (phaseRows || [])[0];
  const phased = (phaseRows || []).reduce((a, b) => a + b.count, 0);
  if (topPhase && topPhase.share != null && phased > 0) {
    out.push("临床试验期相最多的是 " + topPhase.label + "，占全部相关试验的 " + topPhase.share + "%（" + phased + " 项标注了期相）。");
  }
  const topCountry = (countryRows || [])[0];
  if (topCountry && topCountry.share != null) out.push("发文归属地以 " + topCountry.name + " 居首，占全库 " + topCountry.share + "%。");
  if ((keywordMovers || []).length) out.push("本周新晋高频词：" + keywordMovers.map(m => m.keyword).join("、") + "。");
  if ((missing || []).length) out.push("历史缺周：" + missing.join("、") + "（该周未运行采集，趋势图存在缺口）。");
  if ((errors || []).length) out.push("本次未取到：" + errors.join("、") + "，相关数字可能偏低。");
  return out.slice(0, 6);
}
