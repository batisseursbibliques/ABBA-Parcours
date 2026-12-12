// Parcours Bâtisseur — service worker
// Principe : la copie du téléphone d'abord (ouverture rapide, même avec un réseau faible ou absent),
// revérifiée en arrière-plan à chaque ouverture ; l'app propose « Nouvelle version prête » si quelque chose a changé.
const CACHE = "abba-parcours-v204";
// Mémoire des leçons : séparée et NON vidée à chaque mise à jour (≈ 1,4 Mo téléchargés une seule fois, pour ménager les forfaits mobiles).
const CACHE_CONTENU = "abba-parcours-contenu";
const CONTENU = ["autoeval", "charte", "declaration", "m01", "m02", "m03", "m04", "m05", "m06", "m07", "m08", "m09", "m10", "m11", "m12", "m13", "m14", "m14b", "mbti-profils", "zones-exercices", "plans/index", "plans/nt-180"].map((n) => "./content/" + n + ".json");
const SDK = [
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js",
];
// Gros fichiers rarement utilisés (certificats, PDF) : téléchargés en arrière-plan une fois l'app ouverte, jamais pendant l'installation.
const LOURDS = ["./vendor/jspdf.umd.min.js", "./vendor/qrcode.js", "./cachet.png", "./signature.png", "./fond.jpg", "./fond-certificat.jpg"];
const ASSETS = [
  "./", "./index.html", "./style.css", "./app.js", "./sync.js", "./formation.js", "./rappelsExo.js", "./pushPlan.js", "./whatsapp.js", "./telephone.js", "./bible.js", "./lecture.js", "./notes.js", "./fenetres.js", "./paiements.js", "./profil.js", "./geo.js", "./voixNative.js",
  "./firebase-config.js", "./attestation.js", "./coordinateurs.js", "./reseau.js", "./i18n.js", "./lang/en.json", "./manifest.json", "./confidentialite.html", "./logo.png",
  "./icon-192.png", "./icon-512.png",
  // Tout le reste de l'application (certificats, exports, réponses, images, bibliothèques PDF) : rien ne doit manquer hors connexion.
  "./livraison.js", "./reponses.js", "./reponses.html", "./certificat.html", "./export.html", "./verifier.html",
  "/bible/index.json", "/fonts/playball-latin.woff2", "/fonts/playball-latin-ext.woff2", "/fonts/playball-vietnamese.woff2", "/fonts/lora-latin-400-normal.woff2", "/fonts/lora-latin-700-normal.woff2", "/fonts/lora-latin-ext-400-normal.woff2", "/fonts/lora-latin-ext-700-normal.woff2", "/fonts/lora-vietnamese-400-normal.woff2", "/fonts/lora-vietnamese-700-normal.woff2", "/fonts/open-sans-latin-400-normal.woff2", "/fonts/open-sans-latin-700-normal.woff2", "/fonts/open-sans-latin-ext-400-normal.woff2", "/fonts/open-sans-latin-ext-700-normal.woff2", "/fonts/open-sans-vietnamese-400-normal.woff2", "/fonts/open-sans-vietnamese-700-normal.woff2",
  "/abba-batisseur/habillage.css", "/abba-batisseur/habillage.js", "/abba-batisseur/barre.js", "/abba-batisseur/retour.js", "/abba-batisseur/guide.js", "/abba-batisseur/guide-data.js", "/abba-batisseur/fond-accueil.webp",
  // La bibliothèque Firebase elle-même (fichiers versionnés) : indispensable pour que l'app puisse démarrer SANS connexion.
  ...SDK,
];

