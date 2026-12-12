// Rappels envoyés par le serveur aux personnes qui utilisent le NAVIGATEUR (sans l'application Android, qui programme ses rappels elle-même).
// Chaque application prépare la liste de ses prochains rappels (prières, exercices, agenda) et l'écrit dans pushTokens/{uid}.plan_<source> ;
// le serveur (scripts/envoyer-plans.mjs, toutes les 5 minutes) envoie ceux dont l'heure est venue. Rien ne part si la personne n'a pas activé les rappels dans ce navigateur.
import { getApps } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, serverTimestamp, Timestamp, deleteField } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const CLE_ACTIF = "abba_push_web";
const SOURCES = ["prieres", "exo", "agenda"];
const estNatif = () => !!(typeof window !== "undefined" && window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

// Vrai si cette personne a activé les rappels dans CE navigateur et que le navigateur les autorise encore
export function webActif() {
  try { return !estNatif() && localStorage.getItem(CLE_ACTIF) === "1" && "Notification" in window && Notification.permission === "granted"; }
  catch (e) { return false; }
}
async function utilisateur(app) {
  const auth = getAuth(app);
  if (auth.currentUser) return auth.currentUser;
  try { await auth.authStateReady(); } catch (e) { /* ancienne version : on regarde quand même */ }
  return auth.currentUser;
}
const propre = (items, source, maintenant) => (Array.isArray(items) ? items : [])
  .filter((i) => i && Number.isFinite(i.t) && i.t > maintenant - 60000 && i.t < maintenant + 15 * 86400000)
  .sort((a, b) => a.t - b.t).slice(0, 60)
  .map((i) => ({ t: Math.round(i.t), titre: String(i.titre || "ABBA").slice(0, 80), corps: String(i.corps || "").slice(0, 200), url: String(i.url || "").slice(0, 120), tag: String(i.tag || source).slice(0, 40) }));

// Écrit (ou met à jour) la liste des prochains rappels d'une source. Sans effet si les rappels ne sont pas activés dans ce navigateur.
export async function ecrirePlan(source, items, langue = "fr") {
  if (!SOURCES.includes(source) || !webActif()) return { etat: "inactif" };
  try {
    const app = getApps()[0]; if (!app) return { etat: "inactif" };
    const u = await utilisateur(app); if (!u) return { etat: "inactif" };
    const ref = doc(getFirestore(app), "pushTokens", u.uid), maintenant = Date.now();
    const nouveau = propre(items, source, maintenant);
    const snap = await getDoc(ref), d = snap.exists() ? snap.data() : {};
    if (JSON.stringify(d["plan_" + source] || []) === JSON.stringify(nouveau)) return { etat: "inchange" };
    const toutes = { plan_prieres: d.plan_prieres || [], plan_exo: d.plan_exo || [], plan_agenda: d.plan_agenda || [] };
    toutes["plan_" + source] = nouveau;
    const prochain = Object.values(toutes).flat().map((i) => i.t).filter((t) => t > maintenant - 3 * 3600000).sort((a, b) => a - b)[0];
    await setDoc(ref, { uid: u.uid, ["plan_" + source]: nouveau, prochainEnvoi: prochain ? Timestamp.fromMillis(prochain) : deleteField(), langue: langue === "en" ? "en" : "fr", majPlanLe: serverTimestamp() }, { merge: true });
    return { etat: "ok", nb: nouveau.length };
  } catch (e) { console.error("pushPlan:", e); return { etat: "erreur" }; }
}
