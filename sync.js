// ============================================================
// sync.js — Parcours Bâtisseur
// Utilise EXACTEMENT le même projet Firebase qu'ABBA Life : mêmes comptes,
// même base de données. Un Bâtisseur peut s'inscrire ici OU sur ABBA Life, et
// utiliser le même e-mail / mot de passe sur les deux — pas de double inscription.
// ============================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut,
  createUserWithEmailAndPassword, updateProfile, sendPasswordResetEmail,
  reauthenticateWithCredential, EmailAuthProvider, updatePassword,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc as _setDoc, addDoc as _addDoc, deleteDoc as _deleteDoc, onSnapshot, serverTimestamp,
  enableIndexedDbPersistence, getDocFromCache, getDocFromServer, getDocsFromCache, collection, getDocs, query, where, updateDoc as _updateDoc, writeBatch as _writeBatch, increment, arrayUnion, orderBy, limit, waitForPendingWrites } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, ADMIN_EMAILS } from "./firebase-config.js";
import { nouveauNumero } from "./attestation.js";
import { initReseau } from "./reseau.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

try { enableIndexedDbPersistence(db); } catch (e) { /* déjà activé dans un autre onglet — sans gravité */ }

/* Hors connexion, Firestore garde l'écriture sur le téléphone mais ne la « confirme » qu'au retour du réseau.
   On ne fait donc pas attendre l'étudiant : après 1,5 s sans réseau, l'action continue (l'envoi se fera tout seul). */
const _delai = (ms) => new Promise((ok) => setTimeout(ok, ms));
const horsLigne = (p) => { if (typeof navigator !== "undefined" && navigator.onLine === false) { p.catch(() => {}); return Promise.race([p, _delai(1500)]); } return p; };
const setDoc = (...a) => horsLigne(_setDoc(...a));
const addDoc = (...a) => horsLigne(_addDoc(...a));
const updateDoc = (...a) => horsLigne(_updateDoc(...a));
const deleteDoc = (...a) => horsLigne(_deleteDoc(...a));
const writeBatch = (d) => { const b = _writeBatch(d); const c = b.commit.bind(b); b.commit = () => horsLigne(c()); return b; };

// Bandeau « pas de connexion / envoi en cours / tout est enregistré »
if (typeof document !== "undefined") {
  const lancer = () => initReseau({ attendreEcritures: () => waitForPendingWrites(db), estHorsLigne: () => navigator.onLine === false, langue: () => (window.I18N && window.I18N.lang) || "fr" });
  if (document.body) lancer(); else document.addEventListener("DOMContentLoaded", lancer);
}

/* Lecture ponctuelle qui ne casse pas hors connexion : on essaie d'abord le réseau, puis la copie gardée sur le téléphone ;
   s'il n'y a rien, on rend « rien trouvé » plutôt qu'une erreur. Les vraies erreurs (droits refusés…) restent des erreurs. */
const _horsReseau = (e) => (typeof navigator !== "undefined" && navigator.onLine === false) || /unavailable|offline|network|failed-precondition/i.test(String((e && (e.code || e.message)) || ""));
const _docVide = (ref) => ({ exists: () => false, data: () => undefined, id: ref.id, ref, metadata: { fromCache: true } });
async function lireDoc(ref) {
  try { return await getDoc(ref); } catch (e) {
    if (!_horsReseau(e)) throw e;
    try { return await getDocFromCache(ref); } catch (e2) { return _docVide(ref); }
  }
}
async function lireDocs(q) {
  try { return await getDocs(q); } catch (e) {
    if (!_horsReseau(e)) throw e;
    return await getDocsFromCache(q);
  }
}

function isAdminEmail(email) {
  return !!email && ADMIN_EMAILS.map(e => e.toLowerCase()).includes(String(email).toLowerCase());
}

/* ---------- AUTHENTIFICATION ----------
   Connexion, inscription (même compte et même fiche `users/{uid}` qu'ABBA Life)
   et mot de passe oublié. Après une inscription, l'accès au Parcours reste soumis
   à la validation d'un coordinateur (collection `enrollments`). */
let pendingSignUp = null;
async function logIn(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}
async function logOut() { await signOut(auth); }
function watchAuth(callback) {
  return onAuthStateChanged(auth, async (u) => {
    // Pendant une inscription, on attend que la fiche et la demande d'accès soient écrites
    if (pendingSignUp) { try { await pendingSignUp; } catch (e) {} }
    callback(u);
  });
}
// d = { prenom, nom, telephone, email, password, naissance (AAAA-MM-JJ), tuteurNom, tuteurTel }
async function signUp(d) {
  const run = (async () => {
    const prenom = (d.prenom || "").trim(), nomFam = (d.nom || "").trim();
    const full = (prenom + " " + nomFam).trim();
    const email = (d.email || "").trim();
    const cred = await createUserWithEmailAndPassword(auth, email, d.password);
    const uid = cred.user.uid;
    try { await updateProfile(cred.user, { displayName: full }); } catch (e) {}
    try {
      // Même structure qu'ABBA Life : `nom` = prénom + nom, plus des champs séparés pour Parcours
      await setDoc(doc(db, "users", uid), {
        nom: full, prenomSaisi: prenom, nomFamille: nomFam,
        telephone: (d.telephone || "").trim(), email, createdAt: serverTimestamp(), via: "parcours",
      }, { merge: true });
    } catch (e) { console.error("signUp users:", e); }
    let mineur = false, age = null;
    if (d.naissance) {
      const b = new Date(d.naissance + "T00:00:00"), t = new Date();
      age = t.getFullYear() - b.getFullYear() - ((t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate())) ? 1 : 0);
      mineur = age < 18;
    }
    try {
      await setDoc(doc(db, "users", uid, "priv", "contact"), {
        naissance: d.naissance || "", telephone: (d.telephone || "").trim(),
        tuteurNom: (d.tuteurNom || "").trim(), tuteurTel: (d.tuteurTel || "").trim(),
        updatedAt: serverTimestamp(),
      }, { merge: true });
    } catch (e) { console.error("signUp contact:", e); }
    // Pas de demande d'accès créée ici : elle se fait volontairement depuis l'accueil ABBA Bâtisseur.
    return cred.user;
  })();
  pendingSignUp = run;
  try { return await run; } finally { pendingSignUp = null; }
}
async function resetPassword(email) { await sendPasswordResetEmail(auth, (email || "").trim()); }

/* ---------- PROFIL (Réglages > Mon profil) ----------
   Identité et téléphone : `users/{uid}` (même fiche qu'ABBA Life).
   Naissance, adresse, WhatsApp, contact d'urgence… : `users/{uid}/priv/contact`
   (lisible par la personne, par les coordinateurs avec le droit « suivi » et par son correcteur). */
