import { estNatif, lireNatif, pauseNatif } from "./voixNative.js";
import { reprogrammer as reprogrammerExo, annuler as annulerExo, notifierMaintenant } from "./rappelsExo.js";
import { numWhatsApp, prenomDe, lienWhatsApp } from "./whatsapp.js";
/* ============================================================
   FORMATION EN AUTONOMIE — Parcours Bâtisseur
   Lecture du manuel → questions → exercices → fiche → validation
   par le correcteur → module suivant.
   S'appuie sur sync.js (window.AbbaSync). Contenu : dossier content/.
   ============================================================ */
const S = () => window.AbbaSync;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const MODULES = [
  { id: "m1", titre: "Disciple de Christ", ready: true },
  { id: "m2", titre: "Guérir des Blessures de l'Âme", ready: true },
  { id: "m3", titre: "Cure d'Âme Personnelle", ready: true },
  { id: "m4", titre: "Aimer", ready: true },
  { id: "m5", titre: "Bâtir le Caractère", ready: true },
  { id: "m6", titre: "Le Saint-Esprit", ready: true },
  { id: "m7", titre: "Victoire par la Prière", ready: true },
  { id: "m8", titre: "Le Monde Spirituel", ready: true },
  { id: "m9", titre: "Évangélisation, Guérison, Délivrance", ready: true },
  { id: "m10", titre: "Les Ministères de Dieu", ready: true },
  { id: "m11", titre: "Maîtriser sa Santé et son Argent", ready: true },
  { id: "m12", titre: "Citoyenneté Responsable", ready: true },
  { id: "m13", titre: "Les Gestes de Premiers Secours", ready: true },
  { id: "m14", num: "14.1", titre: "Création de Richesse 1 : fondations et premier revenu", ready: true },
  { id: "m14b", num: "14.2", titre: "Création de Richesse 2 : faire grandir et se relever", ready: true },
];
const pad2 = (n) => String(n).padStart(2, "0");
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const dayNum = (s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
const dayIndex = (start) => dayNum(todayStr()) - dayNum(start) + 1; // 1 = jour de départ
const fmtDate = (start, k) => { const [y, m, d] = start.split("-").map(Number); const dt = new Date(Date.UTC(y, m - 1, d + k - 1)); return `${pad2(dt.getUTCDate())}/${pad2(dt.getUTCMonth() + 1)}`; };
const suiviKey = (mid, exId, fid) => `${mid}_${exId}_${fid}`;
const DECL_KEY = "declaration";
const JOUR_KEY = "journee";
const JOUR_LABELS = ["Prière du matin", "Prière de l’après-midi", "Prière du soir", "Lecture de la Bible", "Bilan du soir et plan du lendemain"];
const JOUR_MIN = 4;
const isPerm = (k) => k === DECL_KEY || k === JOUR_KEY;
// Texte brut → HTML sûr, avec les références bibliques rendues cliquables (exercices uniquement, pas les questions)
const escV = (t) => (window.AbbaVersets ? window.AbbaVersets.lierTexte(t) : esc(t));
const htmlV = (h) => (window.AbbaVersets ? window.AbbaVersets.lier(h, "ex") : h);
const modNum = (m) => m.num || m.id.slice(1);
const modTitle = (m) => `M${modNum(m)} — ${m.titre}`;
const STEPS = [["lecture", "Lecture"], ["qcm", "Questions"], ["exercices", "Exercices"], ["fiche", "Fiche"]];

const st = {
  user: null, isAdmin: false, isCorrecteur: false,
  meta: {}, prog: {}, parcours: [], lien: null, profile: {}, suivis: {}, focus: null, openEx: {}, tasksOpen: false, zp: { plan: {}, content: null, open: {} }, decl: null, mbti: null, mbtiLoading: false, openMbti: false, binome: { pair: null, last: "" }, loaded: { prog: false, meta: false },
  content: {}, view: { mod: null, step: "lecture" },
  cache: {}, msg: "",
  corr: { open: false, rows: null, loading: false, acc: { attente: true }, nbTraitees: 20 },
  adm: { open: false, correcteurs: [], liens: [], students: [], loaded: false },
  libre: { open: false, q: "", f: "tous", sel: new Set() },
  qcmDraft: {},
};
let unsubs = [];
let lastSync = "";

/* ---------- Démarrage / arrêt ---------- */
function stop() {
  unsubs.forEach((f) => { try { f && f(); } catch (e) {} });
  unsubs = [];
  if (st.adm && st.adm.unsub) { try { st.adm.unsub(); } catch (e) {} }
  st.adm = { open: false, correcteurs: [], liens: [], students: [], loaded: false }; st.libre = { open: false, q: "", f: "tous", sel: new Set() };
  st.user = null; st.meta = {}; st.prog = {}; st.suivis = {}; st.indispos = {}; st.indForm = false; st.rev = {}; st.rights = {}; st.zp.plan = {}; st.binome = { pair: null, last: "" }; st.loaded = { prog: false, meta: false }; st.parcours = []; st.lien = null;
  st.isAdmin = false; st.isCorrecteur = false; st.view = { mod: null, step: "lecture" };
  render(); renderIndispo();
}
async function start(user) {
  stop();
  st.user = user;
  const root = $("formationRoot");
  if (root) root.innerHTML = '<p class="settings-hint">Chargement…</p>';
  st.apercuOn = (() => { try { return localStorage.getItem("abba_apercu") !== "0"; } catch (e) { return true; } })();
  unsubs.push(S().watchAdminsData((map) => {
    st.adminsMap = map || {};
    st.rights = S().droitsDe(user.email, map || {});
    st.isAdmin = !!st.rights.admin;
    const at = $("apercuToggle"); if (at) at.checked = apercuActif();
    render();
  }));
  S().getUserProfile(user.uid).then((p) => { st.profile = p || {}; renderDash(); }).catch(() => {});
  if (!window.__fmProfilListener) { window.__fmProfilListener = true; window.addEventListener("abba:profil-modifie", () => { if (!st.user) return; S().getUserProfile(st.user.uid).then((p) => { st.profile = p || {}; renderDash(); render(); }).catch(() => {}); }); }
  MODULES.filter((m) => m.ready).forEach((m) => loadContent(m.id).then(() => { render(); }));
  // Ces deux requêtes ne bloquent plus le démarrage : si le réseau est lent ou coupé, le reste de la page (modules, tâches, déclaration) se charge quand même
  S().amICorrecteur(user.email).then((v) => { st.isCorrecteur = !!v; render(); }).catch(() => {});
  S().getMyLien(user.uid).then((l) => { st.lien = l; render(); }).catch(() => {});
  chargerMesEchanges().catch(() => {});
  unsubs.push(S().watchFormationMeta(user.uid, (m) => { st.meta = m || {}; st.loaded.meta = true; afterProgress(); render(); }));
  unsubs.push(S().watchFormationModules(user.uid, (p) => { st.prog = p || {}; st.loaded.prog = true; afterProgress(); verifierCorrections(); render(); }));
  S().findMyBinome(user.uid).then((pair) => {
    if (!pair) return;
    st.binome.pair = pair;
    unsubs.push(S().watchBinome(pair.id, (p) => { st.binome.pair = p; renderBinomeProgress(); }));
    pushProgress();
  }).catch(() => {});
  unsubs.push(S().watchZonesPlan(user.uid, (p) => { st.zp.plan = p || {}; render(); }));
  loadZonesContent();
  loadDeclContent();
  unsubs.push(S().watchSuivis(user.uid, (m) => { st.suivis = m || {}; render(); }));
  unsubs.push(S().watchIndispos(user.uid, (m) => { st.indispos = m || {}; renderIndispo(); render(); }));
  unsubs.push(S().watchRevisions(user.uid, (m) => { st.rev = m || {}; render(); }));
  unsubs.push(S().watchParcours(user.uid, (l) => { st.parcours = l || []; afterProgress(); }));
  render();
}

/* ---------- Règles de progression ---------- */
const acquis = () => st.meta.acquis || [];
const isComplete = (mid) => acquis().includes(mid) || (st.prog[mid] && st.prog[mid].ficheStatus === "validated" && st.prog[mid].qcm && st.prog[mid].qcm.ok);
const can = (d) => !!(st.rights && st.rights[d]);
const apercuActif = () => can("apercu") && st.apercuOn !== false;
const payOk = (mid) => !window.AbbaPaiements || window.AbbaPaiements.autorise(mid);
const isBlocked = () => !st.isAdmin && !!(st.meta.bloque && st.meta.bloque.actif);
const autoevalDone = () => !!(st.meta.autoevalFaite || (st.prog.autoeval && st.prog.autoeval.done));
function isUnlocked(i) {
  if (!autoevalDone()) return false;
  if (i === 0) return true;
  return isComplete(MODULES[i - 1].id);
}
function afterProgress() {
  if (!st.user) return;
  const done = MODULES.filter((m) => isComplete(m.id)).map((m) => m.id);
  const key = done.join(",") + "|" + st.parcours.join(",");
  if (key === lastSync) return;
  lastSync = key;
  const missing = done.filter((id) => !st.parcours.includes(id));
  if (missing.length) S().saveParcours(st.user.uid, [...st.parcours, ...missing]).catch(() => {});
  S().saveModulesSummary(st.user.uid, { formationValides: done.length }).catch(() => {});
}

async function fetchContent(name) {
  if (window.I18N && window.I18N.lang === "en") { const r = await fetch(`content/en/${name}.json`).catch(() => null); if (r && r.ok) return r; }
  return fetch(`content/${name}.json`);
}
async function loadContent(mid) {
  if (st.content[mid]) return st.content[mid];
  const file = mid === "autoeval" || mid === "charte" ? mid : "m" + String(mid.slice(1)).padStart(2, "0");
  try {
    const en = window.I18N && window.I18N.lang === "en";
    let r = en ? await fetch(`content/en/${file}.json`).catch(() => null) : null;
    let fallback = false;
    if (en && (!r || !r.ok)) { r = null; fallback = true; }
    if (!r) r = await fetch(`content/${file}.json`);
    if (!r.ok) throw new Error("HTTP " + r.status);
    st.content[mid] = await r.json();
    if (fallback) st.content[mid].__fr = true;
  } catch (e) {
    st.content[mid] = { error: true };
  }
  return st.content[mid];
}

/* ---------- Valeurs des champs (brouillon local + enregistré) ---------- */
function getVal(scope, fid, saved) {
  const k = scope + ":" + fid;
  return k in st.cache ? st.cache[k] : (saved ? saved[fid] : undefined);
}
function fieldDone(f, v, prefix) {
  if (f.type === "lienZones") return zonesEverComplete();
  if (f.type === "suivi") return (rythmeLibre() && !f.permanent) || !!st.suivis[f.permanent ? DECL_KEY : `${prefix}_${f.id}`];
  if (f.type === "tableau") return f.required ? Object.values(v || {}).filter((x) => String(x == null ? "" : x).trim()).length >= (f.min || 1) : true;
  if (f.type === "cases") return f.required ? Object.values(v || {}).some(Boolean) : true;
  if (f.type === "check") return f.optional ? true : v === true;
  if (f.type === "oui_non" || f.type === "scores") return v && Object.keys(v).length >= f.items.length;
  if (f.type === "grille") return !!v && Object.values(v).filter(Boolean).length >= f.rows.length * f.cols.length;
  if (f.type === "scale") return !!v;
  if (f.required) return typeof v === "string" ? v.trim().length > 0 : !!v;
  return true;
}
function fieldsComplete(fields, values, prefix) {
  return (fields || []).every((f) => (f.si && !(values && values[f.si.champ] === f.si.val)) || fieldDone(f, values ? values[f.id] : undefined, prefix));
}
function exoComplete(c, p) {
  // Un exercice « facultatif » (par ex. le test de leadership) ne bloque pas la validation du module
  return (c.exercices || []).filter((ex) => !ex.facultatif).every((ex) => fieldsComplete(ex.champs, (p.exercices || {})[ex.id], c.id + "_" + ex.id));
}
function stepStatus(c, p) {
  const lu = (p.lu || []).length >= (c.lecons || []).length;
  const q = !!(p.qcm && p.qcm.ok);
  const e = exoComplete(c, p);
  const f = p.ficheStatus === "submitted" || p.ficheStatus === "validated";
  return { lecture: lu, qcm: q, exercices: e, fiche: f };
}

/* ---------- Rendu des champs ---------- */
function renderSuivi(f, key) {
  const sv = st.suivis[key];
  const labels = f.labels || ["Fait"];
  let h = '<div class="fm-suivi">';
  if (!sv) {
    h += `${f.intro ? `<p class="small">${esc(f.intro)}</p>` : ""}<p class="small">Cet exercice dure ${f.jours} jours. <strong>Tu n'as pas besoin d'attendre la fin pour avancer</strong> : dès que tu le commences, tu peux continuer le parcours. Chaque jour, il apparaîtra sur ta page d'accueil jusqu'à ce que tu l'aies fait.</p>
      <button class="btn-primary" data-act="suivi-start" data-sk="${key}">▶ Commencer aujourd'hui</button></div>`;
    return h;
  }
  const pas = sv.pas || 1, idx = dayIndex(sv.start), per = idx < 1 ? 0 : Math.floor((idx - 1) / pas) + 1, done = sv.done || {};
  const unit = pas > 1 ? "S" : "J";
  const nDone = Object.values(done).reduce((a, x) => a + x.length, 0), total = sv.jours * labels.length;
  h += `<p class="small"><strong>${sv.jours > 60 ? `${nDone}</strong> faits — commencé le ${fmtDate(sv.start, 1)} · chaque jour, jusqu'à la fin de ta formation` : `${nDone}/${total}</strong> faits — commencé le ${fmtDate(sv.start, 1)}${per > sv.jours ? " — période terminée" : ""}`}</p><div class="fm-days">`;
  const startD = sv.jours > 60 ? Math.max(1, per - 6) : 1, endD = sv.jours > 60 ? Math.max(per, 1) : sv.jours;
  for (let d = startD; d <= endD; d++) {
    const future = d > per, isToday = d === per, got = done[String(d)] || [];
    const late = !future && !isToday && got.length < labels.length;
    h += `<div class="fm-day ${isToday ? "today" : ""} ${late ? "late" : ""} ${future ? "future" : ""}"><span class="fm-day-d">${unit}${d}<small>${fmtDate(sv.start, (d - 1) * pas + 1)}</small></span><span class="fm-day-s">` +
      labels.map((lb, i) => `<label><input type="checkbox" data-sv="${key}|${d}|${i}" ${got.includes(i) ? "checked" : ""} ${future ? "disabled" : ""}><b>${esc(lb)}</b></label>`).join("") +
      `</span>${late ? "<em>en retard</em>" : ""}${(sv.cibles || [])[d - 1] ? `<span class="fm-day-c">${esc(sv.cibles[d - 1])}</span>` : ""}</div>`;
    if ((f.notesJours || []).includes(d) && !future) {
      h += `<textarea class="text-input fm-day-note" rows="2" placeholder="${esc(f.notePlaceholder || "Ce que j'observe (facultatif)")}" data-svn="${key}|${d}">${esc((sv.notes || {})[String(d)] || "")}</textarea>`;
    }
  }
  return h + "</div></div>";
}
// Mélange déterministe (graine = identifiant étudiant + champ) : même ordre à chaque ouverture, ordre différent d'un étudiant à l'autre
function melangeOrdre(n, graine) {
  let h = 1779033703 ^ graine.length;
  for (let i = 0; i < graine.length; i++) { h = Math.imul(h ^ graine.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  const rnd = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const o = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  return o;
}
function renderField(f, scope, saved, readonly) {
  if (f.type === "suivi") return renderSuivi(f, f.permanent ? DECL_KEY : suiviKey(st.view.mod, scope.slice(3), f.id));
  if (f.type === "lienZones") return `<div class="fm-suivi"><p class="small"><strong>${zonesChosenCount()}/6</strong> zones avec un exercice choisi pour ${esc(monthLabel(monthKey()))}.</p><button class="btn-secondary" data-act="goto-zones">Choisir mes exercices dans l'onglet Zones de caractère →</button></div>`;
  const v = getVal(scope, f.id, saved);
  const key = `${scope}:${f.id}`;
  const dis = readonly ? "disabled" : "";
  if (f.type === "check") {
    return `<label class="fm-check"><input type="checkbox" data-f="${key}" data-t="check" ${v === true ? "checked" : ""} ${dis}><span>${esc(f.label)}</span></label>`;
  }
  if (f.type === "textarea") {
    return `<label class="field"><span>${esc(f.label)}</span><textarea class="text-input" rows="3" data-f="${key}" data-t="text" ${dis}>${esc(v || "")}</textarea></label>`;
  }
  if (f.type === "text") {
    return `<label class="field"><span>${esc(f.label)}</span><input class="text-input" type="text" data-f="${key}" data-t="text" value="${esc(v || "")}" ${dis}></label>`;
  }
  if (f.type === "select") {
    const fb = f.bonne && v ? (v === f.bonne ? `<p class="fm-fb ok">✓ Bonne réponse. ${esc(f.explication || "")}</p>` : `<p class="fm-fb ko">Réponse attendue : <strong>${esc(f.bonne)}</strong>. ${esc(f.explication || "")}</p>`) : "";
    const rt = f.retours && v && f.retours[v] ? `<p class="fm-fb partner">${esc(f.retours[v])}</p>` : "";
    return `<div class="field"><label><span>${esc(f.label)}</span><select class="text-input" data-f="${key}" data-t="text" ${dis}><option value="">—</option>${(f.options || []).map((o) => `<option ${v === o ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></label>${rt}${fb}</div>`;
  }
  if (f.type === "cases") {
    const ans = v || {};
    return `<div class="field"><span>${esc(f.label || "")}</span></div><div class="fm-cases">` + (f.items || []).map((it, i) => `<label class="fm-check"><input type="checkbox" data-f="${key}" data-t="cs" data-i="${i}" ${ans[i] ? "checked" : ""} ${dis}><span>${esc(it)}</span></label>`).join("") + "</div>";
  }
  if (f.type === "tableau") {
    const ans = v || {}, cols = f.cols || [""], c = tbCalc(f, ans);
    const out = (k, val, suf) => `<span class="fm-tb-out" data-out="${k}">${val == null ? "" : tbF(val) + (suf == null ? " F" : suf)}</span>`;
    let h = `<div class="field"><span>${esc(f.label || "")}</span></div>${f.aide ? `<p class="small">${esc(f.aide)}</p>` : ""}<div class="fm-tb" data-tb="${key}">`;
    f.rows.forEach((r, i) => {
      h += `<div class="fm-tb-row"><p class="fm-tb-l">${esc(r)}</p><div class="fm-tb-cells">` +
        cols.map((cn, j) => `<label>${cols.length > 1 || cn ? `<small>${esc(cn)}</small>` : ""}<input class="text-input" type="text" ${f.num ? 'inputmode="decimal"' : ""} data-f="${key}" data-t="tb" data-i="${i}_${j}" value="${esc(ans[i + "_" + j] || "")}" ${dis}></label>`).join("") +
        (f.ecart ? `<div class="fm-tb-c"><small>Écart</small>${out("ec:" + i, c.ec[i])}</div>` : "") +
        (f.pct ? `<div class="fm-tb-c"><small>Sur 100 000 F</small>${out("pf:" + i, c.pctF[i])}</div>` : "") + "</div></div>";
    });
    if (f.num && f.total) h += `<div class="fm-tb-row fm-tb-tot"><p class="fm-tb-l">${esc(f.total)}</p><div class="fm-tb-cells">` + cols.map((cn, j) => `<div class="fm-tb-c"><small>${esc(cn)}</small>${out("tot:" + j, c.tot[j], f.pct ? " %" : " F")}</div>`).join("") + (f.ecart ? `<div class="fm-tb-c"><small>Écart</small>${out("etot", c.etot)}</div>` : "") + "</div></div>";
    if (f.div) h += `<div class="fm-tb-row fm-tb-tot"><p class="fm-tb-l">${esc(f.div.label)}</p><div class="fm-tb-cells"><div class="fm-tb-c">${out("div", c.div)}</div></div></div>`;
    if (f.solde) h += `<div class="fm-tb-row fm-tb-tot"><p class="fm-tb-l">${esc(f.solde)}</p><div class="fm-tb-cells"><div class="fm-tb-c">${out("solde", c.solde)}</div></div></div>`;
    if (f.pct) h += `<div class="fm-tb-row fm-tb-tot"><p class="fm-tb-l">${esc(f.pct)}</p><div class="fm-tb-cells"><div class="fm-tb-c"><small>Ce qui reste (%)</small>${out("ps", c.pctSolde, " %")}</div><div class="fm-tb-c"><small>Sur 100 000 F</small>${out("psf", c.pctSolde * 1000)}</div></div></div>`;
    if (f.prixCalc) h += `<div class="fm-tb-row fm-tb-tot"><p class="fm-tb-l">A. Coûts variables par unité</p><div class="fm-tb-cells"><div class="fm-tb-c">${out("pa", c.pa)}</div></div></div><div class="fm-tb-row fm-tb-tot"><p class="fm-tb-l">B. Marge par unité (prix de vente − A)</p><div class="fm-tb-cells"><div class="fm-tb-c">${out("pb", c.pb)}</div></div></div><div class="fm-tb-row fm-tb-tot"><p class="fm-tb-l">D. Seuil de rentabilité (coûts fixes ÷ B), en unités par mois</p><div class="fm-tb-cells"><div class="fm-tb-c">${out("pd", c.pd, " unités")}</div></div></div>`;
    return h + "</div>";
  }
  if (f.type === "choix") {
    const ok = f.bonne && v;
    const fb = ok ? (v === f.bonne ? `<p class="fm-fb ok">✓ Bonne réponse. ${esc(f.explication || "")}</p>` : `<p class="fm-fb ko">✗ Ce n'est pas la bonne réponse. ${esc(f.explication || "")}</p>`) : "";
    return `<div class="field"><p><strong>${esc(f.label)}</strong></p>` + (f.options || []).map((o) => `<label class="fm-opt"><input type="radio" name="${key}" data-f="${key}" data-t="text" value="${esc(o)}" ${v === o ? "checked" : ""} ${dis}><span>${esc(o)}</span></label>`).join("") + `${fb}</div>`;
  }
  if (f.type === "scale") {
    return `<div class="field"><span>${esc(f.label)}</span><div class="fm-scale">${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="${key}" data-f="${key}" data-t="num" value="${n}" ${String(v) === String(n) ? "checked" : ""} ${dis}><b>${n}</b></label>`).join("")}</div></div>`;
  }
  if (f.type === "oui_non") {
    const ans = v || {};
    const done = Object.keys(ans).length;
    let h = `<p class="settings-hint">${done}/${f.items.length} réponses</p><div class="fm-yn">`;
    f.items.forEach((it, i) => {
      const k = String(i + 1);
      h += `<div class="fm-yn-row"><span class="fm-yn-n">${k}</span><span class="fm-yn-q">${esc(it)}</span><span class="fm-yn-b">` +
        ["oui", "non"].map((o) => `<label><input type="radio" name="${key}-${k}" data-f="${key}" data-t="yn" data-i="${k}" value="${o}" ${ans[k] === o ? "checked" : ""} ${dis}><b>${o === "oui" ? "Oui" : "Non"}</b></label>`).join("") + `</span></div>`;
    });
    h += "</div>";
    if (done >= f.items.length) h += renderIndicateurs(f, ans);
    return h;
  }
  if (f.type === "grille") {
    const ans = v || {};
    let h = `<p class="settings-hint">${Object.values(ans).filter(Boolean).length}/${f.rows.length * f.cols.length} réponses</p>`;
    f.rows.forEach((r, i) => {
      h += `<div class="fm-grid-row"><p class="fm-grid-t">${esc(r)}</p>`;
      f.cols.forEach((cl, j) => {
        const k = `${i}_${j}`;
        h += `<label class="fm-grid-c"><span>${esc(cl)}</span><select class="text-input" data-f="${key}" data-t="grille" data-i="${k}" ${dis}><option value="">—</option>${f.options.map((o) => `<option ${ans[k] === o ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></label>`;
      });
      h += "</div>";
    });
    return h;
  }
  if (f.type === "scores") {
    const ans = v || {};
    const done = Object.keys(ans).length;
    let h = `<p class="settings-hint">${done}/${f.items.length} réponses</p>${f.legende ? `<p class="small"><strong>${esc(f.legende)}</strong></p>` : ""}<div class="fm-yn">`;
    // f.melange : affirmations dans un ordre propre à chaque étudiant, sans titres de compétences (le calcul se fait en coulisses)
    const ordre = f.melange ? melangeOrdre(f.items.length, ((st.user && st.user.uid) || "") + ":" + f.id) : f.items.map((_, i) => i);
    ordre.forEach((i, pos) => {
      const it = f.items[i];
      const k = String(i + 1);
      const sec = f.melange ? null : (f.sections || []).find((s) => s.de === i + 1);
      if (sec) h += `<p class="fm-bloc">${esc(sec.titre)}</p>`;
      h += `<div class="fm-yn-row"><span class="fm-yn-n">${f.melange ? pos + 1 : k}</span><span class="fm-yn-q">${esc(it)}<span class="fm-sc">` +
        (f.echelle || [0, 1, 2, 3]).map((n) => `<label><input type="radio" name="${key}-${k}" data-f="${key}" data-t="sc" data-i="${k}" value="${n}" ${String(ans[k]) === String(n) ? "checked" : ""} ${dis}><b>${n}</b></label>`).join("") + `</span></span></div>`;
    });
    h += "</div>";
    if (done >= f.items.length) h += f.dimensions ? renderMbtiResult(f, ans) : f.ministere ? renderMinistereResult(f, ans) : f.resultat === "bilan" ? renderBilanResult(f, ans) : renderScoresResult(f, ans);
    return h;
  }
  return "";
}
/* ---------- Tableaux à remplir (montants avec totaux automatiques) ---------- */
const tbN = (x) => { const n = parseFloat(String(x == null ? "" : x).replace(/[\s\u00a0\u202f]/g, "").replace(",", ".")); return isFinite(n) ? n : 0; };
const tbF = (n) => (Math.round(n * 100) / 100).toLocaleString(window.I18N && window.I18N.lang === "en" ? "en-US" : "fr-FR").replace(/[\u202f\u00a0]/g, " ");
function tbCalc(f, ans) {
  const cols = f.cols || [""];
  const cell = (i, j) => tbN(ans[i + "_" + j]);
  const tot = cols.map((_, j) => f.rows.reduce((a, _r, i) => a + cell(i, j), 0));
  const pa = cell(0, 0) + cell(1, 0), pb = cell(2, 0) - pa, pd = pb > 0 ? Math.ceil(cell(3, 0) / pb) : null;
  return {
    tot, pa, pb, pd,
    ec: f.ecart ? f.rows.map((_, i) => cell(i, 0) - cell(i, 1)) : [],
    etot: f.ecart ? tot[0] - tot[1] : 0,
    div: f.div ? tot[0] / f.div.n : 0,
    solde: f.solde ? cell(0, 0) - f.rows.slice(1).reduce((a, _r, i) => a + cell(i + 1, 0), 0) : 0,
    pctF: f.pct ? f.rows.map((_, i) => cell(i, 0) * 1000) : [],
    pctSolde: f.pct ? 100 - tot[0] : 0,
  };
}
function fieldDef(k) {
  const [scope, ...rest] = k.split(":");
  const fid = rest.pop(), c = st.content[st.view.mod];
  if (!c) return null;
  if (scope === "fiche") return (c.fiche.champs || []).find((x) => x.id === fid) || null;
  if (scope === "ex") { const ex = (c.exercices || []).find((x) => x.id === rest.join(":")); return ex ? (ex.champs || []).find((x) => x.id === fid) || null : null; }
  return null;
}
function tbRefresh(el) {
  const k = el.dataset.f, f = fieldDef(k), box = el.closest("[data-tb]");
  if (!f || f.type !== "tableau" || !f.num || !box) return;
  const c = tbCalc(f, st.cache[k] || {});
  box.querySelectorAll("[data-out]").forEach((n) => {
    const [kind, idx] = n.dataset.out.split(":");
    const v = kind === "tot" ? c.tot[idx] : kind === "ec" ? c.ec[idx] : kind === "etot" ? c.etot : kind === "div" ? c.div : kind === "solde" ? c.solde : kind === "pf" ? c.pctF[idx] : kind === "ps" ? c.pctSolde : kind === "psf" ? c.pctSolde * 1000 : kind === "pa" ? c.pa : kind === "pb" ? c.pb : kind === "pd" ? c.pd : null;
    n.textContent = v == null ? "" : tbF(v) + (kind === "pd" ? " unités" : kind === "ps" || (kind === "tot" && f.pct) ? " %" : " F");
  });
}
function lvlOf(tbl, t) { let out = ""; (tbl || []).forEach(([mn, lb]) => { if (t >= mn) out = lb; }); return out; }
function noteSur10(total, nb, mx) { const mn = nb, top = nb * mx; return Math.max(1, Math.min(10, Math.round((total - mn) / (top - mn) * 9 + 1))); }
function renderBilanResult(f, ans) {
  const mx = Math.max(...(f.echelle || [1, 2, 3]));
  const rows = (f.groupes || []).map((g) => ({ g, total: g.items.reduce((a, n) => a + Number(ans[String(n)] || 0), 0), max: g.items.length * mx }));
  let h = '<div class="fm-result"><p class="eyebrow">Tes résultats</p>';
  rows.forEach((r) => {
    const lv = lvlOf(f.niveauxGroupe, r.total);
    const note = f.noteSur10 ? noteSur10(r.total, r.g.items.length, mx) : null;   // note sur 10 : le minimum possible vaut 1, le maximum 10
    h += `<div class="bm-row"><span class="bm-n bm-wide">${esc(r.g.nom)}</span><div class="bm-bar"><i style="width:${Math.round(r.total / r.max * 100)}%"></i></div><b>${note != null ? note + "/10" : r.total + "/" + r.max}</b></div>${lv ? `<p class="small" style="margin:0 0 8px">${esc(lv)} · ${r.total}/${r.max}</p>` : ""}`;
  });
  if (f.niveauxTotal) {
    const tot = rows.reduce((a, r) => a + r.total, 0), mt = rows.reduce((a, r) => a + r.max, 0);
    h += `<p>Score total : <strong>${tot}/${mt}</strong><br>${esc(lvlOf(f.niveauxTotal, tot))}</p>`;
  }
  const pick = rows.reduce((b, r) => ((f.priorite === "haute" ? r.total > b.total : r.total < b.total) ? r : b), rows[0]);
  if (pick && f.prioriteLabel) h += `<p>${esc(f.prioriteLabel)} : <strong>${esc(pick.g.nom)}</strong> (${pick.total}/${pick.max})</p>`;
  // Jalons adaptés au niveau (f.jalons : [{min, titre, message, blocs:[{t, l:[…]}], eviter}]) et action possible pour le domaine prioritaire (g.action)
  if (f.jalons && f.jalons.length) {
    const tot = rows.reduce((a, r) => a + r.total, 0);
    const jl = f.jalons.reduce((b, j) => (tot >= j.min ? j : b), f.jalons[0]);
    h += `<div class="fm-advice"><p class="eyebrow">${esc(jl.titre)}</p>${jl.message ? `<p><em>${esc(jl.message)}</em></p>` : ""}` +
      (jl.blocs || []).map((bl) => `<p><strong>${esc(bl.t)}</strong></p><ul>${(bl.l || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`).join("") +
      (jl.eviter ? `<p class="small"><strong>À éviter à ce niveau :</strong> ${esc(jl.eviter)}</p>` : "") + `</div>`;
  }
  if (pick && pick.g.action) {
    h += `<div class="fm-advice"><p class="eyebrow">${esc(f.actionLabel || "Une action possible")} — ${esc(pick.g.nom)}</p><p>${esc(pick.g.action)}</p>` +
      (pick.g.ou ? `<p class="small"><strong>Où approfondir :</strong> ${esc(pick.g.ou)}</p>` : "") + `</div>`;
  }
  if (f.note) h += `<p class="small"><em>${esc(f.note)}</em></p>`;
  return h + "</div>";
}
function renderMinistereResult(f, ans) {
  const sum = (items) => items.reduce((a, n) => a + Number(ans[String(n)] || 0), 0);
  const rows = f.groupes.map((g) => ({ g, total: sum(g.items) })).sort((a, b) => b.total - a.total);
  const seuil = f.seuil || 12, top = rows.filter((r) => r.total >= seuil).slice(0, 3), focus = top.length ? top : rows.slice(0, 2);
  let h = '<div class="fm-result"><p class="eyebrow">Tes résultats</p>';
  rows.forEach((r) => { const mx = r.g.items.length * 3; h += `<div class="bm-row"><span class="bm-n bm-wide">${esc(r.g.nom)}</span><div class="bm-bar"><i style="width:${Math.round(r.total / mx * 100)}%"></i></div><b>${r.total}/${mx}</b></div>`; });
  h += top.length
    ? `<p>Ce qui ressort le plus dans ta vie (${seuil} et plus) : <strong>${top.map((r) => esc(r.g.nom)).join(", ")}</strong>.</p>`
    : `<p>Aucun score n'atteint ${seuil} : tes capacités ministérielles sont encore à découvrir et à développer par le service. Voici tes deux scores les plus hauts.</p>`;
  focus.forEach((r) => {
    h += `<div class="fm-advice"><p class="eyebrow">${esc(r.g.nom)} — ${r.total}/${r.g.items.length * 3}</p><p class="small">${escV(r.g.ref || "")}</p><p>${escV(r.g.cours || "")}</p><p><strong>Comment la développer</strong></p><ul>${(r.g.steps || []).map((s) => `<li>${escV(s)}</li>`).join("")}</ul></div>`;
  });
  return h + `<p class="small"><em>Ces résultats montrent des tendances, pas un appel officiel. Une fonction se confirme dans la pratique et par d'autres qui reconnaissent ce que tu as déjà reçu (Actes 13:1-3). Sers, observe et demande un retour.</em></p></div>`;
}
function mbtiResult(f, ans) {
  const sum = (items) => items.reduce((a, n) => a + Number(ans[String(n)] || 0), 0);
  const rows = (f.dimensions || []).map((d) => {
    const sa = sum(d.a.items), sb = sum(d.b.items);
    return { d, sa, sb, letter: sa > sb ? d.a.l : d.b.l };
  });
  return { rows, type: rows.map((r) => r.letter).join("") };
}
async function loadMbtiProfils() {
  if (st.mbti || st.mbtiLoading) return;
  st.mbtiLoading = true;
  try { const r = await fetchContent("mbti-profils"); if (!r.ok) throw new Error(r.status); st.mbti = await r.json(); }
  catch (e) { st.mbti = { intro: "", profils: {} }; }
  st.mbtiLoading = false;
  render();
}
function renderMbtiResult(f, ans) {
  const r = mbtiResult(f, ans);
  let h = '<div class="fm-result"><p class="eyebrow">Tes résultats</p>';
  r.rows.forEach((x, i) => { h += `<p><strong>Dimension ${i + 1}</strong> : ${esc(x.d.a.nom)} (${x.d.a.l}) ${x.sa}/15 · ${esc(x.d.b.nom)} (${x.d.b.l}) ${x.sb}/15 → <strong>${x.letter}</strong></p>`; });
  h += `<p>Ton type MBTI : <strong style="font-size:20px;letter-spacing:.15em;">${esc(r.type)}</strong></p><p class="small"><em>C'est un outil pour mieux te connaître, pas un diagnostic : tu n'es jamais réduit(e) à quatre lettres.</em></p>`;
  const mp = window.__monProfil || {};
  if (mp.mbti === r.type) h += '<p class="small" style="color:#4C7A5E;">✓ Confirmé dans ton profil (Réglages)</p>';
  else h += `<p><button class="btn-primary" type="button" data-mbti-confirm="${esc(r.type)}">Je confirme ce résultat</button></p>`;
  if (st.user && mp.mbtiCalcule !== r.type && st.mbtiSaved !== r.type) { st.mbtiSaved = r.type; S().saveMyProfilFormation(st.user.uid, { mbtiCalcule: r.type }).catch(() => {}); }
  const prof = st.mbti && st.mbti.profils && st.mbti.profils[r.type];
  if (prof) h += `<details class="fm-lecon" data-mbti="1" ${st.openMbti ? "open" : ""}><summary>📖 Comprendre mon type : ${esc(r.type)} — ${esc(prof.nom)}</summary><div class="fm-texte">${window.AbbaVersets ? window.AbbaVersets.lier((st.mbti.intro || "") + prof.html, "mbti") : (st.mbti.intro || "") + prof.html}</div></details>`;
  else { h += '<p class="small">Chargement de la description de ton type…</p>'; loadMbtiProfils(); }
  return h + "</div>";
}
function scoreTotals(f, ans) {
  return (f.groupes || []).map((g) => ({ g, total: g.items.reduce((a, n) => a + Number(ans[String(n)] || 0), 0) }));
}
function scoreLevel(f, t) { return (f.interpretation || [])[t <= 5 ? 0 : t <= 10 ? 1 : t <= 15 ? 2 : 3] || ""; }
function renderScoresResult(f, ans) {
  const rows = scoreTotals(f, ans);
  const max = Math.max(...rows.map((r) => r.total));
  let h = '<div class="fm-result"><p class="eyebrow">Tes résultats</p>';
  rows.forEach((r) => { h += `<p><strong>${esc(r.g.nom)}</strong> (${esc(r.g.masque)}) : ${r.total} / ${r.g.items.length * 3}${r.total === max ? " ← la plus élevée" : ""}<br><span class="small">${esc(scoreLevel(f, r.total))}</span></p>`; });
  if (f.note) h += `<p class="small"><em>${esc(f.note)}</em></p>`;
  return h + "</div>";
}
function renderIndicateurs(f, ans) {
  let h = '<div class="fm-result"><p class="eyebrow">Tes résultats</p>';
  (f.indicateurs || []).forEach((ind, i) => {
    let oui = 0, total = 0;
    for (let k = ind.a; k <= ind.b; k++) { total++; if (ans[String(k)] === "oui") oui++; }
    h += `<p><strong>${esc(ind.t)}</strong> — ${oui} « Oui » sur ${total} (questions ${ind.a} à ${ind.b})<br><span class="small">${escV((f.resultats || [])[i] || "")}</span></p>`;
  });
  if (f.resultats && f.resultats[7]) h += `<p class="small"><em>${escV(f.resultats[7])}</em></p>`;
  return h + "</div>";
}

