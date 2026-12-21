import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "../src/cli.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// 离线跑通整条 CLI（不联网）：曾因变量声明顺序在换领域时报 TDZ，这里做冒烟保护
test("CLI --from：用快照生成完整报告", async () => {
  const out = mkdtempSync(path.join(tmpdir(), "radar-out-"));
  const code = await run(["--from", path.join(ROOT, "fixtures", "snapshot.demo.json"), "--out", out, "--quiet"], ROOT);
  assert.equal(code, 0);
  assert.ok(existsSync(path.join(out, "index.html")), "应生成 index.html");
  assert.ok(existsSync(path.join(out, "weekly")), "应生成 weekly 目录");
  const html = readFileSync(path.join(out, "index.html"), "utf8");
  assert.match(html, /领域雷达/);
  assert.match(html, /class="toc"/);
  assert.match(html, /占比分母/);
});

test("CLI --week：非法周标签应报错而不是静默错误", async () => {
  const out = mkdtempSync(path.join(tmpdir(), "radar-out-"));
  await assert.rejects(() => run(["--week", "2026-52", "--out", out, "--quiet"], ROOT), /周标签格式/);
});
