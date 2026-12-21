#!/usr/bin/env node
// scripts/demo.mjs — 用固定快照渲染一份示例站点到 docs/demo（不需要联网）
// 用途：给仓库一份可直接预览的输出，也方便在 PR 里检查渲染改动
import path from "node:path";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { derive, buildEntry, renderPages } from "../src/report.mjs";
import { METRICS_VERSION } from "../src/analyze.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, "docs", "demo");
const LABEL = "2026-W51";

const cfg = JSON.parse(readFileSync(path.join(ROOT, "config.json"), "utf8"));
const snapshot = JSON.parse(readFileSync(path.join(ROOT, "fixtures", "snapshot.demo.json"), "utf8"));

const history = {
  weeks: [
    { week: "2026-W49", metricsVersion: METRICS_VERSION, counts: { pubmedWeek: 358, epmcWeek: 80, ctWeek: 72 }, keywordsTop: [{ name: "KRAS", count: 9 }] },
    { week: "2026-W50", metricsVersion: METRICS_VERSION, counts: { pubmedWeek: 355, epmcWeek: 84, ctWeek: 8 }, keywordsTop: [{ name: "KRAS", count: 8 }] },
    { week: "2026-W51", metricsVersion: METRICS_VERSION, counts: { pubmedWeek: 334, epmcWeek: 77, ctWeek: 11 }, keywordsTop: [{ name: "TREM2", count: 6 }] }
  ]
};

const derived = derive({ cfg, snapshot, history, weekLabel: LABEL });
const entry = buildEntry({ weekLabel: LABEL, S: snapshot, derived, status: { pubmed: "ok", openalex: "ok", clinicaltrials: "ok" } });
const full = { weeks: [...history.weeks.filter(w => w.week !== LABEL), entry] };
const { indexHtml, weeklyHtml } = renderPages({
  cfg, snapshot, history: full, derived, weekLabel: LABEL,
  genAt: new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC",
  errors: {}, status: { pubmed: "ok", openalex: "ok", clinicaltrials: "ok", europepmc: "ok", arxiv: "ok" }
});

mkdirSync(path.join(OUT, "weekly"), { recursive: true });
writeFileSync(path.join(OUT, "index.html"), indexHtml);
writeFileSync(path.join(OUT, "weekly", LABEL + ".html"), weeklyHtml);
console.log("示例站点已生成：docs/demo/index.html（数据为固定样例，非真实采集）");
