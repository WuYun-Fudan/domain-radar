// src/store.mjs — ISO 周计算与数据持久化
// 约定：一周 = 上周一 ~ 上周日（完整自然周），周标签取“窗口自身”的 ISO 周，避免错位一周
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

/** 配置指纹：领域或检索式一变，历史与缓存都必须隔离，否则会把两个领域的数据混成一条趋势 */
export function configFingerprint(cfg) {
  const raw = JSON.stringify({
    domain: cfg.domain,
    startYear: cfg.startYear,
    weeklyMetric: cfg.weeklyMetric || "edat",
    queries: cfg.queries || {}
  });
  return crypto.createHash("sha1").update(raw).digest("hex").slice(0, 12);
}

/** 历史是否属于当前配置。无指纹的旧文件用 domain 兜底判断 */
export function historyMatches(history, cfg) {
  if (!history || !Array.isArray(history.weeks)) return false;
  if (history.domain && history.domain !== cfg.domain) return false;
  if (history.fingerprint && history.fingerprint !== configFingerprint(cfg)) return false;
  return true;
}

export const DAY = 864e5;
export const toISODate = d => new Date(d).toISOString().slice(0, 10);

/** ISO 8601 周标签（YYYY-Www），按 UTC 计算，跨年边界正确 */
export function isoWeek(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);            // 移到本周四，周四决定所属年份
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / DAY + 1) / 7);
  return d.getUTCFullYear() + "-W" + String(week).padStart(2, "0");
}

/** 最近一个“完整”自然周（周一~周日）。周一运行 → 上周一~上周日 */
export function lastCompleteWeek(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dow = d.getUTCDay() || 7;                    // 1=周一 … 7=周日
  const end = new Date(d);
  end.setUTCDate(d.getUTCDate() - dow);              // 倒退到上周日
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - 6);
  return { start: toISODate(start), end: toISODate(end) };
}

/** 由周标签反推该周的起止日期（用于补采历史周） */
export function weekWindowFromLabel(label) {
  const m = /^(\d{4})-W(\d{2})$/.exec(String(label));
  if (!m) throw new Error("周标签格式应为 YYYY-Www，收到：" + label);
  const year = Number(m[1]), week = Number(m[2]);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Dow = jan4.getUTCDay() || 7;
  const week1Monday = new Date(jan4);
  week1Monday.setUTCDate(jan4.getUTCDate() - (jan4Dow - 1));
  const start = new Date(week1Monday);
  start.setUTCDate(week1Monday.getUTCDate() + (week - 1) * 7);
  const end = new Date(start);
  end.setUTCDate(start.getUTCDate() + 6);
  return { start: toISODate(start), end: toISODate(end) };
}

/** 窗口对应的周标签：取窗口末日的 ISO 周（末日是周日，正是该周本身） */
export function labelFromWindow(window) {
  return isoWeek(new Date(window.end + "T00:00:00Z"));
}

/** 找出历史序列中缺失的周标签（只报告首尾之间的缺口） */
export function missingWeeks(labels) {
  const sorted = [...new Set(labels)].sort();
  if (sorted.length < 2) return [];
  const have = new Set(sorted);
  const out = [];
  const cur = new Date(weekWindowFromLabel(sorted[0]).start + "T00:00:00Z");
  const last = weekWindowFromLabel(sorted[sorted.length - 1]).start;
  while (toISODate(cur) <= last) {
    const label = isoWeek(cur);
    if (!have.has(label)) out.push(label);
    cur.setUTCDate(cur.getUTCDate() + 7);
  }
  return out;
}

/* ---------- 文件读写 ---------- */
export function readJson(file, fallback = null) {
  if (!existsSync(file)) return fallback;
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return fallback; }
}

export function writeJson(file, data) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 1));
}

export function paths(rootDir) {
  const data = path.join(rootDir, "data");
  return {
    data,
    history: path.join(data, "history.json"),
    snapshots: path.join(data, "snapshots"),
    cache: path.join(data, "cache"),
    report: path.join(rootDir, "report"),
    snapshot: label => path.join(data, "snapshots", label + ".json"),
    weeklyReport: label => path.join(rootDir, "report", "weekly", label + ".html")
  };
}

/** 按周 upsert：同一周重跑覆盖，不产生重复记录 */
export function upsertWeek(history, entry) {
  const weeks = Array.isArray(history.weeks) ? history.weeks : [];
  const i = weeks.findIndex(w => w.week === entry.week);
  if (i >= 0) weeks[i] = entry; else weeks.push(entry);
  weeks.sort((a, b) => (a.week < b.week ? -1 : 1));
  return { ...history, weeks };
}

/** 历史中早于当前周的条目（环比比较的正确对象） */
export function weeksBefore(history, label) {
  const weeks = Array.isArray(history.weeks) ? history.weeks : [];
  return weeks.filter(w => w.week < label).sort((a, b) => (a.week < b.week ? -1 : 1));
}