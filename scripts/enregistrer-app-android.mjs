// Enregistre l'application Android ABBA Bâtisseur dans le projet Firebase (si absente) et écrit google-services.json.
import { initializeApp, applicationDefault } from "firebase-admin/app";
import fs from "node:fs";
const PROJET = process.env.GCLOUD_PROJECT || "abba-life-c6b5c";
const PACKAGE = process.env.ANDROID_PACKAGE || "org.batisseursbibliques.batisseur";
const app = initializeApp({ credential: applicationDefault(), projectId: PROJET });
const tok = (await app.options.credential.getAccessToken()).access_token;
const H = { Authorization: "Bearer " + tok, "Content-Type": "application/json" };
const BASE = `https://firebase.googleapis.com/v1beta1/projects/${PROJET}`;
async function call(url, opt = {}) {
  const r = await fetch(url, { headers: H, ...opt });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = { raw: t }; }
  if (!r.ok) { console.error("HTTP", r.status, JSON.stringify(j).slice(0, 600)); process.exit(2); }
  return j;
}
let liste = await call(`${BASE}/androidApps?pageSize=100`);
let a = (liste.apps || []).find((x) => x.packageName === PACKAGE);
console.log("Applications Android existantes :", (liste.apps || []).map((x) => x.packageName).join(", ") || "aucune");
if (!a) {
  console.log("Création de l'application Android", PACKAGE);
  const op = await call(`${BASE}/androidApps`, { method: "POST", body: JSON.stringify({ packageName: PACKAGE, displayName: "ABBA Bâtisseur" }) });
  for (let i = 0; i < 20; i++) {
    const o = await call(`https://firebase.googleapis.com/v1beta1/${op.name}`);
    if (o.done) { a = o.response; break; }
    await new Promise((r) => setTimeout(r, 3000));
  }
  if (!a) { console.error("Création non terminée"); process.exit(3); }
}
console.log("appId:", a.appId);
const cfg = await call(`https://firebase.googleapis.com/v1beta1/projects/${PROJET}/androidApps/${a.appId}/config`);
const json = Buffer.from(cfg.configFileContents, "base64").toString("utf8");
fs.mkdirSync("sortie", { recursive: true });
fs.writeFileSync("sortie/google-services.json", json);
const j = JSON.parse(json);
console.log("google-services.json écrit : projet", j.project_info.project_id, ", numéro", j.project_info.project_number, ", paquet", j.client[0].client_info.android_client_info.package_name);