// Leçons : mémoire séparée, tolérante (un fichier manquant ne bloque rien).
const prendre = (c, u) => fetch(new Request(u, { cache: "reload" })).then((r) => (r.ok ? c.put(u, r) : null)).catch(() => null);
// Fichiers de l'app : installation « tout ou rien ». Si un téléchargement échoue (réseau faible), la nouvelle version n'est pas installée,
// l'app garde l'ancienne (cohérente) et l'installation reprendra à la prochaine ouverture. Un fichier absent du site (404) ne bloque pas.
const prendreStrict = (c, u) => fetch(new Request(u, { cache: "reload" })).then((r) => (r.ok ? c.put(u, r) : r.status === 404 ? null : Promise.reject(new Error("HTTP " + r.status + " " + u))));
self.addEventListener("install", (e) => {
  e.waitUntil(
    Promise.all([
      caches.open(CACHE).then((c) => Promise.all(ASSETS.map((u) => c.match(u).then((hit) => (hit ? null : prendreStrict(c, u)))))), // seulement ce qui manque
      // Leçons : on ne télécharge que celles qui manquent encore (jamais deux fois).
      caches.open(CACHE_CONTENU).then((c) => Promise.all(CONTENU.map((u) => c.match(u).then((hit) => (hit ? null : prendre(c, u)))))),
    ]).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("abba-parcours-") && k !== CACHE && k !== CACHE_CONTENU).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// ── Ouverture rapide ────────────────────────────────────────────────────────────────────────────
// Les fichiers de l'app sont servis d'abord depuis la copie gardée dans le téléphone : instantané, même avec un réseau
// faible ou absent. Ils sont revérifiés en arrière-plan à chaque ouverture (par petits lots, sans gêner l'affichage) ;
// si l'un a changé, l'app propose « Nouvelle version prête ».
const META = "abba-meta-parcours";
const INTERVALLE = 30 * 1000;   // 30 s : une vérification à chaque ouverture de l’app (le plancher évite seulement de la relancer à chaque fichier lu)
let verifEnCours = false, verifPlanifiee = false;

async function derniereVerif() {
  try { const r = await (await caches.open(META)).match("/__verif"); return r ? Number(await r.text()) || 0 : 0; } catch (e) { return 0; }
}
async function noterVerif() { try { await (await caches.open(META)).put("/__verif", new Response(String(Date.now()))); } catch (e) {} }
async function prevenir() {
  try { (await self.clients.matchAll({ type: "window" })).forEach((c) => c.postMessage({ type: "nouvelle-version" })); } catch (e) {}
}
function connexionLente() {
  const c = self.navigator && self.navigator.connection;
  return !!c && (!!c.saveData || /2g$/.test(c.effectiveType || ""));
}
// Remet les fichiers à jour « en bloc » : tout est d'abord téléchargé dans une zone d'attente ; si un seul téléchargement échoue,
// rien ne change et l'app garde sa version actuelle, cohérente. Les fichiers ne sont recopiés dans la mémoire de l'app qu'une fois TOUS arrivés.
async function lireNouveau(u) {
  const res = await fetch(new Request(u, { cache: "no-cache" }));
  if (!res || res.type === "opaque") return null;
  if (res.status === 404) return "absent";   // fichier retiré du site : il ne bloque pas les autres
  return res.ok ? res : null;
}
function aChange(ancien, res) {
  if (!ancien) return false;
  const e1 = ancien.headers.get("etag"), e2 = res.headers.get("etag");
  return e1 && e2 ? e1 !== e2 : ancien.headers.get("content-length") !== res.headers.get("content-length");
}
// listes : [{ nom: nom du cache, urls: [...], lourd: true pour les gros fichiers rarement utilisés }]
async function verifierTout(listes, force) {
  if (verifEnCours) return;
  if (!force && Date.now() - (await derniereVerif()) < INTERVALLE) return;
  verifEnCours = true;
  let change = false, complet = true;
  const ATTENTE = "abba-attente-" + META;
  try {
    await caches.delete(ATTENTE);
    const attente = await caches.open(ATTENTE), aCopier = []; let compteur = 0;
    for (const { nom, urls, lourd } of listes) {
      if (lourd && connexionLente()) continue; // les gros fichiers attendront une meilleure connexion
      const cache = await caches.open(nom);
      for (let i = 0; i < urls.length && complet; i += 3) {
        const lot = await Promise.all(urls.slice(i, i + 3).map(async (u) => {
          try {
            const res = await lireNouveau(u);
            if (res === "absent") return false;
            if (!res) { complet = false; return false; }
            const ch = aChange(await cache.match(u), res) && !/\.(png|jpe?g|webp|woff2?)(\?|$)/.test(u);
            if (lourd) { await cache.put(u, res); return ch; }   // gros fichiers isolés : mis à jour au fur et à mesure
            const cle = "https://attente.invalid/" + (compteur++);   // numéro pris tout de suite : deux fichiers en parallèle ne partagent jamais la même clé
            aCopier.push([nom, u, cle]); await attente.put(cle, res);
            return ch;
          } catch (e) { complet = false; return false; }
        }));
        if (lot.some(Boolean)) change = true;
      }
      if (!complet) break;
    }
    if (complet) {
      for (const [nom, u, cle] of aCopier) { const r = await attente.match(cle); if (r) await (await caches.open(nom)).put(u, r); }
      await noterVerif();
    } else change = false;   // un téléchargement a échoué : on ne touche à rien, on réessaiera plus tard
  } finally { try { await caches.delete(ATTENTE); } catch (e) {} verifEnCours = false; }
  if (change) await prevenir();
}
// À chaque fichier servi : si la dernière vérification date de plus de 30 s, on la lance 1,5 seconde plus tard.
function planifier(e) {
  if (verifEnCours || verifPlanifiee) return;
  verifPlanifiee = true;
  e.waitUntil(
    derniereVerif()
      .then((t) => (Date.now() - t < INTERVALLE ? null : new Promise((r) => setTimeout(r, 1500)).then(() => verifierTout(listes(), false))))
      .catch(() => {})
      .then(() => { verifPlanifiee = false; })
  );
}
// La copie du téléphone d'abord ; le réseau seulement si le fichier n'y est pas encore.
async function cacheDabord(req, nomCache) {
  const nav = req.mode === "navigate";
  const cache = await caches.open(nomCache);
  const hit = await cache.match(req, nav ? { ignoreSearch: true } : undefined);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && res.ok && res.type !== "opaque") cache.put(req, res.clone());
    return res;
  } catch (err) {
    const secours = (await caches.match(req)) || (nav ? await caches.match("./index.html") : null);
    return secours || Response.error();
  }
}

