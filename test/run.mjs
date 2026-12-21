// test/run.mjs — 一次跑完全部测试（避免 node --test 在受限环境里 fork 子进程）
import "./week.test.mjs";
import "./analyze.test.mjs";
import "./render.test.mjs";
import "./report.test.mjs";
