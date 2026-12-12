// Notification « Ton certificat est prêt » — lancé toutes les 10 minutes par .github/workflows/notifier-certificats.yml
// Pour chaque personne dont un appareil est inscrit (pushTokens/{uid} : tokens = navigateur, natifs = application Android),
// repère les modules dont la fiche vient d'être validée (certificat disponible) et envoie une seule notification.
// pushTokens/{uid}.certNotifies garde les modules déjà annoncés ; à la première visite on le remplit SANS rien envoyer.
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { getAuth } from "firebase-admin/auth";
import fs from "node:fs";

const PROJET = process.env.GCLOUD_PROJECT || "abba-life-c6b5c";
const SIMULATION = process.env.SIMULATION === "1";
initializeApp({ credential: applicationDefault(), projectId: PROJET });
const db = getFirestore();
const messaging = getMessaging();
const URL_CERT = "/ABBA-Parcours/#certificats";

function titreModule(mid, lang) {
  const f = (lang === "en" ? "content/en/" : "content/") + mid.replace(/^m(\d)$/, "m0$1") + ".json";
  try { const t = JSON.parse(fs.readFileSync(f, "utf8")).titre; if (t) return String(t); } catch (e) {}
  return mid.toUpperCase();
}
export function textes(nouveaux, lang) {
  const en = lang === "en";
  if (nouveaux.length === 1) {
    const t = titreModule(nouveaux[0], lang);
    return en
      ? { title: "🎓 Your certificate is ready", body: `Your certificate for “${t}” is available. Tap to download it.` }
      : { title: "🎓 Ton certificat est prêt", body: `Ton certificat du module « ${t} » est disponible. Appuie pour le télécharger.` };
  }
  return en
    ? { title: "🎓 New certificates", body: `${nouveaux.length} new certificates are available. Tap to download them.` }
    : { title: "🎓 Nouveaux certificats", body: `${nouveaux.length} nouveaux certificats sont disponibles. Appuie pour les télécharger.` };
}
const MORTS = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function envoyer(tokens, message) {
  if (!tokens.length) return { ok: 0, morts: [], erreurs: 0 };
  const res = await messaging.sendEachForMulticast({ tokens, ...message });
  const morts = []; let erreurs = 0;
  res.responses.forEach((r, i) => {
    if (r.success) return;
    const code = r.error && r.error.code;
    if (MORTS.has(code)) morts.push(tokens[i]); else { erreurs++; console.error("  erreur d'envoi:", code); }
  });
  return { ok: res.successCount, morts, erreurs };
}

// Essai : envoie une notification de test à une adresse e-mail précise (sans toucher aux modules déjà annoncés)
async function essai(email) {
  const u = await getAuth().getUserByEmail(email);
  const d = (await db.collection("pushTokens").doc(u.uid).get()).data() || {};
  const natifs = Array.isArray(d.natifs) ? d.natifs : [], web = Array.isArray(d.tokens) ? d.tokens : [];
  console.log(`Essai pour ${email} : ${natifs.length} appareil(s) Android, ${web.length} navigateur(s)`);
  const t = { title: "🎓 Ton certificat est prêt", body: "Ceci est un essai. Appuie pour ouvrir « Mes certificats »." };
  const rN = await envoyer(natifs, { notification: t, data: { url: URL_CERT }, android: { priority: "high", notification: { tag: "abba-essai" } } });
  console.log(`Android : ${rN.ok} envoyé(s), ${rN.morts.length} appareil(s) périmé(s), ${rN.erreurs} erreur(s)`);
}
let LECTURES = 0;
async function main() {
  if (process.env.TEST_EMAIL) { await essai(process.env.TEST_EMAIL.trim()); return; }
  // On ne regarde QUE les fiches validées dans les 12 dernières heures (une seule requête, quelques lectures) :
  // inutile de relire les modules de tous les membres toutes les 10 minutes (les lectures Firebase sont le seul poste qui peut devenir payant).
  const fenetre = Timestamp.fromMillis(Date.now() - 12 * 3600 * 1000);
  let recents;
  try { recents = await db.collectionGroup("modules").where("validatedAt", ">", fenetre).get(); }
  catch (e) {
    if (e.code === 9 || /index/i.test(String(e.message))) { console.log("::notice title=Index en construction::L'index des fiches validées n'est pas encore prêt ; rien à faire cette fois."); return; }
    throw e;
  }
  LECTURES = recents.size;
  const parUid = {};
  recents.docs.forEach((m) => {
    if (!m.ref.path.startsWith("formation/")) return;
    const x = m.data();
    if (x.ficheStatus === "validated" && x.qcm && x.qcm.ok) (parUid[m.ref.parent.parent.id] ||= []).push(m.id);
  });
  let envoyees = 0, erreurs = 0, vus = 0;
  for (const uid of Object.keys(parUid)) {
    const docu = await db.collection("pushTokens").doc(uid).get(); LECTURES++;
    if (!docu.exists) continue;
    const d = docu.data();
    const web = Array.isArray(d.tokens) ? d.tokens : [], natifs = Array.isArray(d.natifs) ? d.natifs : [];
    if (!web.length && !natifs.length) continue;
    vus++;
    const deja = Array.isArray(d.certNotifies) ? d.certNotifies : [];
    const nouveaux = parUid[uid].filter((m) => !deja.includes(m));
    if (!nouveaux.length) continue;
    const lang = d.langue === "en" ? "en" : "fr", t = textes(nouveaux, lang);
    console.log(`→ ${uid} : ${nouveaux.join(", ")} (${natifs.length} appareil(s) Android, ${web.length} navigateur(s))`);
    if (SIMULATION) { envoyees++; continue; }
    try {
      const rN = await envoyer(natifs, { notification: { title: t.title, body: t.body }, data: { url: URL_CERT }, android: { priority: "high", notification: { tag: "abba-certificat" } } });
      const rW = await envoyer(web, { data: { title: t.title, body: t.body, url: "./#certificats", tag: "abba-certificat" }, webpush: { headers: { TTL: "86400", Urgency: "high" } } });
      const maj = {};
      if (rN.morts.length) maj.natifs = FieldValue.arrayRemove(...rN.morts);
      if (rW.morts.length) maj.tokens = FieldValue.arrayRemove(...rW.morts);
      const reussi = rN.ok + rW.ok > 0, plusRien = rN.morts.length === natifs.length && rW.morts.length === web.length;
      if (reussi || plusRien) maj.certNotifies = FieldValue.arrayUnion(...nouveaux);   // sinon on réessaie à la prochaine passe
      if (Object.keys(maj).length) await docu.ref.set(maj, { merge: true });
      if (reussi) envoyees++;
      erreurs += rN.erreurs + rW.erreurs;
    } catch (e) { erreurs++; console.error("  échec:", e.code || e.message); }
  }
  console.log(`::notice title=Bilan de lectures::${LECTURES} lecture(s) Firebase au total, ${recents.size} fiche(s) validée(s) récente(s), ${vus} personne(s) inscrite(s) concernée(s), ${envoyees} envoi(s)`);
  console.log(`Terminé : ${envoyees} notification(s) envoyée(s), ${erreurs} erreur(s)`);
  if (erreurs > 0 && envoyees === 0) process.exitCode = 1;
}
if (process.argv[1] && process.argv[1].endsWith("notifier-certificats.mjs") && !process.env.TEST_IMPORT) main().catch((e) => { console.error(e); process.exit(1); });
