import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { loadConfig } from "../src/config.mjs";

function cfgDir(extra) {
  const dir = mkdtempSync(path.join(tmpdir(), "radar-cfg-"));
  writeFileSync(path.join(dir, "config.json"), JSON.stringify({
    domain: "测试领域",
    queries: { pubmed: "x", openalex: "x", ctgov: "x" },
    ...extra
  }));
  return dir;
}

test("sources 关闭后不再出现在启用列表里", () => {
  const cfg = loadConfig(cfgDir({ sources: { clinicaltrials: false, sec: false } }));
  assert.equal(cfg.sources.clinicaltrials, false);
  assert.ok(!cfg.enabledSources.includes("clinicaltrials"));
  assert.ok(!cfg.enabledSources.includes("sec"));
  assert.ok(cfg.enabledSources.includes("pubmed"));
});

test("GDELT 默认关闭，显式开启才启用", () => {
  assert.ok(!loadConfig(cfgDir({})).enabledSources.includes("gdelt"));
  const on = loadConfig(cfgDir({ sources: { gdelt: true } }));
  assert.ok(on.enabledSources.includes("gdelt"));
});

test("关键源里被停用的会被剔除，避免误报失败", () => {
  const cfg = loadConfig(cfgDir({ sources: { clinicaltrials: false }, criticalSources: ["pubmed", "clinicaltrials"] }));
  assert.deepEqual(cfg.criticalSources, ["pubmed"]);
});
