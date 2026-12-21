// src/render.mjs — 纯静态 SVG/HTML 组件（零依赖，可离线查看）
const COLORS = ["#2563eb", "#16a34a", "#d97706", "#dc2626", "#7c3aed", "#0891b2", "#be185d", "#65a30d"];

export const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export const trunc = (s, n) => { s = String(s == null ? "" : s); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const fmt = v => v >= 10000 ? (v / 1000).toFixed(0) + "k" : v >= 1000 ? (v / 1000).toFixed(1).replace(/\.0$/, "") + "k" : String(Math.round(v * 10) / 10);

/** 只允许 http(s) 与相对路径，挡住 javascript: 之类的外链 */
export function safeUrl(url) {
  const s = String(url == null ? "" : url).trim();
  if (/^https?:\/\//i.test(s)) return s;
  if (/^\/[^/]/.test(s)) return s;
  return "";
}

export function card(title, inner, note, id) {
  return '<div class="card"' + (id ? ' id="' + esc(id) + '"' : "") + "><h3>" + esc(title) + "</h3>" + inner + (note ? '<p class="note">' + esc(note) + "</p>" : "") + "</div>";
}

export function banner(lines, title) {
  const items = (lines || []).filter(Boolean);
  if (!items.length) return "";
  return '<div class="banner"><div class="bt">' + esc(title || "本周自动解读") + "</div><ul>" +
    items.map(l => "<li>" + esc(l) + "</li>").join("") + "</ul></div>";
}

// 大数字 KPI 卡：items = { label, value, sub?, delta?:{arrow,pct,dir} }
// 配色不用金融涨跌习惯（文献量下降不等于利好），统一用信息色：上升=靛蓝，下降=琥珀，持平=灰
export function kpiCards(items) {
  return '<div class="kpis">' + (items || []).map(i => {
    let d = "";
    if (i.delta && i.delta.arrow) {
      const pct = i.delta.pct == null ? "" : Math.abs(i.delta.pct) >= 1000 ? "10×+" : Math.abs(i.delta.pct).toFixed(0) + "%";
      const sign = i.delta.dir === "up" ? "+" : i.delta.dir === "down" ? "−" : "";
      d = '<div class="kd ' + esc(i.delta.dir || "flat") + '">' + esc(i.delta.arrow) +
        (pct ? " " + esc(sign + pct) : "") +
        '<span class="kds">' + esc(i.delta.sub || "环比上周") + "</span></div>";
    }
    return '<div class="kpi"><div class="kl">' + esc(i.label) + '</div><div class="kv">' + esc(i.value) + "</div>" +
      (i.sub ? '<div class="ks">' + esc(i.sub) + "</div>" : "") + d + "</div>";
  }).join("") + "</div>";
}

// 占比条：items = { name, count }
// base 为占比分母。传全库总数时百分比才是“占全库”，否则只是“占展示项之和”，注脚会写明，避免误读
export function sharebar(items, opt = {}) {
  const list = (items || []).filter(x => x.count > 0).slice(0, opt.maxN || 6);
  if (!list.length) return card(opt.title || "", '<p class="note">暂无数据</p>', opt.note, opt.id);
  const sum = list.reduce((a, b) => a + b.count, 0);
  const base = Number(opt.base) > 0 ? Number(opt.base) : sum;
  const max = Math.max(...list.map(i => i.count));
  const rows = list.map((it, i) => {
    const pct = base ? (it.count / base) * 100 : 0;
    const shown = pct >= 10 ? pct.toFixed(1) : pct.toFixed(2);
    return '<div class="srow"><span class="sn">' + esc(trunc(it.name, 22)) + '</span>' +
      '<span class="sbar"><i style="width:' + Math.max(1.5, it.count / max * 100).toFixed(2) + '%;background:' + COLORS[i % COLORS.length] + '"></i></span>' +
      '<span class="sp">' + shown + '%</span><span class="sc">' + fmt(it.count) + "</span></div>";
  }).join("");
  const baseNote = opt.base
    ? (base > sum ? "占比分母 " + fmt(base) + "（全库命中）" : "占比分母 " + fmt(base))
    : "占比分母为展示项合计 " + fmt(sum);
  return card(opt.title || "", '<div class="sharebar">' + rows + "</div>", [opt.note, baseNote].filter(Boolean).join(" · "), opt.id);
}

export function badges(list, opt = {}) {
  const items = (list || []).slice(0, opt.maxN || 12);
  if (!items.length) return card(opt.title || "", '<p class="note">本周无新晋关键词（Top 榜与历史一致或为首期）</p>', opt.note, opt.id);
  return card(opt.title || "", '<div class="badges">' + items.map(x =>
    '<span class="badge">' + esc(x.keyword || x.name || x) +
    (x.count ? '<em>' + fmt(x.count) + "</em>" : "") + "</span>").join("") + "</div>",
    opt.note || "本期首次进入高频榜的关键词", opt.id);
}

export function spotlight(items, opt = {}) {
  if (!items || items.length === 0) return "";
  const rows = items.map(it =>
    '<div class="spotrow">' +
      '<div class="spottop"><span class="jtag">' + esc(it.journal || "未知期刊") + "</span>" +
      '<span class="sdate">' + esc(it.date || "") + "</span></div>" +
      '<div class="spottitle"><a href="' + esc(it.href) + '" target="_blank">' + esc(it.title) + "</a></div>" +
      (it.note ? '<div class="spotnote">🔎 ' + esc(it.note) + "</div>" : "") +
      ((it.tags || []).length ? '<div class="spottags">' + it.tags.map(t => '<span class="chip">' + esc(t) + "</span>").join("") + "</div>" : "") +
    "</div>"
  ).join("");
  return '<section class="card"><h3>' + esc(opt.title || "⭐ 顶刊聚焦") + '<span class="cnt">' + items.length + "</span></h3>" + rows + "</section>";
}

export function hbar(items, opt = {}) {
  const list = (items || []).slice(0, opt.maxN || 10);
  if (!list.length) return card(opt.title || "", '<p class="note">暂无数据</p>', opt.note, opt.id);
  const W = 560, labW = 195, padR = 60, rowH = 24, H = list.length * rowH + 8;
  const max = Math.max(1, ...list.map(i => i.count));
  const bars = list.map((it, i) => {
    const w = Math.max(2, (it.count / max) * (W - labW - padR));
    const y = i * rowH + 4;
    return '<text x="' + (labW - 8) + '" y="' + (y + 14) + '" text-anchor="end" font-size="11" fill="#374151">' + esc(trunc(it.name, 24)) + "</text>" +
      '<rect x="' + labW + '" y="' + y + '" width="' + w + '" height="16" rx="3" fill="' + COLORS[0] + '"/>' +
      '<text x="' + (labW + w + 5) + '" y="' + (y + 13) + '" font-size="11" fill="#111827">' + fmt(it.count) + (opt.unit || "") + "</text>";
  }).join("");
  return card(opt.title || "", '<svg viewBox="0 0 ' + W + " " + H + '" style="width:100%">' + bars + "</svg>", opt.note, opt.id);
}

// 折线图。dualAxis=true 时两条线各自归一（左右各一套刻度），避免量级差异把一条线压平
export function line(series, opt = {}) {
  const s0 = series && series[0];
  const labels = ((s0 && s0.points) || []).map(p => String(p.x));
  if (labels.length < 2) {
    return card(opt.title || "", '<p class="note">' + esc(labels.length ? "仅一个数据点，随每周运行积累成曲线" : "暂无数据") + "</p>", opt.note, opt.id);
  }
  const W = 560, padL = 58, padR = 58, padT = 14, padB = 34, height = opt.height || 200;
  const dual = !!(opt.dualAxis && series.length === 2 && series[1].points.length === s0.points.length);
  const maxOf = s => Math.max(1, ...s.points.map(p => Number(p.y) || 0));
  const maxL = maxOf(series[0]);
  const maxR = dual ? maxOf(series[1]) : maxL;
  const iw = W - padL - padR, ih = height - padT - padB;
  const px = i => padL + (i / (labels.length - 1)) * iw;
  const py = (si, v) => padT + ih - ((Number(v) || 0) / (si === 0 ? maxL : maxR)) * ih;
  let g = "";
  for (let i = 0; i <= 4; i++) {
    const y = padT + ih - (ih * i) / 4;
    g += '<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" stroke="#e5e7eb"/>' +
      '<text x="' + (padL - 6) + '" y="' + (y + 4) + '" text-anchor="end" font-size="10" fill="#6b7280">' + fmt((maxL * i) / 4) + "</text>";
    if (dual) g += '<text x="' + (W - padR + 6) + '" y="' + (y + 4) + '" font-size="10" fill="#9ca3af">' + fmt((maxR * i) / 4) + "</text>";
  }
  const step = Math.max(1, Math.ceil(labels.length / 9));
  const xt = labels.map((l, i) => (i % step === 0 || i === labels.length - 1) ?
    '<text x="' + px(i) + '" y="' + (height - 12) + '" text-anchor="middle" font-size="10" fill="#6b7280">' + esc(trunc(l, 10)) + "</text>" : "").join("");
  const paths = series.map((s, si) => {
    const c = COLORS[si % COLORS.length];
    const pts = s.points.map((p, i) => px(i) + "," + py(si, p.y)).join(" ");
    return '<polyline points="' + pts + '" fill="none" stroke="' + c + '" stroke-width="2"/>' +
      s.points.map((p, i) => '<circle cx="' + px(i) + '" cy="' + py(si, p.y) + '" r="2.5" fill="' + c + '"><title>' + esc(p.x) + ": " + esc(String(p.y)) + "</title></circle>").join("");
  }).join("");
  const legend = series.length > 1 ? '<div class="legend">' + series.map((s, i) =>
    '<span><i style="background:' + COLORS[i % COLORS.length] + '"></i>' + esc(s.name) + "</span>").join("") + "</div>" : "";
  return card(opt.title || "", '<svg viewBox="0 0 ' + W + " " + height + '" style="width:100%">' + g + xt + paths + "</svg>" + legend, opt.note, opt.id);
}

export function table(headers, rows, opt = {}) {
  const list = (rows || []).slice(0, opt.maxN || 15);
  if (!list.length) return card(opt.title || "", '<p class="note">暂无数据</p>', opt.note, opt.id);
  const h = "<tr>" + headers.map(x => "<th>" + esc(x) + "</th>").join("") + "</tr>";
  const b = list.map(r => "<tr>" + r.map(c => "<td>" + c + "</td>").join("") + "</tr>").join("");
  return card(opt.title || "", "<table>" + h + b + "</table>", opt.note, opt.id);
}

const SPOT_CSS = ".spotrow{border-top:1px solid #eef0f3;padding:10px 2px}.spotrow:first-of-type{border-top:none}"
  + ".spottop{display:flex;gap:8px;align-items:center;margin-bottom:4px}"
  + ".jtag{background:#4338ca;color:#fff;font-size:11px;padding:2px 8px;border-radius:4px;font-weight:600}"
  + ".sdate{color:#94a3b8;font-size:12px}"
  + ".spottitle a{color:#0f172a;font-weight:600;text-decoration:none}.spottitle a:hover{color:#4338ca}"
  + ".spotnote{color:#475569;font-size:12.5px;margin-top:3px}"
  + ".spottags{margin-top:5px;display:flex;gap:6px;flex-wrap:wrap}"
  + ".chip{background:#eef2ff;color:#4338ca;font-size:11px;padding:1px 8px;border-radius:10px}";

export function page(title, cards, meta = {}) {
  const navItems = Array.isArray(meta.nav) ? meta.nav.filter(n => n && n.id && n.label) : [];
  const nav = navItems.length ? '<nav class="toc">' + navItems.map(n => '<a href="#' + esc(n.id) + '">' + esc(n.label) + "</a>").join("") + "</nav>" : "";
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(title) + "</title>" +
'<style>body{font-family:"Segoe UI","Microsoft YaHei",system-ui,sans-serif;margin:0;background:#f3f4f6;color:#111827}header{background:#111827;color:#fff;padding:18px 28px}header h1{margin:0;font-size:20px}header p{margin:4px 0 0;font-size:12px;color:#9ca3af}main{max-width:1240px;margin:0 auto;padding:18px}' +
'.banner{grid-column:1/-1;background:linear-gradient(90deg,#1d4ed8,#3b82f6);color:#fff;border-radius:12px;padding:14px 20px;box-shadow:0 2px 6px rgba(29,78,216,.25)}.banner .bt{font-size:13px;font-weight:700;opacity:.85;margin-bottom:6px}.banner ul{margin:0;padding:0;list-style:none}.banner li{font-size:13px;line-height:1.9;padding-left:16px;position:relative}.banner li:before{content:"";position:absolute;left:2px;top:11px;width:6px;height:6px;border-radius:3px;background:#fff;opacity:.7}' +
'.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-bottom:16px;grid-column:1/-1}.kpi{position:relative;background:#fff;border-radius:12px;padding:14px 16px 16px;box-shadow:0 1px 3px rgba(0,0,0,.08)}.kv{font-size:30px;font-weight:800;letter-spacing:-.5px;line-height:1.2}.kl{font-size:12px;color:#6b7280;margin-bottom:4px}.ks{font-size:11px;color:#9ca3af;margin-top:2px}.kd{margin-top:8px;font-size:15px;font-weight:700}.kd.up{color:#1d4ed8}.kd.down{color:#b45309}.kd.flat{color:#6b7280}.kds{font-size:11px;font-weight:400;color:#9ca3af;margin-left:6px}' +
'.toc{position:sticky;top:0;z-index:9;display:flex;gap:6px;overflow-x:auto;padding:8px 20px;background:#fff;border-bottom:1px solid #e5e7eb;scrollbar-width:none}.toc::-webkit-scrollbar{display:none}.toc a{color:#374151;text-decoration:none;font-size:12px;padding:5px 12px;border-radius:999px;background:#f3f4f6;white-space:nowrap}.toc a:hover{background:#e0e7ff;color:#3730a3}.card{scroll-margin-top:56px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(330px,1fr));gap:14px}.card{background:#fff;border-radius:12px;padding:14px 16px;box-shadow:0 1px 3px rgba(0,0,0,.08);min-width:0}.card h3{margin:0 0 10px;font-size:14px}.note{font-size:11px;color:#9ca3af;margin:8px 0 0}.legend{font-size:11px;color:#4b5563;margin-top:6px}.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:middle}.legend span{margin-right:14px}' +
'.sharebar .srow{display:flex;align-items:center;gap:8px;margin:7px 0}.sharebar .sn{width:120px;font-size:12px;color:#374151;text-align:right;flex:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sharebar .sbar{flex:1;height:14px;background:#f3f4f6;border-radius:7px;overflow:hidden}.sharebar .sbar i{display:block;height:100%;border-radius:7px}.sharebar .sp{width:48px;font-size:12px;font-weight:600;flex:none}.sharebar .sc{width:52px;font-size:11px;color:#9ca3af;flex:none;text-align:right}' +
'.badges{display:flex;flex-wrap:wrap;gap:8px}.badge{display:inline-flex;align-items:center;gap:5px;background:#eef2ff;color:#3730a3;border:1px solid #c7d2fe;border-radius:999px;padding:4px 12px;font-size:12px;font-weight:600}.badge em{font-style:normal;font-size:11px;color:#6366f1;font-weight:400}' +
'table{width:100%;border-collapse:collapse;font-size:12px}th,td{text-align:left;padding:5px 6px;border-bottom:1px solid #f0f0f0}th{color:#6b7280;font-weight:600}td a{color:#2563eb;text-decoration:none}td a:hover{text-decoration:underline}footer{max-width:1240px;margin:0 auto;padding:10px 28px 30px;font-size:11px;color:#9ca3af}' + SPOT_CSS + '</style></head><body><header><h1>' + esc(title) + "</h1><p>" + esc(meta.subline || "") + '</p></header>' + nav + '<main class="wrap"><div class="grid">' + cards.join("\n") + '</div></main><footer>' + (meta.footer || "") + "</footer></body></html>";
}