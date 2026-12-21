// src/sources/clinicaltrials.mjs — ClinicalTrials.gov API v2
// 口径：标题或干预名命中检索词。旧版用全字段 query.term，命中全库 41%，几乎无区分度
const API = "https://clinicaltrials.gov/api/v2/studies";
export const PHASES = ["EARLY_PHASE1", "PHASE1", "PHASE2", "PHASE3", "PHASE4"];

export function scopeExpr(q) {
  return "(AREA[BriefTitle](" + q + ") OR AREA[InterventionName](" + q + "))";
}

async function count(client, expr) {
  const u = new URL(API);
  u.searchParams.set("countTotal", "true");
  u.searchParams.set("pageSize", "1");
  u.searchParams.set("fields", "NCTId");
  u.searchParams.set("filter.advanced", expr);
  const j = await client.json(u.toString());
  return Number(j.totalCount) || 0;
}

async function recent(client, cfg, scope, limit = 15) {
  const u = new URL(API);
  u.searchParams.set("filter.advanced", scope);
  u.searchParams.set("pageSize", String(limit));
  u.searchParams.set("sort", "StartDate:desc");
  const j = await client.json(u.toString());
  return (j.studies || []).map(s => {
    const p = s.protocolSection || {};
    const id = p.identificationModule || {};
    const st = p.statusModule || {};
    const sp = p.sponsorCollaboratorsModule || {};
    return {
      nct: id.nctId || "",
      title: id.briefTitle || "",
      phase: ((p.designModule && p.designModule.phases) || []).join("/"),
      start: (st.startDateStruct && st.startDateStruct.date) || st.startDate || "",
      sponsor: (sp.leadSponsor && sp.leadSponsor.name) || "",
      status: st.overallStatus || ""
    };
  }).filter(x => x.nct);
}

export async function collect({ client, cfg, window }) {
  const data = {}, errors = {};
  const scope = scopeExpr(cfg.queries.ctgov);
  try { data.ctTotal = await count(client, scope); } catch (e) { errors.ctTotal = e.message; }

  try {
    const phases = {};
    for (const ph of PHASES) phases[ph] = await count(client, scope + " AND AREA[Phase]" + ph);
    data.ctPhases = phases;
  } catch (e) { errors.ctPhases = e.message; }

  try {
    data.ctWeek = await count(client, scope + " AND AREA[StartDate]RANGE[" + window.start + "," + window.end + "]");
  } catch (e) { errors.ctWeek = e.message; }

  try { data.ctRecent = await recent(client, cfg, scope); } catch (e) { errors.ctRecent = e.message; }
  return { data, errors };
}