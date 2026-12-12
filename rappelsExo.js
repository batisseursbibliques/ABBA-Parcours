/* ============================================================
   RAPPELS DES EXERCICES — double rappel (matin et soir)
   Pour les exercices de pratique du Parcours (habitudes sur 7, 21 jours, etc.).
   Notifications programmées sur le téléphone (application Android), sans serveur.
   Les tâches générales (déclaration, ma journée) sont déjà couvertes par les rappels de prière.

   - Séries d'identifiants réservée : 4301-4307 (matin), 4311-4317 (soir), 4399 (test).
     Ne touche à aucun autre rappel (prière 6001-6006, Mise en Action 5101-5103, agenda 7 000 000+).
   - À chaque ouverture et à chaque case cochée : on annule cette série puis on reprogramme les 7 prochains jours.
   - Tout est protégé par try/catch : en cas de problème, l'application continue normalement.
   ============================================================ */

export const CLE_PREFS = "abba_rappels_exo";
const ID_MATIN = 4301, ID_SOIR = 4311, ID_TEST = 4399, NB_JOURS = 7;
export const TOUS_LES_IDS = [].concat(
  Array.from({ length: NB_JOURS }, (_, k) => ID_MATIN + k),
  Array.from({ length: NB_JOURS }, (_, k) => ID_SOIR + k)
);

const pad2 = (n) => String(n).padStart(2, "0");
const dateStr = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const dayNum = (s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
const heureValide = (h) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h || "");

export function lirePrefs() {
  const base = { matin: { on: true, h: "07:30" }, soir: { on: true, h: "20:00" } };
  try {
    const s = JSON.parse(localStorage.getItem(CLE_PREFS) || "{}");
    ["matin", "soir"].forEach((k) => { if (s[k]) base[k] = { on: s[k].on !== false, h: heureValide(s[k].h) ? s[k].h : base[k].h }; });
  } catch (e) { /* valeurs par défaut */ }
  return base;
}

const estNatif = () => !!(typeof window !== "undefined" && window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
function plugin() {
  const C = window.Capacitor; if (!C || !estNatif()) return null;
  try { return typeof C.registerPlugin === "function" ? C.registerPlugin("LocalNotifications") : (C.Plugins && C.Plugins.LocalNotifications) || null; } catch (e) { return null; }
}

// Fonction pure (facile à vérifier) : liste des notifications voulues pour les 7 prochains jours
export function calculer(suivis, { permKeys = [], now = new Date(), lang = "fr", prefs = lirePrefs() } = {}) {
  const en = lang === "en", out = [];
  const auj0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let k = 0; k < NB_JOURS; k++) {
    const jour = new Date(auj0.getFullYear(), auj0.getMonth(), auj0.getDate() + k);
    const ds = dateStr(jour), items = [];
    Object.entries(suivis || {}).forEach(([key, sv]) => {
      if (!sv || !sv.start || permKeys.includes(key)) return;
      const pas = sv.pas || 1, jours = sv.jours || 0;
      const idx = dayNum(ds) - dayNum(sv.start) + 1;
      if (idx < 1 || idx > jours * pas + 7) return;
      const per = Math.floor((idx - 1) / pas) + 1;
      const labels = sv.labels || ["Fait"], done = sv.done || {};
      const got = done[String(per)] || [];
      const todo = per <= jours ? labels.filter((_, i) => !got.includes(i)) : [];
      const late = [];
      if (k === 0) {   // le retard n'est connu que pour aujourd'hui
        for (let d = 1; d < Math.min(per, jours + 1); d++) {
          const g = done[String(d)] || [];
          if (labels.some((_, i) => !g.includes(i))) late.push(d);
        }
      }
      if (!todo.length && !late.length) return;
      items.push({ titre: sv.titre || (en ? "Exercise" : "Exercice"), per, jours, pas, todo, late, cible: (sv.cibles || [])[per - 1] || "" });
    });
    if (!items.length) continue;
    const nomItem = (it) => {
      if (!it.todo.length) return `${it.titre} (${en ? "catch up" : "à rattraper"})`;
      const u = it.pas > 1 ? (en ? "week" : "semaine") : (en ? "day" : "jour");
      return `${it.titre} (${u} ${it.per}/${it.jours})`;
    };
    const liste = items.slice(0, 3).map(nomItem).join(" · ") + (items.length > 3 ? ` · +${items.length - 3}` : "");
    const cible = items.length === 1 && items[0].cible ? ` — 👉 ${items[0].cible}` : "";
    const nbRetard = items.reduce((n, it) => n + it.late.length, 0);
    const mention = k === 0 && nbRetard ? (en ? " ⚠ Some days are behind." : " ⚠ Du retard à rattraper.") : "";
    [["matin", ID_MATIN], ["soir", ID_SOIR]].forEach(([cle, base]) => {
      if (!prefs[cle].on) return;
      const [hh, mm] = prefs[cle].h.split(":").map(Number);
      const at = new Date(jour.getFullYear(), jour.getMonth(), jour.getDate(), hh, mm, 0);
      if (at.getTime() <= now.getTime() + 5000) return;   // heure déjà passée
      const matin = cle === "matin";
      const title = matin ? (en ? "⏰ Your exercises for today" : "⏰ Tes exercices du jour")
        : (k === 0 ? (en ? "🌙 Exercises still to do" : "🌙 Il te reste des exercices") : (en ? "🌙 Your exercises for today" : "🌙 Tes exercices du jour"));
      const debut = matin ? "" : (k === 0 ? (en ? "Not done yet: " : "Pas encore fait : ") : (en ? "Remember: " : "Pense à faire : "));
      out.push({ id: base + k, at, title, body: debut + liste + cible + mention });
    });
  }
  return out.sort((a, b) => a.at - b.at);
}