async function getContact(uid) {
  const snap = await lireDoc(doc(db, "users", uid, "priv", "contact"));
  return snap.exists() ? snap.data() : {};
}
/* Numéro de téléphone seul (écran obligatoire à l'entrée) : n'altère ni le nom ni le reste de la fiche. */
async function savePhone(uid, tel, whatsapp) {
  const t = String(tel || "").trim(), w = String(whatsapp || "").trim();
  await setDoc(doc(db, "users", uid), { telephone: t }, { merge: true });
  await setDoc(doc(db, "users", uid, "priv", "contact"), { telephone: t, ...(w ? { whatsapp: w } : {}), updatedAt: serverTimestamp() }, { merge: true });
  try { await setDoc(doc(db, "summaries", uid), { telephone: t, updatedAt: serverTimestamp() }, { merge: true }); } catch (e) { /* le résumé sera complété à la prochaine activité */ }
  return t;
}
async function saveProfil(uid, identite, contact) {
  const prenom = (identite.prenom || "").trim(), nomFam = (identite.nom || "").trim();
  const full = (prenom + " " + nomFam).trim();
  const tel = (identite.telephone || "").trim();
  await setDoc(doc(db, "users", uid), {
    nom: full, prenom: "", prenomSaisi: prenom, nomFamille: nomFam, telephone: tel,
  }, { merge: true });
  try { if (auth.currentUser && auth.currentUser.uid === uid) await updateProfile(auth.currentUser, { displayName: full }); } catch (e) {}
  await setDoc(doc(db, "users", uid, "priv", "contact"), { ...contact, telephone: tel, updatedAt: serverTimestamp() }, { merge: true });
  return { nom: full, telephone: tel };
}
async function changePassword(currentPassword, newPassword) {
  const u = auth.currentUser;
  if (!u || !u.email) throw new Error("no-user");
  await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, currentPassword));
  await updatePassword(u, newPassword);
}
// Toutes les données de la personne qu'elle a le droit de lire, pour téléchargement
async function exportMyData(uid) {
  const out = { exporteLe: new Date().toISOString(), uid };
  const lire = async (chemin, cle) => { try { const s = await getDoc(doc(db, ...chemin)); if (s.exists()) out[cle] = s.data(); } catch (e) {} };
  const liste = async (chemin, cle) => { try { const s = await getDocs(collection(db, ...chemin)); if (!s.empty) { out[cle] = {}; s.forEach((d) => { out[cle][d.id] = d.data(); }); } } catch (e) {} };
  await lire(["users", uid], "profil");
  await liste(["users", uid, "priv"], "prive");
  await liste(["users", uid, "months"], "mois");
  await lire(["summaries", uid], "resume");
  await lire(["enrollments", uid + "_parcours"], "demandeAcces");
  await lire(["liens", uid], "lienCorrecteur");
  await lire(["formation", uid], "formation");
  await liste(["formation", uid, "modules"], "modules");
  await liste(["formation", uid, "suivis"], "suivis");
  await liste(["formation", uid, "lecture"], "lectureBible");
  await liste(["formation", uid, "indispos"], "indisponibilites");
  await liste(["formation", uid, "revisions"], "revisions");
  await liste(["formation", uid, "echanges"], "echangesAvecCorrecteur");
  await liste(["formation", uid, "attestations"], "attestations");
  await liste(["formation", uid, "avis"], "avisSurLesModules");
  await liste(["formation", uid, "paiements"], "versements");
  return out;
}
/* ---------- ATTESTATIONS ET CERTIFICAT ---------- */
async function getAttestation(uid, key) {
  const s = await getDoc(doc(db, "formation", uid, "attestations", key));
  return s.exists() ? s.data() : null;
}
/* ---------- SIGNATURES DES COORDINATEURS ---------- */
// Une « version » de signature = un document figé dans /signatures (lisible par qui connaît son numéro, jamais modifiable).
// /signataires/{PAYS} indique la version actuelle du coordinateur national de ce pays. Un document délivré garde le numéro
// de la version signée ce jour-là : changer de signature plus tard ne modifie pas les anciens documents.
async function getSignature(id) {
  if (!id) return null;
  const s = await getDoc(doc(db, "signatures", String(id)));
  return s.exists() ? s.data() : null;
}
async function getSignataire(pays) {
  if (!/^[A-Z]{2}$/.test(pays || "")) return null;
  try { const s = await getDoc(doc(db, "signataires", pays)); return s.exists() ? s.data() : null; } catch (e) { return null; }
}
async function paysDe(uid) {          // pays inscrit dans le profil de l'étudiant (vide s'il n'est pas renseigné)
  try { const s = await getDoc(doc(db, "users", uid, "priv", "contact")); const p = s.exists() ? String(s.data().pays || "").toUpperCase() : ""; return /^[A-Z]{2}$/.test(p) ? p : ""; } catch (e) { return ""; }
}
async function sceauCoord(pays) {      // { pays, sigCoord } à ajouter au document, ou {} si ce pays n'a pas de coordinateur national signé
  const g = await getSignataire(pays);
  return g && g.sigId ? { pays, sigCoord: g.sigId } : {};
}
// Enregistre une nouvelle version de signature (image PNG déjà préparée) ; pour un coordinateur national, elle devient la signature du pays.
async function enregistrerSignature(email, p) {
  const e = lc(email);
  const ref = doc(collection(db, "signatures"));
  const data = { email: e, nom: String(p.nom || "").trim().slice(0, 100), fonction: String(p.fonction), pays: String(p.pays || ""), paysFr: String(p.paysFr || ""), paysEn: String(p.paysEn || ""), image: String(p.image), creeLe: serverTimestamp() };
  await setDoc(ref, data);
  if (data.fonction === "national" && /^[A-Z]{2}$/.test(data.pays)) await setDoc(doc(db, "signataires", data.pays), { sigId: ref.id, email: e, nom: data.nom, maj: serverTimestamp() });
  return ref.id;
}
// Fiche d'un coordinateur (réservé au coordinateur principal) : nom, type, pays, lieu ou mission, version de signature.
async function setCoordProfil(email, p) {
  const data = { nom: String(p.nom || "").trim().slice(0, 100), fonction: String(p.fonction || ""), pays: String(p.pays || ""), lieu: String(p.lieu || "").trim().slice(0, 120), mission: String(p.mission || "").trim().slice(0, 400) };
  if (p.sigId) data.sigId = String(p.sigId);
  await setDoc(doc(db, "admins", lc(email)), data, { merge: true });
}
// Renvoie l'attestation déjà délivrée, sinon la crée (document public de vérification + copie privée, en une seule opération)
async function creerAttestation(uid, key, rec) {
  const ex = await getAttestation(uid, key); if (ex) return ex;
  const numero = nouveauNumero();
  const base = { numero, type: rec.type, nom: String(rec.nom).trim(), titre: String(rec.titre), date: String(rec.date) };
  if (rec.mid) base.mid = String(rec.mid);
  Object.assign(base, await sceauCoord(rec.pays || await paysDe(uid)));
  const lot = writeBatch(db);
  lot.set(doc(db, "attestations", numero), { ...base, creeLe: serverTimestamp() });
  lot.set(doc(db, "formation", uid, "attestations", key), { ...base, creeLe: serverTimestamp() });
  await lot.commit();
  return base;
}
// Certificat de fin de formation délivré à quelqu'un qui n'a pas de compte dans l'application (formation suivie en présentiel ou en ligne)
async function creerCertificatManuel(nom, date, pays) {
  const n = String(nom || "").trim().replace(/\s+/g, " ");
  if (!n) throw new Error("nom manquant");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new Error("date invalide");
  const numero = nouveauNumero();
  const base = { numero, type: "parcours", nom: n.slice(0, 150), titre: "Parcours Bâtisseur — phase de formation", date: String(date), source: "manuel" };
  Object.assign(base, await sceauCoord(String(pays || "").toUpperCase()));
  await setDoc(doc(db, "attestations", numero), { ...base, creeLe: serverTimestamp() });
  return base;
}
async function listCertificats() {
  const snap = await getDocs(query(collection(db, "attestations"), orderBy("creeLe", "desc"), limit(300)));
  return snap.docs.map((d) => d.data());
}
async function revoquerCertificat(numero) { await deleteDoc(doc(db, "attestations", String(numero))); }
/* ---------- HISTORIQUE MENSUEL DE LA PROMOTION ---------- */
async function getRapportMois(mois) { const s = await getDoc(doc(db, "rapports", mois)); return s.exists() ? s.data() : null; }
async function saveRapportMois(mois, data) { await setDoc(doc(db, "rapports", mois), { ...data, mois, maj: serverTimestamp() }); }
async function listRapports() {
  const snap = await getDocs(query(collection(db, "rapports"), orderBy("mois", "desc"), limit(36)));
  return snap.docs.map((d) => d.data());
}
async function verifierAttestation(numero) {
  const s = await getDoc(doc(db, "attestations", String(numero || "").trim().toUpperCase()));
  return s.exists() ? s.data() : null;
}
/* ---------- AVIS SUR LES MODULES (questionnaire de satisfaction) ---------- */
async function loadAvisDe(uid) {
  const snap = await lireDocs(collection(db, "formation", uid, "avis"));
  return snap.docs.map((d) => ({ mid: d.id, ...d.data() }));
}
async function saveAvis(uid, mid, a) {
  await setDoc(doc(db, "formation", uid, "avis", String(mid)), { clarte: Number(a.clarte), utilite: Number(a.utilite), manque: String(a.manque || "").trim().slice(0, 500), maj: serverTimestamp() });
}
/* ---------- ÉCHANGES étudiant ↔ correcteur (par module) ---------- */
async function loadEchanges(uid) {
  const snap = await lireDocs(query(collection(db, "formation", uid, "echanges"), orderBy("date", "asc")));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
async function addEchange(uid, mid, de, texte) {
  const u = auth.currentUser; if (!u) throw new Error("non connecté");
  const t = String(texte || "").trim().slice(0, 1000); if (!t) return;
  await setDoc(doc(collection(db, "formation", uid, "echanges")), { mid: String(mid), de, texte: t, parUid: u.uid, date: serverTimestamp() });
}
// « Vu » : repère sans texte qui ferme l'échange (aucune réponse nécessaire)
async function addEchangeVu(uid, mid, de) {
  const u = auth.currentUser; if (!u) throw new Error("non connecté");
  await setDoc(doc(collection(db, "formation", uid, "echanges")), { mid: String(mid), de, texte: "", vu: true, parUid: u.uid, date: serverTimestamp() });
}
// Demande de suppression : un coordinateur la traite (les données de suivi appartiennent aussi à l'association)
async function requestDeletion(uid, nom, email) {
  await setDoc(doc(db, "deletionRequests", uid), { uid, nom: nom || "", email: email || "", status: "pending", requestedAt: serverTimestamp() });
}
async function getDeletionRequest(uid) {
  const s = await getDoc(doc(db, "deletionRequests", uid)); return s.exists() ? s.data() : null;
}
async function cancelDeletionRequest(uid) { await deleteDoc(doc(db, "deletionRequests", uid)); }
async function loadDeletionRequests() {
  const snap = await getDocs(collection(db, "deletionRequests"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}


/* ---------- NOTIFICATIONS PUSH (rappel quotidien en arrière-plan) ----------
   L'appareil s'enregistre dans `pushTokens/{uid}` ; une tâche GitHub Actions planifiée
   (scripts/envoyer-rappels.mjs) envoie le rappel à l'heure choisie via Firebase Cloud Messaging. */
const MSG_URL = "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js";
async function pushSupported() {
  try {
    if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) return false;
    const m = await import(MSG_URL);
    return await m.isSupported();
  } catch (e) { return false; }
}
// retourne { etat } : "ok" | "off" | "bloque" | "non-supporte" | "erreur"
async function registerPush(uid, opts) {
  const ref = doc(db, "pushTokens", uid);
  try {
    if (!opts.actif) {
      await setDoc(ref, { uid, actif: false, updatedAt: serverTimestamp() }, { merge: true });
      return { etat: "off" };
    }
    if (!(await pushSupported())) return { etat: "non-supporte" };
    if (Notification.permission === "default" && opts.demander) { try { await Notification.requestPermission(); } catch (e) {} }
    if (Notification.permission !== "granted") return { etat: "bloque" };
    const m = await import(MSG_URL);
    const reg = await navigator.serviceWorker.ready;
    const token = await m.getToken(m.getMessaging(app), { serviceWorkerRegistration: reg });
    if (!token) return { etat: "erreur" };
    let fuseau = "Africa/Porto-Novo";
    try { fuseau = Intl.DateTimeFormat().resolvedOptions().timeZone || fuseau; } catch (e) {}
    await setDoc(ref, {
      uid, actif: true, heure: opts.heure || "20:00", fuseau, langue: opts.langue || "fr",
      tokens: arrayUnion(token), updatedAt: serverTimestamp(),
    }, { merge: true });
    return { etat: "ok" };
  } catch (e) {
    console.error("registerPush:", e);
    return { etat: "erreur" };
  }
}

async function getUserProfile(uid) {
  const snap = await lireDoc(doc(db, "users", uid));
  return snap.exists() ? snap.data() : null;
}

/* ---------- COORDINATEURS (même liste que sur ABBA Life) ---------- */
function watchAdmins(callback) {
  return onSnapshot(collection(db, "admins"), (snap) => {
    callback(snap.docs.map(d => d.id));
  }, (err) => console.error("watchAdmins:", err));
}

/* ---------- COORDINATEURS & BLOCAGE DU PARCOURS ---------- */
const DROITS = ["apercu", "suivi", "corrections", "presences", "binomes", "paiements", "diagnostic"];
// Liste complète des coordinateurs avec leurs droits : { email: données }
function watchAdminsData(callback) {
  return onSnapshot(collection(db, "admins"), (snap) => {
    const map = {};
    snap.docs.forEach(d => { map[d.id.toLowerCase()] = d.data(); });
    callback(map);
  }, (err) => console.error("watchAdminsData:", err));
}
// Droits d'un coordinateur. Le principal a tout. Un coordinateur sans réglage de droits garde tout sauf l'aperçu ;
// un coordinateur ajouté depuis Parcours commence sans aucun droit.
function droitsDe(email, map) {
  const e = String(email || "").toLowerCase(), principal = isAdminEmail(e), d = (map || {})[e];
  const out = { principal, admin: principal || !!d, coordinateurs: principal };
  DROITS.forEach(k => { out[k] = principal || (!!d && (d.droits ? d.droits[k] === true : (k !== "apercu" && k !== "paiements" && k !== "diagnostic"))); });
  return out;
}
async function addAdmin(email, byEmail) {
  const droits = {}; DROITS.forEach(k => { droits[k] = false; });
  await setDoc(doc(db, "admins", lc(email)), { addedBy: lc(byEmail), addedAt: serverTimestamp(), droits });
}
async function setDroits(email, droits) {
  await setDoc(doc(db, "admins", lc(email)), { droits }, { merge: true });
}
async function removeAdmin(email) { await deleteDoc(doc(db, "admins", lc(email))); }
async function setBloque(uid, data) {
  await setDoc(doc(db, "formation", uid), { bloque: data }, { merge: true });
}

/* ---------- MODULES DU PARCOURS BÂTISSEUR ---------- */
function watchModulesConfig(callback) {
  return onSnapshot(doc(db, "config", "modules"), (snap) => {
    callback(snap.exists() ? snap.data().list : null);
  }, (err) => console.error("watchModulesConfig:", err));
}
async function saveModulesConfig(list) {
  await setDoc(doc(db, "config", "modules"), { list, updatedAt: serverTimestamp() });
}
function watchParcours(uid, callback) {
  return onSnapshot(doc(db, "users", uid, "priv", "parcours"), (snap) => {
    callback(snap.exists() ? (snap.data().modulesTermines || []) : []);
  }, (err) => console.error("watchParcours:", err));
}
async function saveParcours(uid, modulesTermines) {
  await setDoc(doc(db, "users", uid, "priv", "parcours"), { modulesTermines });
}

/* ---------- RÉSUMÉ POUR LES COORDINATEURS (même document que sur ABBA Life) ---------- */
async function loadAllSummaries() {
  const snap = await getDocs(collection(db, "summaries"));
  return snap.docs.map(d => ({ uid: d.id, ...d.data() }));
}
/* Seules les personnes dont le coordinateur a validé l'accès au Parcours (inscription « active ») :
   un simple compte (ABBA Life) ou une demande en attente n'apparaît jamais dans les listes de Coordination. */
async function loadAllSummariesValidees() {
  const [snap, ins] = await Promise.all([getDocs(collection(db, "summaries")), getDocs(collection(db, "enrollments"))]);
  const valides = {};
  ins.docs.forEach(d => {
    const e = d.data();
    if (e.app === "parcours" && e.status === "active") {
      const r = e.reviewedAt;
      valides[String(e.uid || d.id.replace(/_parcours$/, ""))] = { approuveLe: r && typeof r.toMillis === "function" ? r.toMillis() : 0, telInscription: String(e.telephone || "").trim() };
    }
  });
  return snap.docs.map(d => ({ uid: d.id, ...d.data() })).filter(x => valides[String(x.uid)]).map(x => ({ ...x, ...valides[String(x.uid)] }));
}
async function saveModulesSummary(uid, summary) {
  await setDoc(doc(db, "summaries", uid), { ...summary, updatedAt: serverTimestamp() }, { merge: true });
}

/* ---------- BINÔMES (accountability) ----------
   Le coordinateur relie deux Bâtisseurs (par e-mail). Chacun tient SA fiche
   (visible en lecture seule par l'autre) — sauf le "geste du mois", qui reste
   strictement privé (stocké ailleurs, jamais lisible par le binôme).
   Chaque membre garde un pointeur vers son binôme dans son espace privé —
   plus simple et plus fiable qu'une recherche dans toute la collection. */
function binomeId(email1, email2) {
  return [email1.trim().toLowerCase(), email2.trim().toLowerCase()].sort().join("__");
}
async function createBinome(m1, m2, createdByEmail) {
  // m1/m2 = { email, uid }
  const id = binomeId(m1.email, m2.email);
  await setDoc(doc(db, "binomes", id), {
    membre1: m1.email.trim().toLowerCase(),
    membre2: m2.email.trim().toLowerCase(),
    createdBy: createdByEmail,
    createdAt: serverTimestamp(),
    fiches: {},
  });
  await Promise.all([
    setDoc(doc(db, "users", m1.uid, "priv", "binome"), { pairId: id }),
    setDoc(doc(db, "users", m2.uid, "priv", "binome"), { pairId: id }),
  ]);
}
async function deleteBinome(pairId, uid1, uid2) {
  await deleteDoc(doc(db, "binomes", pairId));
  const cleanups = [];
  if (uid1) cleanups.push(deleteDoc(doc(db, "users", uid1, "priv", "binome")).catch(() => {}));
  if (uid2) cleanups.push(deleteDoc(doc(db, "users", uid2, "priv", "binome")).catch(() => {}));
  await Promise.all(cleanups);
}
async function loadAllBinomes() {
  const snap = await getDocs(collection(db, "binomes"));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}
async function findMyBinome(myUid) {
  // L'identifiant du binôme est aussi gardé sur le téléphone : le chat s'ouvre même sans connexion.
  const cle = "abba_binome_" + myUid;
  let pairId = null;
  try {
    const p = await lireDoc(doc(db, "users", myUid, "priv", "binome"));
    if (p.exists() && p.data().pairId) pairId = p.data().pairId;
    else if (!(p.metadata && p.metadata.fromCache && typeof navigator !== "undefined" && navigator.onLine === false)) { try { localStorage.removeItem(cle); } catch (e) {} return null; }
  } catch (e) { /* on retombe sur la copie du téléphone */ }
  if (!pairId) { try { pairId = localStorage.getItem(cle) || null; } catch (e) {} }
  if (!pairId) return null;
  try { localStorage.setItem(cle, pairId); } catch (e) {}
  const pairSnap = await lireDoc(doc(db, "binomes", pairId));
  return { id: pairId, ...(pairSnap.exists() ? pairSnap.data() : {}) };
}
function watchBinome(pairId, callback) {
  return onSnapshot(doc(db, "binomes", pairId), (snap) => {
    callback(snap.exists() ? { id: snap.id, ...snap.data() } : null);
  }, (err) => console.error("watchBinome:", err));
}
// Chacun n'écrit que dans SA propre clé — la fusion Firestore préserve la fiche de l'autre.
async function saveMyFiche(pairId, myEmail, content) {
  const key = myEmail.trim().toLowerCase();
  await setDoc(doc(db, "binomes", pairId), {
    fiches: { [key]: { ...content, updatedAt: serverTimestamp() } },
  }, { merge: true });
}

// Progression visible par le binôme : chacun n'écrit que SA propre entrée
async function saveMyProgress(pairId, myEmail, data) {
  const key = myEmail.trim().toLowerCase();
  await setDoc(doc(db, "binomes", pairId), {
    progress: { [key]: { ...data, updatedAt: serverTimestamp() } },
  }, { merge: true });
}

/* ---------- DISCUSSION DU BINÔME (privée : les règles Firestore n'ouvrent la lecture qu'aux deux membres) ---------- */
function watchBinomeMessages(pairId, callback) {
  const q = query(collection(db, "binomes", pairId, "messages"), orderBy("creeLe", "desc"), limit(150));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })).reverse());
  }, (err) => { console.error("watchBinomeMessages:", err); callback(null); });
}
async function sendBinomeMessage(pairId, myEmail, texte) {
  const t = String(texte || "").trim().slice(0, 1000);
  if (!t) return;
  await addDoc(collection(db, "binomes", pairId, "messages"), { de: myEmail.trim().toLowerCase(), texte: t, creeLe: serverTimestamp() });
}
async function deleteBinomeMessage(pairId, msgId) {
  await deleteDoc(doc(db, "binomes", pairId, "messages", msgId));
}

