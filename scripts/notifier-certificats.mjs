// Notification « Ton certificat est prêt » — lancé toutes les 10 minutes par .github/workflows/notifier-certificats.yml
// Pour chaque personne dont un appareil est inscrit (pushTokens/{uid} : tokens = navigateur, natifs = application Android),
// repère les modules dont la fiche vient d'être validée (certificat disponible) et envoie une seule notification.
// pushTokens/{uid}.certNotifies garde les modules déjà annoncés ; à la première visite on le remplit SANS rien envoyer.
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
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
  const snap = await db.collection("pushTokens").get();
  let envoyees = 0, amorcees = 0, erreurs = 0;
  for (const docu of snap.docs) {
    const d = docu.data(), uid = docu.id;
    const web = Array.isArray(d.tokens) ? d.tokens : [], natifs = Array.isArray(d.natifs) ? d.natifs : [];
    if (!web.length && !natifs.length) continue;
    const mods = await db.collection("formation").doc(uid).collection("modules").get(); LECTURES += mods.size;
    const valides = mods.docs.filter((m) => { const x = m.data(); return x.ficheStatus === "validated" && x.qcm && x.qcm.ok; }).map((m) => m.id);
    if (!Array.isArray(d.certNotifies)) {   // première visite : on note l'existant sans prévenir
      amorcees++;
      if (!SIMULATION) await docu.ref.set({ certNotifies: valides }, { merge: true });
      continue;
    }
    const nouveaux = valides.filter((m) => !d.certNotifies.includes(m));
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
  console.log(`::notice title=Bilan de lectures::${snap.size} document(s) pushTokens lus, ${LECTURES} lecture(s) de modules, ${snap.docs.filter((x) => (x.data().natifs || []).length).length} personne(s) avec Android, ${snap.docs.filter((x) => (x.data().tokens || []).length).length} avec navigateur`);
  console.log(`Terminé : ${envoyees} notification(s) envoyée(s), ${amorcees} personne(s) amorcée(s), ${erreurs} erreur(s)`);
  if (erreurs > 0 && envoyees === 0) process.exitCode = 1;
}
if (process.argv[1] && process.argv[1].endsWith("notifier-certificats.mjs") && !process.env.TEST_IMPORT) main().catch((e) => { console.error(e); process.exit(1); });
