// src/cache.mjs — 磁盘缓存，避免每次运行都重算几乎不变的历史序列
// 缓存按配置指纹隔离：换了领域或检索式，不会再读到上一个领域的数字
import { readJson, writeJson } from "./store.mjs";
import path from "node:path";

export function makeCache(dir, { namespace = "default", readOnly = false } = {}) {
  const file = name => path.join(dir, namespace + "-" + name + ".json");
  return {
    get(name) {
      return readJson(file(name), null);
    },
    set(name, value) {
      if (readOnly) return;
      writeJson(file(name), value);
    }
  };
}