/* ---------- GESTE DU MOIS (strictement privé — jamais visible par le binôme) ---------- */
function watchMyGeste(uid, callback) {
  return onSnapshot(doc(db, "users", uid, "priv", "binomeGeste"), (snap) => {
    callback(snap.exists() ? (snap.data().gesteDuMois || "") : "");
  }, (err) => console.error("watchMyGeste:", err));
}
async function saveMyGeste(uid, gesteDuMois) {
  await setDoc(doc(db, "users", uid, "priv", "binomeGeste"), { gesteDuMois });
}

/* ---------- ZONES DE CARACTÈRE (auto-évaluation mensuelle) ---------- */
// Liste partagée des 6 zones (comme les modules), modifiable par les coordinateurs
function watchZonesConfig(callback) {
  return onSnapshot(doc(db, "config", "zones"), (snap) => {
    callback(snap.exists() ? snap.data().list : null);
  }, (err) => console.error("watchZonesConfig:", err));
}
async function saveZonesConfig(list) {
  await setDoc(doc(db, "config", "zones"), { list, updatedAt: serverTimestamp() });
}
// Mon évaluation personnelle, un objet par mois (AAAA-MM) — strictement privé
function watchMyZones(uid, callback) {
  return onSnapshot(doc(db, "users", uid, "priv", "zones"), (snap) => {
    callback(snap.exists() ? (snap.data().parMois || {}) : {});
  }, (err) => console.error("watchMyZones:", err));
}
async function saveMyZonesMonth(uid, monthKey, evaluation) {
  await setDoc(doc(db, "users", uid, "priv", "zones"), {
    parMois: { [monthKey]: { ...evaluation, updatedAt: serverTimestamp() } },
  }, { merge: true });
}

