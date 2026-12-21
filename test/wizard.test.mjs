import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTerms, buildQueries, verdict } from "../src/wizard.mjs";

test("parseTerms 容忍中英文逗号、多余引号与空白", () => {
  assert.deepEqual(parseTerms(' "spatial omics" , Visium，spot-based ;  '), ["spatial omics", "Visium", "spot-based"]);
  assert.deepEqual(parseTerms(""), []);
});

test("buildQueries 为各源生成语法正确的检索式", () => {
  const q = buildQueries(["KRAS", "TREM2"]);
  assert.equal(q.pubmed, '("KRAS"[tiab] OR "TREM2"[tiab])');
  assert.equal(q.openalex, '"KRAS"|"TREM2"');
  assert.equal(q.ctgov, '"KRAS" OR "TREM2"');
  assert.equal(q.sec, '"KRAS"');
  assert.equal(q.arxiv, "KRAS");
});

test("buildQueries 空输入不产生空检索式", () => {
  const q = buildQueries([]);
  assert.match(q.pubmed, /unnamed topic/);
});

test("verdict 按周命中量给出量级判断", () => {
  assert.equal(verdict(null).level, "unknown");
  assert.equal(verdict(5).level, "narrow");
  assert.equal(verdict(200).level, "good");
  assert.equal(verdict(900).level, "wide");
  assert.equal(verdict(9000).level, "toowide");
});