// Fichiers surveillés : leçons (mémoire séparée), fichiers de l'app, puis les gros fichiers (seulement si la connexion le permet).
function listes(anglais) {
  const contenus = CONTENU.concat(anglais ? CONTENU.map((u) => u.replace("./content/", "./content/en/")) : []);
  return [
    { nom: CACHE_CONTENU, urls: contenus },
    { nom: CACHE, urls: ASSETS.filter((u) => !u.startsWith("https://")) },
    { nom: CACHE, urls: LOURDS, lourd: true },
  ];
}
/* « Tout télécharger » : demandé par l'application à l'ouverture et au retour du réseau. Le service worker ne le fait réellement
   qu’une fois par ouverture (sauf si l'anglais est demandé et que les leçons anglaises manquent encore). */
async function toutPrendre(anglais) {
  let force = false;
  if (anglais) { const k = await caches.open(CACHE_CONTENU); force = !(await k.match(CONTENU[0].replace("./content/", "./content/en/"))); }
  return verifierTout(listes(anglais), force);
}
self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "tout-telecharger") e.waitUntil(toutPrendre(!!e.data.anglais));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.pathname.endsWith("/purge.json")) return;   // jeton de nettoyage : toujours lu sur le réseau, jamais gardé en copie
  // Bibliothèque Firebase (fichiers versionnés) : le cache d'abord, pour démarrer sans connexion.
  if (url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/")) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then((x) => x.put(req, c)); } return res; })));
    return;
  }
  if (url.origin !== self.location.origin) return; // vraies requêtes Firebase / Google : le navigateur gère
  // Les livres de la Bible sont gardés dans la base du téléphone (IndexedDB) par l'application : pas de double copie ici
  if (url.pathname.startsWith("/bible/") && url.pathname !== "/bible/index.json") return;
  if (req.headers.has("range")) return; // lecture audio/vidéo par morceaux : le navigateur s'en charge
  planifier(e);
  // Leçons : mémoire séparée.
  e.respondWith(cacheDabord(req, url.pathname.includes("/content/") ? CACHE_CONTENU : CACHE));
});


/* ---- Notifications (rappel quotidien) : envoyées par Firebase Cloud Messaging ---- */
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { try { d = { body: e.data.text() }; } catch (e2) { d = {}; } }
  const data = d.data || d.notification || d;
  const title = data.title || "ABBA Parcours";
  const opts = {
    body: data.body || "",
    icon: "icon-192.png", badge: "icon-192.png",
    tag: data.tag || "abba-rappel", renotify: false,
    data: { url: data.url || "./" },
  };
  e.waitUntil(self.registration.showNotification(title, opts));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "./";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ("focus" in c) return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