// Exercices choisis par zone de caractère, mois par mois
function watchZonesPlan(uid, callback) {
  return onSnapshot(doc(db, "users", uid, "priv", "zonesExercices"), (snap) => {
    callback(snap.exists() ? (snap.data().parMois || {}) : {});
  }, (err) => console.error("watchZonesPlan:", err));
}
async function saveZonesPlan(uid, monthKey, partial) {
  await setDoc(doc(db, "users", uid, "priv", "zonesExercices"), {
    parMois: { [monthKey]: { ...partial, updatedAt: serverTimestamp() } },
  }, { merge: true });
}

/* ---------- DIMENSIONS (Physique, Profession) — objectif libre du mois ---------- */
// docKey = "physique" ou "profession"
function watchMyDimension(uid, docKey, callback) {
  return onSnapshot(doc(db, "users", uid, "priv", docKey), (snap) => {
    callback(snap.exists() ? (snap.data().parMois || {}) : {});
  }, (err) => console.error("watchMyDimension:" + docKey, err));
}
async function saveMyDimensionMonth(uid, docKey, monthKey, data) {
  await setDoc(doc(db, "users", uid, "priv", docKey), {
    parMois: { [monthKey]: { ...data, updatedAt: serverTimestamp() } },
  }, { merge: true });
}

/* ---------- PRÉSENCE AUX SÉANCES (marquée par le coordinateur uniquement) ---------- */
function watchSeances(callback) {
  return onSnapshot(collection(db, "seances"), (snap) => {
    const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    list.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    callback(list);
  }, (err) => console.error("watchSeances:", err));
}
async function createSeance(titre, date, createdByEmail) {
  const ref = doc(collection(db, "seances"));
  await setDoc(ref, { titre, date, createdBy: createdByEmail, createdAt: serverTimestamp(), presences: {} });
}
async function createProgramme(titre, date, heure, note, createdByEmail) {
  const ref = doc(collection(db, "seances"));
  await setDoc(ref, { programme: true, titre, date, heure, note: note || "", createdBy: createdByEmail, createdAt: serverTimestamp(), presences: {} });
}
async function deleteSeance(seanceId) {
  await deleteDoc(doc(db, "seances", seanceId));
}
async function markPresence(seanceId, uid, nom, present) {
  await setDoc(doc(db, "seances", seanceId), {
    presences: { [uid]: { present, nom } },
  }, { merge: true });
}

/* ---------- MON PROFIL DE FORMATION (MBTI, dons spirituels) ----------
   Visible par le coordinateur (comme c'était déjà le cas par WhatsApp) —
   contrairement aux zones/dimensions, ce n'est pas une lutte personnelle. */
function watchMyProfilFormation(uid, callback) {
  return onSnapshot(doc(db, "users", uid, "priv", "profilFormation"), (snap) => {
    callback(snap.exists() ? snap.data() : {});
  }, (err) => console.error("watchMyProfilFormation:", err));
}
async function saveMyProfilFormation(uid, data) {
  await setDoc(doc(db, "users", uid, "priv", "profilFormation"), data, { merge: true });
}

/* ── Enrollment — accès contrôlé ──────────────────────────────
   Clé Firestore : /enrollments/{uid}_{app}
   status : "pending" | "active" | "refused"             */
