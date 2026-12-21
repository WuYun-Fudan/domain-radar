import { test } from "node:test";
import assert from "node:assert/strict";
import { isoWeek, lastCompleteWeek, weekWindowFromLabel, labelFromWindow, missingWeeks } from "../src/store.mjs";

const d = s => new Date(s + "T00:00:00Z");

test("isoWeek 基本正确且跨年边界正确", () => {
  assert.equal(isoWeek(d("2026-12-21")), "2026-W52");
  assert.equal(isoWeek(d("2026-12-20")), "2026-W51");
  assert.equal(isoWeek(d("2026-01-01")), "2026-W01");
  assert.equal(isoWeek(d("2027-01-01")), "2026-W53");     // ISO: 2027-01-01 属于 2026 年第 53 周
  assert.equal(isoWeek(d("2027-01-04")), "2027-W01");
});

test("lastCompleteWeek：周一运行取上一整周", () => {
  const w = lastCompleteWeek(d("2026-12-21"));            // 周一
  assert.deepEqual(w, { start: "2026-12-14", end: "2026-12-20" });
  assert.equal(labelFromWindow(w), "2026-W51");           // 关键回归：标签必须是窗口自身那一周，不能是运行日所属周
});

test("lastCompleteWeek：周中与周日运行都取上一个完整周", () => {
  assert.deepEqual(lastCompleteWeek(d("2026-12-17")), { start: "2026-12-07", end: "2026-12-13" });
  assert.deepEqual(lastCompleteWeek(d("2026-12-20")), { start: "2026-12-07", end: "2026-12-13" });
});

test("weekWindowFromLabel 与 labelFromWindow 互逆", () => {
  for (const label of ["2026-W49", "2026-W51", "2027-W01", "2026-W53"]) {
    assert.equal(labelFromWindow(weekWindowFromLabel(label)), label);
  }
  assert.deepEqual(weekWindowFromLabel("2026-W51"), { start: "2026-12-14", end: "2026-12-20" });
});

test("missingWeeks 只报告首尾之间的缺口", () => {
  assert.deepEqual(missingWeeks(["2026-W49", "2026-W51"]), ["2026-W50"]);
  assert.deepEqual(missingWeeks(["2026-W49", "2026-W50", "2026-W51"]), []);
  assert.deepEqual(missingWeeks(["2026-W49"]), []);
});
