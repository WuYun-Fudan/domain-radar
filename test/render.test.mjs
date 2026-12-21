import { test } from "node:test";
import assert from "node:assert/strict";
import { sharebar, line, safeUrl, esc, kpiCards } from "../src/render.mjs";

test("sharebar 用传入的 base 做分母，而不是展示项之和", () => {
  const html = sharebar([{ name: "A", count: 30 }, { name: "B", count: 10 }], { base: 400 });
  assert.match(html, /7\.50%/);         // 30/400
  assert.match(html, /2\.50%/);         // 10/400
  assert.match(html, /占比分母 400/);
});

test("不传 base 时注明分母是展示项之和，避免误读", () => {
  const html = sharebar([{ name: "A", count: 30 }, { name: "B", count: 10 }]);
  assert.match(html, /75\.0%/);
  assert.match(html, /占比分母为展示项合计/);
});

test("safeUrl 只放行 http(s) 与根相对路径", () => {
  assert.equal(safeUrl("https://example.com/a"), "https://example.com/a");
  assert.equal(safeUrl("/demo/x"), "/demo/x");
  assert.equal(safeUrl("javascript:alert(1)"), "");
  assert.equal(safeUrl("data:text/html,x"), "");
  assert.equal(safeUrl(null), "");
});

test("esc 转义 HTML 特殊字符", () => {
  assert.equal(esc('<a href="x">&'), "&lt;a href=&quot;x&quot;&gt;&amp;");
});

test("双轴折线为两条线各自归一，不会把量级小的一条压平", () => {
  const series = [
    { name: "PubMed", points: [{ x: "2024", y: 100 }, { x: "2025", y: 200 }] },
    { name: "OpenAlex", points: [{ x: "2024", y: 10000 }, { x: "2025", y: 20000 }] }
  ];
  const html = line(series, { dualAxis: true });
  assert.equal((html.match(/<polyline/g) || []).length, 2);
  // 两条线都撑满图高：首尾点的纵向跨度应接近一致
  const spans = [...html.matchAll(/points="([^"]+)"/g)].map(m => {
    const ys = m[1].split(" ").map(p => Number(p.split(",")[1]));
    return Math.round(Math.max(...ys) - Math.min(...ys));
  });
  assert.equal(spans.length, 2);
  assert.ok(Math.abs(spans[0] - spans[1]) <= 2, "两条线跨度应相同：" + spans.join(","));
});

test("KPI 环比不再用金融涨跌配色", () => {
  const html = kpiCards([{ label: "A", value: "1", delta: { arrow: "↑", pct: 20, dir: "up", sub: "上周 1" } }]);
  assert.match(html, /kd up/);
  assert.match(html, /\+20%/);
});