async function getMyEnrollment(uid, app) {
  // Le dernier état connu est gardé sur le téléphone : hors connexion, un étudiant validé n'est jamais renvoyé vers la demande d'accès.
  const cle = "abba_acces_" + uid + "_" + app;
  const ref = doc(db, "enrollments", uid + "_" + app);
  const snap = await lireDoc(ref);
  if (snap.exists()) { try { localStorage.setItem(cle, String(snap.data().status || "")); } catch (e) {} return snap.data(); }
  if (snap.metadata && snap.metadata.fromCache) {
    // Réponse du téléphone seulement : le serveur n'a pas pu être joint, donc on ne SAIT PAS si une demande existe.
    let connu = ""; try { connu = localStorage.getItem(cle) || ""; } catch (e) {}
    // L'accueil ABBA Bâtisseur (même site) garde aussi le dernier état connu : on s'en sert si l'accès y était validé.
    if (!connu && app === "parcours") { try { const h = JSON.parse(localStorage.getItem("abba_etat_" + uid) || "{}"); if (h.phase1 === "active") connu = "active"; } catch (e) {} }
    if (connu) return { status: connu };
    // Aucun souvenir sur ce téléphone : on réessaie auprès du serveur avant de conclure quoi que ce soit.
    for (const attente of [1500, 3500]) {
      await new Promise((r) => setTimeout(r, attente));
      try {
        const s2 = await getDocFromServer(ref);
        if (s2.exists()) { try { localStorage.setItem(cle, String(s2.data().status || "")); } catch (e) {} return s2.data(); }
        return null; // le serveur a répondu : il n'y a vraiment aucune demande
      } catch (e) { /* toujours injoignable : on réessaie */ }
    }
    return { status: "inconnu" }; // vérification impossible pour l'instant (jamais traité comme « aucune demande »)
  }
  return null;
}
async function requestEnrollment(uid, app, nom, prenom, email) {
  const key = uid + "_" + app;
  const existing = await getDoc(doc(db, "enrollments", key));
  if (existing.exists()) return;
  await setDoc(doc(db, "enrollments", key), {
    uid, app, nom: nom || "", prenom: prenom || "", email: email || "",
    status: "pending", requestedAt: serverTimestamp(),
    reviewedBy: null, reviewedAt: null,
  });
}
function watchAllEnrollments(app, callback) {
  return onSnapshot(collection(db, "enrollments"), (snap) => {
    callback(snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(e => e.app === app));
  }, (err) => console.error("watchAllEnrollments:", err));
}
async function reviewEnrollment(uid, app, status, reviewerEmail) {
  const ref = doc(db, "enrollments", uid + "_" + app);
  let avant = "";
  try { const s = await getDoc(ref); avant = s.exists() ? s.data().status : ""; } catch (e) {}
  await setDoc(ref, { status, reviewedBy: reviewerEmail, reviewedAt: serverTimestamp() }, { merge: true });
  // Un nouvel étudiant (demande en attente) reçoit un compte de paiement de 5 000 F ; la cohorte d'avant n'est pas touchée.
  if (app === "parcours" && status === "active" && (avant === "pending" || avant === "")) {
    try {
      const c = doc(db, "formation", uid, "compte", "paiement");
      if (!(await getDoc(c)).exists()) await setDoc(c, { actif: true, total: 5000, paye: 0, creeLe: new Date().toISOString(), updatedAt: serverTimestamp() });
    } catch (e) { console.warn("compte de paiement non créé :", e); }
  }
}

/* ── Paiements : compte (total, payé), versements, déclarations ── */
const compteRef = (uid) => doc(db, "formation", uid, "compte", "paiement");
const listeDe = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data() }));
function watchCompte(uid, cb) { return onSnapshot(compteRef(uid), (s) => cb(s.exists() ? s.data() : null), (e) => console.error("watchCompte:", e)); }
function watchPaiements(uid, cb) { return onSnapshot(collection(db, "formation", uid, "paiements"), (s) => cb(listeDe(s)), (e) => console.error("watchPaiements:", e)); }
function watchDeclarations(uid, cb) { return onSnapshot(collection(db, "formation", uid, "declarations"), (s) => cb(listeDe(s)), (e) => console.error("watchDeclarations:", e)); }
function watchConfigPaiement(cb) { return onSnapshot(doc(db, "config", "paiement"), (s) => cb(s.exists() ? s.data() : null), () => cb(null)); }
async function loadCompte(uid) { const s = await lireDoc(compteRef(uid)); return s.exists() ? s.data() : null; }
async function loadPaiements(uid) { return listeDe(await lireDocs(collection(db, "formation", uid, "paiements"))); }
async function loadDeclarations(uid) { return listeDe(await lireDocs(collection(db, "formation", uid, "declarations"))); }
async function addDeclaration(uid, data) {
  await setDoc(doc(collection(db, "formation", uid, "declarations")), { montant: data.montant, mode: data.mode, reference: data.reference || "", statut: "attente", creeLe: data.creeLe, updatedAt: serverTimestamp() });
}
async function enregistrerPaiement(uid, p, declId) {
  const ref = doc(collection(db, "formation", uid, "paiements")), batch = writeBatch(db), cref = compteRef(uid);
  const iso = new Date().toISOString(), montant = Number(p.montant);
  const recuNum = "ABBA-" + String(p.date || iso.slice(0, 10)).replace(/-/g, "") + "-" + ref.id.slice(0, 4).toUpperCase();
  if (!(await getDoc(cref)).exists()) batch.set(cref, { actif: true, total: 5000, paye: montant, creeLe: iso, updatedAt: serverTimestamp() });
  else batch.update(cref, { paye: increment(montant), updatedAt: serverTimestamp() });
  batch.set(ref, { montant, mode: p.mode, reference: p.reference || "", date: p.date || iso.slice(0, 10), note: p.note || "", recuNum, parEmail: lc(p.parEmail), creeLe: iso, ...(declId ? { declId } : {}), updatedAt: serverTimestamp() });
  if (declId) batch.update(doc(db, "formation", uid, "declarations", declId), { statut: "valide", traitePar: lc(p.parEmail), traiteLe: iso, updatedAt: serverTimestamp() });
  await batch.commit();
  return ref.id;
}
async function annulerPaiement(uid, pid, montant, par) {
  const batch = writeBatch(db), iso = new Date().toISOString();
  batch.update(doc(db, "formation", uid, "paiements", pid), { annule: true, annulePar: lc(par), annuleLe: iso, updatedAt: serverTimestamp() });
  batch.update(compteRef(uid), { paye: increment(-Number(montant)), updatedAt: serverTimestamp() });
  await batch.commit();
}
async function traiterDeclaration(uid, did, statut, par) {
  await updateDoc(doc(db, "formation", uid, "declarations", did), { statut, traitePar: lc(par), traiteLe: new Date().toISOString(), updatedAt: serverTimestamp() });
}
async function activerCompte(uid) {
  if (!(await getDoc(compteRef(uid))).exists()) await setDoc(compteRef(uid), { actif: true, total: 5000, paye: 0, creeLe: new Date().toISOString(), updatedAt: serverTimestamp() });
}
async function setTarif(uid, total, note, par) {
  const cref = compteRef(uid);
  if (!(await getDoc(cref)).exists()) await setDoc(cref, { actif: true, total, paye: 0, note: note || "", majPar: lc(par), creeLe: new Date().toISOString(), updatedAt: serverTimestamp() });
  else await updateDoc(cref, { total, note: note || "", majPar: lc(par), updatedAt: serverTimestamp() });
}
/* ── Fonds de solidarité : dons anonymes qui couvrent les frais d'un Bâtisseur sans moyens ── */
const fondsRef = () => doc(db, "config", "solidarite");
async function addDon(uid, d) {
  await setDoc(doc(collection(db, "solidarite")), { uid, nom: d.nom || "", montant: d.montant, mode: d.mode, reference: d.reference || "", statut: "attente", creeLe: d.creeLe, updatedAt: serverTimestamp() });
}
async function loadMesDons(uid) { return listeDe(await lireDocs(query(collection(db, "solidarite"), where("uid", "==", uid)))); }
async function loadDonsAttente() { return listeDe(await getDocs(query(collection(db, "solidarite"), where("statut", "==", "attente")))); }
async function loadFonds() { const s = await lireDoc(fondsRef()); return s.exists() ? s.data() : { solde: 0, totalRecu: 0, totalAffecte: 0 }; }
async function confirmerDon(did, montant, par) {
  const batch = writeBatch(db), iso = new Date().toISOString();
  batch.update(doc(db, "solidarite", did), { statut: "valide", traitePar: lc(par), traiteLe: iso, recuNum: "DON-" + iso.slice(0, 10).replace(/-/g, "") + "-" + did.slice(0, 4).toUpperCase(), updatedAt: serverTimestamp() });
  batch.set(fondsRef(), { solde: increment(Number(montant)), totalRecu: increment(Number(montant)), updatedAt: serverTimestamp() }, { merge: true });
  await batch.commit();
}
async function refuserDon(did, par) { await updateDoc(doc(db, "solidarite", did), { statut: "refuse", traitePar: lc(par), traiteLe: new Date().toISOString(), updatedAt: serverTimestamp() }); }
async function affecterSolidarite(uid, montant, par) {
  const m = Number(montant);
  if (!((await loadFonds()).solde >= m)) throw new Error("fonds-insuffisant");
  const ref = doc(collection(db, "formation", uid, "paiements")), cref = compteRef(uid), batch = writeBatch(db), iso = new Date().toISOString();
  const recuNum = "ABBA-" + iso.slice(0, 10).replace(/-/g, "") + "-" + ref.id.slice(0, 4).toUpperCase();
  if (!(await getDoc(cref)).exists()) batch.set(cref, { actif: true, total: 5000, paye: m, creeLe: iso, updatedAt: serverTimestamp() });
  else batch.update(cref, { paye: increment(m), updatedAt: serverTimestamp() });
  batch.set(ref, { montant: m, mode: "solidarite", reference: "", date: iso.slice(0, 10), note: "Fonds de solidarité", recuNum, parEmail: lc(par), creeLe: iso, updatedAt: serverTimestamp() });
  batch.set(fondsRef(), { solde: increment(-m), totalAffecte: increment(m), updatedAt: serverTimestamp() }, { merge: true });
  await batch.commit();
  return ref.id;
}
async function setInstructions(texte, par) {
  await setDoc(doc(db, "config", "paiement"), { instructions: texte, majPar: lc(par), updatedAt: serverTimestamp() }, { merge: true });
}

