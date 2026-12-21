// src/cli.mjs — CLI 主体（可被测试直接调用，不需要起子进程）
// 默认统计“上一个完整自然周”（周一~周日），周标签取该周的 ISO 周，因此不会再错位一周。
import path from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { loadConfig } from "./config.mjs";
import { lastCompleteWeek, weekWindowFromLabel, labelFromWindow, paths, readJson, writeJson, upsertWeek, configFingerprint, historyMatches } from "./store.mjs";
import { makeCache } from "./cache.mjs";
import { collect, ALL_SOURCES } from "./collect.mjs";
import { enabledSources } from "./collect.mjs";
import { derive, buildEntry, renderPages } from "./report.mjs";

function parseArgs(argv) {
  const out = { allowPartial: false, quiet: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--week") out.week = argv[++i];
    else if (a === "--from") out.from = argv[++i];
    else if (a === "--out") out.out = argv[++i];
    else if (a === "--sources") out.sources = String(argv[++i] || "").split(",").map(s => s.trim()).filter(Boolean);
    else if (a === "--allow-partial") out.allowPartial = true;
    else if (a === "--quiet") out.quiet = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error("未知参数：" + a);
  }
  return out;
}

const HELP = [
  "用法：node radar.mjs [选项]",
  "",
  "  --week <YYYY-Www>   采集指定周（可用于补采历史缺失周）",
  "  --from <snapshot>   不联网，用已保存的快照重新生成报告",
  "  --out <dir>         报告输出目录（默认 report/）",
  "  --sources a,b       只跑指定数据源",
  "  --allow-partial     关键数据源失败时也以 0 退出（默认失败即非零退出）",
  "  --quiet             只输出结果行",
  "  -h, --help          显示本帮助"
].join("\n");

export async function run(argv, ROOT) {
  const args = parseArgs(argv);
  if (args.help) { console.log(HELP); return 0; }

  const cfg = loadConfig(ROOT);
  const fingerprint = configFingerprint(cfg);
  const p = paths(ROOT);
  const outRoot = path.resolve(args.out || p.report);
  mkdirSync(path.join(outRoot, "weekly"), { recursive: true });
  mkdirSync(p.snapshots, { recursive: true });
  mkdirSync(p.cache, { recursive: true });

  const log = args.quiet ? () => {} : msg => console.log(msg);

  const window = args.week ? weekWindowFromLabel(args.week) : lastCompleteWeek();
  const weekLabel = args.week ? args.week : labelFromWindow(window);
  log("[radar] " + cfg.domain + " · " + weekLabel + " · 窗口 " + window.start + " ~ " + window.end);

  let snapshot, errors = {}, status = {}, failedCritical = [], failedOptional = [];

  if (args.from) {
    snapshot = readJson(path.resolve(args.from), null);
    if (!snapshot) throw new Error("快照文件不存在或无法解析：" + args.from);
    errors = snapshot.errors || {};
    status = snapshot.sources || {};
    log("[radar] 离线模式：使用快照 " + args.from);
  } else {
    const sources = args.sources && args.sources.length ? args.sources : enabledSources(cfg);
    const res = await collect({ cfg, window, cache: makeCache(p.cache, { namespace: fingerprint }), sources, log });
    snapshot = res.snapshot;
    errors = res.errors;
    status = res.status;
    failedCritical = res.failedCritical;
    failedOptional = res.failedOptional;
  }

  let history = readJson(p.history, { domain: cfg.domain, weeks: [] });

  // 换了领域或检索式：旧历史属于另一个问题域，必须归档，否则周趋势与环比会把两边混在一起
  if (!historyMatches(history, cfg)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const archiveFile = path.join(p.data, "archive", "history-" + (history.fingerprint || "legacy") + "-" + stamp + ".json");
    writeJson(archiveFile, history);
    console.log("[radar] 配置已变更（原领域：" + (history.domain || "未知") + "，" + (history.weeks || []).length + " 周历史）");
    console.log("[radar] 旧历史已归档到 " + path.relative(ROOT, archiveFile) + "，本周起重新累积");
    history = { domain: cfg.domain, weeks: [] };
  }
  history = { ...history, domain: cfg.domain, fingerprint };

  const historyForCompare = { ...history, weeks: history.weeks.filter(w => w.week !== weekLabel) };

  const derived = derive({ cfg, snapshot, history: historyForCompare, weekLabel });
  const genAt = new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC";
  const { indexHtml, weeklyHtml } = renderPages({
    cfg, snapshot, history: { ...historyForCompare, weeks: [...historyForCompare.weeks, buildEntry({ weekLabel, S: snapshot, derived, status })] },
    derived, weekLabel, genAt, errors, status
  });

  const entry = buildEntry({ weekLabel, S: snapshot, derived, status });
  writeFileSync(path.join(outRoot, "index.html"), indexHtml);
  writeFileSync(path.join(outRoot, "weekly", weekLabel + ".html"), weeklyHtml);

  if (!args.from) {
    writeJson(p.snapshot(weekLabel), { ...snapshot, errors, sources: status });
    const next = upsertWeek(history, entry);
    writeJson(p.history, { ...next, domain: cfg.domain, fingerprint });
  }

  const runState = {
    week: weekLabel,
    window,
    finishedAt: new Date().toISOString(),
    status,
    failedCritical,
    failedOptional,
    errors
  };
  writeJson(path.join(p.data, "last-run.json"), runState);

  const failedNames = Object.keys(status).filter(k => status[k] !== "ok");
  console.log("[radar] " + weekLabel + " 完成");
  console.log("  PubMed 本周新入库 " + (snapshot.pubmedWeek == null ? "—" : snapshot.pubmedWeek) +
    "；相关试验总数 " + (snapshot.ctTotal == null ? "—" : snapshot.ctTotal) + "，本周启动 " + (snapshot.ctWeek == null ? "—" : snapshot.ctWeek));
  console.log("  数据源：" + (failedNames.length ? failedNames.map(n => n + "=" + status[n]).join(", ") : "全部正常"));
  console.log("  输出：" + path.relative(ROOT, path.join(outRoot, "index.html")) + " + weekly/" + weekLabel + ".html");

  if (failedCritical.length) {
    console.error("[radar] 关键数据源失败：" + failedCritical.join(", ") + "（报告已生成，但数字可能不完整）");
    return args.allowPartial ? 0 : 1;
  }
  return 0;
}

