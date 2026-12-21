#!/usr/bin/env node
// scripts/setup.mjs — 交互式配置向导：把「换个领域」变成回答几个问题
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync } from "node:fs";
import { loadConfig, userAgent } from "../src/config.mjs";
import { makeClient } from "../src/http.mjs";
import { esearch } from "../src/sources/pubmed.mjs";
import { scopeExpr } from "../src/sources/clinicaltrials.mjs";
import { lastCompleteWeek } from "../src/store.mjs";
import { parseTerms, buildQueries, verdict } from "../src/wizard.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const rl = readline.createInterface({ input: stdin, output: stdout });
let finished = false;
// 输入被中断（Ctrl+D / 管道结束）时给出明确提示，而不是静默退出
rl.on("close", () => {
  if (finished) return;
  console.error("\n输入已结束，配置未修改。\n如需配置请直接在终端运行：npm run setup");
  process.exitCode = 1;
});

async function ask(question, fallback = "") {
  const hint = fallback ? " [" + fallback + "]" : "";
  const answer = (await rl.question(question + hint + "：")).trim();
  if (stdin.readableEnded) throw new Error("输入已结束，配置未修改");
  return answer || fallback;
}

async function probe(cfg) {
  try {
    const client = makeClient({ ...cfg, userAgent: userAgent(cfg) });
    const window = lastCompleteWeek();
    const r = await esearch(client, cfg, { q: cfg.queries.pubmed, from: window.start, to: window.end, datetype: "edat" });
    let trials = null;
    if (cfg.sources && cfg.sources.clinicaltrials) {
      try {
        const u = new URL("https://clinicaltrials.gov/api/v2/studies");
        u.searchParams.set("countTotal", "true");
        u.searchParams.set("pageSize", "1");
        u.searchParams.set("filter.advanced", scopeExpr(cfg.queries.ctgov));
        trials = (await client.json(u.toString())).totalCount;
      } catch { trials = null; }
    }
    return { pubmed: r.count, trials };
  } catch (e) {
    return { pubmed: null, trials: null };
  }
}

async function main() {
  const old = JSON.parse(readFileSync(path.join(ROOT, "config.json"), "utf8"));
  console.log("\n领域雷达 · 配置向导（直接回车表示沿用当前值 / 方括号内为默认值）\n");

  const domain = await ask("领域名称（中文即可）", old.domain);
  const rawTerms = await ask("核心英文检索词，逗号分隔（2–5 个，建议包含同义词）",
    (old.queries.openalex || "").split("|").map(s => s.replace(/"/g, "")).join(", "));
  const terms = parseTerms(rawTerms);
  if (!terms.length) {
    console.error("至少需要一个检索词。");
    process.exitCode = 1;
    return;
  }
  const startYear = Number(await ask("起始年份", String(old.startYear || 1980))) || 1980;
  const hasTrials = (await ask("这个领域有临床试验吗？（方法学/工程/非医学类通常选 n）(y/n)", "y")).toLowerCase().startsWith("y");
  const hasIndustry = (await ask("需要看上市公司披露（SEC）吗？(y/n)", hasTrials ? "y" : "n")).toLowerCase().startsWith("y");

  const cfg = {
    ...old,
    domain,
    startYear,
    queries: buildQueries(terms),
    sources: {
      ...(old.sources || {}),
      clinicaltrials: hasTrials,
      sec: hasIndustry,
      gdelt: (old.sources || {}).gdelt === true
    },
    criticalSources: (old.criticalSources || ["pubmed", "openalex", "clinicaltrials"]).filter(src => src !== "clinicaltrials" || hasTrials)
  };

  console.log("\n将写入以下检索式：");
  for (const [k, v] of Object.entries(cfg.queries)) console.log("  " + k.padEnd(9) + v);

  writeFileSync(path.join(ROOT, "config.json"), JSON.stringify(cfg, null, 2) + "\n");
  console.log("\n已更新 config.json");

  if ((await ask("\n现在联网检查一次体量吗？(y/n)", "y")).toLowerCase().startsWith("y")) {
    const runner = loadConfig(ROOT);              // 含 .env 注入
    runner.domain = cfg.domain;
    runner.startYear = cfg.startYear;
    runner.queries = cfg.queries;
    const { pubmed, trials } = await probe(runner);
    const window = lastCompleteWeek();
    console.log("\n上周（" + window.start + " ~ " + window.end + "）新入库：" + (pubmed == null ? "查询失败" : pubmed + " 篇"));
    console.log("判断：" + verdict(pubmed).text);
    if (trials === 0) console.log("提示：ClinicalTrials.gov 里没有匹配的试验，这个领域可能不需要试验数据，可把 sources.clinicaltrials 设为 false。");
    else if (trials != null) console.log("相关临床试验：" + trials + " 项");
  }

  console.log("\n下一步：npm start   （生成报告到 report/index.html）");
  finished = true;
}

main()
  .catch(e => {
    console.error("\n向导已取消或出错：" + (e && e.message ? e.message : e));
    process.exitCode = 1;
  })
  .finally(() => rl.close());