/* ============================================================
   FORMATION EN AUTONOMIE : correcteurs, liens, progression
   ============================================================ */
const lc = (s) => String(s || "").trim().toLowerCase();

// Correcteurs (liste gérée par le coordinateur)
function watchCorrecteurs(callback) {
  return onSnapshot(collection(db, "correcteurs"), (snap) => {
    callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  }, (err) => console.error("watchCorrecteurs:", err));
}
async function addCorrecteur(email, nom, byEmail) {
  await setDoc(doc(db, "correcteurs", lc(email)), { email: lc(email), nom: nom || "", addedBy: byEmail, addedAt: serverTimestamp() });
}
async function removeCorrecteur(email) { await deleteDoc(doc(db, "correcteurs", lc(email))); }
async function amICorrecteur(email) {
  try { return (await getDoc(doc(db, "correcteurs", lc(email)))).exists(); } catch (e) { return false; }
}

// Liens étudiant -> correcteur
async function setLien(uid, data) {
  await setDoc(doc(db, "liens", uid), { uid, ...data, correcteurEmail: lc(data.correcteurEmail), updatedAt: serverTimestamp() });
}
async function deleteLien(uid) { await deleteDoc(doc(db, "liens", uid)); }
// Le numéro de l'étudiant est copié dans son lien : son correcteur peut le lire pour le prévenir sur WhatsApp
async function completerTelLien(uid, tel) { await setDoc(doc(db, "liens", uid), { telephone: String(tel || "").trim() }, { merge: true }); }
async function loadAllLiens() {
  const snap = await getDocs(collection(db, "liens"));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}
async function getMyLien(uid) {
  try { const s = await lireDoc(doc(db, "liens", uid)); return s.exists() ? s.data() : null; } catch (e) { return null; }
}
async function loadMyStudents(email) {
  const snap = await getDocs(query(collection(db, "liens"), where("correcteurEmail", "==", lc(email))));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

// Progression de formation d'un étudiant
function watchFormationMeta(uid, callback) {
  return onSnapshot(doc(db, "formation", uid), (snap) => {
    callback(snap.exists() ? snap.data() : {});
  }, (err) => { console.error("watchFormationMeta:", err); callback({}); });
}
// Parcours libre : l'élève n'est plus retenu par les exercices de plusieurs jours (réservé aux coordinateurs ayant le droit « suivi »)
async function setRythmeLibre(uid, actif) {
  await setDoc(doc(db, "formation", uid), { rythmeLibre: !!actif, updatedAt: serverTimestamp() }, { merge: true });
}
async function setAcquis(uid, acquis, extra) {
  await setDoc(doc(db, "formation", uid), { acquis, ...(extra || {}), updatedAt: serverTimestamp() }, { merge: true });
}
function watchFormationModules(uid, callback) {
  return onSnapshot(collection(db, "formation", uid, "modules"), (snap) => {
    const map = {};
    snap.docs.forEach(d => { map[d.id] = d.data(); });
    callback(map);
  }, (err) => console.error("watchFormationModules:", err));
}
async function saveModulePart(uid, mid, partial) {
  await setDoc(doc(db, "formation", uid, "modules", mid), { ...partial, updatedAt: serverTimestamp() }, { merge: true });
}
async function loadStudentModules(uid) {
  const snap = await lireDocs(collection(db, "formation", uid, "modules"));
  const map = {};
  snap.docs.forEach(d => { map[d.id] = d.data(); });
  return map;
}
async function reviewFiche(uid, mid, status, comment, byEmail) {
  await updateDoc(doc(db, "formation", uid, "modules", mid), {
    ficheStatus: status, correctorComment: comment || "", validatedBy: lc(byEmail), validatedAt: serverTimestamp(),
  });
}

// Suivis quotidiens (exercices sur plusieurs jours)
function watchSuivis(uid, callback) {
  return onSnapshot(collection(db, "formation", uid, "suivis"), (snap) => {
    const map = {};
    snap.docs.forEach(d => { map[d.id] = d.data(); });
    callback(map);
  }, (err) => console.error("watchSuivis:", err));
}
async function startSuivi(uid, id, data) {
  const ref = doc(db, "formation", uid, "suivis", id);
  const snap = await lireDoc(ref);
  if (snap.exists()) return;
  await setDoc(ref, { ...data, done: {}, notes: {}, updatedAt: serverTimestamp() });
}
async function updateSuivi(uid, id, partial) {
  await updateDoc(doc(db, "formation", uid, "suivis", id), { ...partial, updatedAt: serverTimestamp() });
}
function watchIndispos(uid, callback) {
  return onSnapshot(collection(db, "formation", uid, "indispos"), (snap) => {
    const map = {};
    snap.docs.forEach(d => { map[d.id] = d.data(); });
    callback(map);
  }, (err) => console.error("watchIndispos:", err));
}
async function addIndispo(uid, data) {
  const ref = doc(collection(db, "formation", uid, "indispos"));
  await setDoc(ref, { ...data, updatedAt: serverTimestamp() });
  return ref.id;
}
async function updateIndispo(uid, id, partial) {
  await updateDoc(doc(db, "formation", uid, "indispos", id), { ...partial, updatedAt: serverTimestamp() });
}
function watchRevisions(uid, callback) {
  return onSnapshot(collection(db, "formation", uid, "revisions"), (snap) => {
    const map = {};
    snap.docs.forEach(d => { map[d.id] = d.data(); });
    callback(map);
  }, (err) => console.error("watchRevisions:", err));
}
async function saveRevision(uid, mid, partial) {
  await setDoc(doc(db, "formation", uid, "revisions", mid), { ...partial, updatedAt: serverTimestamp() }, { merge: true });
}
async function setSuiviForce(uid, actif) {
  await setDoc(doc(db, "formation", uid), { suiviForce: !!actif }, { merge: true });
}
function watchLecture(uid, planId, callback) {
  return onSnapshot(doc(db, "formation", uid, "lecture", planId), (snap) => callback(snap.exists() ? snap.data() : null),
    (err) => console.error("watchLecture:", err));
}
async function saveLecture(uid, planId, data) {
  await setDoc(doc(db, "formation", uid, "lecture", planId), { ...data, updatedAt: serverTimestamp() });
}
async function loadStudentLecture(uid, planId = "nt-180") {
  const snap = await lireDoc(doc(db, "formation", uid, "lecture", planId));
  return snap.exists() ? snap.data() : null;
}
async function loadStudentIndispos(uid) {
  const snap = await lireDocs(collection(db, "formation", uid, "indispos"));
  const map = {};
  snap.docs.forEach(d => { map[d.id] = d.data(); });
  return map;
}
async function loadStudentSuivis(uid) {
  const snap = await lireDocs(collection(db, "formation", uid, "suivis"));
  const map = {};
  snap.docs.forEach(d => { map[d.id] = d.data(); });
  return map;
}

/* ---------- JOURNAL DES ACTIONS SENSIBLES ----------
   Chaque action importante d'un coordinateur ou d'un correcteur laisse une ligne (qui, quoi, sur qui, quand).
   Une ligne ne peut plus être modifiée ni effacée ensuite (règles Firestore). Lecture : coordinateur principal. */
async function journaliser(action, cible, detail) {
  try {
    const u = auth.currentUser; if (!u || !u.email) return;
    await setDoc(doc(collection(db, "journal")), {
      action: String(action).slice(0, 60), cible: String(cible == null ? "" : cible).slice(0, 160), detail: String(detail == null ? "" : detail).slice(0, 300),
      par: String(u.email).toLowerCase(), parUid: u.uid, date: serverTimestamp(),
    });
  } catch (e) { console.warn("journal :", e && (e.code || e.message)); }
}
async function loadJournal(n) {
  const snap = await getDocs(query(collection(db, "journal"), orderBy("date", "desc"), limit(n || 150)));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}
const currentEmail = () => (auth.currentUser && auth.currentUser.email) || "";
// Enveloppe : exécute l'action, puis la note au journal (le journal ne bloque jamais l'action).
const L = (fn, action, f) => async (...a) => { const r = await fn(...a); let x = []; try { x = f(...a, r) || []; } catch (e) {} journaliser(action, x[0], x[1]); return r; };
const droitsActifs = (d) => Object.keys(d || {}).filter(k => d[k] === true).join(", ") || "aucun";
const ajoutes = {
  addAdmin: L(addAdmin, "coordinateur_ajoute", (email) => [email]),
  removeAdmin: L(removeAdmin, "coordinateur_retire", (email) => [email]),
  setDroits: L(setDroits, "droits_modifies", (email, d) => [email, droitsActifs(d)]),
  setBloque: L(setBloque, "acces_bloque_modifie", (uid, data) => [uid, data && data.actif ? "Accès bloqué" + (data.motif ? " — " + data.motif : "") : "Accès débloqué"]),
  saveModulesConfig: L(saveModulesConfig, "modules_ouverts_modifies", () => ["config/modules"]),
  createBinome: L(createBinome, "binome_cree", (m1, m2) => [(m1.email || m1) + " + " + (m2.email || m2)]),
  deleteBinome: L(deleteBinome, "binome_supprime", (pairId) => [pairId]),
  deleteSeance: L(deleteSeance, "seance_supprimee", (id) => [id]),
  reviewEnrollment: L(reviewEnrollment, "inscription_revue", (uid, app, status) => [uid, app + " : " + status]),
  enregistrerPaiement: L(enregistrerPaiement, "paiement_enregistre", (uid, p) => [uid, p.montant + " F · " + p.mode]),
  annulerPaiement: L(annulerPaiement, "paiement_annule", (uid, pid, montant) => [uid, montant + " F"]),
  traiterDeclaration: L(traiterDeclaration, "declaration_traitee", (uid, did, statut) => [uid, statut]),
  activerCompte: L(activerCompte, "compte_paiement_active", (uid) => [uid]),
  setTarif: L(setTarif, "tarif_modifie", (uid, total) => [uid, total + " F"]),
  setInstructions: L(setInstructions, "instructions_paiement_modifiees", () => ["config/paiement"]),
  confirmerDon: L(confirmerDon, "don_confirme", (did, montant) => [did, montant + " F"]),
  refuserDon: L(refuserDon, "don_refuse", (did) => [did]),
  affecterSolidarite: L(affecterSolidarite, "solidarite_affectee", (uid, montant) => [uid, montant + " F"]),
  addCorrecteur: L(addCorrecteur, "correcteur_ajoute", (email) => [email]),
  removeCorrecteur: L(removeCorrecteur, "correcteur_retire", (email) => [email]),
  setLien: L(setLien, "lien_correcteur_pose", (uid, data) => [uid, (data && data.correcteurEmail) || ""]),
  deleteLien: L(deleteLien, "lien_correcteur_retire", (uid) => [uid]),
  setAcquis: L(setAcquis, "acquis_modifies", (uid) => [uid]),
  setRythmeLibre: L(setRythmeLibre, "parcours_libre", (uid, actif) => [uid, actif ? "Parcours libre accordé" : "Parcours libre retiré"]),
  setSuiviForce: L(setSuiviForce, "suivi_force", (uid, actif) => [uid, String(actif)]),
  reviewFiche: L(reviewFiche, "fiche_revue", (uid, mid, status) => [uid, mid + " : " + status]),
};

/* ---------- Versions de la Bible réservées (visibles aux Bâtisseurs seulement quand le PPV l'a décidé dans Gestion) ---------- */
async function loadBibleMetas() {
  const s = await lireDocs(collection(db, "bibles_meta"));
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.nom).localeCompare(String(b.nom)));
}
async function loadBibleLivre(cle) {
  const s = await getDoc(doc(db, "bibles_protegees", cle));
  return s.exists() ? s.data() : null;
}