/* ---------- Écran principal ---------- */
const TT = (fr, en) => (window.I18N && window.I18N.lang === "en" ? en : fr);
function renderLectureJour() {
  const box = $("dashLecture");
  if (!box) return;
  const L = st.user && window.AbbaLecture && window.AbbaLecture.prochain ? window.AbbaLecture.prochain() : null;
  if (!L || L.fini) { box.innerHTML = ""; st.jourLec = null; majJour(); return; }
  const nom = (l) => (window.AbbaBible && window.AbbaBible.nom ? window.AbbaBible.nom(l) : "#" + l);
  const puces = (segs) => `<span class="lec-puces">${segs.map((s) => `<button type="button" class="lec-chap" data-lh="lire" data-l="${s.l}" data-c="${s.c}">${esc(nom(s.l))} ${s.c}</button>`).join("")}</span>`;
  const ligneJour = (x) => `<div class="lec-ligne-j"><strong>${TT("Jour", "Day")} ${x.n}</strong> ${puces(x.segs)}<button type="button" class="btn-secondary" data-lh="fait" data-j="${x.n}">✓ ${TT("J’ai lu", "I have read")}</button></div>`;
  const pl = (n) => (n > 1 ? "s" : "");
  const premier = L.du[0];
  let classe, titre, corps = "";
  if (L.statut === "pas-commence") {
    classe = "neutre"; titre = `📖 ${TT("Lecture du jour · pas encore commencée", "Today’s reading · not started yet")}`;
    corps = `<p class="small">${TT("Le calendrier compte à partir du jour où tu commences : ce jour-là, c’est le jour 1.", "The calendar counts from the day you start: that day is day 1.")}</p>
      <button type="button" class="btn-primary full" data-lh="demarrer">▶ ${TT("Commencer aujourd’hui", "Start today")}</button>
      <div class="fm-nav"><button type="button" class="btn-secondary" data-lh="plan">${TT("Voir le calendrier", "See the calendar")}</button></div>`;
  } else if (L.statut === "retard" || L.statut === "aujourdhui") {
    const rouge = L.statut === "retard";
    classe = rouge ? "rouge" : "orange";
    titre = rouge
      ? `📖 ${TT(`En retard de ${L.retards} jour${pl(L.retards)}`, `${L.retards} day${pl(L.retards)} behind`)} · ${esc(premier.libelle)}`
      : `📖 ${TT("Lecture du jour", "Today’s reading")} · ${TT("Jour", "Day")} ${premier.n} · ${esc(premier.libelle)}`;
    corps = `${L.du.slice(0, 5).map(ligneJour).join("")}${L.du.length > 5 ? `<p class="small">${TT(`… et ${L.du.length - 5} autre${pl(L.du.length - 5)} : voir le calendrier.`, `… and ${L.du.length - 5} more: see the calendar.`)}</p>` : ""}
      <button type="button" class="btn-primary full" data-lh="lire" data-l="${premier.segs[0].l}" data-c="${premier.segs[0].c}">${TT("Lire maintenant →", "Read now →")}</button>
      <div class="fm-nav"><button type="button" class="btn-secondary" data-lh="plan">${TT("Voir le calendrier", "See the calendar")}</button></div>`;
  } else {
    classe = "ok";
    titre = L.rattrapageAujourdhui
      ? `✓ ${TT("Jour de rattrapage · rien à rattraper", "Catch-up day · nothing to catch up on")}`
      : `✓ ${TT("Lecture du jour faite", "Today’s reading done")}${L.avance > 0 ? ` · ${TT(`${L.avance} jour${pl(L.avance)} d’avance`, `${L.avance} day${pl(L.avance)} ahead`)}` : ""}`;
    corps = `<p class="small lec-ok-l">${TT("Tu es à jour. Bravo !", "You are up to date. Well done!")}${L.suivant ? ` ${TT("Si tu veux avancer :", "If you want to get ahead:")} <button type="button" class="lien-mini" data-lh="plan">${TT("voir le calendrier", "see the calendar")}</button>` : ""}</p>`;
  }
  st.jourLec = { classe, titre };
  box.innerHTML = `<div class="jour-sec jour-sec-lec lec-${classe}"><p class="jour-sec-t"><span class="lec-puce-etat"></span><span>${titre}</span></p><div class="lec-corps">${corps}</div></div>`;
  majJour();
}
/* Carte unique « Tâches du jour » : lecture du jour + exercices, accordéon sur place */
function majJour() {
  const car = $("dashJour");
  if (!car) return;
  const lec = st.jourLec || null, nT = st.jourN || 0, retardT = !!st.jourRetard;
  if (!lec && !nT) { car.hidden = true; return; }
  const lecAFaire = !!lec && lec.classe !== "ok";
  const n = nT + (lecAFaire ? 1 : 0);
  const rouge = retardT || (lec && lec.classe === "rouge");
  const etat = n === 0 ? "ok" : rouge ? "rouge" : "orange";
  car.hidden = false;
  car.className = `card jour-carte jour-${etat}${n > 0 && !st.jourVu ? " jour-neuf" : ""}`;
  const t = $("jourTitre"), b = $("jourBadge");
  if (t) t.textContent = n === 0 ? (lec ? lec.titre.replace(/<[^>]*>/g, "") : TT("✓ Tout est fait aujourd’hui", "✓ All done today")) : TT("⏰ Tâches du jour", "⏰ Today’s tasks") + (rouge ? TT(" · ⚠ en retard", " · ⚠ behind") : "");
  if (b) { b.textContent = n; b.hidden = n === 0; }
  const corps = $("jourCorps"), head = $("jourHead");
  if (corps) corps.hidden = !st.jourOuvert;
  if (head) head.setAttribute("aria-expanded", st.jourOuvert ? "true" : "false");
  car.classList.toggle("open", !!st.jourOuvert);
}
function renderTermine() {
  const box = $("dashTermine");
  if (!box) return;
  if (!st.user || !parcoursTermine()) { box.hidden = true; box.innerHTML = ""; return; }
  const last = Math.max(0, ...MODULES.map((m) => toMs((st.prog[m.id] || {}).validatedAt) || 0));
  box.hidden = false;
  // Le certificat de fin de formation ouvre la Mise en Action : on le lit une seule fois, puis la carte est redessinée
  if (st.certParcours === undefined && !st.certCharge) {
    st.certCharge = true;
    S().getAttestation(st.user.uid, "parcours").then((c) => { st.certParcours = c || null; renderTermine(); }).catch(() => { st.certParcours = null; });
  }
  box.innerHTML = `<p class="eyebrow">🎉 Parcours terminé</p><p>Tu as validé tous les modules${last ? " le " + new Date(last).toLocaleDateString(LOC(), { day: "numeric", month: "long", year: "numeric" }) : ""}. Félicitations !</p><p class="small">Tu n’es plus suivi par un correcteur. Tes modules restent ouverts : relis-les et refais les exercices quand tu veux, tes réponses restent privées.</p><a class="link-btn" href="https://batisseursbibliques.org/abba-life/" style="display:block;">Continuer avec ABBA Life (checklist, finance, agenda) →</a>${window.AbbaPaiements && !window.AbbaPaiements.complet() ? `<p class="small">${TT("Pour ouvrir la Mise en Action, termine d’abord ton paiement (voir « Mon paiement »).", "To open Taking Action, first complete your payment (see “My payment”).")}</p>` : (st.certParcours ? `<a class="link-btn" href="https://batisseursbibliques.org/abba-mise-en-action/" style="display:block;margin-top:6px;">Entrer dans la Mise en Action (Phase 2) →</a>` : `<p class="small">${TT("Ton certificat de fin de formation sera délivré par ton coordinateur. La Mise en Action s’ouvrira alors.", "Your completion certificate will be issued by your coordinator. Taking Action will then open.")}</p>`)}`;
// Le certificat est lu une seule fois, puis la carte est redessinée
}
/* Lien direct depuis la Mise en Action : …/ABBA-Parcours/#module=m5 ouvre ce module, si la personne y a accès
   (module ouvert, paiement fait). Sinon elle reste sur la liste de ses modules. */
