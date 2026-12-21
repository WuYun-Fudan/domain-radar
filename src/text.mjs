// src/text.mjs — 文本归类与关键词抽取（纯函数，无外部依赖）

export const STOP = new Set(("the and for with from that this are was were has have had not can may also using used based study studies patients patient results result novel new approach approaches via among between during more most than these those its our their into after which been will such both two three first second high low different potential important clinical treatment therapy disease diseases cells cell protein proteins gene genes human mice mouse rat model models expression activity agents agent identified identification analysis development show shows showed found role target targets targeting discovery drug drugs cancer tumor tumors vitro vivo towards toward revealed provide provides demonstrates demonstrate effective associated increased reduced targeting review abstract supplement introduction conclusion systematic meta system systems effect effects type types group data role").split(/\s+/));
export function keywords(titles) {
  const uni = {}, bi = {};
  for (const t of titles) {
    const w = t.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/)
      .filter(x => x.length > 2 && !/^\d+$/.test(x) && !STOP.has(x));
    w.forEach(x => { uni[x] = (uni[x] || 0) + 1; });
    for (let i = 0; i < w.length - 1; i++) {
      const b = w[i] + " " + w[i + 1];
      bi[b] = (bi[b] || 0) + 1;
    }
  }
  const top = (o, n, min) => Object.entries(o).filter(x => x[1] >= min)
    .sort((a, b) => b[1] - a[1]).slice(0, n).map(x => ({ name: x[0], count: x[1] }));
  const bis = top(bi, 10, 2);
  const unis = top(uni, 10, 3).filter(u => !bis.some(b => b.name.includes(u.name)));
  return [...bis, ...unis].slice(0, 15);
}

export const TOP_JOURNALS = /NEJM|New England Journal|Lancet|JAMA|BMJ|Nature(?! Methods)|Science|Cell(?!ular)|Cancer Cell|Cancer Discovery|Immunity|Molecular Cancer|Nature Medicine|Nature Reviews|Nature Biotechnology|Nature Chemical Biology|Signal Transduction and Targeted Therapy|Annals of Oncology|Journal of Clinical Oncology|Journal of Clinical Investigation|Drug Discovery Today|Pharmacology & Therapeutics|Trends in|Journal of Medicinal Chemistry|European Journal of Medicinal Chemistry|Acta Pharmaceutica Sinica B|Bioorganic Chemistry/i;
export function classify(title) {
  const t = title || "";
  if (/review|progress|advances|current status|overview/i.test(t)) return "综述";
  if (/trial|phase [I1-4]|randomized|patients with|clinical evaluation|efficacy and safety/i.test(t)) return "临床研究";
  if (/machine learning|deep learning|artificial intelligence|neural network|computational|in silico|network pharmacolog|cheminform|virtual screen|molecular docking|graph/i.test(t)) return "AI与计算方法";
  if (/synthes[ie]|derivative|analog|pharmacophore|QSAR|SAR|molecular dynamics|cryo-EM|crystal structure|complex structure|structural basis/i.test(t)) return "结构与药物化学";
  if (/inhibitor|agonist|antagonist|degrader|PROTAC|antibody|nanobody|vaccine|CAR-/i.test(t)) return "候选药物发现";
  if (/knockout|CRISPR|screening|identif|novel target|pathway|mechanism|biomarker|signature/i.test(t)) return "靶点与机制";
  return "药理与活性研究";
}
export function whatItDoes(title) {
  const m = (title || "").match(/(?:via|through|by)\s+([A-Za-z0-9\-/ ]{6,60})/i);
  const g = (title || "").match(/\b([A-Z][A-Z0-9]{2,7})\b/g);
  let note = "";
  if (g) note += "涉及分子标志 " + g.slice(0, 3).join("/") + "；";
  if (m) note += "作用途径：" + m[1].trim().replace(/\s+/g, " ") + "。";
  return note || null;
}

export const DISEASES = [
  ["肿瘤", /cancer|tumor|tumour|carcinoma|leukemia|lymphoma|melanoma|glioma|oncolog|metasta/i],
  ["免疫与炎症", /immune|inflamm|autoimmun|arthritis|cytokine|interleukin|psoria|colitis|ibd/i],
  ["代谢", /diabet|obes|metabolic|lipid|steato|insulin/i],
  ["心血管", /cardiac|cardio|myocar|heart|hypertens|atherosclero/i],
  ["神经与精神", /neuro|alzheimer|parkinson|brain|neuronal|depress|schizophren|epilep/i],
  ["感染", /infect|viral|virus|bacterial|covid|sars|tuberculo|antimicrobial|sepsi|fungal|parasit/i],
  ["呼吸", /lung|pulmonary|asthma|copd|pulmonary fibrosis/i],
  ["消化/肝病", /hepat|liver|gut|intestin|colon|gastric/i],
  ["肾病", /renal|kidney|nephro/i],
  ["血液", /hematolog|thrombos|anemia|coagul|platelet/i],
  ["骨骼肌肉", /osteo|bone|cartilage|muscle|sarcopen/i]
];
export function classifyDisease(title) {
  const hits = DISEASES.filter(d => d[1].test(title || "")).map(d => d[0]);
  return hits.length ? hits : ["通用/未指明"];
}

/* 检索式本身会主导词频（如 "therapeutic target"），统计前先剔除这些词，避免循环论证 */
export function queryTerms(query) {
  return new Set(String(query || "").toLowerCase()
    .replace(/[a-z]+\[[a-z]+\]/gi, " ")
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter(w => w.length > 2 && !["and", "or", "not", "the"].includes(w)));
}

export function queryPhrases(query) {
  const out = new Set();
  for (const m of String(query || "").matchAll(/"([^"]{3,60})"/g)) out.add(m[1].toLowerCase().replace(/\s+/g, " ").trim());
  return out;
}

/** 丢弃“就是检索词本身”的关键词：整词命中检索短语，或每个词都属于检索词 */
export function dropQueryTerms(list, query) {
  const tokens = queryTerms(query);
  const phrases = queryPhrases(query);
  return list.filter(k => {
    const name = String(k.name || "").toLowerCase().replace(/\s+/g, " ").trim();
    if (!name) return false;
    if (phrases.has(name) || tokens.has(name)) return false;
    const words = name.split(" ").filter(Boolean);
    return !(words.length > 0 && words.every(w => tokens.has(w)));
  });
}