/* ---------- NOTES PERSONNELLES (users/{uid}/notes, lisibles par la personne seule) ---------- */
function watchNotes(uid, callback) {
  const q = query(collection(db, "users", uid, "notes"), orderBy("creeLe", "desc"));
  return onSnapshot(q, (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), (err) => console.error("watchNotes:", err));
}
async function addNote(uid, note) {
  const ref = doc(collection(db, "users", uid, "notes"));
  await setDoc(ref, { ...note, creeLe: serverTimestamp(), modifieLe: serverTimestamp() });
  return ref.id;
}
async function updateNote(uid, id, champs) { await updateDoc(doc(db, "users", uid, "notes", id), { ...champs, modifieLe: serverTimestamp() }); }
async function deleteNote(uid, id) { await deleteDoc(doc(db, "users", uid, "notes", id)); }

/* ---------- BILAN DU SOIR + PLAN DU LENDEMAIN (partagés avec ABBA Life > Agenda) ----------
   Mêmes données qu'ABBA Life : bilan dans users/{uid}/months/AAAA-MM (journal.{date}.bilan),
   tâches du lendemain dans users/{uid}/priv/agenda (source « plan », planSourceDate = date du bilan). */
const _pad = (n) => String(n).padStart(2, "0");
const _jourPlus = (iso, n) => { const [y, m, d] = iso.split("-").map(Number); const t = new Date(y, m - 1, d + n); return `${t.getFullYear()}-${_pad(t.getMonth() + 1)}-${_pad(t.getDate())}`; };
/* Heure écrite dans une ligne du plan (« nourrir les volailles, 7h30 ») : la tâche prend cette heure, avec un rappel 15 min avant.
   Même règle que dans ABBA Life > Agenda. Formes comprises : 7h, 7h30, 7 h 30, 07:30, 19h, 7h30 du soir, 7pm, 7:30 am. */
