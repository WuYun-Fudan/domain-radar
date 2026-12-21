// src/http.mjs — 统一 HTTP 客户端：按域名节流、区分限流与故障、尊重 Retry-After
const sleep = ms => new Promise(r => setTimeout(r, ms));

export class HttpError extends Error {
  constructor(message, { status = 0, kind = "network", retryable = false } = {}) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.kind = kind;   // quota | client | server | network | parse
    this.retryable = retryable;
  }
}

/* 每个域名的最小请求间隔（毫秒），避免把公共接口打爆 */
const PACING = {
  "eutils.ncbi.nlm.nih.gov": 350,
  "api.openalex.org": 120,
  "clinicaltrials.gov": 150,
  "www.ebi.ac.uk": 150,
  "efts.sec.gov": 200,
  "export.arxiv.org": 500,
  "api.gdeltproject.org": 6000
};
const lastHit = new Map();

export async function pace(host) {
  const gap = PACING[host] || 0;
  if (!gap) return;
  const prev = lastHit.get(host) || 0;
  const wait = prev + gap - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit.set(host, Date.now());
}

function parseRetryAfter(value) {
  if (!value) return null;
  const secs = Number(value);
  if (Number.isFinite(secs)) return secs * 1000;
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : null;
}

/**
 * 发起请求并解析响应。
 * - 429 视为“限流”，仅在服务端给出 Retry-After 时重试一次，否则立刻失败（当日额度耗尽重试无意义）
 * - 5xx / 网络错误按指数退避重试
 * - 其余 4xx 直接失败（请求本身有问题，重试无用）
 */
export async function request(url, opts = {}) {
  const {
    headers = {}, timeoutMs = 25000, attempts = 3, baseDelayMs = 800,
    parse = "json", retryOn429 = false, retryQuota = false
  } = opts;
  const host = new URL(url).host;
  let last;
  for (let i = 0; i < attempts; i++) {
    await pace(host);
    let res;
    try {
      res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers });
    } catch (e) {
      last = new HttpError("网络错误：" + (e.cause?.code || e.name || "fetch failed"), { kind: "network", retryable: true });
      if (i < attempts - 1) { await sleep(baseDelayMs * (i + 1) ** 2); continue; }
      throw last;
    }
    const text = await res.text();
    if (res.ok) {
      if (parse === "text") return text;
      try { return JSON.parse(text); }
      catch { throw new HttpError("响应不是合法 JSON（" + res.status + "）", { status: res.status, kind: "parse" }); }
    }
    if (res.status === 429 || res.status === 503) {
      const wait = parseRetryAfter(res.headers.get("retry-after"));
      const kind = res.status === 429 ? "quota" : "server";
      last = new HttpError("HTTP " + res.status + (res.status === 429 ? "（服务端限流）" : "（服务暂时不可用）"),
        { status: res.status, kind, retryable: true });
      if (i < attempts - 1 && kind === "quota" && (retryQuota || (retryOn429 && wait))) {
        // 按秒限流：等一轮通常就能过；Retry-After 优先
        await sleep(Math.min(wait || baseDelayMs * 2 ** (i + 1), 15000));
        continue;
      }
      if (i < attempts - 1 && kind === "server") { await sleep(baseDelayMs * (i + 1) ** 2); continue; }
      throw last;
    }
    throw new HttpError("HTTP " + res.status, { status: res.status, kind: "client" });
  }
  throw last || new HttpError("请求失败");
}

export function makeClient(cfg) {
  const base = { headers: { "User-Agent": cfg.userAgent }, timeoutMs: cfg.requestTimeoutMs, attempts: cfg.retry.attempts, baseDelayMs: cfg.retry.baseDelayMs };
  return {
    json: (url, o = {}) => request(url, { ...base, ...o, headers: { ...base.headers, ...(o.headers || {}) } }),
    text: (url, o = {}) => request(url, { ...base, ...o, parse: "text", headers: { ...base.headers, ...(o.headers || {}) } })
  };
}