function ouvrirModuleDepuisLien() {
  const m = (location.hash.match(/^#module=(m\d+b?)$/) || [])[1];
  if (!m || !st.user || st.view.mod || st.lienModuleFait) return;
  if (!st.lienOngletFait) {
    st.lienOngletFait = true;
    const tab = document.querySelector('.tab[data-tab="parcours"]');
    if (tab) tab.click();
  }
  const b = document.querySelector('#formationRoot .fm-mod[data-m="' + m + '"]');
  if (!b) return;                       // la liste n'est pas encore affichée : on réessaiera à l'affichage suivant
  st.lienModuleFait = true;
  try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
  if (b.dataset.act === "open") b.click();
}

function render() {
  renderTermine();
  renderLectureJour();
  renderDash();
  renderBinomeProgress();
  renderZonesPlan();
  renderDecl();
  ttsRestore();
  const root = $("formationRoot");
  if (!root) return;
  if (!st.user) { root.innerHTML = ""; renderCorrEtGestion(); return; }
  let h = "";
  if (isBlocked()) h += renderBlocked();
  else if (st.view.mod === "autoeval") h += renderAutoeval();
  else if (st.view.mod === "charte") h += renderCharte();
  else if (st.view.mod) h += renderModuleView();
  else h += renderNotices() + renderModuleList();
  root.innerHTML = h;
  renderCorrEtGestion();
  ttsRestore();
  if (st.msg) { const m = root.querySelector(".fm-msg"); if (m) setTimeout(() => { st.msg = ""; if (m.parentNode) m.remove(); }, 4000); }
  if (st.view.mod && !st.content[st.view.mod]) loadContent(st.view.mod).then(render);
  if (st.focus) { const el = document.getElementById("ex-" + st.focus); if (el) { st.focus = null; setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 60); } }
  ouvrirModuleDepuisLien();
  if ((st.isCorrecteur || can("corrections")) && st.corr.rows == null && !st.corr.loading) loadCorrections();
  if ((st.adm.open || st.libre.open) && !st.adm.loaded) loadAdmin();
}

function renderBlocked() {
  const b = st.meta.bloque || {};
  return `<div class="card fm-blocked"><p class="eyebrow">⛔ Parcours suspendu</p>
    <p><strong>Ton accès au Parcours est bloqué pour le moment.</strong></p>
    ${b.motif ? `<p>Motif : ${esc(b.motif)}</p>` : ""}
    <p>Pour être débloqué, contacte le coordinateur.</p>
    <p class="small">Cette suspension n'est pas une punition : elle sert à t'aider à reprendre ta formation sur de bonnes bases. Tu peux continuer à lire la Bible et à faire ta déclaration quotidienne.</p></div>`;
}
function renderModuleList() {
  const faits = MODULES.filter((m) => isComplete(m.id)).length;
  let h = st.msg ? `<p class="fm-msg">${esc(st.msg)}</p>` : "";
  h += `<div class="card"><p class="eyebrow">Ma formation</p>
    <p class="settings-hint">${faits}/${MODULES.length} modules validés. Pour passer au module suivant : lis le manuel, réponds aux questions, fais les exercices, puis envoie ta fiche. Ton correcteur la valide.</p>`;
  if (st.isAdmin) h += `<p class="settings-hint">🔓 <strong>Coordinateur : parcours libre.</strong> Aucun verrou sur les exercices de plusieurs jours : tu peux envoyer ta fiche dès que la lecture, les questions et les exercices du jour sont faits.</p>`;
  else if (rythmeLibre()) h += `<p class="settings-hint">🔓 <strong>Ton parcours est libre.</strong> Aucun délai minimum : lis, réponds aux questions, fais les exercices du jour, puis envoie ta fiche sans attendre. Les exercices sur plusieurs jours ne te retiennent pas ; ils restent utiles, fais-les à ton rythme.</p>`;
  if (st.lien && st.lien.correcteurNom) h += `<p class="settings-hint">Ton correcteur : <strong>${esc(st.lien.correcteurNom)}</strong></p>`;
  else if (!st.isAdmin) h += `<p class="settings-hint">Aucun correcteur ne t'est encore attribué. Tu peux lire et répondre, mais l'envoi de ta fiche attendra qu'un correcteur te soit lié.</p>`;
  if (!payOk("charte")) {
    const e = window.AbbaPaiements.etat();
    return h + `<div class="fm-auto"><p class="eyebrow">🔒 ${TT("Premier versement", "First payment")}</p><p class="small">${TT(`Le Parcours s’ouvre après un premier versement de ${e.suiv.requis} F. Verse-le à ABBA, puis clique sur « J’ai payé » dans la carte « Mon paiement » de l’accueil.`, `The Course opens after a first payment of ${e.suiv.requis} F. Pay it to ABBA, then tap “I have paid” in the “My payment” card on the home screen.`)}</p><button type="button" class="btn-primary" data-act="pay-go">${TT("Aller au paiement →", "Go to payment →")}</button></div></div>`;
  }
  h += renderCharteCard();
  h += renderAutoCard();
  h += '<div class="fm-mods">';
  MODULES.forEach((m, i) => {
    const done = isComplete(m.id), open = isUnlocked(i), p = st.prog[m.id] || {};
    let badge = "🔒 Verrouillé", cls = "locked";
    if (done) { badge = "✅ Validé"; cls = "done"; }
    else if (open && !m.ready) { badge = "Bientôt disponible"; cls = "soon"; }
    else if (open) {
      cls = "open";
      badge = p.ficheStatus === "submitted" ? "⏳ En correction" : p.ficheStatus === "returned" ? "↩️ À reprendre" : (p.lu || p.qcm || p.exercices) ? "En cours" : "À commencer";
    }
    const payBloque = !done && open && !payOk(m.id);
    if (payBloque) { badge = TT("🔒 Paiement requis", "🔒 Payment required"); cls = "locked"; }
    const prev = apercuActif() && ((m.preview && !m.ready) || (m.ready && !done && !open)); // aperçu coordinateur : un coordinateur peut ouvrir tous les modules (même verrouillés) pour relire/vérifier les traductions
    if (prev) { cls = "open"; badge = "👁 Aperçu coordinateur"; }
    const clickable = (open && m.ready && !payBloque) || done || prev;
    h += `<button class="fm-mod ${cls}" ${clickable ? `data-act="open" data-m="${m.id}"` : "disabled"}><span class="fm-mod-t">${esc(modTitle(m))}</span><span class="fm-mod-b">${badge}</span></button>`;
  });
  return h + "</div></div>";
}

function renderModuleView() {
  const mid = st.view.mod, m = MODULES.find((x) => x.id === mid);
  const c = st.content[mid];
  let h = `<div class="card"><button class="btn-secondary" data-act="back">← Mes modules</button>
    <h2 class="fm-h">${esc(modTitle(m))}</h2>`;
  if (!c) return h + '<p class="settings-hint">Chargement du module…</p></div>';
  if (c.error) return h + '<p class="auth-error">Impossible de charger ce module. Vérifie ta connexion puis réessaie.</p></div>';
  if (c.__fr) h += '<p class="fm-return">Ce module n\'est pas encore traduit en anglais : il s\'affiche en français.</p>';
  const porig = st.prog[mid] || {}, review = inReview(mid);
  const p = review ? progView(mid) : porig;
  const ss = stepStatus(c, p);
  if (st.msg) h += `<p class="fm-msg">${esc(st.msg)}</p>`;
  if (review) h += '<div class="fm-return"><strong>Mode révision.</strong> Ce module est validé. Tu peux le relire, refaire les questions et les exercices autant que tu veux : tes nouvelles réponses restent privées, personne d’autre ne les voit, et elles ne changent pas ta validation.</div>';
  h += '<div class="fm-steps">' + STEPS.map(([k, l], i) => `<button class="fm-step ${st.view.step === k ? "on" : ""} ${ss[k] ? "ok" : ""}" data-act="step" data-s="${k}">${ss[k] ? "✓" : i + 1}<small>${l}</small></button>`).join("") + "</div>";
  const readonlyAll = !review && (p.ficheStatus === "submitted" || p.ficheStatus === "validated");
  if (st.view.step === "lecture") h += renderLecture(c, p);
  else if (st.view.step === "qcm") h += renderQcm(c, p);
  else if (st.view.step === "exercices") h += renderExercices(c, p, readonlyAll);
  else h += renderFiche(c, porig, ss);
  return h + "</div>";
}

function renderLecture(c, p) {
  const lu = p.lu || [];
  let h = "";
  if (c.objectifs && c.objectifs.length) h += `<div class="fm-obj"><p class="eyebrow">Objectif de ce module</p><p class="small">À la fin, quelque chose doit avoir changé dans ta vie :</p><ul>${c.objectifs.map((o) => `<li>${esc(o)}</li>`).join("")}</ul></div>`;
  h += `<p class="settings-hint">${lu.length}/${c.lecons.length} leçons lues. Ouvre chaque leçon, lis-la, puis touche « J'ai lu ».</p>`;
  c.lecons.forEach((l) => {
    const done = lu.includes(l.id);
    h += `<details class="fm-lecon ${done ? "done" : ""}"><summary>${done ? "✓ " : ""}${esc(l.titre)}</summary><div class="fm-tts" data-ttsbar="les:${c.id}:${l.id}">${ttsBar(`les:${c.id}:${l.id}`)}</div><div class="fm-texte">${window.AbbaVersets ? window.AbbaVersets.lier(l.html, c.id) : l.html}</div>
      ${done ? '<p class="small">Leçon lue.</p>' : `<button class="btn-primary" data-act="lu" data-l="${l.id}">J'ai lu cette leçon</button>`}</details>`;
  });
  if (lu.length >= c.lecons.length) h += '<button class="btn-primary full" data-act="step" data-s="qcm">Passer aux questions →</button>';
  return h;
}

function renderQcm(c, p) {
  const q = c.qcm || [], res = p.qcm;
  const locked = p.ficheStatus === "submitted" || p.ficheStatus === "validated";
  let h = `<p class="settings-hint">${q.length} questions. Il faut au moins ${c.seuil || 70} % pour avancer. Tu peux recommencer autant de fois que nécessaire.</p>`;
  if (res) {
    h += `<div class="fm-score ${res.ok ? "ok" : "ko"}"><strong>${res.pct} %</strong> — ${res.score}/${res.total} bonnes réponses. ${res.ok ? "Bravo, c'est validé." : "Il te faut " + (c.seuil || 70) + " % : relis les leçons et recommence."}</div>`;
  }
  const showing = !res || st.qcmDraft.retry;
  if (res && !showing) {
    q.forEach((it, i) => {
      const mine = res.answers ? res.answers[i] : null, good = mine === it.b;
      h += `<div class="fm-q ${good ? "good" : "bad"}"><p><strong>${i + 1}. ${esc(it.q)}</strong></p>
        <p class="small">Ta réponse : ${esc(mine == null ? "—" : it.c[mine])} ${good ? "✓" : "✗"}</p>
        ${good ? "" : `<p class="small">Bonne réponse : ${esc(it.c[it.b])}</p>`}<p class="small"><em>${esc(it.e || "")}</em></p></div>`;
    });
    if (!locked) h += '<button class="btn-secondary" data-act="qcm-retry">Recommencer les questions</button>';
    if (res.ok) h += '<button class="btn-primary full" data-act="step" data-s="exercices">Passer aux exercices →</button>';
    return h;
  }
  q.forEach((it, i) => {
    h += `<div class="fm-q"><p><strong>${i + 1}. ${esc(it.q)}</strong></p>` + it.c.map((o, j) =>
      `<label class="fm-opt"><input type="radio" name="q${i}" data-qcm="${i}" value="${j}" ${st.qcmDraft[i] === j ? "checked" : ""}><span>${esc(o)}</span></label>`).join("") + "</div>";
  });
  h += '<button class="btn-primary full" data-act="qcm-submit">Valider mes réponses</button>';
  return h;
}

function exerciseState(c, ex, p) {
  const saved = (p.exercices || {})[ex.id] || {};
  if (fieldsComplete(ex.champs, saved, c.id + "_" + ex.id)) return "ok";
  const started = Object.keys(saved).length > 0 || (ex.champs || []).some((fd) => (fd.type === "suivi" && st.suivis[fd.permanent ? DECL_KEY : `${c.id}_${ex.id}_${fd.id}`]) || (fd.type === "lienZones" && zonesChosenCount() > 0) || ("ex:" + ex.id + ":" + fd.id) in st.cache);
  return started ? "cours" : "afaire";
}
function renderExercices(c, p, readonly) {
  const done = exoComplete(c, p);
  const oblig = (c.exercices || []).filter((ex) => !ex.facultatif), nbFac = (c.exercices || []).length - oblig.length;
  const nOk = oblig.filter((ex) => exerciseState(c, ex, p) === "ok").length;
  // Phrase d'origine conservée telle quelle (elle est traduite par lang/en.json) ; l'exercice facultatif est annoncé à part
  let h = `<p class="settings-hint">${nOk}/${oblig.length} exercices faits. Ouvre un exercice pour le faire, puis touche « Enregistrer ». Tu peux revenir compléter les autres plus tard.</p>${nbFac ? `<p class="settings-hint">${nbFac === 1 ? "+ 1 exercice facultatif" : "+ " + nbFac + " exercices facultatifs"}</p>` : ""}`;
  const pratique = rythmeLibre() ? [] : rythmeExercices(c, st.view.mod, st.suivis);
  if (pratique.length) h += `<p class="settings-hint"><strong>À prévoir :</strong> pour envoyer ta fiche, ${rythmeLibre() ? "tes exercices de pratique doivent au moins être commencés" : "tes exercices de pratique doivent avoir avancé de moitié au moins"}. Commence-les dès maintenant pour ne pas perdre de temps :<br>${pratique.map((x) => esc(rythmeLigne(x))).join("<br>")}</p>`;
  (c.exercices || []).forEach((ex, exIdx) => {
    const saved = (p.exercices || {})[ex.id] || {};
    const state = exerciseState(c, ex, p);
    const badge = { ok: "✓ Fait", cours: "En cours", afaire: "À faire" }[state];
    const open = !!st.openEx[c.id + ":" + ex.id];
    h += `<details class="fm-ex ${state === "ok" ? "ok" : ""}" id="ex-${ex.id}" data-ex="${c.id}:${ex.id}" ${open ? "open" : ""}><summary><span class="fm-ex-n">${exIdx + 1}</span><span class="fm-ex-t">${esc(ex.titre)}</span><span class="fm-ex-b ${state}">${badge}</span></summary><div class="fm-ex-body"><p class="small">${escV(ex.consigne || "")}</p>${ex.intro_html ? (ex.directIntro ? `<div class="fm-texte">${htmlV(ex.intro_html)}</div>` : `<details class="fm-lecon"><summary>Lire le texte</summary><div class="fm-texte">${htmlV(ex.intro_html)}</div></details>`) : ""}`;
    (ex.champs || []).forEach((f) => { if (f.si && getVal("ex:" + ex.id, f.si.champ, saved) !== f.si.val) return; h += renderField(f, "ex:" + ex.id, saved, readonly); });
    if (!readonly) h += `<button class="btn-secondary" data-act="ex-save" data-e="${ex.id}">Enregistrer</button>`;
    h += "</div></details>";
  });
  if (done) h += '<button class="btn-primary full" data-act="step" data-s="fiche">Passer à la fiche →</button>';
  return h;
}

function statusLabel(s) {
  return { draft: "Brouillon", submitted: "Envoyée — en attente de correction", returned: "Renvoyée par ton correcteur", validated: "Validée ✅" }[s || "draft"];
}
/* ---------- Rythme : les exercices de plusieurs jours doivent avoir avancé avant l'envoi de la fiche ---------- */
// Règle : la moitié des jours (arrondie au-dessus) pour chaque exercice de pratique d'au moins 7 jours ; un jour compte dès qu'une case est cochée.
// Un coordinateur peut accorder le « rythme libre » à un étudiant (équipe de départ, recyclage…).
const RYTHME_PART = 0.5;
function rythmeExercices(c, mid, suivis) {
  const out = [];
  ((c && c.exercices) || []).forEach((ex) => (ex.champs || []).forEach((f) => {
    if (f.type !== "suivi" || f.permanent) return;
    const jours = Number(f.jours) || 0, pas = Number(f.pas) || 1;
    if (jours * pas < 7) return;
    const sv = (suivis || {})[suiviKey(mid, ex.id, f.id)];
    const faits = sv ? Object.values(sv.done || {}).filter((a) => (Array.isArray(a) ? a.length > 0 : !!a)).length : 0;
    out.push({ label: f.label || ex.titre || "", jours, pas, faits, requis: Math.ceil(jours * RYTHME_PART), demarre: !!sv });
  }));
  return out;
}
const rythmeLibre = () => !!(st.meta && st.meta.rythmeLibre) || !!st.isAdmin;   // un coordinateur est toujours en parcours libre
// Coordinateur : aucun verrou sur les exercices de plusieurs jours (ni minimum de jours, ni « doit être commencé »)
const rythmeManque = (c, mid, suivis = st.suivis, libre = rythmeLibre(), coord = st.isAdmin) => coord ? [] : rythmeExercices(c, mid, suivis).filter((x) => (libre ? !x.demarre : x.faits < x.requis));   // en rythme libre : pas de minimum de jours, mais l'exercice doit être commencé
const rythmeUnite = (x, n) => (x.pas > 1 ? "semaine" : "jour") + (n > 1 ? "s" : "");
const rythmeLigne = (x, libre = rythmeLibre(), neutre = false) => (!x.demarre
  ? `« ${x.label} » : pas encore commencé` + (neutre ? "" : " (ouvre l'exercice et appuie sur « Commencer aujourd'hui »)") + (libre ? "" : ` — il faut ${x.requis} ${rythmeUnite(x, x.requis)} au minimum`)
  : `« ${x.label} » : ${rythmeUnite(x, 2)} faits ${x.faits} sur ${x.requis} requis` + (x.faits < x.requis ? ` (encore ${x.requis - x.faits} ${rythmeUnite(x, x.requis - x.faits)})` : " ✓"));

/* Tout ce qui empêche encore l'envoi de la fiche, en phrases précises (affiché sous le bouton et rappelé si on tente d'envoyer). */
function fichePrerequis(c, p, ss, mid, suivis = st.suivis, libre = rythmeLibre(), pourCorrecteur = false, coord = !pourCorrecteur && st.isAdmin) {
  const out = [];
  const nL = (c.lecons || []).length, lus = Math.min((p.lu || []).length, nL), seuil = c.seuil || 70;
  if (!ss.lecture) out.push(`Lecture : ${lus} leçon(s) lue(s) sur ${nL}, il reste à terminer la lecture.`);
  if (!ss.qcm) out.push(p.qcm ? `Questions : ${p.qcm.pct} % obtenus, il faut au moins ${seuil} %${pourCorrecteur ? "." : " (tu peux recommencer)."}` : `Questions : pas encore passées, il faut au moins ${seuil} %.`);
  if (!ss.exercices) {
    const reste = (c.exercices || []).filter((e) => !e.facultatif && !fieldsComplete(e.champs, (p.exercices || {})[e.id], c.id + "_" + e.id)).map((e) => `« ${e.titre} »`);
    out.push(`Exercices à compléter : ${reste.join(", ") || "il en reste"}.`);
  }
  rythmeManque(c, mid, suivis, libre, coord).forEach((x) => out.push("Pratique sur plusieurs jours : " + rythmeLigne(x, libre, pourCorrecteur)));
  return out;
}

function renderFiche(c, p, ss) {
  const f = c.fiche, status = p.ficheStatus || "draft";
  const readonly = status === "submitted" || status === "validated";
  let h = `<p class="eyebrow">${esc(f.titre)}</p><p class="fm-status ${status}">${statusLabel(status)}</p>`;
  if (status === "returned" && p.correctorComment) h += `<div class="fm-return"><strong>Remarque de ton correcteur :</strong><br>${esc(p.correctorComment)}</div>`;
  if (status === "validated" && p.correctorComment) h += `<div class="fm-return"><strong>Mot de ton correcteur :</strong><br>${esc(p.correctorComment)}</div>`;
  const saved = p.ficheData || {};
  f.champs.forEach((fd) => { h += renderField(fd, "fiche", saved, readonly); });
  if (!readonly) {
    h += '<button class="btn-secondary" data-act="fiche-save">Enregistrer le brouillon</button>';
    const manque = rythmeManque(c, st.view.mod);
    const reste = fichePrerequis(c, p, ss, st.view.mod);
    const prereq = reste.length === 0;
    h += `<button class="btn-primary full" data-act="fiche-send" ${prereq ? "" : "disabled"}>Envoyer à mon correcteur</button>`;
    if (reste.length) h += `<div class="fm-return"><strong>Avant d'envoyer ta fiche, il reste à faire :</strong><ul>${reste.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>${manque.length ? '<p class="small">La transformation se construit dans la durée : ces exercices se font chaque jour. Si ta situation est particulière, parle à ta coordination.</p>' : ""}</div>`;
  }
  if (isComplete(st.view.mod)) h += `<p style="margin-top:14px;"><button class="btn-secondary" data-act="att-module" data-m="${esc(st.view.mod)}">🎓 Télécharger mon attestation de module (PDF)</button></p>`;
  if (isComplete(st.view.mod)) h += renderAvis(st.view.mod);
  h += renderEchangesEleve(st.view.mod);
  return h;
}

/* ---------- Avis sur le module (facultatif) ---------- */
const AVIS = { data: {}, draft: {}, ok: {} };
async function chargerAvis() {
  try { (await S().loadAvisDe(st.user.uid)).forEach((a) => { AVIS.data[a.mid] = a; }); } catch (e) {}
  render();
}
const avisBrouillon = (mid) => AVIS.draft[mid] || (AVIS.draft[mid] = { clarte: (AVIS.data[mid] || {}).clarte || 0, utilite: (AVIS.data[mid] || {}).utilite || 0, manque: (AVIS.data[mid] || {}).manque || "" });
function renderAvis(mid) {
  const b = avisBrouillon(mid), deja = !!AVIS.data[mid];
  const etoiles = (k) => [1, 2, 3, 4, 5].map((v) => `<button type="button" class="btn-small" data-act="avis-note" data-m="${esc(mid)}" data-k="${k}" data-v="${v}" aria-label="${v} / 5" style="font-size:20px;padding:4px 8px;margin-right:2px;${b[k] >= v ? "font-weight:700;" : "opacity:.55;"}">${b[k] >= v ? "★" : "☆"}</button>`).join("");
  return `<p class="eyebrow" style="margin-top:16px;">⭐ Ton avis sur ce module <span class="small">(facultatif, il m'aide à améliorer la formation)</span></p>
    <p class="small" style="margin:6px 0 2px;">Les explications étaient claires</p><p style="margin:0 0 6px;">${etoiles("clarte")}</p>
    <p class="small" style="margin:6px 0 2px;">Ce module m'est utile pour ma vie</p><p style="margin:0 0 6px;">${etoiles("utilite")}</p>
    <label class="field"><span>Qu'est-ce qui t'a manqué, ou pourrait être amélioré ?</span><textarea class="text-input" rows="2" maxlength="500" data-avis="${esc(mid)}">${esc(b.manque)}</textarea></label>
    <button class="btn-secondary" data-act="avis-save" data-m="${esc(mid)}" ${b.clarte && b.utilite ? "" : "disabled"}>${deja ? "Mettre à jour mon avis" : "Envoyer mon avis"}</button>
    ${AVIS.ok[mid] ? '<p class="small" style="margin:6px 0 0;">Merci pour ton avis ! 🙏</p>' : (b.clarte && b.utilite ? "" : '<p class="small" style="margin:6px 0 0;color:var(--ink-soft);">Choisis une note pour chaque question, puis envoie.</p>')}`;
}
async function envoyerAvis(mid) {
  const b = avisBrouillon(mid); if (!b.clarte || !b.utilite) return;
  try { await S().saveAvis(st.user.uid, mid, b); AVIS.data[mid] = { mid, ...b }; AVIS.ok[mid] = true; }
  catch (e) { st.msg = "Avis non envoyé : " + (e.code || e.message); }
  render();
}
document.addEventListener("input", (ev) => { const t = ev.target; if (t && t.dataset && t.dataset.avis !== undefined) avisBrouillon(t.dataset.avis).manque = t.value; });

/* ---------- Attestation de module (PDF) ---------- */
const dateIso = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
async function telechargerAttestationModule(mid) {
  const m = MODULES.find((x) => x.id === mid), p = st.prog[mid] || {}, nom = String((st.profile || {}).nom || "").trim();
  if (!m) return;
  if (!nom) { st.msg = "Complète ton prénom et ton nom dans « Mon profil » avant de télécharger ton attestation."; render(); return; }
  try {
    st.msg = "Préparation de ton attestation…"; render();
    const rec = await S().creerAttestation(st.user.uid, mid, { type: "module", mid, nom, titre: modTitle(m), date: dateIso(toMs(p.validatedAt) || Date.now()) });
    const A = await import("./attestation.js");
    const res = await A.telecharger(rec, window.I18N && window.I18N.lang === "en" ? "en" : "fr");
    st.msg = res === "externe" ? "Ton attestation s'ouvre dans ton navigateur : appuie sur « Télécharger le PDF »." : "Ton attestation est téléchargée (dossier Téléchargements).";
  } catch (e) { st.msg = "Attestation non disponible pour le moment : " + (e.code || e.message); }
  render();
}

/* ---------- Échanges étudiant ↔ correcteur ---------- */
const ECH = { mine: [], draft: {}, loaded: false };
const echDate = (x) => { const ms = toMs(x); return ms ? new Date(ms).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "…"; };
// Un « Vu » est un petit repère (sans texte) : il ferme l'échange sans obliger à répondre
function echAttente(list) {   // qui doit répondre ou cliquer « Vu » : "eleve", "correcteur" ou null
  let last = null;
  (list || []).forEach((m) => { if (m.vu) { if (last && m.de !== last) last = null; } else last = m.de; });
  return last === "eleve" ? "correcteur" : last === "correcteur" ? "eleve" : null;
}
function echBulles(list, moi) {
  return list.filter((m) => !m.vu).map((m) => `<div class="fm-return" style="margin:6px 0;${m.de === moi ? "background:var(--bg);" : ""}"><strong>${m.de === "eleve" ? (moi === "eleve" ? "Toi" : "L'étudiant") : (moi === "eleve" ? "Ton correcteur" : "Toi")}</strong> <span class="small">· ${esc(echDate(m.date))}</span><br>${esc(m.texte).replace(/\n/g, "<br>")}</div>`).join("");
}
async function chargerMesEchanges() {
  try { ECH.mine = await S().loadEchanges(st.user.uid); } catch (e) { ECH.mine = []; }
  ECH.loaded = true; renderMsgsEleve(); render();
}
function renderEchangesEleve(mid) {
  const liste = ECH.mine.filter((m) => m.mid === mid), reels = liste.filter((m) => !m.vu);
  // Cadre à part, fermé par défaut : ce n'est pas la fiche, et rien n'oblige à écrire. Il s'ouvre si le correcteur attend une réponse.
  const ouvert = echAttente(liste) === "eleve" || !!(ECH.draft[mid] || "").trim();
  const cadre = (corps) => `<details class="ech-cadre"${ouvert ? " open" : ""}><summary>💬 Écrire à mon correcteur <span>(facultatif)</span></summary><div class="ech-corps">${corps}</div></details>`;
  if (!st.lien) return cadre('<p class="settings-hint">Quand un correcteur te sera attribué, tu pourras lui écrire ici.</p>');
  let h = '<p class="settings-hint">Ceci ne fait pas partie de ta fiche. Si tu as une question sur ce module, écris-la ici quand tu veux. Sinon, tu n’as rien à envoyer.</p>';
  if (reels.length) h += echBulles(liste, "eleve");
  if (echAttente(liste) === "eleve") h += `<div class="ech-vu"><p class="small">Ton correcteur t’a écrit. Si tu n’as rien à répondre, clique sur « Vu ».</p><button class="btn-primary" data-act="ech-vu-eleve" data-m="${esc(mid)}">✓ Vu</button></div>`;
  h += `<label class="field"><span>Ton message</span><textarea class="text-input" rows="2" maxlength="1000" data-ech="${esc(mid)}">${esc(ECH.draft[mid] || "")}</textarea></label>
    <button class="btn-secondary" data-act="ech-send" data-m="${esc(mid)}">Envoyer le message</button>`;
  return cadre(h);
}
async function vuEleve(mid) {
  try { await S().addEchangeVu(st.user.uid, mid, "eleve"); await chargerMesEchanges(); }
  catch (e) { st.msg = "Non enregistré : " + (e.code || e.message); render(); }
}
async function vuCorrecteur(uid, mid) {
  try { await S().addEchangeVu(uid, mid, "correcteur"); st.corr.rows = null; render(); }
  catch (e) { st.msg = "Non enregistré : " + (e.code || e.message); render(); }
}
// Carte de l'accueil : messages du correcteur qui attendent une réponse ou un « Vu »
function renderMsgsEleve() {
  const box = $("dashMsgs"); if (!box) return;
  const parMod = {}; (ECH.mine || []).forEach((m) => { (parMod[m.mid] = parMod[m.mid] || []).push(m); });
  const att = Object.entries(parMod).filter(([, arr]) => echAttente(arr) === "eleve");
  if (!st.user || !att.length) { box.hidden = true; box.innerHTML = ""; return; }
  box.hidden = false;
  box.innerHTML = '<p class="eyebrow">💬 Message de ton correcteur</p>' + att.map(([mid, arr]) => {
    const m = MODULES.find((x) => x.id === mid), reels = arr.filter((x) => !x.vu), dern = reels[reels.length - 1];
    return `<div class="fm-ex"><p class="small"><strong>${esc(modTitle(m))}</strong></p>${echBulles([dern], "eleve")}
      <div class="ech-btns"><button class="btn-primary" data-act="ech-vu-eleve" data-m="${esc(mid)}">✓ Vu</button><button class="btn-secondary" data-act="ech-rep-eleve" data-m="${esc(mid)}">Répondre</button></div></div>`;
  }).join("");
}
async function envoyerEchange(mid) {
  const t = (ECH.draft[mid] || "").trim(); if (!t) return;
  try { await S().addEchange(st.user.uid, mid, "eleve", t); ECH.draft[mid] = ""; await chargerMesEchanges(); }
  catch (e) { st.msg = "Message non envoyé : " + (e.code || e.message); render(); }
}
document.addEventListener("input", (ev) => {
  const t = ev.target;
  if (t && t.dataset && t.dataset.ech !== undefined) ECH.draft[t.dataset.ech] = t.value;
  if (t && t.dataset && t.dataset.echr !== undefined) ECH.draft["r:" + t.dataset.echr] = t.value;
});

/* ---------- Collecte des champs (saisie en cours) ---------- */
function collect(scope) {
  const out = {};
  const prefix = scope + ":";
  Object.keys(st.cache).forEach((k) => { if (k.startsWith(prefix)) out[k.slice(prefix.length)] = st.cache[k]; });
  return out;
}
function onFieldInput(el) {
  const k = el.dataset.f, t = el.dataset.t;
  if (t === "check") st.cache[k] = el.checked;
  else if (t === "num") { st.cache[k] = Number(el.value); if (k.startsWith("auto:")) rerenderKeepScroll(); }
  else if (t === "grille") {
    const cur = Object.assign({}, st.cache[k] || currentSaved(k) || {});
    cur[el.dataset.i] = el.value;
    st.cache[k] = cur;
  } else if (t === "tb") {
    const cur = Object.assign({}, st.cache[k] || currentSaved(k) || {});
    cur[el.dataset.i] = el.value;
    st.cache[k] = cur;
    tbRefresh(el);
  } else if (t === "cs") {
    const cur = Object.assign({}, st.cache[k] || currentSaved(k) || {});
    cur[el.dataset.i] = el.checked;
    st.cache[k] = cur;
  } else if (t === "yn" || t === "sc") {
    const cur = Object.assign({}, st.cache[k] || currentSaved(k) || {});
    cur[el.dataset.i] = el.value;
    st.cache[k] = cur;
    if (Object.keys(cur).length >= 1) rerenderKeepScroll();
  } else { st.cache[k] = el.value; if (t === "text" && (el.tagName === "SELECT" || el.type === "radio") && el.closest(".field") && el.dataset.f) { const [sc, ...rest] = k.split(":"); const fid = rest[rest.length - 1]; const mm = st.content[st.view.mod]; const has = mm && (mm.exercices || []).some((ex) => (ex.champs || []).some((fd) => (fd.id === fid && (fd.bonne || fd.retours)) || (fd.si && fd.si.champ === fid))); if (has) rerenderKeepScroll(); } }
}
function currentSaved(k) {
  const [scope, ...rest] = k.split(":");
  const fid = rest.pop();
  const mid = st.view.mod, p = progView(mid), po = st.prog[mid] || {};
  if (scope === "fiche") return (po.ficheData || {})[fid];
  if (scope === "ex") { const exId = rest.join(":"); return ((p.exercices || {})[exId] || {})[fid]; }
  return undefined;
}
function rerenderKeepScroll() { const y = window.scrollY; render(); window.scrollTo(0, y); }

// Fusionne les champs saisis (cache) avec ce qui est enregistré pour une portée donnée
function scopeValues(scope, saved) {
  return Object.assign({}, saved || {}, collect(scope));
}

/* ---------- Actions ---------- */
const T = (x) => (window.I18N ? window.I18N.t(x) : x);
function closeBulle() { const o = document.getElementById("fmBulle"); if (o) o.remove(); }
function showBulle(el) {
  const had = document.getElementById("fmBulle"), same = had && had._for === el;
  closeBulle(); if (same) return;
  const b = document.createElement("div");
  b.id = "fmBulle"; b.className = "fm-bulle"; b._for = el;
  b.textContent = T(el.dataset.v === "num" ? "Vérifie ces numéros : ils peuvent changer." : "Ce chiffre peut changer : vérifie la valeur actuelle avant d'agir.");
  document.body.appendChild(b);
  const r = el.getBoundingClientRect(), w = Math.min(260, window.innerWidth - 24);
  b.style.width = w + "px";
  b.style.left = Math.max(12, Math.min(window.innerWidth - w - 12, r.left + r.width / 2 - w / 2)) + "px";
  const top = r.top - b.offsetHeight - 8;
  b.style.top = (top > 8 ? top : r.bottom + 8) + "px";
}
document.addEventListener("scroll", closeBulle, true);
async function onClick(e) {
  const vf = e.target.closest && e.target.closest(".fm-vf");
  if (vf) { showBulle(vf); return; }
  closeBulle();
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const act = b.dataset.act, mid = st.view.mod;
  try {
    if (act === "open" && b.dataset.m === "autoeval" && !charteDone() && !autoevalDone()) { st.view = { mod: "charte", cs: 0 }; st.cache = {}; render(); window.scrollTo(0, 0); return; }
    if (act === "open-charte") { st.view = { mod: "charte", cs: 0 }; st.cache = {}; render(); window.scrollTo(0, 0); return; }
    if (act === "charte-go") { if (TTS.id && TTS.id.startsWith("charte:")) ttsStop(); st.view.cs = Number(b.dataset.i) || 0; render(); window.scrollTo(0, 0); return; }
    if (act === "pay-go") { const t = document.querySelector('.tab[data-tab="accueil"]'); if (t) t.click(); const c = document.getElementById("dashPaiement"); if (c && c.scrollIntoView) c.scrollIntoView({ block: "start" }); return; }
    if (act === "charte-sign") return signCharte();
    if (act === "ind-vu") { await S().updateIndispo(b.dataset.uid, b.dataset.id, { vu: { par: st.user.email, at: new Date().toISOString() } }); return loadCorrections(); }
    if (act === "open" && b.dataset.m === "autoeval") { st.view = { mod: "autoeval", step: "fiche" }; st.cache = {}; render(); window.scrollTo(0, 0); return; }
    if (act === "open") { chargerMesEchanges(); chargerAvis(); S().getMyLien(st.user.uid).then((l) => { st.lien = l; }); st.view = { mod: b.dataset.m, step: "lecture" }; st.cache = {}; st.qcmDraft = {}; render(); window.scrollTo(0, 0); return; }
    if (act === "goto-zones") { const t = document.querySelector('.tab[data-tab="caractere"]'); if (t) t.click(); return; }
    if (act === "tasks-toggle") { st.tasksOpen = !st.tasksOpen; renderTasks(); return; }
    if (act === "suivi-start") { if (st.view.mod && inReview(st.view.mod)) { st.msg = "Ce suivi se fait pendant le parcours."; render(); return; } return suiviStart(b.dataset.sk); }
    if (act === "task-open") {
      const sv = st.suivis[b.dataset.sk];
      if (!sv) return;
      if (isPerm(b.dataset.sk)) { st.tasksOpen = false; const t = document.querySelector('.tab[data-tab="declaration"]'); if (t) t.click(); return; }
      st.view = { mod: sv.mid, step: "exercices" }; st.cache = {}; st.focus = sv.exId; st.openEx[sv.mid + ":" + sv.exId] = true; st.tasksOpen = false;
      const t = document.querySelector('.tab[data-tab="parcours"]'); if (t) t.click();
      render(); return;
    }
    if (act === "goto-certificats") { ouvrirCertificats(); return; }
    if (act === "cert-dl") return telechargerCert(b.dataset.m);
    if (act === "cert-fin") return telechargerCertFin();
    if (act === "cert-wa") return partagerCert(b.dataset.m);
    if (act === "cert-retour") { const t = document.querySelector('.tab[data-tab="accueil"]') || document.querySelector('.bnav-btn[data-tab="accueil"]'); if (t) t.click(); return; }
    if (act === "goto-parcours") { const t = document.querySelector('.tab[data-tab="parcours"]'); if (t) t.click(); return; }
    if (act === "auto-save") return saveAutoeval(false);
    if (act === "auto-send") return saveAutoeval(true);
    if (act === "back") { st.view = { mod: null, step: "lecture" }; st.cache = {}; render(); return; }
    if (act === "step") { st.view.step = b.dataset.s; render(); window.scrollTo(0, 0); return; }
    if (act === "lu") {
      if (inReview(mid)) {
        const r = (st.rev || {})[mid] || {};
        await S().saveRevision(st.user.uid, mid, { lu: Array.from(new Set([...(r.lu || []), b.dataset.l])) }); return;
      }
      const p = st.prog[mid] || {};
      const lu = Array.from(new Set([...(p.lu || []), b.dataset.l]));
      await S().saveModulePart(st.user.uid, mid, { lu }); return;
    }
    if (act === "qcm-retry") { st.qcmDraft = { retry: true }; render(); return; }
    if (act === "qcm-submit") return submitQcm();
    if (act === "ex-save") return saveExercise(b.dataset.e);
    if (act === "att-module") return telechargerAttestationModule(b.dataset.m);
    if (act === "avis-note") { const x = avisBrouillon(b.dataset.m); x[b.dataset.k] = Number(b.dataset.v); AVIS.ok[b.dataset.m] = false; return render(); }
    if (act === "avis-save") return envoyerAvis(b.dataset.m);
    if (act === "ech-send") return envoyerEchange(b.dataset.m);
    if (act === "ech-reply") return repondreEchange(b.dataset.u, b.dataset.m);
    if (act === "ech-vu") return vuCorrecteur(b.dataset.u, b.dataset.m);
    if (act === "ech-vu-eleve") return vuEleve(b.dataset.m);
    if (act === "ech-rep-eleve") { const t = document.querySelector('.tab[data-tab="parcours"]'); if (t) t.click(); chargerMesEchanges(); st.view = { mod: b.dataset.m, step: "lecture" }; st.cache = {}; st.qcmDraft = {}; render(); window.scrollTo(0, 0); return; }
    if (act === "notice-ok") return noticeOk(b.dataset.m);
    if (act === "fiche-save") return saveFiche(false);
    if (act === "fiche-send") return saveFiche(true);
    if (act === "corr-toggle") { st.corr.open = !st.corr.open; if (st.corr.open) st.corr.rows = null; render(); return; }
    if (act === "corr-acc") { const id = b.dataset.id; const cur = id in st.corr.acc ? st.corr.acc[id] : id === "attente"; st.corr.acc[id] = !cur; renderCorrEtGestion(); return; }
    if (act === "corr-plus") { st.corr.nbTraitees = (st.corr.nbTraitees || 20) + 20; renderCorrEtGestion(); return; }
    if (act === "corr-refresh") { st.corr.rows = null; render(); return; }
    if (act === "corr-review") return reviewFromUi(b);
    if (act === "adm-toggle") { st.adm.open = !st.adm.open; render(); return; }
    if (act === "libre-toggle") { st.libre.open = !st.libre.open; render(); return; }
    if (act === "libre-pick") { if (b.checked) st.libre.sel.add(b.dataset.u); else st.libre.sel.delete(b.dataset.u); libreCompteur(); return; }
    if (act === "libre-on") return libreAppliquer(true);
    if (act === "libre-off") return libreAppliquer(false);
    if (act === "adm-addcorr") return admAddCorrecteur();
    if (act === "adm-delcorr") { await S().removeCorrecteur(b.dataset.e); await loadAdmin(); return; }
    if (act === "adm-setlien") return admSetLien(b.dataset.u);
    if (act === "adm-setacquis") return admSetAcquis(b.dataset.u);
  } catch (err) {
    console.error(err);
    st.msg = "Une erreur est survenue : " + (err && err.message ? err.message : err);
    render();
  }
}
function onChange(e) {
  const sv = e.target.dataset && e.target.dataset.sv;
  if (sv) { suiviTick(sv, e.target.checked).catch((err) => { st.msg = "Erreur : " + err.message; render(); }); return; }
  const svn = e.target.dataset && e.target.dataset.svn;
  if (svn) { suiviNote(svn, e.target.value).catch(() => {}); return; }
  const q = e.target.dataset && e.target.dataset.qcm;
  if (q != null) { st.qcmDraft[q] = Number(e.target.value); return; }
  if (e.target.dataset && e.target.dataset.f) onFieldInput(e.target);
}
function onInput(e) {
  if (e.target.dataset && e.target.dataset.f && (e.target.tagName === "TEXTAREA" || e.target.type === "text")) onFieldInput(e.target);
}

async function submitQcm() {
  const mid = st.view.mod, c = st.content[mid], q = c.qcm;
  const answers = q.map((_, i) => (st.qcmDraft[i] == null ? null : st.qcmDraft[i]));
  if (answers.some((a) => a == null)) { st.msg = "Réponds à toutes les questions avant de valider."; render(); return; }
  const score = answers.filter((a, i) => a === q[i].b).length;
  const pct = Math.round((score / q.length) * 100);
  const essais = (((progView(mid).qcm) || {}).essais || 0) + 1;
  const qcm = { answers, score, total: q.length, pct, ok: pct >= (c.seuil || 70), essais, at: new Date().toISOString() };
  st.qcmDraft = {};
  if (inReview(mid)) { await S().saveRevision(st.user.uid, mid, { qcm }); return; }
  await S().saveModulePart(st.user.uid, mid, { qcm });
}
async function saveExercise(exId) {
  const mid = st.view.mod, p = progView(mid);
  const saved = (p.exercices || {})[exId] || {};
  const vals = scopeValues("ex:" + exId, saved);
  if (inReview(mid)) { const r = (st.rev || {})[mid] || {}; await S().saveRevision(st.user.uid, mid, { exercices: { ...(r.exercices || {}), [exId]: vals } }); }
  else await S().saveModulePart(st.user.uid, mid, { exercices: { ...(p.exercices || {}), [exId]: vals } });
  const c = st.content[mid], ex = (c.exercices || []).find((x) => x.id === exId);
  if (ex && fieldsComplete(ex.champs, vals, mid + "_" + exId)) delete st.openEx[mid + ":" + exId];
  st.msg = "Exercice enregistré.";
}
async function saveFiche(send) {
  const mid = st.view.mod, c = st.content[mid], p = st.prog[mid] || {};
  const vals = scopeValues("fiche", p.ficheData);
  if (send) {
    const etapes = stepStatus(c, p);
    const reste = fichePrerequis(c, p, etapes, mid);
    if (reste.length) { st.msg = "Avant d'envoyer ta fiche, il reste : " + reste.join(" "); await S().saveModulePart(st.user.uid, mid, { ficheData: vals }); render(); return; }
    if (!fieldsComplete(c.fiche.champs, vals)) { st.msg = "Complète tous les champs de la fiche avant de l'envoyer."; await S().saveModulePart(st.user.uid, mid, { ficheData: vals }); render(); return; }
    if (!st.lien) { st.msg = "Aucun correcteur ne t'est encore attribué. Contacte la coordination."; await S().saveModulePart(st.user.uid, mid, { ficheData: vals }); render(); return; }
    await S().saveModulePart(st.user.uid, mid, { ficheData: vals, ficheStatus: "submitted", submittedAt: new Date().toISOString() });
    st.msg = "Fiche envoyée à ton correcteur.";
  } else {
    await S().saveModulePart(st.user.uid, mid, { ficheData: vals });
    st.msg = "Brouillon enregistré.";
  }
}




/* ---------- Lecture à voix haute (synthèse vocale de l'appareil, gratuite) ---------- */
const TTS = { id: null, state: "stop", chunks: [], i: 0, tok: 0, rate: Number(localStorage.getItem("abba_tts_rate")) || 1, msg: "", title: "", freeze: 0, wake: localStorage.getItem("abba_tts_wake") !== "0" };
const ttsOk = () => estNatif() || ("speechSynthesis" in window && "SpeechSynthesisUtterance" in window);
const webCancel = () => { if ("speechSynthesis" in window) speechSynthesis.cancel(); };
const estIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function ttsVoice() {
  if (!("speechSynthesis" in window)) return null;
  const vs = speechSynthesis.getVoices() || [];
  const want = window.I18N && window.I18N.lang === "en" ? "en" : "fr";
  const fr = vs.filter((v) => (v.lang || "").toLowerCase().startsWith(want));
  if (vs.length && !fr.length) TTS.msg = want === "en" ? "Aucune voix anglaise détectée sur cet appareil : la lecture peut se faire avec une autre voix. Active la synthèse vocale anglaise dans les réglages de ton téléphone." : "Aucune voix française détectée sur cet appareil : la lecture peut se faire avec une autre voix. Active la synthèse vocale française dans les réglages de ton téléphone.";
  return fr.find((v) => (want === "en" ? /en[-_](US|GB)/i : /fr[-_]FR/i).test(v.lang)) || fr[0] || null;
}
function ttsClean(t) {
  return String(t || "").replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, "").replace(/\(Votre Nom\)/gi, declName()).replace(/\s+/g, " ").trim();
}
function ttsChunks(text) {
  const sents = ttsClean(text).split(/(?<=[.!?…:;])\s+/), out = [];
  let cur = "";
  sents.forEach((s) => {
    if ((cur + " " + s).length > 170 && cur) { out.push(cur); cur = s; } else cur = cur ? cur + " " + s : s;
  });
  if (cur) out.push(cur);
  return out.flatMap((c) => (c.length > 220 ? c.split(/(?<=,)\s+/) : [c]));
}
function htmlToSpeech(html) {
  const d = document.createElement("div");
  d.innerHTML = html;
  d.querySelectorAll("h3,h4").forEach((h) => { h.textContent = h.textContent.replace(/[.:]*$/, "") + ". "; });
  d.querySelectorAll("li,p").forEach((p) => { p.textContent = p.textContent + " "; });
  return d.textContent || "";
}
/* Lecture « qui défile » : chaque bloc du texte (paragraphe, titre, puces) est surligné pendant qu'il est lu */
const BLOC_SEL = "h1,h2,h3,h4,h5,h6,p,li,blockquote,dt,dd,td,th,figcaption";
function ttsContainer(id) {
  if (id === "decl") return document.querySelector("#declRoot .decl-text");
  const bar = document.querySelector(`[data-ttsbar="${id}"]`);
  return bar && bar.parentElement ? bar.parentElement.querySelector(":scope > .fm-texte") : null;
}
const ttsBlocks = (cont) => Array.from(cont.querySelectorAll(BLOC_SEL));
function ttsOwnText(b) {
  const c = b.cloneNode(true);
  c.querySelectorAll(`${BLOC_SEL},button,.vref-all,script,style`).forEach((n) => n.remove());
  let t = c.textContent || "";
  if (/^H[1-6]$/.test(b.tagName)) t = t.replace(/[.:\s]*$/, "") + ". ";
  return t;
}
function ttsBuildChunks(id) {
  const cont = ttsContainer(id), out = [];
  if (!cont) return ttsChunks(ttsText(id)).map((t) => ({ t, b: -1 }));
  if (id.startsWith("charte:")) { const e = charteEcran(id); if (e) out.push({ t: ttsClean(e.titre + "."), b: -1 }); }
  else if (id !== "decl") { const [, mid, lid] = id.split(":"), c = st.content[mid], l = c && (c.lecons || []).find((x) => x.id === lid); if (l) out.push({ t: ttsClean(l.titre + "."), b: -1 }); }
  ttsBlocks(cont).forEach((b, k) => ttsChunks(ttsOwnText(b)).forEach((t) => out.push({ t, b: k })));
  return out;
}
function ttsHighlight(scroll) {
  document.querySelectorAll(".tts-now").forEach((e) => e.classList.remove("tts-now"));
  if (!TTS.id || TTS.state === "stop") return;
  const ch = TTS.chunks[TTS.i];
  if (!ch || ch.b < 0) return;
  const cont = ttsContainer(TTS.id);
  const el = cont && ttsBlocks(cont)[ch.b];
  if (!el) return;
  el.classList.add("tts-now");
  if (scroll && Date.now() > TTS.freeze) {
    const r = el.getBoundingClientRect();
    if (r.height > 0 && (r.top < 90 || r.bottom > window.innerHeight * 0.62)) el.scrollIntoView({ block: "center", behavior: "smooth" });
  }
}
function ttsRestore() {
  if (TTS.id && TTS.state !== "stop" && TTS.id !== "decl") { const bar = document.querySelector(`[data-ttsbar="${TTS.id}"]`), d = bar && bar.closest("details"); if (d && !d.open) d.open = true; }
  ttsHighlight(false);
}
// Revenir à l'endroit lu : depuis n'importe quel onglet, un clic sur le titre du lecteur ramène au texte
function ttsGoto() {
  if (!TTS.id) return;
  TTS.freeze = 0;
  if (TTS.id === "decl") document.querySelector('.tab[data-tab="declaration"]')?.click();
  else if (TTS.id.startsWith("charte:")) {
    st.view = { mod: "charte", cs: Number(TTS.id.split(":")[1]) || 0 }; st.cache = {}; render();
    document.querySelector('.tab[data-tab="parcours"]')?.click();
  } else {
    const mid = TTS.id.split(":")[1];
    if (st.view.mod !== mid || st.view.step !== "lecture") { st.view = { mod: mid, step: "lecture" }; st.cache = {}; render(); }
    document.querySelector('.tab[data-tab="parcours"]')?.click();
  }
  setTimeout(() => { ttsRestore(); ttsHighlight(true); }, 120);
}
// Navigateur : si le téléphone a coupé la voix (écran éteint, application quittée), la lecture reprend là où elle s'était arrêtée au retour
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || estNatif() || TTS.state !== "play" || !("speechSynthesis" in window)) return;
  if (!speechSynthesis.speaking && !speechSynthesis.pending) { TTS.tok++; ttsSpeakNext(); }
  wakeAcquire();
});
["wheel", "touchmove", "keydown"].forEach((ev) => window.addEventListener(ev, () => { TTS.freeze = Date.now() + 5000; }, { passive: true }));
// Application Android : tous les morceaux restants sont confiés au service de lecture (continue écran éteint)
function ttsNatifLire() {
  const tok = TTS.tok;
  ttsHighlight(true);
  lireNatif({
    textes: TTS.chunks.map((c) => c.t), depuis: TTS.i, vitesse: TTS.rate, titre: TTS.title || "ABBA Parcours", details: "ABBA Parcours",
    langue: window.I18N && window.I18N.lang === "en" ? "en" : "fr",
    onIndex: (i) => { if (tok !== TTS.tok) return; TTS.i = i; ttsHighlight(true); ttsPosNoter(); },
    onFin: () => { if (tok !== TTS.tok) return; ttsPosOublier(TTS.id); TTS.state = "stop"; TTS.id = null; wakeRelease(); updateTtsUi(); },
    onPause: (i) => { if (tok !== TTS.tok) return; TTS.tok++; if (i >= 0) TTS.i = i; TTS.state = "pause"; updateTtsUi(); },
    onErreur: (m) => { TTS.msg = m; updateTtsUi(); },
  }).catch((e) => { TTS.msg = (e && e.message) || "Lecture impossible."; TTS.state = "pause"; updateTtsUi(); });
}
function ttsSpeakNext() {
  if (TTS.state !== "play") return;
  if (estNatif()) { ttsNatifLire(); return; }
  if (TTS.i >= TTS.chunks.length) { ttsPosOublier(TTS.id); TTS.state = "stop"; TTS.id = null; wakeRelease(); updateTtsUi(); return; }
  ttsHighlight(true); ttsPosNoter();
  const tok = TTS.tok, u = new SpeechSynthesisUtterance(TTS.chunks[TTS.i].t);
  u.lang = window.I18N ? window.I18N.speechLang() : "fr-FR"; u.rate = TTS.rate;
  const v = ttsVoice(); if (v) u.voice = v;
  u.onend = () => { if (tok === TTS.tok && TTS.state === "play") { TTS.i++; ttsSpeakNext(); } };
  u.onerror = (e) => { if (tok !== TTS.tok || (e && (e.error === "interrupted" || e.error === "canceled"))) return; TTS.i++; ttsSpeakNext(); };
  speechSynthesis.speak(u);
}
function charteEcran(id) { const c = st.content.charte; return c && c.ecrans ? c.ecrans[Number(id.split(":")[1])] : null; }
function ttsText(id) {
  if (id.startsWith("charte:")) { const e = charteEcran(id); return e ? e.titre + ". " + htmlToSpeech(e.html) : ""; }
  if (id === "decl") return ((st.decl || {}).paragraphes || []).map((p) => p.map((s) => s.t).join(" ")).join(" ").replace(/\{nom\}/g, declName());
  const [, mid, lid] = id.split(":");
  const c = st.content[mid], l = c && (c.lecons || []).find((x) => x.id === lid);
  return l ? l.titre + ". " + htmlToSpeech(l.html) : "";
}
/* ---------- Reprendre la lecture : position retenue par leçon, sauts de paragraphe, toucher un paragraphe ----------
   La position (numéro du morceau lu) est gardée sur le téléphone pour chaque leçon, charte ou déclaration : si la lecture s'arrête
   (pause oubliée, écran éteint, application fermée), « Reprendre où j'étais » repart de là. Une courte empreinte du texte vérifie
   que la leçon n'a pas changé entre-temps (sinon la lecture repart du début). */
