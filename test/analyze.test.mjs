import { test } from "node:test";
import assert from "node:assert/strict";
import { compareWeeks, newKeywords, annualGrowth, phaseShares, countryShares, metricsOf, METRICS_VERSION } from "../src/analyze.mjs";

const week = (label, pubmed, epmc, trials, extra = {}) => ({
  week: label,
  metricsVersion: METRICS_VERSION,
  counts: { pubmedWeek: pubmed, epmcWeek: epmc, ctWeek: trials },
  ...extra
});

test("metricsOf 兼容多种历史写法", () => {
  assert.deepEqual(metricsOf({ counts: { pubmedWeek: 10, epmcWeek: 5, ctWeek: 2 } }), { pubmed: 10, epmc: 5, trials: 2 });
  assert.deepEqual(metricsOf({ counts: { pubmed: 7 }, pubmedCount: 99 }), { pubmed: 7, epmc: null, trials: null });
});

test("环比比较的是上一周，不能是自己（回归：自比恒为 1×）", () => {
  const cur = week("2026-W51", 334, 77, 11);
  const before = [week("2026-W49", 358, 80, 72), week("2026-W50", 355, 84, 8)];
  const r = compareWeeks(cur, before);
  assert.equal(r.vsLastWeek.pubmed.lastWeek, 355);
  assert.notEqual(r.vsLastWeek.pubmed.ratio, 1);
  assert.equal(r.vsLastWeek.pubmed.arrow, "↓");
  assert.equal(r.vsWeekAvg === undefined, true);
});

test("口径不同的历史周不参与环比", () => {
  const cur = week("2026-W51", 334, 77, 11);
  const legacy = { week: "2026-W49", counts: { pubmedWeek: 876 } };   // 无 metricsVersion = v1
  const r = compareWeeks(cur, [legacy]);
  assert.deepEqual(r.vsLastWeek, {});
  assert.match(r.note, /口径/);
});

test("首周无对比时给出明确说明", () => {
  const r = compareWeeks(week("2026-W49", 358, 80, 72), []);
  assert.equal(r.note, "首周无对比");
});

test("新晋关键词要排除本周自己（回归：movers 恒为空）", () => {
  const before = [week("2026-W50", 1, 1, 1, { keywordsTop: [{ name: "KRAS" }, { name: "PD-1" }] })];
  const cur = [{ name: "KRAS", count: 9 }, { name: "TREM2", count: 6 }];
  assert.deepEqual(newKeywords(cur, before), [{ keyword: "TREM2" }]);
});

test("年度同比跳过未完结年份，并标记 partial", () => {
  const rows = annualGrowth({ 2023: 100, 2024: 120, 2025: 150, 2026: 60 }, 2026);
  assert.equal(rows.find(r => r.year === 2024).growth, 20);
  const last = rows.find(r => r.year === 2026);
  assert.equal(last.partial, true);
  assert.equal(last.growth, null);
});

test("期相占比：分母用全部相关试验，未标注期相的不让占比虚高", () => {
  const rows = phaseShares({ PHASE4: 1 }, { PHASE4: "IV期" }, 15);
  assert.equal(rows[0].share, 6.7);            // 1/15，而不是 1/1=100%
  const noBase = phaseShares({ PHASE4: 1 }, { PHASE4: "IV期" });
  assert.equal(noBase[0].share, 100);
});

test("期相与国家占比：分母正确", () => {
  const phases = phaseShares({ PHASE1: 1, PHASE2: 3 }, { PHASE1: "I期" });
  assert.equal(phases[0].label, "PHASE2");        // 未提供标签时回退原始 key
  assert.equal(phases[0].share, 75);
  const countries = countryShares([{ name: "China", count: 30 }, { name: "US", count: 70 }], 400);
  assert.equal(countries[0].name, "US");
  assert.equal(countries[0].share, 17.5);         // 占全库 400，而不是占 Top2 之和
});
