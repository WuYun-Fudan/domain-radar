// src/wizard.mjs — 配置向导的纯逻辑（可单测，不碰终端）
export function parseTerms(input) {
  return String(input || "")
    .split(/[,;，；]/)
    .map(s => s.trim().replace(/^"+|"+$/g, "").replace(/\s+/g, " "))
    .filter(Boolean)
    .slice(0, 6);
}

/** 由一组英文检索词拼出各数据源各自的检索式 */
export function buildQueries(terms) {
  const list = terms.length ? terms : ["unnamed topic"];
  const quoted = list.map(t => '"' + t + '"');
  return {
    pubmed: "(" + quoted.map(q => q + "[tiab]").join(" OR ") + ")",
    epmc: "(" + list.join(" OR ") + ")",
    openalex: quoted.join("|"),
    ctgov: quoted.join(" OR "),
    gdelt: quoted.join(" OR ") + " sourcelang:english",
    sec: quoted[0],
    arxiv: list[0]
  };
}

/** 判断周命中量是否落在可观测区间 */
export function verdict(n) {
  if (n == null || !Number.isFinite(n)) return { level: "unknown", text: "无法连接 PubMed，跳过体量检查" };
  if (n < 20) return { level: "narrow", text: "偏窄：每周只有 " + n + " 条，建议加同义词或去掉限定词" };
  if (n <= 500) return { level: "good", text: "合适：每周 " + n + " 条，落在推荐区间 20–500" };
  if (n <= 2000) return { level: "wide", text: "偏宽：每周 " + n + " 条，趋势容易被噪声淹没，建议加 AND 限定" };
  return { level: "toowide", text: "太宽：每周 " + n + " 条，几乎没有区分度，建议收窄检索式" };
}