function extraireHeure(ligne) {
  const re = /(?<![\w:.,])([01]?\d|2[0-3])\s*(?:h|:)\s*([0-5]\d)?(?!\d)(?:\s*(am|pm|du matin|du soir|de l['’]apr[eè]s-midi))?|(?<![\w:.,])(1[0-2]|0?[1-9])\s*(am|pm)\b/i;
  const m = re.exec(ligne);
  if (!m) return { title: ligne, time: "" };
  let h = Number(m[1] !== undefined ? m[1] : m[4]);
  const mn = m[2] ? Number(m[2]) : 0;
  const suf = String(m[3] || m[5] || "").toLowerCase();
  if (/pm|soir|apr/.test(suf) && h < 12) h += 12;
  if (/^am$|matin/.test(suf) && h === 12) h = 0;
  const time = String(h).padStart(2, "0") + ":" + String(mn).padStart(2, "0");
  const avant = ligne.slice(0, m.index).replace(/(^|\s)(à partir de|à|a|vers|dès|de|at)\s*$/i, "$1");
  const apres = ligne.slice(m.index + m[0].length).replace(/^\s*(?:à|a|-|–|jusqu['’]à)\s*(?:[01]?\d|2[0-3])\s*(?:h|:)\s*(?:[0-5]\d)?(?!\d)/i, "");
  let title = (avant + " " + apres).replace(/\s+/g, " ").trim();
  title = title.replace(/^[\s,;:\-–(@]+|[\s,;:\-–(@]+$/g, "").replace(/\s+(à|a|vers|at|dès|a partir de|à partir de)$/i, "").replace(/[\s,;:\-–(@]+$/g, "").trim();
  return { title: title || ligne, time };
}
const heureEcrite = (time) => { const [h, m] = time.split(":"); return Number(h) + "h" + (m === "00" ? "" : m); };
async function loadBilanPlan(uid, date) {
  let bilan = "", lignes = [];
  try {
    const m = await lireDoc(doc(db, "users", uid, "months", date.slice(0, 7)));
    if (m.exists()) bilan = (((m.data().journal || {})[date]) || {}).bilan || "";
  } catch (e) { console.error("loadBilan:", e); }
  try {
    const a = await lireDoc(doc(db, "users", uid, "priv", "agenda"));
    if (a.exists()) lignes = (a.data().tasks || []).filter((t) => t.planSourceDate === date).map((t) => t.title + (t.time ? ", " + heureEcrite(t.time) : ""));
  } catch (e) { console.error("loadPlan:", e); }
  return { bilan, lignes };
}
async function saveBilanPlan(uid, date, bilan, lignes) {
  // L'agenda est réécrit en entier : on repart toujours de la version du serveur pour ne rien écraser
  const aRef = doc(db, "users", uid, "priv", "agenda");
  const aSnap = await getDocFromServer(aRef);
  const tasks = (aSnap.exists() ? (aSnap.data().tasks || []) : []).filter((t) => t.planSourceDate !== date);
  const demain = _jourPlus(date, 1), t0 = Date.now();
  let avecRappel = 0;
  lignes.forEach((ligne, i) => {
    const { title, time } = extraireHeure(ligne);
    if (time) avecRappel++;
    tasks.push({ id: "ag_" + (t0 + i) + "_" + Math.random().toString(36).slice(2, 7), title, date: demain, time, done: false, source: "plan", planSourceDate: date, ...(time ? { rappel: 15 } : {}) });
  });
  const mRef = doc(db, "users", uid, "months", date.slice(0, 7));
  const mSnap = await getDocFromServer(mRef);
  if (mSnap.exists()) await setDoc(mRef, { journal: { [date]: { bilan } } }, { merge: true });
  else await setDoc(mRef, { spiritual: {}, journal: { [date]: { bilan } }, transactions: [], reserves: {} });
  await setDoc(aRef, { tasks });
  return { nb: lignes.length, avecRappel };
}

/* ---------- « Ma journée » (Parcours) → checklist spirituelle d'ABBA Life ----------
   Une case cochée dans Ma journée est cochée en même temps dans ABBA Life (mêmes données : users/{uid}/months/AAAA-MM, spiritual.{date}.{case}).
   Les cases de Life sont retrouvées par leur intitulé dans la checklist partagée (config/checklist, modifiable par le PPV), pas par un numéro fixe :
   si le PPV renomme ou ajoute une case, le lien continue de marcher. Fusion ciblée (merge) : seules ces cases changent ; fonctionne aussi hors connexion. */
const _MOTIFS_LIFE = {
  p1: (l) => /pri[eè]re/.test(l) && /matin/.test(l),
  p2: (l) => /pri[eè]re/.test(l) && /(midi|apr[eè]s)/.test(l),
  p3: (l) => /pri[eè]re/.test(l) && /soir/.test(l),
  e1: (l) => /bible/.test(l) && /(lecture|lire|lu)/.test(l),
  dm: (l) => /d[ée]claration/.test(l) && /matin/.test(l),   // déclaration d'identité — matin
  ds: (l) => /d[ée]claration/.test(l) && /soir/.test(l),    // déclaration d'identité — soir
  bilan: (l) => /bilan/.test(l) || (/plan/.test(l) && /(lendemain|demain)/.test(l)),   // « Bilan du jour » et « Plan du lendemain » : deux cases dans Life, une seule dans Ma journée
};
const _DEFAUT_LIFE = { p1: ["p1"], p2: ["p2"], p3: ["p3"], e1: ["e1"], dm: ["d1"], ds: ["d2"] };   // numéros de base de la checklist, si elle ne peut pas être lue
let _checklistLife = null;
async function _casesLife() {
  if (_checklistLife) return _checklistLife;
  try {
    const s = await lireDoc(doc(db, "config", "checklist"));
    if (s.exists()) { const out = []; ((s.data() || {}).categories || []).forEach((c) => (c.items || []).forEach((i) => out.push(i))); if (out.length) _checklistLife = out; }
  } catch (e) { console.error("checklist Life:", e); }
  return _checklistLife || [];
}
async function cocherDansLife(uid, date, role, valeur) {
  const motif = _MOTIFS_LIFE[role];
  if (!motif) return 0;
  let ids = (await _casesLife()).filter((i) => motif(String(i.label || "").toLowerCase())).map((i) => i.id);
  if (!ids.length) ids = _DEFAUT_LIFE[role] || [];
  if (!ids.length) return 0;
  const patch = {}; ids.forEach((id) => { patch[id] = !!valeur; });
  await setDoc(doc(db, "users", uid, "months", date.slice(0, 7)), { spiritual: { [date]: patch } }, { merge: true });
  return ids.length;
}

window.AbbaSync = {
  cocherDansLife, loadBilanPlan, saveBilanPlan,
  watchNotes, addNote, updateNote, deleteNote,
  loadBibleMetas, loadBibleLivre,
  isAdminEmail,
  logIn, logOut, signUp, resetPassword, watchAuth, getUserProfile,
  registerPush, pushSupported, getContact, saveProfil, changePassword, exportMyData, requestDeletion, getDeletionRequest, cancelDeletionRequest, loadDeletionRequests,
  watchAdmins, addAdmin, removeAdmin, setBloque,
  watchModulesConfig, saveModulesConfig,
  watchParcours, saveParcours,
  loadAllSummaries, loadAllSummariesValidees, saveModulesSummary, savePhone,
  createBinome, deleteBinome, loadAllBinomes, findMyBinome, watchBinome, saveMyFiche,
  watchBinomeMessages, sendBinomeMessage, deleteBinomeMessage,
  watchMyGeste, saveMyGeste,
  watchZonesConfig, saveZonesConfig, watchMyZones, saveMyZonesMonth,
  watchMyDimension, saveMyDimensionMonth,
  watchSeances, createSeance, createProgramme, deleteSeance, markPresence,
  watchMyProfilFormation, saveMyProfilFormation,
  getMyEnrollment, requestEnrollment, watchAllEnrollments, reviewEnrollment,
  watchCorrecteurs, addCorrecteur, removeCorrecteur, amICorrecteur,
  setLien, deleteLien, completerTelLien, loadAllLiens, getMyLien, loadMyStudents,
  watchFormationMeta, setAcquis, watchFormationModules, saveModulePart, loadStudentModules, reviewFiche,
  watchSuivis, startSuivi, updateSuivi, loadStudentSuivis,
  watchIndispos, addIndispo, updateIndispo, loadStudentIndispos,
  watchRevisions, saveRevision, setSuiviForce,
  watchAdminsData, droitsDe, setDroits,
  watchLecture, saveLecture, loadStudentLecture,
  watchCompte, watchPaiements, watchDeclarations, watchConfigPaiement, loadCompte, loadPaiements, loadDeclarations,
  addDeclaration, enregistrerPaiement, annulerPaiement, traiterDeclaration, activerCompte, setTarif, setInstructions,
  addDon, loadMesDons, loadDonsAttente, loadFonds, confirmerDon, refuserDon, affecterSolidarite,
  watchZonesPlan, saveZonesPlan, saveMyProgress,
  loadAvisDe, saveAvis,
  loadJournal, currentEmail, journaliser, loadEchanges, addEchange, addEchangeVu, getAttestation, creerAttestation, verifierAttestation,
  creerCertificatManuel: L(creerCertificatManuel, "certificat_manuel_delivre", (nom, date, pays, r) => [(r && r.numero) || "", nom]),
  getSignature, getSignataire, paysDe,
  enregistrerSignature: L(enregistrerSignature, "signature_enregistree", (email, p) => [email, p.fonction + (p.pays ? " " + p.pays : "")]),
  setCoordProfil: L(setCoordProfil, "coordinateur_fiche_modifiee", (email, p) => [email, p.fonction + (p.pays ? " " + p.pays : "")]),
  listCertificats, getRapportMois, saveRapportMois, listRapports,
  revoquerCertificat: L(revoquerCertificat, "certificat_revoque", (numero) => [numero]),
  delivrerCertificat: L((uid, rec) => creerAttestation(uid, "parcours", rec), "certificat_delivre", (uid, rec, r) => [uid, (r && r.numero) || ""]),
  ...ajoutes,
};
