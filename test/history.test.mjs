import { test } from "node:test";
import assert from "node:assert/strict";
import { configFingerprint, historyMatches } from "../src/store.mjs";

const cfgA = { domain: "领域A", startYear: 1980, weeklyMetric: "edat", queries: { pubmed: "a", openalex: "b" } };
const cfgB = { ...cfgA, domain: "领域B" };
const cfgC = { ...cfgA, queries: { pubmed: "different", openalex: "b" } };

test("配置指纹对领域与检索式敏感", () => {
  assert.equal(configFingerprint(cfgA), configFingerprint({ ...cfgA }));
  assert.notEqual(configFingerprint(cfgA), configFingerprint(cfgB));
  assert.notEqual(configFingerprint(cfgA), configFingerprint(cfgC));
});

test("历史归属判断：换了领域或检索式都不能复用", () => {
  assert.equal(historyMatches({ domain: "领域A", weeks: [] }, cfgA), true);
  assert.equal(historyMatches({ domain: "领域A", weeks: [] }, cfgB), false);       // 只比 domain
  assert.equal(historyMatches({ domain: "领域B", weeks: [] }, cfgA), false);
});

test("旧文件无指纹时用 domain 兜底，匹配则沿用", () => {
  const legacy = { domain: "领域A", weeks: [{ week: "2026-W49" }] };
  assert.equal(historyMatches(legacy, cfgA), true);
});

test("指纹不一致时不复用（同一领域改了检索式）", () => {
  const fresh = { domain: "领域A", fingerprint: configFingerprint(cfgA), weeks: [] };
  assert.equal(historyMatches(fresh, cfgA), true);
  assert.equal(historyMatches(fresh, cfgC), false);
});

test("空或损坏的历史不复用", () => {
  assert.equal(historyMatches(null, cfgA), false);
  assert.equal(historyMatches({}, cfgA), false);
});
