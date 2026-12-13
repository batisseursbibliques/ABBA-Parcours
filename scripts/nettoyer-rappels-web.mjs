// Opération ponctuelle : efface dans pushTokens/{uid} les données des rappels pour navigateur abandonnés
// (listes plan_*, prochainEnvoi, jetons de navigateur). Les jetons Android (natifs) et certNotifies sont conservés.
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
initializeApp({ credential: applicationDefault(), projectId: process.env.GCLOUD_PROJECT || "abba-life-c6b5c" });
const db = getFirestore();
const snap = await db.collection("pushTokens").get();
let n = 0;
for (const x of snap.docs) {
  const d = x.data();
  const champs = {};
  ["plan_prieres", "plan_exo", "plan_agenda", "prochainEnvoi", "majPlanLe", "webMajLe", "fuseau"].forEach((k) => { if (k in d) champs[k] = FieldValue.delete(); });
  if (Array.isArray(d.tokens) && d.tokens.length) champs.tokens = FieldValue.delete();
  if (Object.keys(champs).length) { await x.ref.update(champs); n++; }
}
console.log(`::notice title=Nettoyage::${snap.size} document(s) examiné(s), ${n} nettoyé(s)`);
