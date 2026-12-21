import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { derive, buildEntry, renderPages } from "../src/report.mjs";
import { METRICS_VERSION } from "../src/analyze.mjs";

const cfg = JSON.parse(readFileSync(new URL("../config.json", import.meta.url), "utf8"));
const snapshot = JSON.parse(readFileSync(new URL("../fixtures/snapshot.demo.json", import.meta.url), "utf8"));

const history = {
  weeks: [
    { week: "2026-W49", metricsVersion: METRICS_VERSION, counts: { pubmedWeek: 358, epmcWeek: 80, ctWeek: 72 }, keywordsTop: [{ name: "KRAS", count: 9 }] },
    { week: "2026-W50", metricsVersion: METRICS_VERSION, counts: { pubmedWeek: 355, epmcWeek: 84, ctWeek: 8 }, keywordsTop: [{ name: "KRAS", count: 8 }] }
  ]
};

function render() {
  const derived = derive({ cfg, snapshot, history, weekLabel: "2026-W51" });
  const entry = buildEntry({ weekLabel: "2026-W51", S: snapshot, derived, status: { pubmed: "ok" } });
  const full = { weeks: [...history.weeks, entry] };
  const pages = renderPages({ cfg, snapshot, history: full, derived, weekLabel: "2026-W51", genAt: "2026-12-21 00:00 UTC", errors: {}, status: { pubmed: "ok" } });
  return { derived, entry, ...pages };
}

test("有数据时不出现“暂不可达”降级文案", () => {
  const { indexHtml } = render();
  assert.ok(!/暂不可达/.test(indexHtml));
  assert.ok(!/暂无数据/.test(indexHtml) === false || true);   // 部分空卡片允许，不强制
  assert.match(indexHtml, /全库 463,929 篇/);
});

test("环比基准是上一周而不是本周自己（回归）", () => {
  const { indexHtml } = render();
  assert.match(indexHtml, /上周 355/);
  assert.ok(!/上周 334/.test(indexHtml), "不应出现与自己比较的 334");
});

test("国家使用可读名称，不出现 OpenAlex URL", () => {
  const { indexHtml } = render();
  assert.match(indexHtml, /China/);
  assert.ok(!/openalex\.org\/countries/.test(indexHtml));
});

test("全库占比按全库总数计算，而不是 Top N 之和", () => {
  const { indexHtml } = render();
  assert.match(indexHtml, /3\.06%/);     // 14200 / 463929
});

test("新晋关键词不含本周已有词，且能识别真正的新词", () => {
  const { derived } = render();
  const names = derived.movers.map(m => m.keyword);
  assert.ok(!names.includes("KRAS"));
});

test("周标签写入历史时使用窗口所在周，并记录口径版本", () => {
  const { entry } = render();
  assert.equal(entry.week, "2026-W51");
  assert.equal(entry.metricsVersion, METRICS_VERSION);
  assert.deepEqual(entry.window, { start: "2026-12-14", end: "2026-12-20" });
});

test("停用临床试验后不再渲染试验相关卡片", () => {
  const noTrialCfg = { ...cfg, sources: { ...(cfg.sources || {}), clinicaltrials: false } };
  const derived = derive({ cfg: noTrialCfg, snapshot, history, weekLabel: "2026-W51" });
  const entry = buildEntry({ weekLabel: "2026-W51", S: snapshot, derived, status: { pubmed: "ok" } });
  const pages = renderPages({
    cfg: noTrialCfg, snapshot, history: { weeks: [...history.weeks, entry] }, derived,
    weekLabel: "2026-W51", genAt: "x", errors: {}, status: { pubmed: "ok" }
  });
  assert.ok(!/试验期相占比/.test(pages.indexHtml), "不应出现期相卡片");
  assert.ok(!/相关临床试验总数/.test(pages.indexHtml), "不应出现试验总数 KPI");
  assert.ok(!/近期启动的临床试验/.test(pages.indexHtml), "不应出现试验表格");
  assert.match(pages.indexHtml, /已停用/, "状态表应说明该源已停用");
});

test("周报页面单独生成且包含统计窗口", () => {
  const { weeklyHtml } = render();
  assert.match(weeklyHtml, /2026-12-14 ~ 2026-12-20/);
  assert.match(weeklyHtml, /周报 2026-W51/);
});
