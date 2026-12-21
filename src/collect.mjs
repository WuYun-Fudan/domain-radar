// src/collect.mjs — 采集调度：各源并行、单源失败不拖垮整体、关键源失败要能被上层感知
import { makeClient } from "./http.mjs";
import { userAgent } from "./config.mjs";
import * as pubmed from "./sources/pubmed.mjs";
import * as openalex from "./sources/openalex.mjs";
import * as clinicaltrials from "./sources/clinicaltrials.mjs";
import * as misc from "./sources/misc.mjs";

import { ALL_SOURCE_NAMES } from "./config.mjs";

export const ALL_SOURCES = ALL_SOURCE_NAMES;
/* 由 config.sources 决定启用哪些源：不同领域的适用数据源不同（如方法学领域无需临床试验） */
export function enabledSources(cfg) {
  return cfg.enabledSources || ALL_SOURCES;
}

export async function collect({ cfg, window, cache = null, sources = ALL_SOURCES, log = () => {} }) {
  const conf = { ...cfg, userAgent: userAgent(cfg) };
  const client = makeClient(conf);

  const runners = {
    pubmed: () => pubmed.collect({ client, cfg: conf, window, cache }),
    openalex: () => openalex.collect({ client, cfg: conf }),
    clinicaltrials: () => clinicaltrials.collect({ client, cfg: conf, window }),
    europepmc: () => misc.europepmc({ client, cfg: conf, window }),
    gdelt: () => misc.gdelt({ client, cfg: conf }),
    sec: () => misc.sec({ client, cfg: conf, window }),
    arxiv: () => misc.arxiv({ client, cfg: conf })
  };

  const snapshot = { domain: cfg.domain, week: window, collectedAt: new Date().toISOString() };
  const errors = {};
  const status = {};

  await Promise.all(sources.map(name => (async () => {
    const t0 = Date.now();
    try {
      const { data, errors: errs } = await runners[name]();
      Object.assign(snapshot, data);
      const failed = Object.keys(errs || {}).filter(k => errs[k]);
      for (const k of failed) errors[k] = String(errs[k]);
      status[name] = failed.length === 0 ? "ok" : (Object.keys(data || {}).length ? "partial" : "failed");
    } catch (e) {
      status[name] = "failed";
      errors[name] = String((e && e.message) || e);
    }
    log("  " + name.padEnd(15) + status[name].padEnd(9) + (Date.now() - t0) + "ms");
  })()));

  const critical = (cfg.criticalSources || []).filter(n => sources.includes(n));
  const failedCritical = critical.filter(n => status[n] === "failed");
  const failedOptional = Object.keys(status).filter(n => !critical.includes(n) && status[n] !== "ok");
  return { snapshot, errors, status, critical, failedCritical, failedOptional };
}
