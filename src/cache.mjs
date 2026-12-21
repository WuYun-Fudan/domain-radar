// src/cache.mjs — 磁盘缓存，避免每次运行都重算几乎不变的历史序列
import { readJson, writeJson } from "./store.mjs";
import path from "node:path";

export function makeCache(dir, { readOnly = false } = {}) {
  return {
    get(name) {
      return readJson(path.join(dir, name + ".json"), null);
    },
    set(name, value) {
      if (readOnly) return;
      writeJson(path.join(dir, name + ".json"), value);
    }
  };
}
