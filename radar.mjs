#!/usr/bin/env node
// radar.mjs — 入口：node radar.mjs [选项]（具体逻辑在 src/cli.mjs，便于测试）
import path from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "./src/cli.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

run(process.argv.slice(2), ROOT)
  .then(code => { process.exitCode = code; })
  .catch(err => {
    console.error("[radar] 运行失败：" + ((err && err.stack) || err));
    process.exitCode = 2;
  });