const TTS_POS_CLE = "abba_tts_pos";
function ttsPosLire() { try { return JSON.parse(localStorage.getItem(TTS_POS_CLE) || "{}") || {}; } catch (e) { return {}; } }
function ttsPosEcrire(o) { try { localStorage.setItem(TTS_POS_CLE, JSON.stringify(o)); } catch (e) { /* stockage plein : sans gravité */ } }
function ttsPosNoter() {   // appelée à chaque nouveau morceau lu
  if (!TTS.id || !TTS.chunks.length || TTS.i < 3 || TTS.i >= TTS.chunks.length - 1) return;
  const o = ttsPosLire(), now = Date.now();
  o[TTS.id] = { i: TTS.i, n: TTS.chunks.length, k: TTS.chunks[TTS.i].t.slice(0, 40), t: now };
  Object.keys(o).forEach((k) => { if (now - (o[k].t || 0) > 30 * 864e5) delete o[k]; });   // oublie ce qui date de plus de 30 jours
  const ks = Object.keys(o); if (ks.length > 40) ks.sort((a, b) => o[a].t - o[b].t).slice(0, ks.length - 40).forEach((k) => delete o[k]);
  ttsPosEcrire(o);
}
function ttsPosOublier(id) { if (!id) return; const o = ttsPosLire(); if (o[id]) { delete o[id]; ttsPosEcrire(o); } }
function ttsPosDe(id) { const p = ttsPosLire()[id]; return p && p.i >= 3 && p.n > 0 ? p : null; }
// Sauts : un « paragraphe » = tous les morceaux d'un même bloc du texte (titre, paragraphe, puce)
const ttsCle = (ch, j) => (ch[j].b >= 0 ? ch[j].b : -1 - j);
function ttsDebutBloc(ch, j) { const k = ttsCle(ch, j); while (j > 0 && ttsCle(ch, j - 1) === k) j--; return j; }
function ttsIdxPrec(ch, i) { const d = ttsDebutBloc(ch, i); return i > d ? d : d > 0 ? ttsDebutBloc(ch, d - 1) : 0; }   // début du paragraphe en cours, sinon du précédent
function ttsIdxSuiv(ch, i) { const k = ttsCle(ch, i); let j = i + 1; while (j < ch.length && ttsCle(ch, j) === k) j++; return j < ch.length ? j : -1; }
function ttsAller(n) {
  if (!TTS.id || TTS.state === "stop" || !TTS.chunks.length || n < 0 || n >= TTS.chunks.length) return;
  TTS.freeze = 0; TTS.tok++; TTS.i = n; webCancel();
  if (TTS.state === "play") ttsSpeakNext(); else { ttsHighlight(true); ttsPosNoter(); }   // en pause : la lecture reprendra à ce paragraphe
}
function ttsPrec() { if (TTS.id) ttsAller(ttsIdxPrec(TTS.chunks, Math.min(TTS.i, TTS.chunks.length - 1))); }
function ttsSuiv() { if (!TTS.id) return; const j = ttsIdxSuiv(TTS.chunks, Math.min(TTS.i, TTS.chunks.length - 1)); if (j >= 0) ttsAller(j); }
// Toucher un paragraphe pendant la lecture (ou la pause) : la lecture continue à partir de là
function ttsToucher(e) {
  if (!TTS.id || TTS.state === "stop" || !TTS.chunks.length) return;
  if (e.target.closest("a,button,summary,input,textarea,select,label,.vref,.vref-all,[data-tts]")) return;
  if (window.getSelection && String(window.getSelection())) return;
  const cont = ttsContainer(TTS.id); if (!cont) return;
  const el = e.target.closest(BLOC_SEL); if (!el || !cont.contains(el)) return;
  const k = ttsBlocks(cont).indexOf(el); if (k < 0) return;
  let j = TTS.chunks.findIndex((c) => c.b === k);
  if (j < 0) j = TTS.chunks.findIndex((c) => c.b > k);   // bloc sans texte propre : on prend le suivant
  if (j >= 0) ttsAller(j);
}
function ttsPlay(id, reprise) {
  if (!ttsOk()) return;
  ttsStop(false);
  window.dispatchEvent(new Event("abba:voix-lecon")); // la Bible lue à voix haute s'arrête
  TTS.tok++; TTS.id = id; TTS.msg = ""; TTS.chunks = ttsBuildChunks(id); TTS.i = 0; TTS.state = "play"; TTS.freeze = 0;
  const pos = reprise ? ttsPosDe(id) : null;   // « Reprendre où j'étais » : seulement si la leçon n'a pas changé
  if (pos && TTS.chunks[pos.i] && TTS.chunks[pos.i].t.slice(0, 40) === pos.k) TTS.i = pos.i; else if (!reprise) ttsPosOublier(id);
  if (id === "decl") TTS.title = "Ma déclaration"; else if (id.startsWith("charte:")) TTS.title = "Charte du Bâtisseur"; else { const [, mid, lid] = id.split(":"); const c = st.content[mid], l = c && (c.lecons || []).find((x) => x.id === lid); TTS.title = l ? l.titre : "Leçon"; }
  if (estIOS() && !estNatif()) TTS.msg = "Sur iPhone, la lecture s'arrête quand l'écran s'éteint ou quand on quitte l'application ; elle reprendra ici à votre retour.";
  updateTtsUi(); ttsSpeakNext(); wakeAcquire();
}
function ttsPause() { if (TTS.state !== "play") return; TTS.tok++; TTS.state = "pause"; webCancel(); if (estNatif()) pauseNatif().catch(() => {}); updateTtsUi(); }
function ttsResume() { if (TTS.state !== "pause") return; TTS.tok++; TTS.state = "play"; updateTtsUi(); ttsSpeakNext(); wakeAcquire(); }
function ttsStop(ui = true) { const etait = TTS.state; TTS.tok++; TTS.state = "stop"; TTS.id = null; webCancel(); if (estNatif() && etait !== "stop") pauseNatif().catch(() => {}); wakeRelease(); if (ui) updateTtsUi(); }
const wakeOk = () => "wakeLock" in navigator;
let wakeSentinel = null;
async function wakeAcquire() {
  if (!wakeOk() || !TTS.wake || TTS.state !== "play" || wakeSentinel) return;
  try { wakeSentinel = await navigator.wakeLock.request("screen"); wakeSentinel.addEventListener("release", () => { wakeSentinel = null; }); }
  catch (e) { TTS.msg = "Cet appareil n'autorise pas de garder l'écran allumé."; updateTtsUi(); }
}
function wakeRelease() { if (wakeSentinel) { try { wakeSentinel.release(); } catch (e) {} wakeSentinel = null; } }
function ttsBar(id) {
  if (!ttsOk()) return '<p class="small">La lecture à voix haute n\'est pas disponible sur cet appareil.</p>';
  const active = TTS.id === id && TTS.state !== "stop";
  if (active) return '<span class="small">🔊 Lecture en cours : les commandes restent en bas de l\'écran</span><br><span class="small">Touche un paragraphe pour lire à partir de là.</span>';
  const pos = ttsPosDe(id);
  if (pos) { const pct = Math.min(99, Math.max(1, Math.round((pos.i / pos.n) * 100))); return `<button class="btn-secondary btn-compact" data-tts="play" data-id="${id}" data-from="reprise">🔊 Reprendre où j'étais (${pct} %)</button> <button class="btn-secondary btn-compact" data-tts="play" data-id="${id}">↺ Du début</button>`; }
  return `<button class="btn-secondary btn-compact" data-tts="play" data-id="${id}">🔊 Écouter</button>`;
}
function ttsMiniHtml() {
  const playing = TTS.state === "play";
  return `<button type="button" class="tts-mini-t" data-tts="goto" title="Revenir au texte lu">🔊 ${esc(TTS.title || "Lecture")} ↗</button>
    <button class="tts-btn" data-tts="prev" aria-label="Paragraphe précédent" title="Paragraphe précédent">⏮</button>
    <button class="tts-btn" data-tts="${playing ? "pause" : "resume"}" aria-label="${playing ? "Pause" : "Reprendre"}">${playing ? "⏸" : "▶"}</button>
    <button class="tts-btn" data-tts="next" aria-label="Paragraphe suivant" title="Paragraphe suivant">⏭</button>
    <button class="tts-btn" data-tts="stop" aria-label="Arrêter">⏹</button>
    <select class="tts-rate" data-tts="rate" aria-label="Vitesse">${[[0.85, "Lent"], [1, "Normal"], [1.15, "Rapide"]].map(([v, l]) => `<option value="${v}" ${TTS.rate === v ? "selected" : ""}>${l}</option>`).join("")}</select>
    ${wakeOk() ? `<button class="tts-btn ${TTS.wake ? "on" : ""}" data-tts="wake" aria-label="Garder l'écran allumé" title="Garder l'écran allumé">☀</button>` : ""}
    ${TTS.msg ? `<span class="tts-mini-m">${esc(TTS.msg)}</span>` : ""}`;
}
function updateTtsUi() {
  document.querySelectorAll("[data-ttsbar]").forEach((el) => { el.innerHTML = ttsBar(el.dataset.ttsbar); });
  const mini = $("ttsMini");
  if (mini) { mini.hidden = TTS.state === "stop"; if (TTS.state !== "stop") mini.innerHTML = ttsMiniHtml(); }
  ttsHighlight(false);
}
function ttsEvent(e) {
  const b = e.target.closest("[data-tts]");
  if (!b) return;
  const a = b.dataset.tts;
  if (a === "rate") { if (e.type !== "change") return; TTS.rate = Number(b.value) || 1; localStorage.setItem("abba_tts_rate", String(TTS.rate)); if (TTS.state === "play") { TTS.tok++; webCancel(); ttsSpeakNext(); } return; }
  if (e.type !== "click") return;
  if (a === "goto") { ttsGoto(); return; }
  if (a === "wake") { TTS.wake = !TTS.wake; localStorage.setItem("abba_tts_wake", TTS.wake ? "1" : "0"); if (TTS.wake) wakeAcquire(); else wakeRelease(); updateTtsUi(); return; }
  if (a === "prev") { ttsPrec(); return; }
  if (a === "next") { ttsSuiv(); return; }
  if (a === "play") ttsPlay(b.dataset.id, b.dataset.from === "reprise"); else if (a === "pause") ttsPause(); else if (a === "resume") ttsResume(); else if (a === "stop") ttsStop();
}

