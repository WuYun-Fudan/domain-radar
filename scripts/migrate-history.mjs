#!/usr/bin/env node
// scripts/migrate-history.mjs — 一次性数据迁移：修正旧版本的周标签错位（旧版把“上周数据”标成了“本周”）
// 用法：node scripts/migrate-history.mjs [--dry]
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync, existsSync, renameSync, readdirSync } from "node:fs";
import { isoWeek } from "../src/store.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DATA = path.join(ROOT, "data");
const histFile = path.join(DATA, "history.json");
const dry = process.argv.includes("--dry");

const history = JSON.parse(readFileSync(histFile, "utf8"));
const byWeek = new Map();
const report = [];

for (const w of history.weeks) {
  const end = w.window && w.window.end;
  const fixed = end ? isoWeek(new Date(end + "T00:00:00Z")) : w.week;
  report.push("  " + w.week + " (window " + (w.window ? w.window.start + "~" + w.window.end : "?") + ") → " + fixed);
  const prev = byWeek.get(fixed);
  if (!prev || (w.collectedAt || "") > (prev.collectedAt || "")) byWeek.set(fixed, { ...w, week: fixed });
}

history.weeks = [...byWeek.values()].sort((a, b) => (a.week < b.week ? -1 : 1));
history.weeks.sort((a, b) => (a.week < b.week ? -1 : 1));

console.log("周标签修正：");
console.log(report.join("\n"));
console.log("迁移后周序列：" + history.weeks.map(w => w.week).join(", "));

if (!dry) {
  writeFileSync(histFile, JSON.stringify(history, null, 1));
  const dir = path.join(DATA, "weekly");
  if (existsSync(dir)) {
    for (const f of readdirSync(dir)) {
      const j = JSON.parse(readFileSync(path.join(dir, f), "utf8"));
      const end = j.window && j.window.end;
      if (!end) continue;
      const fixed = isoWeek(new Date(end + "T00:00:00Z"));
      if (fixed + ".json" !== f) {
        const target = path.join(dir, fixed + ".json");
        renameSync(path.join(dir, f), target);
        console.log("  重命名 " + f + " → " + fixed + ".json");
      }
    }
  }
  console.log("已写回 data/history.json");
}
