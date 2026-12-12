// Envoie les rappels (prières, exercices, agenda) aux personnes qui utilisent le NAVIGATEUR — lancé toutes les 5 minutes.
// pushTokens/{uid} : tokens (navigateurs), plan_prieres / plan_exo / plan_agenda (listes {t, titre, corps, url, tag}), prochainEnvoi (heure du plus proche rappel).
// Une seule requête « prochainEnvoi <= maintenant » : on ne lit que les personnes à prévenir (peu de lectures Firebase).
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { getAuth } from "firebase-admin/auth";

const PROJET = process.env.GCLOUD_PROJECT || "abba-life-c6b5c";
const SIMULATION = process.env.SIMULATION === "1";
initializeApp({ credential: applicationDefault(), projectId: PROJET });
const db = getFirestore(), messaging = getMessaging();
const SOURCES = ["plan_prieres", "plan_exo", "plan_agenda"];
const PERIME = 3 * 3600 * 1000;       // un rappel resté plus de 3 h sans partir (panne) est abandonné : il serait absurde
const MAX_PAR_PERSONNE = 6;
const MORTS = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);

// Essai : envoie tout de suite une notification de test aux navigateurs inscrits d'une adresse e-mail
async function essai(email) {
  const u = await getAuth().getUserByEmail(email);
  const d = (await db.collection("pushTokens").doc(u.uid).get()).data() || {};
  const tokens = Array.isArray(d.tokens) ? d.tokens : [];
  console.log(`Essai pour ${email} : ${tokens.length} navigateur(s) inscrit(s)`);
  if (!tokens.length) { console.log("::notice title=Essai::Aucun navigateur inscrit pour cette adresse."); return; }
  const res = await messaging.sendEach(tokens.map((token) => ({ token, data: { title: "🙏 Essai des rappels", body: "Si tu vois ce message, les rappels arrivent bien sur ce navigateur.", url: "/abba-batisseur/", tag: "abba-essai" }, webpush: { headers: { TTL: "600", Urgency: "high" } } })));
  console.log(`::notice title=Essai::${res.successCount} envoyé(s) sur ${tokens.length}`);
}
async function diag() {   // résumé anonymisé (le journal est public) : adresses masquées
  const snap = await db.collection("pushTokens").get(); const out = [];
  for (const x of snap.docs) {
    const d = x.data(); let mail = "?";
    try { const e = (await getAuth().getUser(x.id)).email || "?"; mail = e.slice(0, 3) + "***" + e.slice(e.indexOf("@")); } catch (e) {}
    out.push(`${mail}: navigateurs=${(d.tokens || []).length} android=${(d.natifs || []).length} prieres=${(d.plan_prieres || []).length} exo=${(d.plan_exo || []).length} agenda=${(d.plan_agenda || []).length} prochain=${d.prochainEnvoi ? d.prochainEnvoi.toDate().toISOString().slice(11, 16) + "Z" : "-"}`);
  }
  console.log(`::notice title=Diagnostic::${out.join(" || ")}`);
}
async function main() {
  if (process.env.TEST_EMAIL === "diag") { await diag(); return; }
  if (process.env.TEST_EMAIL) { await essai(process.env.TEST_EMAIL.trim()); return; }
  const maintenant = Date.now();
  const snap = await db.collection("pushTokens").where("prochainEnvoi", "<=", Timestamp.fromMillis(maintenant)).limit(1000).get();
  let lectures = snap.size || 1, envoyes = 0, personnes = 0, perimes = 0, erreurs = 0;
  const messages = [], meta = [];   // meta[i] = { ref, token }
  const maj = new Map();            // ref.path -> { ref, champs, mortsWeb: [] }
  const echecs = new Set();         // personnes dont l'envoi a échoué : leurs listes restent intactes, nouvel essai à la prochaine passe
  for (const docu of snap.docs) {
    const d = docu.data(), tokens = Array.isArray(d.tokens) ? d.tokens : [], champs = {};
    const dus = [];
    for (const s of SOURCES) {
      const liste = Array.isArray(d[s]) ? d[s] : [];
      const dus_s = liste.filter((i) => i.t <= maintenant), reste = liste.filter((i) => i.t > maintenant);
      if (dus_s.length) { champs[s] = reste; dus.push(...dus_s); }
      champs["_reste_" + s] = reste;
    }
    const restesTous = SOURCES.flatMap((s) => (champs["_reste_" + s] || []));
    SOURCES.forEach((s) => delete champs["_reste_" + s]);
    const prochain = restesTous.map((i) => i.t).sort((a, b) => a - b)[0];
    champs.prochainEnvoi = prochain ? Timestamp.fromMillis(prochain) : FieldValue.delete();
    const aEnvoyer = dus.filter((i) => i.t > maintenant - PERIME).sort((a, b) => a.t - b.t);
    perimes += dus.length - aEnvoyer.length;
    if (!tokens.length) {   // plus aucun navigateur inscrit : on vide les listes
      SOURCES.forEach((s) => { champs[s] = FieldValue.delete(); }); champs.prochainEnvoi = FieldValue.delete();
    } else {
      personnes++;
      aEnvoyer.slice(-MAX_PAR_PERSONNE).forEach((i) => tokens.forEach((token) => {
        messages.push({ token, data: { title: i.titre, body: i.corps || "", url: i.url || "/abba-batisseur/", tag: i.tag || "abba-rappel" }, webpush: { headers: { TTL: "7200", Urgency: "high" } } });
        meta.push({ path: docu.ref.path, token });
      }));
    }
    maj.set(docu.ref.path, { ref: docu.ref, champs, mortsWeb: [] });
  }
  console.log(`${snap.size} personne(s) à prévenir, ${messages.length} envoi(s) prévu(s), ${perimes} rappel(s) périmé(s) abandonné(s)`);
  if (!SIMULATION) {
    for (let k = 0; k < messages.length; k += 500) {
      let res;
      try { res = await messaging.sendEach(messages.slice(k, k + 500)); }
      catch (e) { erreurs++; console.error("échec d'envoi:", e.code || e.message); meta.slice(k, k + 500).forEach((m) => echecs.add(m.path)); continue; }
      res.responses.forEach((r, j) => {
        const m = meta[k + j];
        if (r.success) { envoyes++; return; }
        const code = r.error && r.error.code;
        if (MORTS.has(code)) maj.get(m.path).mortsWeb.push(m.token); else { erreurs++; console.error("  erreur:", code); }
      });
    }
    for (const [chemin, { ref, champs, mortsWeb }] of maj) {
      if (echecs.has(chemin)) continue;
      if (mortsWeb.length) champs.tokens = FieldValue.arrayRemove(...mortsWeb);
      await ref.set(champs, { merge: true });
    }
  }
  console.log(`::notice title=Rappels navigateur::${lectures} lecture(s), ${snap.size} personne(s), ${envoyes} notification(s) envoyée(s), ${erreurs} erreur(s)${SIMULATION ? " (simulation)" : ""}`);
  if (erreurs > 0 && envoyes === 0) process.exitCode = 1;
}
main().catch((e) => { console.error(e); process.exit(1); });