/* ---------- Déclaration principale (onglet « Déclaration ») ---------- */
async function loadDeclContent() {
  if (st.decl) return;
  try { const r = await fetchContent("declaration"); if (!r.ok) throw new Error(r.status); st.decl = await r.json(); }
  catch (e) { st.decl = { error: true, paragraphes: [] }; }
  render();
}
function declName() {
  const p = st.profile || {};
  const n = [p.prenom, p.nom].filter(Boolean).join(" ").trim() || (st.user && st.user.displayName) || "";
  return n || "(Votre Nom)";
}
async function startDeclaration() {
  await S().startSuivi(st.user.uid, DECL_KEY, { mid: "m1", exId: "declaration", fid: "suivi", titre: "Ma déclaration principale", jours: 365, labels: ["Matin", "Soir"], start: todayStr() });
}
/* ---------- Bilan du soir et plan du lendemain : même formulaire et mêmes données qu'ABBA Life > Agenda ---------- */
async function ouvrirBilanPlan(sv, idx, slot) {
  const old = $("bilanOverlay"); if (old) old.remove();
  const key = JOUR_KEY, date = todayStr(), deja = ((sv.done || {})[String(idx)] || []).includes(slot);
  const ov = document.createElement("div"); ov.id = "bilanOverlay"; ov.className = "fiche-overlay";
  ov.innerHTML = '<div class="fiche-box"><p class="settings-hint">Chargement…</p></div>';
  document.body.appendChild(ov);
  const box = ov.firstElementChild, fermer = () => ov.remove();
  ov.addEventListener("click", (e) => { if (e.target === ov) fermer(); });
  let prev = { bilan: "", lignes: [] };
  try { prev = await S().loadBilanPlan(st.user.uid, date); } catch (e) { /* formulaire vide */ }
  box.innerHTML = `<h3>🌙 Bilan du soir et plan du lendemain</h3>
    <p class="settings-hint">Le même formulaire que dans ABBA Life (Agenda). Ton bilan reste privé : ton correcteur ne le voit pas.</p>
    <p class="eyebrow">Bilan de ma journée</p>
    <textarea id="bpBilan" class="text-input" rows="4" style="width:100%;resize:vertical;" placeholder="Comment s'est passée ma journée ? Ce que j'ai accompli, ce qui a été difficile…">${esc(prev.bilan)}</textarea>
    <p class="eyebrow" style="margin-top:14px;">Ce que je veux faire demain</p>
    <p class="settings-hint">Une chose par ligne : chaque ligne deviendra une tâche à cocher demain. Écris l’heure à la fin (ex. « nourrir les volailles, 7h30 ») : la tâche prendra cette heure, avec un rappel 15 minutes avant.</p>
    <textarea id="bpPlan" class="text-input" rows="4" style="width:100%;resize:vertical;" placeholder="Ex.&#10;Nourrir les volailles, 7h30&#10;Appeler le frère Michel, 10h&#10;Préparer l'enseignement du dimanche">${esc(prev.lignes.join("\n"))}</textarea>
    <p class="auth-error" id="bpErr"></p>
    <button type="button" class="btn-primary full" id="bpSave">Enregistrer mon bilan et mon plan</button>
    <button type="button" class="link-btn" id="bpCancel">Fermer</button>
    ${deja ? '<button type="button" class="link-btn" id="bpUntick">Décocher cette case</button>' : ""}`;
  $("bpCancel").addEventListener("click", fermer);
  if ($("bpUntick")) $("bpUntick").addEventListener("click", async () => { fermer(); await suiviTick(`${key}|${idx}|${slot}`, false); });
  $("bpSave").addEventListener("click", async () => {
    const bilan = $("bpBilan").value.trim(), lignes = $("bpPlan").value.split("\n").map((l) => l.trim()).filter(Boolean);
    const err = $("bpErr"), btn = $("bpSave"); err.textContent = "";
    if (!bilan && !lignes.length) { err.textContent = "Écris ton bilan ou au moins une tâche pour demain."; return; }
    btn.disabled = true; btn.textContent = "Enregistrement…";
    try {
      const r = await S().saveBilanPlan(st.user.uid, date, bilan, lignes);
      if (!deja) { try { await suiviTick(`${key}|${idx}|${slot}`, true); } catch (e) {} }
      box.innerHTML = `<h3>✅ C'est enregistré</h3>
        <p>Ton bilan et ton plan sont enregistrés dans <strong>ABBA Life, onglet Agenda</strong>.${r.nb ? ` ${r.nb === 1 ? "Ta tâche" : "Tes " + r.nb + " tâches"} de demain ${r.nb === 1 ? "t'attend" : "t'attendent"} dans ton agenda.` : ""}${r.avecRappel ? ` ${r.avecRappel === 1 ? "Elle a" : r.avecRappel + " ont"} une heure et un rappel 15 minutes avant. Ouvre ABBA Life une fois : c'est là que les rappels se programment sur ton téléphone.` : ""} La case « Bilan du soir » est cochée.</p>
        <a class="btn-primary full" style="display:block;text-align:center;text-decoration:none;" href="https://batisseursbibliques.org/abba-life/">Ouvrir ABBA Life →</a>
        <button type="button" class="link-btn" id="bpOk">Fermer</button>`;
      $("bpOk").addEventListener("click", fermer);
    } catch (e) {
      console.error("bilan:", e);
      err.textContent = "Impossible d'enregistrer pour le moment. Vérifie ta connexion et réessaie.";
      btn.disabled = false; btn.textContent = "Enregistrer mon bilan et mon plan";
    }
  });
}

["copy", "cut", "contextmenu", "dragstart", "selectstart"].forEach((ev) => document.addEventListener(ev, (e) => { if (e.target && e.target.closest && e.target.closest(".decl-text")) e.preventDefault(); }, true));
async function declAction(e) {
  const pj = e.target.closest("[data-pj]");
  if (pj && st.decl) {
    const [i, j] = pj.dataset.pj.split(".").map(Number), s = ((st.decl.paragraphes || [])[i] || [])[j];
    if (s && window.AbbaVersets) window.AbbaVersets.ouvrir({ refs: s.refs, texte: s.t.replace(/\{nom\}/g, declName()) });
    return;
  }
  const b = e.target.closest("[data-decl]");
  if (!b || !st.user) return;
  if (b.dataset.decl === "start") { await startDeclaration(); return; }
  if (b.dataset.decl === "jstart") { await startJournee(); return; }
  if (b.dataset.decl === "charte") { st.view = { mod: "charte", cs: 0 }; st.cache = {}; const t = document.querySelector('.tab[data-tab="parcours"]'); if (t) t.click(); render(); window.scrollTo(0, 0); return; }
  if (b.dataset.decl === "tick") {
    const key = b.dataset.key || DECL_KEY, sv = st.suivis[key];
    if (!sv) return;
    const idx = dayIndex(sv.start), slot = Number(b.dataset.slot), got = (sv.done || {})[String(idx)] || [];
    if (key === JOUR_KEY && /bilan/i.test((sv.labels || JOUR_LABELS)[slot] || "")) { ouvrirBilanPlan(sv, idx, slot); return; }   // « Bilan du soir et plan du lendemain » : ouvre le formulaire
    await suiviTick(`${key}|${idx}|${slot}`, !got.includes(slot));
  }
}
function renderDecl() {
  const box = $("declRoot");
  if (!box) return;
  if (!st.user) { box.innerHTML = ""; return; }
  const c = st.decl;
  if (!c) { box.innerHTML = '<p class="settings-hint">Chargement…</p>'; return; }
  if (c.error) { box.innerHTML = '<p class="auth-error">Impossible de charger la déclaration. Vérifie ta connexion.</p>'; return; }
  const sv = st.suivis[DECL_KEY];
  let h = renderJourneeCard() + `<div class="card"><p class="eyebrow">${esc(c.titre)}</p><p class="small">${esc(c.sous)}</p>`;
  if (!sv) {
    h += `<p class="settings-hint">Commence ta déclaration quotidienne : elle apparaîtra chaque jour sur ta page d'accueil, matin et soir, jusqu'à la fin de ta formation.</p><button class="btn-primary full" data-decl="start">▶ Commencer ma déclaration quotidienne</button>`;
  } else {
    const labels = sv.labels || ["Matin", "Soir"], idx = dayIndex(sv.start), done = sv.done || {}, today = done[String(idx)] || [];
    h += `<div class="decl-today">${labels.map((lb, i) => `<button class="decl-slot ${today.includes(i) ? "on" : ""}" data-decl="tick" data-slot="${i}"><span>${today.includes(i) ? "✓" : "○"}</span>${esc(lb)}</button>`).join("")}</div>`;
    let streak = 0;
    for (let d = idx; d >= 1; d--) { const full = (done[String(d)] || []).length >= labels.length; if (full) streak++; else if (d === idx) continue; else break; }
    let dots = "";
    for (let d = Math.max(1, idx - 6); d <= idx; d++) { const n = (done[String(d)] || []).length; dots += `<span class="decl-dot ${n >= labels.length ? "full" : n ? "half" : ""} ${d === idx ? "now" : ""}" title="${fmtDate(sv.start, d)}"></span>`; }
    h += `<div class="decl-stats"><span class="decl-dots">${dots}</span>${streak >= 2 ? `<span class="small">🔥 ${streak} jours de suite</span>` : ""}</div>`;
  }
  h += "</div>";
  const nm = declName();
  const nmH = `<strong>${esc(nm)}</strong>`;
  const paras = c.paragraphes || [];
  h += `<div class="card"><div class="fm-tts" data-ttsbar="decl">${ttsBar("decl")}</div><p class="small">Touche 📎 pour voir les versets d'une phrase : la lecture à voix haute ne lit que le texte.</p><div class="decl-text">${paras.map((p, i) => `<p id="decl-${i}">${p.map((s, j) => `${esc(s.t).replace(/\{nom\}/g, nmH)}${(s.refs || []).length ? `<button type="button" class="decl-pj" data-pj="${i}.${j}" aria-label="Versets de référence : ${esc(s.refs.join(", "))}" title="${esc(s.refs.join(", "))}">📎</button>` : ""} `).join("")}</p>`).join("")}</div></div>`;
  box.innerHTML = h;
}

/* ---------- Exercices du mois par zone de caractère (onglet Zones de caractère) ---------- */
const monthKey = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; };
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const monthLabel = (mk) => { const [y, m] = mk.split("-").map(Number); return `${window.I18N ? window.I18N.t(MOIS[m - 1]) : MOIS[m - 1]} ${y}`; };
async function loadZonesContent() {
  if (st.zp.content) return;
  try { const r = await fetchContent("zones-exercices"); if (!r.ok) throw new Error(r.status); st.zp.content = await r.json(); }
  catch (e) { st.zp.content = { zones: [], error: true }; }
  render();
}
const zpChoix = (mk) => ((st.zp.plan[mk] || {}).choix) || {};
const zonesChosenCount = () => Object.keys(zpChoix(monthKey())).length;
const zonesEverComplete = () => Object.keys(st.zp.plan).some((mk) => Object.keys(zpChoix(mk)).length >= 6);
function renderZonesPlan() {
  const box = $("zonesPlanRoot");
  if (!box) return;
  if (!st.user) { box.innerHTML = ""; return; }
  const c = st.zp.content;
  if (!c) { box.innerHTML = ""; return; }
  if (c.error || !c.zones.length) { box.innerHTML = ""; return; }
  const mk = monthKey(), choix = zpChoix(mk), prat = (st.zp.plan[mk] || {}).pratiques || {};
  const n = Object.keys(choix).length, today = todayStr();
  const prevKeys = Object.keys(st.zp.plan).filter((k) => k < mk && Object.keys(zpChoix(k)).length).sort();
  let h = `<div class="card"><p class="eyebrow">Mes exercices du mois — ${esc(monthLabel(mk))}</p>
    <p class="settings-hint">Pour chaque zone, choisis UN exercice à pratiquer ce mois-ci. <strong>${n}/${c.zones.length}</strong> choisis.</p>`;
  if (!n && prevKeys.length) h += '<button class="btn-secondary" data-zp="reprendre">Reprendre mes choix du mois dernier</button>';
  c.zones.forEach((z, i) => {
    const sel = choix[z.key], chosen = z.exercices.find((e) => e.id === sel);
    const count = (prat[z.key] || []).length, doneToday = (prat[z.key] || []).includes(today);
    h += `<details class="fm-ex ${chosen ? "ok" : ""}" data-zpk="${z.key}" ${st.zp.open[z.key] ? "open" : ""}><summary><span class="fm-ex-n">${i + 1}</span><span class="fm-ex-t">${esc(z.titre)}</span><span class="fm-ex-b ${chosen ? "ok" : "afaire"}">${chosen ? esc(chosen.id + " ✓") : "À choisir"}</span></summary><div class="fm-ex-body">
      ${z.sous ? `<p class="small"><em>${esc(z.sous)}</em></p>` : ""}${z.verset ? `<p class="small">${escV(z.verset)}</p>` : ""}`;
    z.exercices.forEach((e) => {
      h += `<label class="zp-opt ${sel === e.id ? "on" : ""}"><input type="radio" name="zp-${z.key}" data-zp="choisir" data-z="${z.key}" value="${e.id}" ${sel === e.id ? "checked" : ""}><div><strong>${esc(e.id)} — ${esc(e.titre)}</strong><p>${escV(e.comment)}</p><p class="small">Fréquence : ${esc(e.frequence)}</p></div></label>`;
    });
    if (chosen) h += `<div class="zp-prat ${doneToday ? "done" : ""}"><button class="btn-secondary" data-zp="pratique" data-z="${z.key}">${doneToday ? "✓ Pratiqué aujourd'hui" : "Je l'ai pratiqué aujourd'hui"}</button><span class="small">${count} fois ce mois-ci</span></div>`;
    h += "</div></details>";
  });
  box.innerHTML = h + "</div>";
}
async function zpAction(e) {
  const b = e.target.closest("[data-zp]");
  if (!b || !st.user) return;
  const mk = monthKey(), a = b.dataset.zp;
  if (a === "choisir") { if (!b.checked && e.type === "click") return; await S().saveZonesPlan(st.user.uid, mk, { choix: { [b.dataset.z]: b.value } }); return; }
  if (a === "pratique") {
    const z = b.dataset.z, cur = ((st.zp.plan[mk] || {}).pratiques || {})[z] || [], t = todayStr();
    const next = cur.includes(t) ? cur.filter((d) => d !== t) : [...cur, t];
    await S().saveZonesPlan(st.user.uid, mk, { pratiques: { [z]: next } }); return;
  }
  if (a === "reprendre") {
    const prev = Object.keys(st.zp.plan).filter((k) => k < mk && Object.keys(zpChoix(k)).length).sort().pop();
    if (prev) await S().saveZonesPlan(st.user.uid, mk, { choix: zpChoix(prev) });
  }
}

/* ---------- Exercices sur plusieurs jours ---------- */
async function suiviStart(sk) {
  const mid = st.view.mod, c = st.content[mid];
  let field = null, ex0 = null;
  (c.exercices || []).forEach((ex) => (ex.champs || []).forEach((f) => { if (f.type === "suivi" && (f.permanent ? DECL_KEY : suiviKey(mid, ex.id, f.id)) === sk) { field = f; ex0 = ex; } }));
  if (!field) return;
  if (field.permanent) { await startDeclaration(); st.msg = "C'est parti ! Ta déclaration apparaîtra chaque jour sur ta page d'accueil, jusqu'à la fin de ta formation."; return; }
  await S().startSuivi(st.user.uid, sk, { mid, exId: ex0.id, fid: field.id, titre: ex0.titre, jours: field.jours, labels: field.labels || ["Fait"], ...(field.cibles ? { cibles: field.cibles } : {}), ...(field.pas ? { pas: field.pas } : {}), start: todayStr() });
  st.msg = "C'est parti ! Cette tâche apparaîtra chaque jour sur ta page d'accueil.";
}
async function suiviTick(attr, checked) {
  const [key, d, i] = attr.split("|"), sv = st.suivis[key];
  if (!sv) return;
  const done = JSON.parse(JSON.stringify(sv.done || {}));
  const set = new Set(done[d] || []);
  if (checked) set.add(Number(i)); else set.delete(Number(i));
  done[d] = Array.from(set).sort();
  await S().updateSuivi(st.user.uid, key, { done });
  // La déclaration (matin / soir) est aussi cochée dans la checklist d'ABBA Life, le jour même seulement
  if (key === DECL_KEY) {
    try {
      if (dayIndex(sv.start) === Number(d)) S().cocherDansLife(st.user.uid, todayStr(), Number(i) === 0 ? "dm" : "ds", !!checked).catch((e) => console.error("Life:", e));
    } catch (e) { /* sans gravité */ }
  }
  // « Ma journée » : la case est aussi cochée (ou décochée) dans la checklist d'ABBA Life, le jour même seulement
  if (key === JOUR_KEY) {
    try {
      const id = idCaseLife((sv.labels || JOUR_LABELS)[Number(i)] || "");
      if (id && dayIndex(sv.start) === Number(d)) S().cocherDansLife(st.user.uid, todayStr(), id, !!checked).catch((e) => console.error("Life:", e));
    } catch (e) { /* sans gravité : Ma journée est déjà à jour */ }
  }
}
// Rôle de chaque case de « Ma journée » dans la checklist d'ABBA Life (les vraies cases sont retrouvées par leur intitulé, voir sync.js).
// « Bilan du soir et plan du lendemain » coche à la fois « Bilan du jour » et « Plan du lendemain » dans Life.
function idCaseLife(label) {
  const l = String(label).toLowerCase();
  if (/bilan/.test(l)) return "bilan";
  if (/pri[eè]re/.test(l)) return /matin/.test(l) ? "p1" : /midi|apr[eè]s/.test(l) ? "p2" : /soir/.test(l) ? "p3" : null;
  if (/bible|lecture/.test(l)) return "e1";
  return null;
}
async function suiviNote(attr, val) {
  const [key, d] = attr.split("|"), sv = st.suivis[key];
  if (!sv) return;
  await S().updateSuivi(st.user.uid, key, { notes: { ...(sv.notes || {}), [d]: val } });
}
function tasksToday() {
  const out = [];
  Object.entries(st.suivis).forEach(([key, sv]) => {
    if (key === JOUR_KEY && parcoursTermine()) return;
    // Ancien suivi « 7 jours » de la déclaration (avant qu'elle devienne permanente) : remplacé par le suivi permanent, on ne le compte plus
    if (key !== DECL_KEY && sv.mid === "m1" && sv.exId === "declaration" && sv.fid === "suivi") return;
    if (isBlocked() && !isPerm(key)) return;
    const pas = sv.pas || 1, idx = dayIndex(sv.start);
    if (idx < 1 || idx > sv.jours * pas + 7) return;
    const per = Math.floor((idx - 1) / pas) + 1;
    const labels = sv.labels || ["Fait"], done = sv.done || {};
    const upTo = isPerm(key) ? per : Math.min(per, sv.jours);
    const todo = [], late = [];
    for (let d = 1; d <= upTo; d++) {
      const got = done[String(d)] || [];
      const miss = labels.filter((_, i) => !got.includes(i));
      if (!miss.length) continue;
      if (d === per) todo.push(...miss); else if (!isPerm(key)) late.push({ d, miss });
    }
    if (todo.length || late.length) out.push({ key, sv, idx, per, pas, todo, late });
  });
  return out;
}
/* ---------- Rappels des exercices (matin + soir) : notifications sur le téléphone, application Android ----------
   Reprogrammés quand les suivis changent (ouverture, case cochée, changement de jour). Voir rappelsExo.js. */
let _exoTimer = null, _exoSig = "";
function planifierRappelsExo() {
  if (_exoTimer || !st.user || !estNatif()) return;
  _exoTimer = setTimeout(async () => {
    _exoTimer = null;
    try {
      if (!st.user) return;
      const cles = Object.keys(st.suivis || {});
      if (!cles.length) return;   // suivis pas encore chargés : on ne touche à rien
      const inactif = parcoursTermine() || isBlocked();
      const sig = todayStr() + "|" + (inactif ? "off" : JSON.stringify(Object.entries(st.suivis).map(([k, s]) => [k, s.start, s.jours, s.pas, s.done, s.titre, s.labels]))) + "|" + (localStorage.getItem("abba_rappels_exo") || "");
      if (sig === _exoSig) return;
      if (inactif) await annulerExo();
      else await reprogrammerExo(st.suivis, { permKeys: [DECL_KEY, JOUR_KEY], lang: window.I18N && window.I18N.lang === "en" ? "en" : "fr" });
      _exoSig = sig;
    } catch (e) { console.error("rappels exercices:", e); }
  }, 1500);
}
function renderTasks() {
  const box = $("dashTasks");
  if (!box) return;
  planifierRappelsExo();
  const tasks = st.user ? tasksToday() : [];
  st.jourN = tasks.length; st.jourRetard = tasks.some((t) => t.late.length);
  if (!tasks.length) { box.innerHTML = ""; majJour(); return; }
  let h = `<div class="dash-tasks open"><p class="jour-sec-t jour-sec-ex">${TT("Exercices du jour","Today’s exercises")}</p>`;
  {
    h += tasks.map((t) =>
      `<div class="dash-task"><div class="dash-task-t"><strong>${esc(t.sv.titre)}</strong>
        ${isPerm(t.key) ? "" : `<small>${t.per <= t.sv.jours ? `${t.pas > 1 ? "Semaine" : "Jour"} ${t.per}/${t.sv.jours}` : "À rattraper"}${t.todo.length ? " · à faire : " + esc(t.todo.join(", ")) : ""}</small>`}
        ${t.per <= t.sv.jours && (t.sv.cibles || [])[t.per - 1] ? `<small class="cible">👉 ${esc(t.sv.cibles[t.per - 1])}</small>` : ""}
        ${t.late.length ? `<small class="late">⚠ En retard : ${t.late.map((l) => `${t.pas > 1 ? "S" : "J"}${l.d} (${esc(l.miss.join(", "))})`).join(" ; ")}</small>` : ""}</div>
        <div class="dash-task-b">${isPerm(t.key) ? (t.sv.labels || []).map((lb, i) => ((t.sv.done || {})[String(t.per)] || []).includes(i) ? "" : `<button class="btn-secondary" data-decl="tick" data-key="${t.key}" data-slot="${i}">✓ ${esc(lb)}</button>`).join("") : ""}<button class="btn-primary" data-act="task-open" data-sk="${esc(t.key)}">Ouvrir</button></div></div>`).join("");
  }
  box.innerHTML = h + "</div>";
  majJour();
}

/* ---------- Parcours terminé : sortie du suivi et mode révision privé ---------- */
// Retard de lecture selon le calendrier (plan « nt-180 » : jours de rattrapage = 7, 14… 175)
function lectureStats(doc) {
  if (!doc || !doc.resume) return null;
  const r = { ...doc.resume };
  if (doc.start && doc.plan === "nt-180") {
    const auj = Math.min(180, Math.max(1, dayNum(todayStr()) - dayNum(doc.start) + 1)), done = doc.done || {};
    let retard = 0;
    for (let n = 1; n < auj; n++) { if (n % 7 === 0 && n <= 175) continue; if (!done[n]) retard++; }
    r.auj = auj; r.retard = retard;
  }
  return r;
}
function parcoursTermine() { return MODULES.length > 0 && MODULES.every((m) => isComplete(m.id)) && !st.meta.suiviForce; }
function termineDe(mods, meta) {
  if (meta && meta.suiviForce) return false;
  const acq = (meta && meta.acquis) || [];
  return MODULES.length > 0 && MODULES.every((m) => acq.includes(m.id) || (mods[m.id] && mods[m.id].ficheStatus === "validated" && mods[m.id].qcm && mods[m.id].qcm.ok));
}
const metaOnce = (uid) => new Promise((res) => { const u = S().watchFormationMeta(uid, (m) => { try { u(); } catch (e) {} res(m || {}); }); });
const inReview = (mid) => !!isComplete(mid);
function progView(mid) {
  const p = st.prog[mid] || {};
  if (!inReview(mid)) return p;
  const r = (st.rev || {})[mid] || {};
  return { ...p, ficheStatus: "draft", lu: Array.from(new Set([...(p.lu || []), ...(r.lu || [])])), qcm: r.qcm || p.qcm, exercices: { ...(p.exercices || {}), ...(r.exercices || {}) } };
}

/* ---------- Indisponibilité signalée ---------- */
function addDays(str, n) { const [y, m, d] = str.split("-").map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`; }
const indDate = (str) => { if (!str) return ""; const [y, m, d] = str.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(LOC(), { day: "numeric", month: "long", year: "numeric" }); };
function indList(map) { return Object.entries(map || {}).map(([id, v]) => ({ id, ...v })).filter((v) => !v.annule && v.debut).sort((a, b) => b.debut.localeCompare(a.debut)); }
function indLast(v) { if (v.repriseLe) return addDays(String(v.repriseLe).slice(0, 10), -1); return v.finInconnue ? null : (v.fin || null); }
function indOff(list, day) { return list.some((v) => { const l = indLast(v); return v.debut <= day && (l === null || l >= day); }); }
function indQuand(v) {
  const t = todayStr(), l = indLast(v);
  if (v.debut > t) return l === null ? `À venir : à partir du ${indDate(v.debut)} (fin inconnue)` : `À venir : du ${indDate(v.debut)} au ${indDate(l)}`;
  return l === null ? `Depuis le ${indDate(v.debut)}, fin inconnue` : `Du ${indDate(v.debut)} au ${indDate(l)}`;
}
function indSummary(off) {
  const t = todayStr(), vivant = (v) => { const l = indLast(v); return l === null || l >= t; };
  const act = off.find((v) => v.debut <= t && vivant(v));
  return {
    actif: !!act, aVenir: off.some((v) => v.debut > t && vivant(v)), nonVu: off.some((v) => !v.vu && vivant(v)),
    finInconnue: act ? indLast(act) === null : false, fin: act ? indLast(act) : null, jours: act ? dayNum(t) - dayNum(act.debut) + 1 : 0,
    liste: off.slice(0, 5).map((v) => ({ id: v.id, debut: v.debut, fin: indLast(v), motif: v.motif || "", vu: v.vu ? String(v.vu.at || "") : "", vivant: vivant(v), texte: indQuand(v) })),
  };
}
function renderIndispo() {
  const box = $("dashIndispo");
  if (!box) return;
  if (!st.user) { box.innerHTML = ""; return; }
  const t = todayStr(), off = indList(st.indispos);
  const cur = off.filter((v) => { const l = indLast(v); return l === null || l >= t; });
  const past = off.filter((v) => { const l = indLast(v); return l !== null && l < t; });
  let h = '<p class="eyebrow">Indisponibilité</p>';
  if (!cur.length && !st.indForm) h += '<p class="settings-hint">Malade, en déplacement, ou une autre raison t’empêche de suivre le parcours pour un temps : préviens ton correcteur ici.</p>';
  cur.forEach((v) => {
    h += `<div class="ind-item"><p><strong>⏸ ${esc(indQuand(v))}</strong></p><p class="small">${esc(v.motif || "")}</p>
      <p class="small">${v.vu ? "✓ Pris en compte" + (v.vu.at ? " le " + esc(indDate(String(v.vu.at).slice(0, 10))) : "") : "Pas encore lu par ton correcteur."}</p>
      <button class="btn-secondary" data-ind="${v.debut > t ? "annuler" : "reprise"}" data-id="${v.id}">${v.debut > t ? "Annuler ce signalement" : "J’ai repris le parcours"}</button></div>`;
  });
  if (st.indForm) {
    h += `<div class="ind-form">
      <label for="indDebut">Date de début</label><input type="date" id="indDebut" class="text-input" value="${t}">
      <label class="fm-check"><input type="checkbox" id="indInconnue"><span>Je ne sais pas quand je pourrai reprendre</span></label>
      <div id="indFinWrap"><label for="indFin">Date de fin</label><input type="date" id="indFin" class="text-input" min="${t}"></div>
      <label for="indMotif">Explique ta situation</label><textarea id="indMotif" class="text-input" rows="4" maxlength="1000" placeholder="${esc(window.I18N ? window.I18N.t("Maladie, déplacement, deuil, travail… Dis ce que tu veux bien partager.") : "Maladie, déplacement, deuil, travail… Dis ce que tu veux bien partager.")}"></textarea>
      <p class="small">Ton correcteur et les coordinateurs verront ce message.</p>
      <p class="ind-err" id="indMsg"></p>
      <button class="btn-primary full" data-ind="envoyer">Envoyer</button> <button class="btn-secondary" data-ind="fermer">Fermer</button></div>`;
  } else {
    h += '<button class="btn-secondary" data-ind="ouvrir">Signaler une indisponibilité</button>';
  }
  if (past.length) h += `<details class="fm-lecon"><summary>Mes indisponibilités passées (${past.length})</summary><div class="fm-texte">${past.map((v) => `<p>${esc(indQuand(v))}<br><span class="small">${esc(v.motif || "")}</span></p>`).join("")}</div></details>`;
  box.innerHTML = h;
}
async function indEnvoyer() {
  const g = (id) => ($(id) || {}).value || "", say = (m) => { const e = $("indMsg"); if (e) e.textContent = m; };
  const debut = g("indDebut"), inc = !!($("indInconnue") || {}).checked, fin = g("indFin"), motif = g("indMotif").trim();
  if (!debut) return say("Choisis la date de début.");
  if (!inc && !fin) return say("Choisis la date de fin, ou coche « Je ne sais pas quand je pourrai reprendre ».");
  if (!inc && fin < debut) return say("La date de fin doit être après la date de début.");
  if (motif.length < 10) return say("Explique ta situation en quelques mots (10 caractères au moins).");
  say("");
  await S().addIndispo(st.user.uid, { debut, ...(inc ? { finInconnue: true } : { fin, finInconnue: false }), motif, creeLe: new Date().toISOString() });
  st.indForm = false;
  renderIndispo();
}
async function indAction(e) {
  const b = e.target.closest("[data-ind]");
  if (!b || !st.user) return;
  const a = b.dataset.ind;
  try {
    if (a === "ouvrir") { st.indForm = true; renderIndispo(); return; }
    if (a === "fermer") { st.indForm = false; renderIndispo(); return; }
    if (a === "envoyer") { await indEnvoyer(); return; }
    if (a === "reprise") { await S().updateIndispo(st.user.uid, b.dataset.id, { repriseLe: todayStr() }); return; }
    if (a === "annuler") { await S().updateIndispo(st.user.uid, b.dataset.id, { annule: true }); return; }
  } catch (err) { const m = $("indMsg"); if (m) m.textContent = "Impossible d’enregistrer : " + (err.code || err.message); else alert("Impossible d’enregistrer : " + (err.code || err.message)); }
}
function indChange(e) {
  if (e.target && e.target.id === "indInconnue") { const w = $("indFinWrap"); if (w) w.style.display = e.target.checked ? "none" : ""; }
}

/* ---------- Charte du Bâtisseur ---------- */
const charteDone = () => !!(st.prog.charte && st.prog.charte.done);
const LOC = () => (window.I18N && window.I18N.lang === "en" ? "en-GB" : "fr-FR");
const charteDate = (ms) => new Date(ms).toLocaleDateString(LOC(), { day: "numeric", month: "long", year: "numeric" });
function renderCharteCard() {
  if (charteDone()) {
    const at = toMs(st.prog.charte.doneAt);
    return `<div class="fm-auto done"><p class="eyebrow">✅ Charte du Bâtisseur signée</p>${at ? `<p class="small">Signée le ${esc(charteDate(at))}.</p>` : ""}<button class="btn-secondary" data-act="open-charte">Relire pour me rappeler mon engagement</button></div>`;
  }
  if (autoevalDone()) return `<div class="fm-auto"><p class="eyebrow">Charte du Bâtisseur</p><p class="small">Tes engagements, tes habitudes de chaque jour et ce que ton correcteur attend de toi. Quatre écrans, dix minutes.</p><button class="btn-primary" data-act="open-charte">Lire et signer la Charte</button></div>`;
  return `<div class="fm-auto"><p class="eyebrow">Première étape</p><p class="small">Avant de commencer, lis la Charte du Bâtisseur : tes engagements, tes habitudes de chaque jour et ce que ton correcteur attend de toi. Quatre écrans, dix minutes.</p><button class="btn-primary" data-act="open-charte">Lire la Charte →</button></div>`;
}
function renderCharte() {
  const c = st.content.charte;
  let h = `<div class="card"><button class="btn-secondary" data-act="back">← Mon parcours</button><h2 class="fm-h">${c ? esc(c.titre) : "Charte du Bâtisseur"}</h2>`;
  if (!c) return h + '<p class="settings-hint">Chargement…</p></div>';
  if (c.error) return h + '<p class="auth-error">Impossible de charger la Charte. Vérifie ta connexion.</p></div>';
  const n = c.ecrans.length, i = Math.min(Math.max(Number(st.view.cs) || 0, 0), n - 1), e = c.ecrans[i], done = charteDone();
  if (st.msg) h += `<p class="fm-msg">${esc(st.msg)}</p>`;
  h += `<p class="eyebrow">Écran ${i + 1} sur ${n}</p><h3 class="fm-h">${esc(e.titre)}</h3>`;
  h += `<div class="fm-tts" data-ttsbar="charte:${i}">${ttsBar(`charte:${i}`)}</div>`;
  h += window.AbbaVersets ? window.AbbaVersets.lier(e.html, "charte") : e.html;
  h += '<div class="fm-nav">';
  if (i > 0) h += `<button class="btn-secondary" data-act="charte-go" data-i="${i - 1}">← Précédent</button>`;
  if (i < n - 1) h += `<button class="btn-primary" data-act="charte-go" data-i="${i + 1}">Suivant →</button>`;
  h += "</div>";
  if (i === n - 1) {
    if (done) {
      const at = toMs(st.prog.charte.doneAt);
      h += `<p class="fm-status validated">Charte signée${at ? " le " + charteDate(at) : ""} ✅</p><button class="btn-primary full" data-act="back">Continuer mon parcours →</button>`;
    } else {
      h += `<button class="btn-primary full" data-act="charte-sign">✍ ${esc(c.engagement)}</button>`;
    }
  }
  return h + "</div>";
}
async function startJournee() {
  await S().startSuivi(st.user.uid, JOUR_KEY, { mid: "m1", exId: "journee", fid: "suivi", titre: "Ma journée de bâtisseur", jours: 365, labels: JOUR_LABELS, start: todayStr() });
}
async function signCharte() {
  if (!st.user || charteDone()) return;
  await S().saveModulePart(st.user.uid, "charte", { done: true, doneAt: new Date().toISOString() });
  await startJournee();
  await startDeclaration();
  st.msg = "Charte signée. Ta checklist « Ma journée » et ta déclaration t’attendent chaque jour sur ton accueil.";
}
function renderJourneeCard() {
  const sv = st.suivis[JOUR_KEY];
  let h = '<div class="card"><p class="eyebrow">Ma journée de bâtisseur</p>';
  if (!sv) {
    h += '<p class="settings-hint">Ta checklist de chaque jour : tes trois prières, ta lecture de la Bible et ton bilan du soir. Pendant les six mois de formation, c’est elle qui compte pour ton suivi.</p><button class="btn-primary full" data-decl="jstart">▶ Commencer ma journée de bâtisseur</button>';
    if (!charteDone()) h += '<button class="link-btn" data-decl="charte">Lire d’abord la Charte du Bâtisseur →</button>';
    return h + "</div>";
  }
  const labels = sv.labels || JOUR_LABELS, idx = dayIndex(sv.start), done = sv.done || {}, today = done[String(idx)] || [];
  h += `<div class="jour-today">${labels.map((lb, i) => `<button class="decl-slot jour-slot ${today.includes(i) ? "on" : ""}" data-decl="tick" data-key="${JOUR_KEY}" data-slot="${i}"><span>${today.includes(i) ? "✓" : "○"}</span>${esc(lb)}</button>`).join("")}</div>`;
  const tenu = (d) => (done[String(d)] || []).length >= JOUR_MIN;
  let streak = 0;
  const offJ = indList(st.indispos);
  for (let d = idx; d >= 1; d--) { if (offJ.length && indOff(offJ, addDays(sv.start, d - 1))) continue; if (tenu(d)) streak++; else if (d === idx) continue; else break; }
  let dots = "";
  for (let d = Math.max(1, idx - 6); d <= idx; d++) { const n = (done[String(d)] || []).length; dots += `<span class="decl-dot ${tenu(d) ? "full" : n ? "half" : ""} ${d === idx ? "now" : ""}" title="${fmtDate(sv.start, d)}"></span>`; }
  h += `<div class="decl-stats"><span class="decl-dots">${dots}</span>${streak >= 2 ? `<span class="small">🔥 ${streak} jours de suite</span>` : ""}</div>`;
  h += `<p class="small">Un jour est tenu quand au moins ${JOUR_MIN} cases sur ${labels.length} sont cochées. Ton correcteur voit ces cases, jamais ce que tu écris dans ton bilan.</p>`;
  h += '<details class="fm-lecon"><summary>Mon bilan du soir en quatre questions</summary><div class="fm-texte"><ol><li>Qu’ai-je fait de mes 12 heures : ce que j’avais prévu, ce que j’ai fait, ce que j’ai manqué ?</li><li>Quels succès, quels échecs, quelles déceptions ?</li><li>Quelles occasions surprises ai-je saisies ou ratées, et pourquoi ?</li><li>Quelle leçon je garde pour demain ?</li></ol></div></details>';
  h += '<button class="link-btn" data-decl="charte">Relire ma Charte et mes habitudes →</button>';
  return h + "</div>";
}

/* ---------- Auto-évaluation de départ ---------- */
function autoFields(c) {
  const f = [];
  c.dimensions.forEach((d) => {
    f.push({ id: "d" + d.n, type: "scale", label: `${d.nom} — ${d.desc}`, required: true, bloc: d.bloc });
    f.push({ id: "o" + d.n, type: "textarea", label: "Ce que j'observe (facultatif)" });
  });
  c.questions.forEach((q, i) => f.push({ id: "q" + (i + 1), type: "textarea", label: q, required: true }));
  f.push({ id: "engage", type: "check", label: c.engagement });
  return f;
}
function renderAutoCard() {
  if (autoevalDone()) {
    return `<div class="fm-auto done"><p class="eyebrow">✅ Auto-évaluation de départ faite</p><button class="btn-secondary" data-act="open" data-m="autoeval">Revoir mes résultats</button></div>`;
  }
  if (!charteDone()) return `<div class="fm-auto"><p class="eyebrow">Deuxième étape</p><p class="small">Après la Charte, tu feras ton auto-évaluation : elle te montre où tu en es dans les 8 dimensions de ta vie.</p></div>`;
  return `<div class="fm-auto"><p class="eyebrow">${charteDone() ? "Deuxième étape" : "Première étape"}</p><p class="small">Avant de commencer les modules, fais ton auto-évaluation : elle te montre où tu en es dans les 8 dimensions de ta vie (une dizaine de minutes).</p><button class="btn-primary" data-act="open" data-m="autoeval">Commencer mon auto-évaluation</button></div>`;
}
function autoBilan(c, vals) {
  const dims = c.dimensions.filter((d) => vals["d" + d.n]);
  if (dims.length < c.dimensions.length) return "";
  const total = dims.reduce((a, d) => a + Number(vals["d" + d.n]), 0);
  const sorted = dims.slice().sort((a, b) => Number(vals["d" + b.n]) - Number(vals["d" + a.n]));
  const fort = sorted[0], faible = sorted[sorted.length - 1];
  return `<div class="fm-bilan"><p class="eyebrow">Mon bilan</p>
    <p>Total : <strong>${total} / 40</strong> — moyenne : <strong>${(total / 8).toFixed(1)} / 5</strong></p>
    <p>Ma dimension la plus forte : <strong>${esc(fort.nom)}</strong> (${vals["d" + fort.n]}/5)<br>Ma dimension la plus faible : <strong>${esc(faible.nom)}</strong> (${vals["d" + faible.n]}/5)</p></div>`;
}
function renderAutoeval() {
  const c = st.content.autoeval;
  let h = `<div class="card"><button class="btn-secondary" data-act="back">← Mon parcours</button><h2 class="fm-h">${c ? esc(c.titre) : "Auto-évaluation"}</h2>`;
  if (!c) return h + '<p class="settings-hint">Chargement…</p></div>';
  if (c.error) return h + '<p class="auth-error">Impossible de charger l\'auto-évaluation. Vérifie ta connexion.</p></div>';
  const p = st.prog.autoeval || {}, saved = p.ficheData || {}, done = !!p.done;
  if (st.msg) h += `<p class="fm-msg">${esc(st.msg)}</p>`;
  h += `<p class="small">${esc(c.intro)}</p>`;
  const fields = autoFields(c);
  let lastBloc = "";
  fields.forEach((fd) => {
    if (fd.bloc && fd.bloc !== lastBloc) { h += `<p class="fm-bloc">${esc(fd.bloc)}</p>`; lastBloc = fd.bloc; }
    if (fd.id === "q1") h += '<p class="fm-bloc">Trois questions pour aller plus loin</p>';
    if (fd.id === "engage") h += '<p class="fm-bloc">Mon engagement aujourd\'hui</p>';
    h += renderField(fd, "auto", saved, done);
  });
  const vals = scopeValues("auto", saved);
  h += autoBilan(c, vals);
  if (done) {
    h += '<p class="fm-status validated">Auto-évaluation validée ✅</p><button class="btn-primary full" data-act="back">Commencer les modules →</button>';
  } else {
    h += '<button class="btn-secondary" data-act="auto-save">Enregistrer le brouillon</button>';
    h += '<button class="btn-primary full" data-act="auto-send">Valider mon auto-évaluation</button>';
  }
  return h + "</div>";
}
async function saveAutoeval(final) {
  const c = st.content.autoeval, p = st.prog.autoeval || {};
  const vals = scopeValues("auto", p.ficheData);
  if (final) {
    if (!fieldsComplete(autoFields(c), vals)) { await S().saveModulePart(st.user.uid, "autoeval", { ficheData: vals }); st.msg = "Réponds à toutes les dimensions, aux trois questions et coche ton engagement."; render(); return; }
    await S().saveModulePart(st.user.uid, "autoeval", { ficheData: vals, done: true, doneAt: new Date().toISOString() });
    st.msg = "Auto-évaluation enregistrée. Tu peux commencer les modules.";
  } else {
    await S().saveModulePart(st.user.uid, "autoeval", { ficheData: vals });
    st.msg = "Brouillon enregistré.";
  }
}

/* ---------- Tableau de bord (page d'accueil) ---------- */
function moduleFraction(m) {
  if (isComplete(m.id)) return 1;
  if (!m.ready) return 0;
  const c = st.content[m.id], p = st.prog[m.id] || {};
  if (!c || c.error) return 0;
  const s = stepStatus(c, p);
  return ((s.lecture ? 1 : 0) + (s.qcm ? 1 : 0) + (s.exercices ? 1 : 0) + (p.ficheStatus === "validated" ? 1 : 0)) / 4;
}
const overallPct = () => Math.round(MODULES.reduce((a, m) => a + moduleFraction(m), 0) / MODULES.length * 100);
const myFullName = () => { const p = st.profile || {}; return [p.prenom, p.nom].filter(Boolean).join(" ").trim() || (st.user && st.user.displayName) || (st.user && st.user.email.split("@")[0]) || ""; };
function pushProgress() {
  const pair = st.binome.pair;
  if (!st.user || !pair || !st.loaded.prog || !st.loaded.meta) return;
  if (!MODULES.filter((m) => m.ready).every((m) => st.content[m.id])) return;
  const pct = overallPct(), faits = MODULES.filter((m) => isComplete(m.id)).length, nom = myFullName();
  const key = `${pct}|${faits}|${nom}`;
  if (key === st.binome.last) return;
  st.binome.last = key;
  S().saveMyProgress(pair.id, st.user.email, { pct, faits, nom }).catch(() => { st.binome.last = ""; });
}
function renderBinomeProgress() {
  const box = $("binomeProgressRoot");
  if (!box) return;
  const pair = st.binome.pair;
  if (!st.user || !pair) { box.innerHTML = ""; return; }
  const me = st.user.email.toLowerCase(), partner = pair.membre1 === me ? pair.membre2 : pair.membre1;
  const prog = pair.progress || {}, theirs = prog[partner];
  const mine = overallPct(), pName = (theirs && theirs.nom) || partner;
  const bar = (label, pct, cls) => `<div class="bm-row ${cls}"><span class="bm-n">${esc(label)}</span><div class="bm-bar"><i style="width:${pct == null ? 0 : pct}%"></i></div><b>${pct == null ? "—" : pct + " %"}</b></div>`;
  let msg;
  if (!theirs) msg = `${esc(pName)} n'a pas encore ouvert ses modules dans cette application.`;
  else { const d = theirs.pct - mine; msg = d >= 5 ? `🏃 ${esc(pName)} a ${d} points d'avance. À toi de le rattraper !` : d <= -5 ? `💪 Tu as ${-d} points d'avance. Encourage ${esc(pName)} !` : "🤝 Vous avancez au même rythme. Continuez ensemble !"; }
  box.innerHTML = `<div class="card"><p class="eyebrow">Barème de progression</p>${bar("Moi", mine, "me")}${bar(pName, theirs ? theirs.pct : null, "them")}<p class="settings-hint">${msg}</p></div>`;
}
function nextStepText() {
  if (!charteDone() && !autoevalDone()) return ["Commence par la Charte du Bâtisseur", "Tes engagements et tes habitudes de chaque jour, en quatre écrans."];
  if (!autoevalDone()) return ["Commence par ton auto-évaluation", "Elle te montre où tu en es avant de plonger dans les modules."];
  const i = MODULES.findIndex((m) => !isComplete(m.id));
  if (i < 0) return ["Parcours terminé 🎉", ""];
  const m = MODULES[i];
  if (!m.ready) return [modTitle(m), "Ce module arrive bientôt dans l'application."];
  const c = st.content[m.id], p = st.prog[m.id] || {};
  if (!c || c.error) return [modTitle(m), ""];
  if (p.ficheStatus === "submitted") return [modTitle(m), "Ta fiche est chez ton correcteur."];
  if (p.ficheStatus === "returned") return [modTitle(m), "Ton correcteur t'a renvoyé ta fiche : reprends-la."];
  const s = stepStatus(c, p);
  const next = !s.lecture ? "Lecture" : !s.qcm ? "Questions" : !s.exercices ? "Exercices" : "Fiche";
  return [modTitle(m), "Prochaine étape : " + next];
}
function renderDash() {
  renderTasks();
  const hello = $("dashHello"), box = $("dashRing");
  if (!hello || !box) return;
  if (!st.user) { box.innerHTML = ""; return; }
  const prenom = (st.profile && st.profile.prenom) || (st.user.displayName || "").split(" ")[0] || "";
  hello.textContent = prenom ? `Bienvenue, ${prenom} 👋` : "Bienvenue 👋";
  const pct = overallPct();
  pushProgress();
  const C = 2 * Math.PI * 52;
  const [t1, t2] = nextStepText();
  const nbCert = MODULES.filter((m) => m.ready && isComplete(m.id)).length + (st.certParcours ? 1 : 0), nbMod = MODULES.length;
  const vus = Number(localStorage.getItem("abba-cert-vus-" + st.user.uid) || 0), nouveau = nbCert > vus;
  box.innerHTML = `<div class="dash-compact">
    <div class="dash-ring dash-ring-s"><svg viewBox="0 0 120 120" width="92" height="92" aria-hidden="true">
      <circle cx="60" cy="60" r="52" fill="none" stroke="var(--paper)" stroke-width="12"/>
      <circle cx="60" cy="60" r="52" fill="none" stroke="var(--navy)" stroke-width="12" stroke-linecap="round"
        stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - pct / 100)).toFixed(1)}" transform="rotate(-90 60 60)"/></svg>
      <div class="dash-ring-n"><b>${pct}%</b></div></div>
    <div class="dash-compact-txt"><p class="eyebrow">Mon parcours</p>
      <p class="dash-next"><strong>${esc(t1)}</strong>${t2 ? `<small>${esc(t2)}</small>` : ""}</p>
      <button class="link-btn dash-ouvrir" data-act="goto-parcours">Ouvrir mon parcours →</button></div></div>
    <div class="dash-liens">
    <button class="link-btn" data-act="goto-certificats">🎓 Télécharger mes certificats <span class="cert-compte">${nbCert} / ${nbMod}</span>${nouveau && nbCert ? ' <span class="cert-nouveau">Nouveau</span>' : ""}</button></div>`;
  if (location.hash === "#certificats" && !st.hashCert) { st.hashCert = true; try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {} ouvrirCertificats(); return; }
  if (!$("panel-certificats").classList.contains("active")) return;
  renderCertificats();
}

function ouvrirCertificats() { try { localStorage.setItem("abba-cert-vus-" + st.user.uid, String(MODULES.filter((m) => m.ready && isComplete(m.id)).length + (st.certParcours ? 1 : 0))); } catch (e) {} const t = document.querySelector('[data-goto="certificats"]'); const p = $("panel-certificats"); document.querySelectorAll(".panel").forEach((x) => x.classList.remove("active")); p.classList.add("active"); document.querySelectorAll(".tab, .bnav-btn").forEach((b) => b.classList.remove("active")); window.scrollTo({ top: 0 }); renderCertificats(); renderDash();}

/* ---------- Page « Mes certificats » ---------- */
const CERT = { msg: "", nom: "" };
function certNomOk() { return String((st.profile || {}).nom || "").trim(); }
function certMsg(m) { CERT.msg = m; const el = $("certMsg"); if (el) { el.textContent = m; el.hidden = !m; } }
function renderCertificats() {
  const root = $("certRoot"); if (!root) return;
  if (!st.user) { root.innerHTML = ""; return; }
  const faits = MODULES.filter((m) => m.ready && isComplete(m.id));
  let h = `<p class="settings-hint">${TT("Chaque module terminé te donne un certificat. Appuie sur « Télécharger » : le PDF s'enregistre directement.", "Each completed module gives you a certificate. Tap “Download”: the PDF is saved straight away.")}</p>`;
  h += `<p class="fm-msg" id="certMsg" ${CERT.msg ? "" : "hidden"}>${esc(CERT.msg)}</p>`;
  if (st.certParcours) h += `<div class="cert-ligne cert-fin"><span class="cert-titre">🏆 ${TT("Certificat de fin de formation", "Certificate of course completion")}</span><button type="button" class="btn-primary" data-act="cert-fin">${TT("Télécharger", "Download")}</button></div>`;
  MODULES.forEach((m) => {
    const ok = m.ready && isComplete(m.id), n = m.id.replace(/^m/, "M");
    if (ok) h += `<div class="cert-ligne"><span class="cert-titre">🎓 ${esc(modTitle(m))}</span><span class="cert-btns"><button type="button" class="btn-primary" data-act="cert-dl" data-m="${esc(m.id)}">${TT("Télécharger", "Download")}</button><button type="button" class="btn-secondary" data-act="cert-wa" data-m="${esc(m.id)}" aria-label="${TT("Partager sur WhatsApp", "Share on WhatsApp")}">↗</button></span></div>`;
    else h += `<div class="cert-ligne cert-grise"><span class="cert-titre">🔒 ${esc(modTitle(m))}</span><span class="cert-avenir">${TT("à venir", "to come")}</span></div>`;
  });
  if (!faits.length) h += `<p class="settings-hint">${TT("Ton premier certificat apparaîtra ici dès que ton correcteur aura validé la fiche d'un module.", "Your first certificate will appear here as soon as your corrector validates a module sheet.")}</p>`;
  h += `<div class="fm-nav"><button type="button" class="btn-secondary" data-act="cert-retour">← ${TT("Retour à l'accueil", "Back to home")}</button></div>`;
  root.innerHTML = h;
}
async function certRecord(mid) {
  const m = MODULES.find((x) => x.id === mid), p = st.prog[mid] || {};
  if (!m) return null;
  if (!certNomOk()) { certMsg(TT("Complète ton prénom et ton nom dans « Mon profil » (Réglages) avant de télécharger.", "Fill in your first and last name in “My profile” (Settings) before downloading.")); return null; }
  return S().creerAttestation(st.user.uid, mid, { type: "module", mid, nom: certNomOk(), titre: modTitle(m), date: dateIso(toMs(p.validatedAt) || Date.now()) });
}
async function telechargerCert(mid) {
  try {
    certMsg(TT("Préparation du certificat…", "Preparing your certificate…"));
    const rec = await certRecord(mid); if (!rec) return;
    const A = await import("./attestation.js");
    const res = await A.telecharger(rec, window.I18N && window.I18N.lang === "en" ? "en" : "fr");
    certMsg(res === "externe" ? TT("Le certificat s'ouvre dans ton navigateur : appuie sur « Télécharger le PDF ».", "Your certificate opens in your browser: tap “Download the PDF”.") : TT("Certificat téléchargé (dossier Téléchargements).", "Certificate downloaded (Downloads folder)."));
  } catch (e) { certMsg(TT("Certificat non disponible pour le moment : ", "Certificate not available right now: ") + (e.code || e.message)); }
}
async function telechargerCertFin() {
  try {
    if (!st.certParcours) return;
    const A = await import("./attestation.js");
    const res = await A.telecharger(st.certParcours, window.I18N && window.I18N.lang === "en" ? "en" : "fr");
    certMsg(res === "externe" ? TT("Le certificat s'ouvre dans ton navigateur : appuie sur « Télécharger le PDF ».", "Your certificate opens in your browser: tap “Download the PDF”.") : TT("Certificat téléchargé (dossier Téléchargements).", "Certificate downloaded (Downloads folder)."));
  } catch (e) { certMsg(TT("Certificat non disponible pour le moment : ", "Certificate not available right now: ") + (e.code || e.message)); }
}
async function partagerCert(mid) {
  try {
    const rec = await certRecord(mid); if (!rec) return;
    const A = await import("./attestation.js"), m = MODULES.find((x) => x.id === mid);
    const txt = TT(`Je viens de terminer le module « ${modTitle(m)} » du Parcours Bâtisseur (ABBA). Mon certificat : `, `I have just completed the module “${modTitle(m)}” of the Builder Course (ABBA). My certificate: `) + A.URL_VERIF + encodeURIComponent(rec.numero);
    window.open("https://wa.me/?text=" + encodeURIComponent(txt), "_blank");
  } catch (e) { certMsg(TT("Partage impossible pour le moment : ", "Unable to share right now: ") + (e.code || e.message)); }
}

/* ---------- Correcteur : fiches à valider ---------- */
function renderCorrMessages() {
  const th = st.corr.threads || [];
  if (!th.length) return "";
  let h = `<p class="eyebrow" style="margin-top:12px;">💬 Messages à répondre (${th.length})</p>`;
  th.forEach((t) => {
    const m = MODULES.find((x) => x.id === t.mid), key = t.uid + ":" + t.mid;
    h += `<div class="fm-ex"><p class="eyebrow">${esc(t.nom)} — ${esc(modTitle(m))}</p>${echBulles(t.msgs, "correcteur")}
      <label class="field"><span>Ta réponse</span><textarea class="text-input" rows="2" maxlength="1000" data-echr="${esc(key)}">${esc(ECH.draft["r:" + key] || "")}</textarea></label>
      <div class="ech-btns"><button class="btn-primary" data-act="ech-reply" data-u="${esc(t.uid)}" data-m="${esc(t.mid)}">Répondre</button>
      <button class="btn-secondary" data-act="ech-vu" data-u="${esc(t.uid)}" data-m="${esc(t.mid)}">✓ Vu (pas de réponse)</button></div></div>`;
  });
  return h;
}
async function repondreEchange(uid, mid) {
  const key = uid + ":" + mid, t = (ECH.draft["r:" + key] || "").trim(); if (!t) return;
  try { await S().addEchange(uid, mid, "correcteur", t); ECH.draft["r:" + key] = ""; st.corr.rows = null; render(); }
  catch (e) { st.msg = "Réponse non envoyée : " + (e.code || e.message); render(); }
}
const INACTIF_JOURS = 10;   // au-delà, l'étudiant apparaît dans « À encourager »
function renderCorrTableau(pend) {
  const now = Date.now(), jours = (ms) => Math.floor((now - ms) / 86400000);
  const enAttente = pend.map((r) => toMs(r.doc.submittedAt)).filter(Boolean);
  const plusAncienne = enAttente.length ? jours(Math.min(...enAttente)) : null;
  const indispo = new Set((st.corr.ind || []).map((v) => v.uid));   // une indisponibilité signalée n'est pas une disparition
  const sans = (st.corr.eleves || []).filter((e) => !indispo.has(e.uid) && (!e.lastMs || jours(e.lastMs) >= INACTIF_JOURS))
    .sort((a, b) => (a.lastMs || 0) - (b.lastMs || 0));
  let h = '<div class="fm-tab" style="margin:10px 0;padding:10px 12px;border:1px solid var(--line);border-radius:10px;">';
  h += `<p class="small" style="margin:0 0 4px;"><strong>${(st.corr.eleves || []).length}</strong> étudiant(s) suivi(s)</p>`;
  if ((st.corr.threads || []).length) h += `<p class="small" style="margin:0 0 4px;">💬 <strong>${st.corr.threads.length}</strong> message(s) de tes étudiants attendent ta réponse</p>`;
  h += pend.length
    ? `<p class="small" style="margin:0 0 4px;">📋 <strong>${pend.length}</strong> fiche(s) à corriger${plusAncienne !== null && plusAncienne >= 1 ? ` — la plus ancienne attend depuis <strong>${plusAncienne} jour(s)</strong>` : ""}</p>`
    : '<p class="small" style="margin:0 0 4px;">✅ Aucune fiche en attente</p>';
  if (sans.length) {
    h += `<p class="small" style="margin:6px 0 2px;">🤝 <strong>À encourager</strong> (sans activité depuis ${INACTIF_JOURS} jours ou plus) :</p>`
      + sans.map((e) => `<p class="small" style="margin:0 0 2px;">• ${esc(e.nom)} — ${e.lastMs ? jours(e.lastMs) + " jour(s) sans activité" : "n'a encore rien commencé"} <button type="button" class="btn-small" data-fiche="${esc(e.uid)}" data-nom="${esc(e.nom)}">📍 Fiche</button></p>`).join("")
      + '<p class="small" style="margin:4px 0 0;color:var(--ink-soft);">Un petit message de ta part peut l\'aider à reprendre.</p>';
  } else if ((st.corr.eleves || []).length) {
    h += '<p class="small" style="margin:6px 0 0;">👍 Tous tes étudiants ont été actifs ces derniers jours.</p>';
  }
  return h + "</div>";
}
function corrAcc(id, titre, n, corps, ouvertParDefaut) {
  const open = id in st.corr.acc ? !!st.corr.acc[id] : !!ouvertParDefaut;
  return `<div class="card card-accord corr-acc"><button type="button" class="fm-acc" data-act="corr-acc" data-id="${id}"><span class="eyebrow">${titre}${n === null || n === undefined ? "" : ` <span class="corr-n">${n}</span>`}</span><span>${open ? "▾" : "▸"}</span></button>${open ? `<div class="corr-acc-corps">${corps}</div>` : ""}</div>`;
}
function renderCorrPanel() {
  if (st.corr.rows == null) return `<p class="settings-hint">${TT("Chargement…", "Loading…")}</p>`;
  const rows = st.corr.rows;
  const pend = rows.filter((r) => r.doc.ficheStatus === "submitted" && r.mine);
  const autres = rows.filter((r) => r.doc.ficheStatus === "submitted" && !r.mine);
  const hist = rows.filter((r) => r.doc.ficheStatus !== "submitted");
  const th = st.corr.threads || [], inds = st.corr.ind || [], nEl = (st.corr.eleves || []).length;
  let h = "";
  // 1. Fiches en attente (ouvert par défaut : c'est le travail)
  let c1 = pend.length ? pend.map((r, i) => renderCorrRow(r, i)).join("") : '<p class="settings-hint">✅ Aucune fiche en attente.</p>';
  h += corrAcc("attente", "📋 Fiches en attente", pend.length, c1, true);
  // 2. Messages des étudiants
  h += corrAcc("messages", "💬 Messages des étudiants", th.length, th.length ? renderCorrMessages() : '<p class="settings-hint">Aucun message n’attend ta réponse.</p>', th.length > 0);
  // 3. Étudiants suivis (+ à encourager)
  h += corrAcc("suivis", "👥 Étudiants suivis", nEl, renderCorrTableau(pend), false);
  // 4. Indisponibilités
  if (inds.length) h += corrAcc("indispos", "🗓 Indisponibilités signalées", inds.length, inds.map((v) => `<div class="ind-item"><p><strong>${esc(v.nom)}</strong> — ${esc(indQuand(v))}</p><p class="small">${esc(v.motif || "")}</p>${v.vu ? '<p class="small">✓ Pris en compte</p>' : `<button class="btn-secondary" data-act="ind-vu" data-uid="${v.uid}" data-id="${v.id}">Pris en compte</button>`}</div>`).join(""), false);
  // 5. Fiches chez d'autres correcteurs (vue de suivi du coordinateur)
  if (autres.length) h += corrAcc("autres", "⏳ Fiches chez d’autres correcteurs", autres.length, '<p class="settings-hint">Suivi seulement : la correction appartient au correcteur désigné.</p>' + autres.map((r) => { const j = toMs(r.doc.submittedAt) ? Math.floor((Date.now() - toMs(r.doc.submittedAt)) / 86400000) : null; return `<p class="small">⏳ ${esc(r.nom)} — ${esc(modTitle(MODULES.find((m) => m.id === r.mid)))} · chez <strong>${esc(r.correcteurNom || "—")}</strong>${j !== null ? " · en attente depuis " + j + " jour(s)" : ""}</p>`; }).join(""), false);
  // 6. Déjà traitées : déjà en mémoire (aucun rechargement), dessinées seulement à l'ouverture, 20 à la fois
  const tri = hist.slice().sort((a, b) => (toMs(b.doc.reviewedAt || b.doc.validatedAt || b.doc.updatedAt) || 0) - (toMs(a.doc.reviewedAt || a.doc.validatedAt || a.doc.updatedAt) || 0));
  const nb = st.corr.nbTraitees || 20;
  let c6 = tri.length ? tri.slice(0, nb).map((r) => `<p class="small">${esc(r.nom)} — ${esc(modTitle(MODULES.find((m) => m.id === r.mid)))} : ${statusLabel(r.doc.ficheStatus)}</p>`).join("") : '<p class="settings-hint">Rien de traité pour l’instant.</p>';
  if (tri.length > nb) c6 += `<button type="button" class="btn-secondary" data-act="corr-plus">Voir plus (${tri.length - nb})</button>`;
  h += corrAcc("traitees", "✅ Déjà traitées", hist.length, c6, false);
  return h;
}
function renderCorrEtGestion() {
  const estCorr = !!(st.user && (st.isCorrecteur || can("corrections")));
  document.querySelectorAll(".corr-only").forEach((el) => { el.style.display = estCorr ? "" : "none"; });
  const cr = $("corrRoot");
  if (cr) cr.innerHTML = estCorr ? renderCorrPanel() : "";
  const bd = $("corrBadge");
  if (bd) { const n = estCorr && st.corr.rows ? st.corr.rows.filter((r) => r.doc.ficheStatus === "submitted" && r.mine).length : 0; bd.textContent = n; bd.hidden = !n; }
  const gr = $("coordGestionRoot");
  if (gr) gr.innerHTML = st.user ? ((can("corrections") ? renderAdminCard() : "") + (can("suivi") ? renderLibreCard() : "")) : "";
}
async function loadCorrections() {
  st.corr.loading = true;
  try {
    const liens = can("corrections") ? await S().loadAllLiens() : await S().loadMyStudents(st.user.email);
    const monEmail = String(st.user.email || "").toLowerCase();
    const rows = [];
    st.corr.ind = [];
    st.corr.eleves = [];
    st.corr.threads = [];
    for (const l of liens) {
      let mods = {};
      let sv = {};
      try { mods = await S().loadStudentModules(l.uid || l.id); } catch (e) {}
      try { sv = await S().loadStudentSuivis(l.uid || l.id); } catch (e) {}
      let metaEleve = {};
      try { metaEleve = (await metaOnce(l.uid || l.id)) || {}; if (termineDe(mods, metaEleve)) continue; } catch (e) {}
      try {   // dernière activité : modules, suivis quotidiens, lecture (même calcul que la vue du coordinateur)
        let lec = null; try { lec = await S().loadStudentLecture(l.uid || l.id); } catch (e) {}
        let last = toMs(lec && lec.updatedAt);
        Object.values(mods).forEach((p) => { last = Math.max(last, toMs(p.updatedAt), toMs(p.submittedAt), toMs(p.qcm && p.qcm.at)); });
        Object.values(sv).forEach((x) => { last = Math.max(last, toMs(x.updatedAt)); });
        st.corr.eleves.push({ uid: l.uid || l.id, nom: l.nom || l.email || "", lastMs: last });
      } catch (e) {}
      const mine = String(l.correcteurEmail || "").toLowerCase() === monEmail;   // seul le correcteur désigné corrige et répond
      try {   // conversations : on garde celles dont le dernier message vient de l'étudiant
        if (!mine) throw 0;
        const msgs = await S().loadEchanges(l.uid || l.id), parMod = {};
        msgs.forEach((m) => { (parMod[m.mid] = parMod[m.mid] || []).push(m); });
        Object.entries(parMod).forEach(([mid, arr]) => { if (echAttente(arr) === "correcteur") st.corr.threads.push({ uid: l.uid || l.id, nom: l.nom || l.email || "", mid, msgs: arr.filter((x) => !x.vu) }); });
      } catch (e) {}
      try {
        const iv = await S().loadStudentIndispos(l.uid || l.id), t0 = todayStr();
        indList(iv).filter((v) => { const x = indLast(v); return x === null || x >= t0; }).forEach((v) => st.corr.ind.push({ ...v, uid: l.uid || l.id, nom: l.nom || l.email || "" }));
      } catch (e) {}
      Object.keys(mods).forEach((mid) => {
        const d = mods[mid];
        if (["submitted", "validated", "returned"].includes(d.ficheStatus)) rows.push({ uid: l.uid || l.id, nom: l.nom || l.email || "", tel: l.telephone || "", mid, doc: d, suivis: sv, mine, libre: !!metaEleve.rythmeLibre, coord: !!S().droitsDe(l.email, st.adminsMap || {}).admin, correcteurNom: l.correcteurNom || l.correcteurEmail || "" });
      });
    }
    rows.sort((a, b) => (toMs(a.doc.submittedAt) || Infinity) - (toMs(b.doc.submittedAt) || Infinity));   // les fiches qui attendent depuis le plus longtemps d'abord
    st.corr.rows = rows;
  } catch (e) { st.corr.rows = []; st.msg = "Impossible de charger les fiches : " + e.message; }
  st.corr.loading = false;
  render();
  for (const r of st.corr.rows.filter((x) => x.doc.ficheStatus === "submitted")) await loadContent(r.mid).then(() => {});
  render();
}
function renderCorrRow(r, i) {
  const c = st.content[r.mid];
  const m = MODULES.find((x) => x.id === r.mid);
  let h = `<div class="fm-ex"><p class="eyebrow">${esc(r.nom)} — ${esc(modTitle(m))} <button type="button" class="btn-small" data-fiche="${esc(r.uid)}" data-nom="${esc(r.nom)}">📍 Fiche</button></p>`;
  if (c && !c.error && r.doc.ficheStatus === "submitted") {   // signal : fiche envoyée alors que des conditions ne sont pas réunies
    const alertes = fichePrerequis(c, r.doc, stepStatus(c, r.doc), r.mid, r.suivis, r.libre, true, !!r.coord);
    const qa0 = (r.doc.qcm || {}).answers;
    if (r.doc.qcm && Array.isArray(qa0) && (c.qcm || []).length) {
      const pctR = Math.round((qa0.filter((a, k) => a === (c.qcm[k] || {}).b).length / c.qcm.length) * 100);
      if (pctR !== r.doc.qcm.pct) alertes.push(`Questions : le score enregistré (${r.doc.qcm.pct} %) ne correspond pas aux réponses données (${pctR} %).`);
    }
    if (alertes.length) h += `<div class="fm-return"><strong>⚠ À regarder avant de corriger :</strong><ul>${alertes.map((x) => `<li>${esc(x)}</li>`).join("")}</ul><p class="small">Cette fiche a été envoyée alors que ces points ne sont pas en règle. Tu peux la renvoyer avec un mot pour que l'étudiant les complète.</p></div>`;
  }
  if (r.doc.qcm) h += `<p class="small">Questions : <strong>${r.doc.qcm.pct} %</strong> (${r.doc.qcm.score}/${r.doc.qcm.total})</p>`;
  if (!c || c.error) h += '<p class="small">Chargement du contenu…</p>';
  else {
    const qa = (r.doc.qcm || {}).answers;
    if (qa && (c.qcm || []).length) {
      h += `<details class="fm-lecon"><summary>Voir les réponses aux questions</summary><div class="fm-texte">` + c.qcm.map((q, k) => {
        const a = qa[k], ok = a === q.b;
        return `<p class="small"><em>${k + 1}. ${esc(q.q)}</em><br>${a == null ? "—" : esc(q.c[a])} ${a == null ? "" : ok ? "✅" : "❌"}</p><details class="fm-att small"><summary>Voir la réponse attendue</summary><p class="small"><strong>${esc(q.c[q.b])}</strong>${q.e ? "<br>" + esc(q.e) : ""}</p></details>`;
      }).join("") + `</div></details>`;
    }
    h += `<details class="fm-lecon"><summary>Voir la fiche et les exercices</summary><div class="fm-texte">`;
    (c.exercices || []).forEach((ex) => {
      const v = (r.doc.exercices || {})[ex.id] || {};
      h += `<p><strong>${esc(ex.titre)}</strong></p>` + (ex.champs || []).filter((f) => !f.si || v[f.si.champ] === f.si.val).map((f) => readValue(f, v[f.id])).join("");
    });
    const prat = rythmeExercices(c, r.mid, r.suivis);
    if (prat.length && r.libre) h += `<p class="small">🔓 <strong>Parcours libre :</strong> aucun minimum demandé sur les exercices de plusieurs jours (décision de la coordination).</p>`;
    else if (prat.length) h += `<p class="small"><strong>Pratique (minimum demandé : la moitié) :</strong><br>${prat.map((x) => esc(rythmeLigne(x, false, true))).join("<br>")}</p>`;
    Object.values(r.suivis || {}).filter((s) => s.mid === r.mid).forEach((s) => {
      const tot = s.jours * (s.labels || [1]).length, nd = Object.values(s.done || {}).reduce((a, x) => a + x.length, 0);
      h += `<p class="small"><strong>Suivi « ${esc(s.titre)} » :</strong> ${nd}/${tot} faits (commencé le ${fmtDate(s.start, 1)})</p>`;
    });
    h += `<p><strong>${esc(c.fiche.titre)}</strong></p>` + c.fiche.champs.map((f) => readValue(f, (r.doc.ficheData || {})[f.id])).join("");
    h += "</div></details>";
  }
  h += `<label class="field"><span>Remarque pour l'étudiant (obligatoire si tu renvoies)</span><textarea class="text-input" rows="2" id="corrc-${i}"></textarea></label>
    <button class="btn-primary" data-act="corr-review" data-i="${i}" data-s="validated">Valider</button>
    <button class="btn-secondary" data-act="corr-review" data-i="${i}" data-s="returned">Renvoyer pour correction</button></div>`;
  return h;
}
function readValue(f, v) {
  if (f.type === "suivi") return "";
  if (f.type === "grille") return `<p class="small"><strong>Cartographie :</strong> ${Object.values(v || {}).filter(Boolean).length}/${f.rows.length * f.cols.length} réponses — ${f.rows.map((r, i) => esc(r) + " : " + f.cols.map((_, j) => esc(((v || {})[i + "_" + j] || "—"))).join("/")).join(" · ")}</p>`;
  if (f.type === "oui_non") {
    const oui = Object.values(v || {}).filter((x) => x === "oui").length;
    return `<p class="small">${esc(f.id.toUpperCase())} : ${oui} « Oui » sur ${f.items.length}</p>`;
  }
  if (f.type === "scores" && f.dimensions) {
    return Object.keys(v || {}).length >= f.items.length ? `<p class="small"><strong>Test MBTI :</strong> type ${esc(mbtiResult(f, v).type)}</p>` : `<p class="small"><strong>Test MBTI :</strong> incomplet</p>`;
  }
  if (f.type === "scores" && f.resultat === "bilan") {
    const mx = Math.max(...(f.echelle || [1, 2, 3])), a = v || {};
    return `<p class="small"><strong>${esc(f.titreCourt || "Bilan")} :</strong> ` + (f.groupes || []).map((g) => esc(g.nom) + " " + g.items.reduce((s, n) => s + Number(a[String(n)] || 0), 0) + "/" + g.items.length * mx).join(" · ") + "</p>";
  }
  if (f.type === "scores") {
    const rows = scoreTotals(f, v || {});
    return `<p class="small"><strong>Test :</strong> ${rows.map((r) => `${esc(r.g.nom)} ${r.total}/${r.g.items.length * 3}`).join(" · ")}</p>`;
  }
  if (f.type === "select" && f.bonne) {
    const ok = v === f.bonne;
    return `<p class="small"><em>${esc(f.label)}</em><br>${esc(v == null || v === "" ? "—" : v)} ${v ? (ok ? "✅" : "❌") : ""}</p><details class="fm-att small"><summary>Voir la réponse attendue</summary><p class="small"><strong>${esc(f.bonne)}</strong>${f.explication ? "<br>" + esc(f.explication) : ""}</p></details>`;
  }
  if (f.type === "check") return `<p class="small">${v === true ? "☑" : "☐"} ${esc(f.label)}</p>`;
  if (f.type === "cases") { const on = (f.items || []).filter((_, i) => (v || {})[i]); return `<p class="small"><em>${esc(f.label || "")}</em><br>${on.length ? on.map(esc).join(" · ") : "—"}</p>`; }
  if (f.type === "tableau") {
    const cols = f.cols || [""], ans = v || {};
    return `<p class="small"><em>${esc(f.label || "")}</em><br>` + f.rows.map((r, i) => esc(r) + " : " + cols.map((_, j) => esc(ans[i + "_" + j] || "—")).join(" / ")).join("<br>") + (f.num && f.total ? `<br><strong>${esc(f.total)} : ${cols.map((_, j) => tbF(tbCalc(f, ans).tot[j])).join(" / ")}</strong>` : "") + (f.prixCalc ? `<br><strong>Marge par unité : ${tbF(tbCalc(f, ans).pb)} F · Seuil : ${tbCalc(f, ans).pd == null ? "—" : tbCalc(f, ans).pd + " unités/mois"}</strong>` : "") + "</p>";
  }
  return `<p class="small"><em>${esc(f.label)}</em><br>${esc(v == null || v === "" ? "—" : v)}</p>`;
}
async function reviewFromUi(b) {
  const pend = st.corr.rows.filter((r) => r.doc.ficheStatus === "submitted" && r.mine);
  const r = pend[Number(b.dataset.i)];
  if (!r) return;
  const status = b.dataset.s;
  const comment = ($("corrc-" + b.dataset.i) || {}).value || "";
  if (status === "returned" && !comment.trim()) { st.msg = "Écris une remarque pour expliquer ce qui est à reprendre."; render(); return; }
  await S().reviewFiche(r.uid, r.mid, status, comment, st.user.email);
  st.msg = status === "validated" ? "Fiche validée." : "Fiche renvoyée.";
  st.corr.rows = null;
  render();
  proposerWhatsApp(r, status);
}

/* ---------- Prévenir l'étudiant sur WhatsApp après la correction ---------- */
function messageCorrection(r, status) {
  const i = MODULES.findIndex((m) => m.id === r.mid), m = MODULES[i], suiv = MODULES[i + 1];
  const prenom = prenomDe(r.nom), coord = prenomDe((st.user && st.user.displayName) || "") || "ton correcteur";
  const entete = `Bonjour ${prenom}, la paix du Seigneur.\nC'est ${coord} du Parcours Bâtisseur.`;
  const mod = m ? `module ${modNum(m)} (${m.titre})` : "module";
  if (status === "returned") return `${entete} J'ai relu ta fiche du ${mod} : il y a quelques points à reprendre.\nOuvre l'application pour lire ma remarque, puis renvoie ta fiche quand c'est fait.`;
  let fin = "";
  if (suiv && suiv.ready) fin = `\nTu peux maintenant passer au module ${modNum(suiv)} : ${suiv.titre}.`;
  else if (suiv) fin = "\nLe module suivant n'est pas encore disponible : nous te prévenons dès qu'il l'est.";
  else fin = "\nTu as terminé tous les modules du Parcours. Félicitations !";
  return `${entete} Ta fiche du ${mod} a été corrigée et validée.${fin}`;
}
async function proposerWhatsApp(r, status) {
  let wa = ""; try { const ct = await S().getContact(r.uid); wa = String((ct && ct.whatsapp) || "").trim(); } catch (e) { /* le correcteur peut ne pas avoir accès : on garde le numéro principal */ }
  const num = numWhatsApp(wa || r.tel);
  if (!num) { st.msg = (status === "validated" ? "Fiche validée." : "Fiche renvoyée.") + " Pas de numéro WhatsApp enregistré pour cet étudiant : prévenez-le autrement."; render(); return; }
  const ancien = document.getElementById("waProposition"); if (ancien) ancien.remove();
  const prenom = prenomDe(r.nom), lien = lienWhatsApp(num, messageCorrection(r, status));
  const ov = document.createElement("div");
  ov.id = "waProposition";
  ov.style.cssText = "position:fixed;inset:0;z-index:2147482000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:20px;";
  ov.innerHTML = `<div class="card" style="max-width:420px;width:100%;margin:0;"><p class="eyebrow" style="margin-top:0;">${status === "validated" ? "Fiche validée ✓" : "Fiche renvoyée"}</p>
    <p style="margin:6px 0 14px;"><strong>Prévenir ${esc(prenom)} sur WhatsApp ?</strong><br><span class="small">Le message est déjà écrit : il ne reste qu'à l'envoyer.</span></p>
    <a class="btn-primary full" id="waOui" href="${esc(lien)}" target="_blank" rel="noopener" style="display:block;text-align:center;text-decoration:none;">💬 Oui, ouvrir WhatsApp</a>
    <button class="btn-secondary full" id="waNon" type="button" style="margin-top:8px;">Non</button></div>`;
  document.body.appendChild(ov);
  const fermer = () => { if (ov.parentNode) ov.remove(); };
  ov.querySelector("#waNon").addEventListener("click", fermer);
  ov.querySelector("#waOui").addEventListener("click", () => setTimeout(fermer, 400));
}

/* ---------- Côté étudiant : « ta fiche a été corrigée » ----------
   Au chargement et à chaque changement : si une fiche vient d'être validée ou renvoyée, un bandeau l'annonce
   (et une notification sur le téléphone si l'application est ouverte en arrière-plan). */
const vuesCle = () => "abba_fiches_vues_" + (st.user ? st.user.uid : "");
function signatureFiche(p) { return p && (p.ficheStatus === "validated" || p.ficheStatus === "returned") ? p.ficheStatus + "|" + toMs(p.validatedAt) : ""; }
function verifierCorrections() {
  try {
    if (!st.user || !st.loaded.prog) return;
    let vues = null; try { vues = JSON.parse(localStorage.getItem(vuesCle()) || "null"); } catch (e) {}
    const maintenant = {};
    MODULES.forEach((m) => { const s = signatureFiche(st.prog[m.id]); if (s) maintenant[m.id] = s; });
    if (vues === null) { localStorage.setItem(vuesCle(), JSON.stringify(maintenant)); st.notices = []; return; }   // première ouverture : état actuel pris comme référence
    const avant = (st.notices || []).join(",");
    st.notices = Object.keys(maintenant).filter((mid) => vues[mid] !== maintenant[mid]);
    if (st.notices.join(",") !== avant && st.notices.length && document.visibilityState === "hidden") {
      const mid = st.notices[st.notices.length - 1], m = MODULES.find((x) => x.id === mid);
      notifierMaintenant(4351, TT("Ta fiche a été corrigée", "Your worksheet has been reviewed"), m ? modTitle(m) : "");
    }
  } catch (e) { /* sans importance */ }
}
function renderNotices() {
  if (!(st.notices || []).length) return "";
  return st.notices.map((mid) => {
    const i = MODULES.findIndex((m) => m.id === mid), m = MODULES[i]; if (!m) return "";
    const p = st.prog[mid] || {}, suiv = MODULES[i + 1];
    let h;
    if (p.ficheStatus === "returned") h = `↩️ ${TT("Ta fiche du module", "Your worksheet for module")} ${esc(modNum(m))} (${esc(m.titre)}) ${TT("a été relue : quelques points sont à reprendre. Lis la remarque de ton correcteur, puis renvoie-la.", "has been reviewed: a few points need to be redone. Read your corrector's remark, then send it again.")}`;
    else {
      h = `✅ ${TT("Ta fiche du module", "Your worksheet for module")} ${esc(modNum(m))} (${esc(m.titre)}) ${TT("a été corrigée et validée.", "has been reviewed and approved.")}`;
      const sIdx = i + 1;
      if (!suiv) h += " " + TT("Tu as terminé tous les modules du Parcours. Félicitations !", "You have completed every module of the Parcours. Congratulations!");
      else if (!suiv.ready) h += " " + TT("Le module suivant n'est pas encore disponible.", "The next module is not available yet.");
      else if (isUnlocked(sIdx) && payOk(suiv.id)) h += " " + TT(`Le module ${modNum(suiv)} est ouvert : tu peux commencer.`, `Module ${modNum(suiv)} is now open: you can start.`);
      else if (!payOk(suiv.id)) h += " " + TT(`Le module ${modNum(suiv)} s'ouvrira après ton versement.`, `Module ${modNum(suiv)} will open after your payment.`);
    }
    return `<div class="card" style="border-left:4px solid var(--gold,#e8b93c);"><p style="margin:0 0 8px;">${h}</p><button class="btn-secondary" data-act="notice-ok" data-m="${esc(mid)}">OK</button></div>`;
  }).join("");
}
function noticeOk(mid) {
  try {
    let vues = {}; try { vues = JSON.parse(localStorage.getItem(vuesCle()) || "{}") || {}; } catch (e) {}
    vues[mid] = signatureFiche(st.prog[mid]);
    localStorage.setItem(vuesCle(), JSON.stringify(vues));
  } catch (e) {}
  st.notices = (st.notices || []).filter((x) => x !== mid);
  render();
}

/* ---------- Coordinateur : correcteurs, liens, modules acquis ---------- */
async function loadAdmin() {
  try {
    const [liens, sums] = await Promise.all([S().loadAllLiens(), S().loadAllSummariesValidees()]);
    st.adm.liens = liens;
    st.adm.students = sums.filter((s) => s.email).sort((a, b) => (a.nom || "").localeCompare(b.nom || ""));
    try {   // les liens déjà existants reçoivent le numéro de l'étudiant (lisible ensuite par son correcteur)
      const tels = {}; st.adm.students.forEach((s) => { if (s.telephone) tels[s.uid] = s.telephone; });
      await Promise.all(liens.filter((l) => !l.telephone && tels[l.uid || l.id]).map((l) => S().completerTelLien(l.uid || l.id, tels[l.uid || l.id]).then(() => { l.telephone = tels[l.uid || l.id]; }).catch(() => {})));
    } catch (e) { /* sans importance */ }
    const metas = {};
    await Promise.all(st.adm.students.map(async (s) => {
      metas[s.uid] = await new Promise((res) => { const u = S().watchFormationMeta(s.uid, (m) => { u(); res(m); }); });
    }));
    st.adm.metas = metas;
  } catch (e) { st.msg = "Chargement impossible : " + e.message; }
  if (!st.adm.unsub) st.adm.unsub = S().watchCorrecteurs((l) => { st.adm.correcteurs = l; render(); });
  st.adm.loaded = true;
  render();
}
// Recherche d'un étudiant : sans accents ni majuscules, tous les mots tapés doivent se retrouver dans le nom ou l'e-mail
const admNorm = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
function admVisible(s, mots, filtre) {
  const hay = admNorm(`${s.nom || ""} ${s.email || ""}`);
  if (!mots.every((m) => hay.includes(m))) return false;
  if (filtre === "sans") return !st.adm.liens.some((l) => (l.uid || l.id) === s.uid);
  return true;
}
function admFiltrer() {
  const mots = admNorm(st.adm.q || "").split(" ").filter(Boolean);
  let n = 0;
  document.querySelectorAll(".fm-adm-etu").forEach((el) => {
    const s = st.adm.students.find((x) => x.uid === el.dataset.uid), ok = !!s && admVisible(s, mots, st.adm.f);
    el.style.display = ok ? "" : "none"; if (ok) n++;
  });
  const c = $("admCount"); if (c) c.textContent = `${n} sur ${st.adm.students.length} étudiant${st.adm.students.length > 1 ? "s" : ""}`;
}
function renderAdminCard() {
  let h = `<div class="card"><button class="fm-acc" data-act="adm-toggle"><span class="eyebrow">Gestion des correcteurs et des étudiants</span><span>${st.adm.open ? "▾" : "▸"}</span></button>`;
  if (!st.adm.open) return h + "</div>";
  if (!st.adm.loaded) return h + '<p class="settings-hint">Chargement…</p></div>';
  h += '<p class="eyebrow">Correcteurs</p>';
  if (!st.adm.correcteurs.length) h += '<p class="settings-hint">Aucun correcteur pour l\'instant.</p>';
  st.adm.correcteurs.forEach((c) => { h += `<p class="small">${esc(c.nom || "")} — ${esc(c.email)} <button class="btn-small btn-refuse" data-act="adm-delcorr" data-e="${esc(c.email)}">Retirer</button></p>`; });
  h += `<div class="fm-add"><input class="text-input" id="admCorrNom" placeholder="Nom du correcteur"><input class="text-input" id="admCorrEmail" type="email" placeholder="E-mail du compte du correcteur"><button class="btn-secondary" data-act="adm-addcorr">Ajouter ce correcteur</button></div>`;
  h += '<p class="eyebrow" style="margin-top:16px;">Étudiants</p><p class="settings-hint">Lie chaque étudiant à un correcteur. « Modules acquis » : les modules déjà faits en séance, comptés comme validés.</p>';
  const mots = admNorm(st.adm.q || "").split(" ").filter(Boolean);
  const nbVisibles = st.adm.students.filter((s) => admVisible(s, mots, st.adm.f)).length;
  h += `<div class="pay-barre"><input id="admQ" type="search" class="text-input" placeholder="Chercher un étudiant (nom, prénom, e-mail)" value="${esc(st.adm.q || "")}" autocomplete="off"><select id="admF" class="text-input"><option value="tous"${st.adm.f !== "sans" ? " selected" : ""}>Tous</option><option value="sans"${st.adm.f === "sans" ? " selected" : ""}>Sans correcteur</option></select></div><p class="small" id="admCount">${nbVisibles} sur ${st.adm.students.length} étudiant${st.adm.students.length > 1 ? "s" : ""}</p>`;
  st.adm.students.forEach((s) => {
    const lien = st.adm.liens.find((l) => (l.uid || l.id) === s.uid);
    const acq = ((st.adm.metas || {})[s.uid] || {}).acquis || [];
    h += `<div class="fm-ex fm-adm-etu" data-uid="${esc(s.uid)}"${admVisible(s, mots, st.adm.f) ? "" : ' style="display:none"'}><p class="eyebrow">${esc(s.nom || s.email)}</p><p class="small">${esc(s.email)}</p>
      <label class="field"><span>Correcteur</span><select class="text-input" id="admLien-${esc(s.uid)}"><option value="">— aucun —</option>${st.adm.correcteurs.map((c) => `<option value="${esc(c.email)}" ${lien && lien.correcteurEmail === c.email ? "selected" : ""}>${esc(c.nom || c.email)}</option>`).join("")}</select></label>
      <button class="btn-secondary" data-act="adm-setlien" data-u="${esc(s.uid)}">Enregistrer le lien</button>
${can("suivi") ? `      <label class="fm-check"><input type="checkbox" id="admAuto-${esc(s.uid)}" ${((st.adm.metas || {})[s.uid] || {}).autoevalFaite ? "checked" : ""}><span>Auto-évaluation déjà faite (dispensée)</span></label>
      <label class="fm-check"><input type="checkbox" id="admLibre-${esc(s.uid)}" ${((st.adm.metas || {})[s.uid] || {}).rythmeLibre ? "checked" : ""}><span>Rythme libre : aucun délai minimum pour envoyer les fiches</span></label>
      <div class="fm-acq">${MODULES.map((m) => `<label><input type="checkbox" id="admAcq-${esc(s.uid)}-${esc(m.id)}" ${acq.includes(m.id) ? "checked" : ""}> M${modNum(m)}</label>`).join("")}</div>
      <button class="btn-secondary" data-act="adm-setacquis" data-u="${esc(s.uid)}">Enregistrer les modules acquis</button>` : ""}</div>`;
  });
  return h + "</div>";
}
/* ---------- Coordinateur : Parcours libre (leaders déjà formés) ---------- */
const estLibre = (uid) => !!((st.adm.metas || {})[uid] || {}).rythmeLibre;
function libreVisible(s) {
  const mots = admNorm(st.libre.q || "").split(" ").filter(Boolean);
  const hay = admNorm(`${s.nom || ""} ${s.email || ""}`);
  if (!mots.every((m) => hay.includes(m))) return false;
  if (st.libre.f === "libres") return estLibre(s.uid);
  if (st.libre.f === "non") return !estLibre(s.uid);
  return true;
}
function libreCompteur() {
  const n = st.libre.sel.size, c = $("libreSel"); if (c) c.textContent = n ? `${n} élève${n > 1 ? "s" : ""} coché${n > 1 ? "s" : ""}` : "Aucun élève coché";
  document.querySelectorAll("[data-act=libre-on],[data-act=libre-off]").forEach((x) => { x.disabled = !n; });
}
function libreFiltrer() {
  let n = 0;
  document.querySelectorAll(".fm-libre-etu").forEach((el) => {
    const s = st.adm.students.find((x) => x.uid === el.dataset.uid), ok = !!s && libreVisible(s);
    el.style.display = ok ? "" : "none"; if (ok) n++;
  });
  const c = $("libreCount"); if (c) c.textContent = `${n} élève${n > 1 ? "s" : ""} affiché${n > 1 ? "s" : ""}`;
}
function renderLibreCard() {
  const nLibres = st.adm.loaded ? st.adm.students.filter((s) => estLibre(s.uid)).length : 0;
  let h = `<div class="card"><button class="fm-acc" data-act="libre-toggle"><span class="eyebrow">🔓 Parcours libre (leaders déjà formés)${st.adm.loaded ? ` · ${nLibres}` : ""}</span><span>${st.libre.open ? "▾" : "▸"}</span></button>`;
  if (!st.libre.open) return h + "</div>";
  if (!st.adm.loaded) return h + '<p class="settings-hint">Chargement…</p></div>';
  h += `<p class="settings-hint">Pour un leader qui a déjà suivi la formation autrement et qui la repasse dans l'application. Un élève en <strong>parcours libre</strong> n'est plus retenu par les exercices sur plusieurs jours : il lit, répond aux questions, fait les exercices du jour et envoie sa fiche tout de suite. Les exercices sur plusieurs jours ne sont plus demandés, même pas à lancer. Tu peux retirer le parcours libre à tout moment.</p>
    <div class="pay-barre"><input id="libreQ" type="search" class="text-input" placeholder="Chercher un élève (nom, prénom, e-mail)" value="${esc(st.libre.q || "")}" autocomplete="off"><select id="libreF" class="text-input"><option value="tous"${st.libre.f === "tous" ? " selected" : ""}>Tous</option><option value="libres"${st.libre.f === "libres" ? " selected" : ""}>En parcours libre</option><option value="non"${st.libre.f === "non" ? " selected" : ""}>Pas encore libres</option></select></div>
    <p class="small" id="libreCount"></p>`;
  h += st.adm.students.map((s) => `<label class="fm-check fm-libre-etu" data-uid="${esc(s.uid)}"${libreVisible(s) ? "" : ' style="display:none"'}><input type="checkbox" data-act="libre-pick" data-u="${esc(s.uid)}" ${st.libre.sel.has(s.uid) ? "checked" : ""}><span><strong>${esc(s.nom || s.email)}</strong> <span class="small">${esc(s.email)}</span>${estLibre(s.uid) ? ' <span class="small">🔓 libre</span>' : ""}</span></label>`).join("");
  h += `<p class="small" id="libreSel" style="margin-top:10px;"></p>
    <button class="btn-primary" data-act="libre-on" disabled>🔓 Rendre libre les élèves cochés</button> <button class="btn-secondary" data-act="libre-off" disabled>🔒 Retirer le parcours libre</button></div>`;
  setTimeout(() => { libreCompteur(); libreFiltrer(); }, 0);
  return h;
}
async function libreAppliquer(actif) {
  const uids = [...st.libre.sel];
  if (!uids.length) { st.msg = "Coche d'abord au moins un élève."; render(); return; }
  try {
    await Promise.all(uids.map((u) => S().setRythmeLibre(u, actif)));
    uids.forEach((u) => { st.adm.metas[u] = { ...(st.adm.metas[u] || {}), rythmeLibre: actif }; });
    st.libre.sel = new Set();
    st.msg = actif ? `Parcours libre accordé à ${uids.length} élève${uids.length > 1 ? "s" : ""}.` : `Parcours libre retiré à ${uids.length} élève${uids.length > 1 ? "s" : ""}.`;
  } catch (e) { st.msg = "Enregistrement impossible : " + (e && e.message ? e.message : e); }
  render();
}
async function admAddCorrecteur() {
  const nom = ($("admCorrNom") || {}).value || "", email = ($("admCorrEmail") || {}).value || "";
  if (!email.includes("@")) { st.msg = "Saisis un e-mail valide."; render(); return; }
  await S().addCorrecteur(email, nom.trim(), st.user.email);
  st.msg = "Correcteur ajouté.";
}
async function admSetLien(uid) {
  const email = ($("admLien-" + uid) || {}).value || "";
  const s = st.adm.students.find((x) => x.uid === uid);
  if (!email) { await S().deleteLien(uid); st.adm.liens = st.adm.liens.filter((l) => (l.uid || l.id) !== uid); st.msg = "Lien supprimé."; render(); return; }
  const c = st.adm.correcteurs.find((x) => x.email === email);
  const data = { nom: s.nom || s.email, email: s.email, telephone: (s.telephone || "").trim(), correcteurEmail: email, correcteurNom: c ? c.nom || c.email : email };
  await S().setLien(uid, data);
  st.adm.liens = st.adm.liens.filter((l) => (l.uid || l.id) !== uid).concat([{ uid, ...data }]);
  st.msg = "Lien enregistré.";
  render();
}
async function admSetAcquis(uid) {
  const list = MODULES.filter((m) => { const el = $(`admAcq-${uid}-${m.id}`); return el && el.checked; }).map((m) => m.id);
  const autoevalFaite = !!($(`admAuto-${uid}`) || {}).checked;
  const rythmeLibreOn = !!($(`admLibre-${uid}`) || {}).checked;
  await S().setAcquis(uid, list, { autoevalFaite, rythmeLibre: rythmeLibreOn });
  st.adm.metas[uid] = { ...(st.adm.metas[uid] || {}), acquis: list, autoevalFaite, rythmeLibre: rythmeLibreOn };
  st.msg = "Modules acquis enregistrés.";
  render();
}

/* ---------- Branchement ---------- */
function boot() {
  const root = $("formationRoot");
  if (!root) return;
  root.addEventListener("click", onClick);
  root.addEventListener("click", async (e) => {
    const b = e.target.closest && e.target.closest("[data-mbti-confirm]"); if (!b || !st.user) return;
    const t = b.dataset.mbtiConfirm; b.disabled = true;
    try { await S().saveMyProfilFormation(st.user.uid, { mbti: t, mbtiCalcule: t }); S().saveModulesSummary(st.user.uid, { mbti: t }).catch(() => {}); window.__monProfil = Object.assign({}, window.__monProfil, { mbti: t, mbtiCalcule: t }); render(); }
    catch (err) { b.disabled = false; alert("Erreur technique : " + (err && err.message ? err.message : String(err))); }
  });
  root.addEventListener("change", onChange);
  root.addEventListener("input", onInput);
  root.addEventListener("toggle", (e) => { const d = e.target; if (d && d.dataset && d.dataset.mbti) { st.openMbti = d.open; return; } if (d && d.dataset && d.dataset.ex) { if (d.open) st.openEx[d.dataset.ex] = true; else delete st.openEx[d.dataset.ex]; } }, true);
  ["corrRoot", "coordGestionRoot", "corrRefreshBtn"].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener("click", onClick); el.addEventListener("change", onChange); el.addEventListener("input", onInput);
  });
  const tc = document.querySelector('.tab[data-tab="correction"]'), bc = document.querySelector('.bnav-btn[data-tab="correction"]');
  [tc, bc].forEach((el) => { if (el) el.addEventListener("click", () => { st.corr.open = true; if (st.corr.rows == null && !st.corr.loading && st.user) loadCorrections(); }); });
  const dash = $("dashRing");
  if (dash) dash.addEventListener("click", onClick);
  const dt = $("dashTasks");
  if (dt) dt.addEventListener("click", onClick);
  const cr = $("certRoot");
  if (cr) cr.addEventListener("click", onClick);
  const dm = $("dashMsgs");
  if (dm) dm.addEventListener("click", onClick);
  const mini = document.createElement("div");
  mini.id = "ttsMini"; mini.className = "tts-mini"; mini.hidden = true;
  document.body.appendChild(mini);
  mini.addEventListener("click", ttsEvent); mini.addEventListener("change", ttsEvent);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") wakeAcquire(); });
  const dr = $("declRoot");
  if (dr) { dr.addEventListener("click", declAction); dr.addEventListener("click", ttsEvent); dr.addEventListener("click", ttsToucher); dr.addEventListener("change", ttsEvent); }
  if (dt) dt.addEventListener("click", declAction);
  const di = $("dashIndispo");
  if (di) { di.addEventListener("click", indAction); di.addEventListener("change", indChange); }
  window.addEventListener("abba-lecture-faite", async () => {
    try {
      const sv = st.suivis && st.suivis[JOUR_KEY];
      if (!sv) return;
      const idx = dayIndex(sv.start), got = (sv.done || {})[String(idx)] || [];
      if (!got.includes(3)) await suiviTick(`${JOUR_KEY}|${idx}|3`, true);
    } catch (e) { /* la case se coche aussi à la main */ }
  });
  window.addEventListener("abba-lecture-maj", renderLectureJour);
  window.addEventListener("abba-paiement-maj", () => { render(); });
  try { st.jourVu = localStorage.getItem("abba_jour_vu") === "1"; } catch (e) { st.jourVu = false; }
  // Quand on quitte l'accueil (par « Ouvrir », un onglet, un lien…), la carte « Tâches du jour » se referme : au retour, elle est repliée.
  const pa = $("panel-accueil");
  if (pa) new MutationObserver(() => { if (!pa.classList.contains("active") && st.jourOuvert) { st.jourOuvert = false; majJour(); } }).observe(pa, { attributes: true, attributeFilter: ["class"] });
  const jh = $("jourHead");
  if (jh) jh.addEventListener("click", () => {
    st.jourOuvert = !st.jourOuvert; st.jourVu = true;
    try { localStorage.setItem("abba_jour_vu", "1"); } catch (e) {}
    majJour();
  });
  const dl = $("dashLecture");
  if (dl) {
    dl.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-lh]");
      if (!b) return;
      const a = b.dataset.lh, bib = window.AbbaBible, lec = window.AbbaLecture;
      try {
        if (a === "lire" && bib && bib.lire) bib.lire(Number(b.dataset.l), Number(b.dataset.c));
        else if (a === "plan" && bib && bib.plan) bib.plan();
        else if (a === "demarrer" && lec) { st.lecOuvert = false; await lec.demarrer(); }
        else if (a === "fait" && lec) { st.lecOuvert = false; await lec.marquer(Number(b.dataset.j)); }
      } catch (err) { /* la lecture se coche aussi dans le calendrier */ }
    });
  }
  document.addEventListener("input", (e) => { if (e.target && e.target.id === "admQ") { st.adm.q = e.target.value; admFiltrer(); } if (e.target && e.target.id === "libreQ") { st.libre.q = e.target.value; libreFiltrer(); } });
  document.addEventListener("change", (e) => { if (e.target && e.target.id === "libreF") { st.libre.f = e.target.value; libreFiltrer(); } });
  document.addEventListener("change", (e) => { if (e.target && e.target.id === "admF") { st.adm.f = e.target.value; admFiltrer(); } });
  const atg = $("apercuToggle");
  if (atg) atg.addEventListener("change", () => { st.apercuOn = atg.checked; try { localStorage.setItem("abba_apercu", atg.checked ? "1" : "0"); } catch (e) {} render(); });
  const gc = document.querySelector(".abba-invite-card");
  if (gc) gc.addEventListener("click", (e) => {
    if (!e.target.closest("[data-guide-charte]")) return;
    st.view = { mod: "charte", cs: 0 }; st.cache = {};
    const t = document.querySelector('.tab[data-tab="parcours"]'); if (t) t.click();
    render(); window.scrollTo(0, 0);
  });
  root.addEventListener("click", ttsEvent);
  root.addEventListener("click", ttsToucher);
  root.addEventListener("change", ttsEvent);
  window.addEventListener("pagehide", () => ttsStop(false));
  window.addEventListener("abba:voix-bible", () => ttsStop(true));
  if ("speechSynthesis" in window && speechSynthesis.addEventListener) speechSynthesis.addEventListener("voiceschanged", () => {});
  const zr = $("zonesPlanRoot");
  if (zr) {
    zr.addEventListener("change", (e) => { if (e.target.dataset && e.target.dataset.zp === "choisir") zpAction(e).catch((err) => console.error(err)); });
    zr.addEventListener("click", (e) => { const b = e.target.closest("[data-zp]"); if (b && b.dataset.zp !== "choisir") zpAction(e).catch((err) => console.error(err)); });
    zr.addEventListener("toggle", (e) => { const d = e.target; if (d && d.dataset && d.dataset.zpk) { if (d.open) st.zp.open[d.dataset.zpk] = true; else delete st.zp.open[d.dataset.zpk]; } }, true);
  }
  S().watchAuth((user) => { if (user) start(user); else stop(); });
}
if (window.AbbaSync) boot(); else window.addEventListener("load", boot);

