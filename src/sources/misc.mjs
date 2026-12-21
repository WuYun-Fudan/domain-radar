// src/sources/misc.mjs — EuropePMC / GDELT / SEC EDGAR / arXiv
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- EuropePMC ---------- */
export async function europepmc({ client, cfg, window }) {
  const data = {}, errors = {};
  const q = cfg.queries.epmc;
  const url = extra => "https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&pageSize=1&query=" +
    encodeURIComponent(extra);
  try {
    const win = "(" + q + ") AND FIRST_PDATE:[" + window.start + " TO " + window.end + "]";
    data.epmcWeek = (await client.json(url(win))).hitCount;
  } catch (e) { errors.epmcWeek = e.message; }
  return { data, errors };
}

/* ---------- GDELT：官方限制 5 秒 1 次，且 429 用明文返回，需单独处理 ---------- */
async function gdeltGet(client, cfg, mode, span, extra = "") {
  const u = "https://api.gdeltproject.org/api/v2/doc/doc?query=" + encodeURIComponent(cfg.queries.gdelt) +
    "&mode=" + mode + "&format=json&timespan=" + span + extra;
  // 快速失败：GDELT 常年限流，不值得为它拖慢整轮采集
  return client.json(u, { attempts: 1, timeoutMs: 12000 });
}

export async function gdelt({ client, cfg }) {
  const data = {}, errors = {};
  try { data.gdeltTimeline = await gdeltGet(client, cfg, "timelinevol", "90d"); } catch (e) { errors.gdeltTimeline = e.message; }
  try { data.gdeltWeek = await gdeltGet(client, cfg, "artlist", "7d", "&maxrecords=40&sort=datedesc"); } catch (e) { errors.gdeltWeek = e.message; }
  return { data, errors };
}

/* ---------- SEC EDGAR 全文检索 ---------- */
async function secCount(client, cfg, q, from, to) {
  const u = "https://efts.sec.gov/LATEST/search-index?q=" + encodeURIComponent(q) +
    "&dateRange=custom&startdt=" + from + "&enddt=" + to;
  const j = await client.json(u, { headers: { "User-Agent": cfg.userAgent } });
  return (j.hits && j.hits.total && j.hits.total.value) || 0;
}

export async function sec({ client, cfg, window }) {
  const data = {}, errors = {};
  if (!cfg.contactEmail) {
    errors.secByYear = "未配置 CONTACT_EMAIL：SEC 要求 User-Agent 内含真实联系方式，已跳过该源";
    return { data, errors };
  }
  const Y = Number(window.end.slice(0, 4));
  try {
    const out = {};
    for (const y of [Y - 3, Y - 2, Y - 1, Y]) {
      out[y] = await secCount(client, cfg, cfg.queries.sec, y + "-01-01", y === Y ? window.end : y + "-12-31");
      await sleep(200);
    }
    data.secByYear = out;
  } catch (e) { errors.secByYear = e.message; }
  return { data, errors };
}

/* ---------- arXiv ---------- */
export async function arxiv({ client, cfg }) {
  const data = {}, errors = {};
  try {
    const u = "https://export.arxiv.org/api/query?search_query=" + encodeURIComponent('all:"' + cfg.queries.arxiv + '"') +
      "&max_results=8&sortBy=submittedDate&sortOrder=descending";
    const xml = await client.text(u);
        const total = +((/opensearch:totalResults[^>]*>(\d+)</.exec(xml) || [])[1] || 0);
        const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(m => ({
          title: (/<title>([\s\S]*?)<\/title>/.exec(m[1]) || [])[1]?.trim().replace(/\s+/g, " ") || "",
          date: (/<published>(.{10})/.exec(m[1]) || [])[1] || "",
          link: (/<id>(.*?)<\/id>/.exec(m[1]) || [])[1] || ""
        }));
    data.arxiv = { total, entries };
  } catch (e) { errors.arxiv = e.message; }
  return { data, errors };
}
