// Opération ponctuelle : crée l'index qui permet de retrouver les fiches validées récemment SANS relire tous les modules de tous les membres
// (collection « modules », champ validatedAt, portée « groupe de collections »). Gratuit.
import { initializeApp, applicationDefault } from "firebase-admin/app";
const PROJET = process.env.GCLOUD_PROJECT || "abba-life-c6b5c";
const app = initializeApp({ credential: applicationDefault(), projectId: PROJET });
const tok = (await app.options.credential.getAccessToken()).access_token;
const url = `https://firestore.googleapis.com/v1/projects/${PROJET}/databases/(default)/collectionGroups/modules/fields/validatedAt?updateMask=indexConfig`;
const corps = { indexConfig: { indexes: [
  { queryScope: "COLLECTION_GROUP", fields: [{ fieldPath: "validatedAt", order: "ASCENDING" }] },
  { queryScope: "COLLECTION", fields: [{ fieldPath: "validatedAt", order: "ASCENDING" }] },
  { queryScope: "COLLECTION", fields: [{ fieldPath: "validatedAt", order: "DESCENDING" }] },
] } };
const r = await fetch(url, { method: "PATCH", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify(corps) });
const t = await r.text();
console.log("HTTP", r.status, t.slice(0, 500));
console.log(`::notice title=Index validatedAt::HTTP ${r.status} ${t.replace(/\s+/g, " ").slice(0, 400)}`);
if (!r.ok) process.exit(2);