/* ---------- Coordination : travail réel d'un Bâtisseur (lecture seule) ---------- */
const toMs = (x) => { if (!x) return 0; if (typeof x.toMillis === "function") return x.toMillis(); if (typeof x.seconds === "number") return x.seconds * 1000; const t = Date.parse(x); return isNaN(t) ? 0 : t; };
function declStats(sv, min, off) {
  if (!sv) return null;
  const n = min || (sv.labels || ["Matin", "Soir"]).length, idx = dayIndex(sv.start), done = sv.done || {};
  const full = (d) => (done[String(d)] || []).length >= n;
  const skip = (d) => !!(off && off.length && indOff(off, addDays(sv.start, d - 1)));
  let ok = 0, tot = 0, streak = 0;
  for (let d = Math.max(1, idx - 6); d <= idx; d++) { if (skip(d)) continue; if (d === idx && !full(d)) continue; tot++; if (full(d)) ok++; }
  for (let d = idx; d >= 1; d--) { if (skip(d)) continue; if (full(d)) streak++; else if (d === idx) continue; else break; }
  return { ok, tot, streak, idx };
}
async function coordAnalyse(uid) {
  const [prog, suivis, meta, indisRaw, lecDoc] = await Promise.all([
    S().loadStudentModules(uid), S().loadStudentSuivis(uid),
    new Promise((res) => { const u = S().watchFormationMeta(uid, (m) => { try { u(); } catch (e) {} res(m || {}); }); }),
    S().loadStudentIndispos(uid).catch(() => ({})),
    S().loadStudentLecture(uid).catch(() => null),
  ]);
  const off = indList(indisRaw);
  const mods = MODULES.filter((m) => m.ready);
  await Promise.all(mods.map((m) => loadContent(m.id)));
  const acq = meta.acquis || [];
  const keep = st.suivis; st.suivis = suivis;
  let rows = [];
  try {
    rows = mods.map((m) => {
      const p = prog[m.id] || {}, c = st.content[m.id], ok = c && !c.error;
      const complete = acq.includes(m.id) || (p.ficheStatus === "validated" && !!(p.qcm && p.qcm.ok));
      const exTot = ok ? (c.exercices || []).length : 0;
      const exOk = ok ? (c.exercices || []).filter((ex) => exerciseState(c, ex, p) === "ok").length : 0;
      const q = p.qcm || null;
      return {
        id: m.id, n: m.num || Number(m.id.slice(1)), acq: acq.includes(m.id), complete,
        lu: (p.lu || []).length, nLecons: ok ? (c.lecons || []).length : 0,
        qcm: q ? { pct: q.pct, ok: !!q.ok, essais: q.essais || 0 } : null,
        exOk, exTot, fiche: p.ficheStatus || "",
        submittedAt: toMs(p.submittedAt), validatedAt: toMs(p.validatedAt),
        started: !!((p.lu && p.lu.length) || p.qcm || p.exercices || p.ficheStatus),
        lastMs: Math.max(toMs(p.updatedAt), toMs(p.submittedAt), toMs(p.qcm && p.qcm.at)),
      };
    });
  } finally { st.suivis = keep; }
  const cur = rows.find((r) => !r.complete) || null;
  let last = 0;
  Object.values(prog).forEach((p) => { last = Math.max(last, toMs(p.updatedAt), toMs(p.submittedAt), toMs(p.qcm && p.qcm.at)); });
  Object.values(suivis).forEach((sv) => { last = Math.max(last, toMs(sv.updatedAt)); });
  last = Math.max(last, toMs(lecDoc && lecDoc.updatedAt));   // lire compte aussi comme une activité
  const ref = Math.max(toMs(prog.autoeval && prog.autoeval.doneAt), ...rows.map((r) => r.validatedAt));
  const enCours = [];
  Object.entries(suivis).forEach(([key, sv]) => {
    if (isPerm(key) || (sv.mid === "m1" && sv.exId === "declaration")) return;
    const pas = sv.pas || 1, idx = dayIndex(sv.start), per = Math.floor((idx - 1) / pas) + 1, n = (sv.labels || ["Fait"]).length, done = sv.done || {};
    const upTo = Math.min(per, sv.jours); let rates = 0, faits = 0;
    for (let d = 1; d <= upTo; d++) { if ((done[String(d)] || []).length >= n) faits++; else if (d < per) rates++; }
    if (faits >= sv.jours) return;
    enCours.push({ titre: sv.titre || key, jour: upTo, jours: sv.jours, rates, pas });
  });
  return {
    modules: rows, current: cur, valides: rows.filter((r) => r.complete).length, total: rows.length,
    decl: declStats(suivis[DECL_KEY], 0, off), journee: declStats(suivis[JOUR_KEY], JOUR_MIN, off), indispo: indSummary(off), lecture: lectureStats(lecDoc), charte: (prog.charte && prog.charte.done) ? (toMs(prog.charte.doneAt) || 1) : 0, enCours, bloque: meta.bloque && meta.bloque.actif ? meta.bloque : null, lastMs: last, refMs: ref,
    autoeval: !!(meta.autoevalFaite || (prog.autoeval && prog.autoeval.done)),
    termine: rows.length > 0 && rows.every((r) => r.complete) && !meta.suiviForce,
    termineLe: Math.max(0, ...rows.map((r) => r.validatedAt || 0)), suiviForce: !!meta.suiviForce,
  };
}
window.Formation = {
  start, stop, analyse: coordAnalyse,
  // Où en est l'élève (pour les notes personnelles) et retour à cet endroit
  contexte: () => {
    const m = st.view && MODULES.find((x) => x.id === st.view.mod);
    if (!m) return { label: "Mon Parcours" };
    const e = STEPS.find(([k]) => k === st.view.step);
    return { label: modTitle(m) + (e ? " · " + e[1] : ""), mid: m.id, step: st.view.step };
  },
  aller: (mid, step) => {
    const tab = document.querySelector('.tab[data-tab="parcours"]'); if (tab) tab.click();
    const racine = () => document.getElementById("formationRoot");
    const etape = () => { const sb = step && racine() && racine().querySelector('.fm-step[data-s="' + step + '"]'); if (sb) sb.click(); };
    setTimeout(() => {
      if (!racine()) return;
      if (st.view.mod === mid) { etape(); return; }
      const retour = st.view.mod && racine().querySelector('[data-act="back"]'); if (retour) retour.click();
      setTimeout(() => { const b = racine().querySelector('.fm-mod[data-m="' + mid + '"]'); if (b && b.dataset.act === "open") { b.click(); setTimeout(etape, 500); } }, 200);
    }, 120);
  },
};
