// Mesure ponctuelle : lectures / écritures Firestore par jour sur les 7 derniers jours (Cloud Monitoring).
import { initializeApp, applicationDefault } from "firebase-admin/app";
const PROJET = process.env.GCLOUD_PROJECT || "abba-life-c6b5c";
const app = initializeApp({ credential: applicationDefault(), projectId: PROJET });
const tok = (await app.options.credential.getAccessToken()).access_token;
const fin = new Date(), debut = new Date(fin.getTime() - 7 * 86400000);
async function serie(metrique) {
  const p = new URLSearchParams({ filter: `metric.type="firestore.googleapis.com/document/${metrique}_count"`,
    "interval.startTime": debut.toISOString(), "interval.endTime": fin.toISOString(),
    "aggregation.alignmentPeriod": "86400s", "aggregation.perSeriesAligner": "ALIGN_SUM", "aggregation.crossSeriesReducer": "REDUCE_SUM" });
  const r = await fetch(`https://monitoring.googleapis.com/v3/projects/${PROJET}/timeSeries?${p}`, { headers: { Authorization: "Bearer " + tok } });
  const j = await r.json();
  if (!r.ok) return `${metrique}: HTTP ${r.status} ${JSON.stringify(j).slice(0, 200)}`;
  const pts = ((j.timeSeries || [])[0] || {}).points || [];
  return `${metrique}: ` + pts.reverse().map((x) => `${x.interval.endTime.slice(5, 10)}=${x.value.int64Value || x.value.doubleValue}`).join(" ");
}
const out = [await serie("read"), await serie("write")];
out.forEach((l) => console.log(l));
console.log(`::notice title=Usage Firestore::${out.join(" || ")}`);