// Annule la série, puis programme les 7 prochains jours. Ne demande jamais l'autorisation d'elle-même.
// Navigateur (sans l'APK) : si la personne a activé les rappels, on prépare la liste pour l'envoi par le serveur (voir pushPlan.js)
async function pousserWeb(suivis, opts) {
  try {
    const m = await import("./pushPlan.js"); if (!m.webActif()) return;
    const prefs = lirePrefs();
    const liste = (prefs.matin.on || prefs.soir.on) ? calculer(suivis, { ...opts, prefs }) : [];
    await m.ecrirePlan("exo", liste.map((r) => ({ t: r.at.getTime(), titre: r.title, corps: r.body, tag: "exo-" + r.id, url: "/ABBA-Parcours/" })), opts.lang);
  } catch (e) { /* sans importance */ }
}
export async function reprogrammer(suivis, opts = {}) {
  if (!estNatif()) { pousserWeb(suivis, opts); return { etat: "navigateur" }; }
  const ln = plugin(); if (!ln) return { etat: "mise-a-jour" };
  try {
    await ln.cancel({ notifications: TOUS_LES_IDS.map((id) => ({ id })) });
    const prefs = lirePrefs();
    if (!prefs.matin.on && !prefs.soir.on) return { etat: "off" };
    const perm = await ln.checkPermissions();
    if (!perm || perm.display !== "granted") return { etat: "bloque" };
    const liste = calculer(suivis, { ...opts, prefs });
    if (liste.length) {
      await ln.schedule({ notifications: liste.map((r) => ({ id: r.id, title: r.title, body: r.body, schedule: { at: r.at, allowWhileIdle: true }, extra: { type: "exercices" } })) });
    }
    return { etat: "ok", nb: liste.length };
  } catch (e) { console.error("rappels exercices:", e); return { etat: "erreur" }; }
}

export async function annuler() {
  try { const ln = plugin(); if (ln) await ln.cancel({ notifications: TOUS_LES_IDS.map((id) => ({ id })) }); } catch (e) { /* sans importance */ }
}

export const ID_NOTIF_TEST = ID_TEST;

// Notification immédiate (ex. « ta fiche a été corrigée ») : seulement dans l'application Android, si l'autorisation est déjà donnée.
export async function notifierMaintenant(id, title, body) {
  try {
    const ln = plugin(); if (!ln) return false;
    const perm = await ln.checkPermissions();
    if (!perm || perm.display !== "granted") return false;
    await ln.schedule({ notifications: [{ id, title, body, schedule: { at: new Date(Date.now() + 1500), allowWhileIdle: true } }] });
    return true;
  } catch (e) { return false; }
}
