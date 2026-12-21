#!/usr/bin/env node
// scripts/doctor.mjs — 环境与数据源自检：不生成报告，只回答「能不能跑」
import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { loadConfig, userAgent } from "../src/config.mjs";
import { makeClient } from "../src/http.mjs";
import { lastCompleteWeek } from "../src/store.mjs";
import { esearch } from "../src/sources/pubmed.mjs";
import { scopeExpr } from "../src/sources/clinicaltrials.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ok = m => console.log("  ✓ " + m);
const bad = m => console.log("  ✗ " + m);
const info = m => console.log("    " + m);

async function timed(fn) {
  const t0 = Date.now();
  try { const v = await fn(); return { ok: true, value: v, ms: Date.now() - t0 }; }
  catch (e) { return { ok: false, error: String((e && e.message) || e), ms: Date.now() - t0 }; }
}

async function main() {
  console.log("\n领域雷达 · 自检\n");

  console.log("环境");
  const major = Number(process.versions.node.split(".")[0]);
  major >= 20 ? ok("Node " + process.version) : bad("Node " + process.version + "（需要 >= 20）");
  existsSync(path.join(ROOT, ".env")) ? ok(".env 存在") : info("没有 .env（可复制 .env.example 后填写）");

  const cfg = loadConfig(ROOT);
  const window = lastCompleteWeek();
  console.log("\n配置");
  ok("领域：" + cfg.domain);
  info("统计窗口：" + window.start + " ~ " + window.end + "（上一个完整自然周）");
  cfg.secrets.openalex ? ok("OPENALEX_API_KEY 已配置") : bad("OPENALEX_API_KEY 未配置（免费额度按 IP 共享，很容易 429）");
  cfg.contactEmail ? ok("CONTACT_EMAIL 已配置：" + cfg.contactEmail) : info("CONTACT_EMAIL 未配置（SEC 源会被跳过）");
  cfg.secrets.ncbi ? ok("NCBI_API_KEY 已配置") : info("NCBI_API_KEY 未配置（可用，限速 3 次/秒）");

  const client = makeClient({ ...cfg, userAgent: userAgent(cfg) });
  console.log("\n数据源");

  const pubmed = await timed(() => esearch(client, cfg, { q: cfg.queries.pubmed, from: window.start, to: window.end, datetype: "edat" }));
  pubmed.ok ? ok("PubMed 可达（上周 " + pubmed.value.count + " 篇，耗时 " + pubmed.ms + "ms）") : bad("PubMed 失败：" + pubmed.error);

  const oa = await timed(async () => {
    const u = new URL("https://api.openalex.org/works");
    u.searchParams.set("filter", "title_and_abstract.search:" + cfg.queries.openalex);
    u.searchParams.set("group_by", "publication_year");
    u.searchParams.set("per-page", "1");
    if (cfg.contactEmail) u.searchParams.set("mailto", cfg.contactEmail);
    if (cfg.secrets.openalex) u.searchParams.set("api_key", cfg.secrets.openalex);
    const j = await client.json(u.toString());
    return j.meta && j.meta.count;
  });
  oa.ok ? ok("OpenAlex 可达（命中 " + oa.value + " 篇，耗时 " + oa.ms + "ms）") : bad("OpenAlex 失败：" + oa.error);

  const ct = await timed(async () => {
    const u = new URL("https://clinicaltrials.gov/api/v2/studies");
    u.searchParams.set("countTotal", "true");
    u.searchParams.set("pageSize", "1");
    u.searchParams.set("filter.advanced", scopeExpr(cfg.queries.ctgov));
    const j = await client.json(u.toString());
    return j.totalCount;
  });
  ct.ok ? ok("ClinicalTrials.gov 可达（相关试验 " + ct.value + " 项，耗时 " + ct.ms + "ms）") : bad("ClinicalTrials.gov 失败：" + ct.error);

  const epmc = await timed(async () => {
    const q = "(" + cfg.queries.epmc + ") AND FIRST_PDATE:[" + window.start + " TO " + window.end + "]";
    const j = await client.json("https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&pageSize=1&query=" + encodeURIComponent(q));
    return j.hitCount;
  });
  epmc.ok ? ok("EuropePMC 可达（上周 " + epmc.value + " 条，耗时 " + epmc.ms + "ms）") : bad("EuropePMC 失败：" + epmc.error);

  console.log("\n结论");
  const critical = [pubmed.ok, oa.ok, ct.ok];
  if (critical.every(Boolean)) console.log("  可以运行：npm start");
  else console.log("  关键源有失败，报告会降级生成；先解决上面标 ✗ 的项。");
  console.log("");
}

main().catch(e => { console.error("自检异常：" + e.message); process.exitCode = 2; });
