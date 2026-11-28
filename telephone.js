/* Numéros de téléphone : un seul endroit pour l'indicatif de chaque pays, la longueur attendue et le format enregistré.
   Format enregistré : « +<indicatif><numéro national> », sans espace (ex. +2290162627713), donc toujours utilisable par WhatsApp.
   Bénin : depuis la réforme, le numéro a 10 chiffres et commence par 01 (+229 01 62 62 77 13). Si la personne écrit
   seulement les 8 derniers chiffres, le 01 est ajouté automatiquement.
   Pour les autres pays : indicatif + longueur nationale (sans le 0 initial, que l'on retire s'il est écrit). Un pays qui n'est pas
   dans la liste est accepté si le numéro est écrit en entier avec l'indicatif (+…). */

/* code ISO : [indicatif, longueurs nationales acceptées, zéro initial à retirer ?] */
const REGLES = {
  BJ: ["229", [10], false],
  TG: ["228", [8], false],
  NG: ["234", [10], true],
  GH: ["233", [9], true],
  CI: ["225", [10], false],
  BF: ["226", [8], false],
  NE: ["227", [8], false],
  ML: ["223", [8], false],
  SN: ["221", [9], false],
  GN: ["224", [9], false],
  CM: ["237", [9], false],
  GA: ["241", [7, 8], false],
  CG: ["242", [9], false],
  CD: ["243", [9], true],
  TD: ["235", [8], false],
  CF: ["236", [8], false],
  BI: ["257", [8], false],
  RW: ["250", [9], true],
  MG: ["261", [9], true],
  MU: ["230", [7, 8], false],
  MA: ["212", [9], true],
  DZ: ["213", [9], true],
  TN: ["216", [8], false],
  KE: ["254", [9], true],
  ZA: ["27", [9], true],
  ET: ["251", [9], true],
  TZ: ["255", [9], true],
  UG: ["256", [9], true],
  AO: ["244", [9], false],
  SL: ["232", [8], true],
  GM: ["220", [7], false],
  MR: ["222", [8], false],
  CV: ["238", [7], false],
  KM: ["269", [7], false],
  DJ: ["253", [8], false],
  GQ: ["240", [9], false],
  HT: ["509", [8], false],
  FR: ["33", [9], true],
  BE: ["32", [8, 9], true],
  CH: ["41", [9], true],
  LU: ["352", [8, 9], false],
  NL: ["31", [9], true],
  DE: ["49", [10, 11], true],
  IT: ["39", [9, 10], false],
  ES: ["34", [9], false],
  PT: ["351", [9], false],
  GB: ["44", [10], true],
  CA: ["1", [10], false],
  US: ["1", [10], false],
};

export const CODES_PAYS_TEL = Object.keys(REGLES);
export const indicatifDe = (code) => (REGLES[code] ? REGLES[code][0] : "");
export const pays_connu = (code) => !!REGLES[code];

const DIALS = [...new Set(Object.values(REGLES).map((r) => r[0]))].sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
const PAYS_PAR_DIAL = {};
Object.keys(REGLES).forEach((c) => { const d = REGLES[c][0]; if (!PAYS_PAR_DIAL[d]) PAYS_PAR_DIAL[d] = c; });
PAYS_PAR_DIAL["1"] = "US";

const chiffres = (s) => String(s || "").replace(/\D/g, "");
const fr = (f, e, lang) => (lang === "en" ? e : f);

/* Exemple de numéro à afficher dans le champ selon le pays */
export function exemple(code) {
  if (code === "BJ") return "01 62 62 77 13";
  const r = REGLES[code];
  if (!r) return "+…";
  return "+" + r[0] + " " + "6".repeat(r[1][0]).replace(/(.{3})/g, "$1 ").trim();
}

/* Phrase d'aide : ce qui est attendu pour ce pays */
export function aide(code, nomPays, lang) {
  if (code === "BJ") return fr("Bénin : 10 chiffres, qui commencent par 01 (ex. 01 62 62 77 13). Si tu écris seulement les 8 derniers chiffres, le 01 est ajouté pour toi.", "Benin: 10 digits starting with 01 (e.g. 01 62 62 77 13). If you only type the last 8 digits, the 01 is added for you.", lang);
  const r = REGLES[code];
  if (!r) return fr("Pays hors liste : écris le numéro en entier avec l'indicatif du pays, en commençant par + (ex. +49 …).", "Country not in the list: type the full number with the country code, starting with + (e.g. +49 …).", lang);
  const n = r[1].join(fr(" ou ", " or ", lang));
  return fr(`${nomPays || code} (+${r[0]}) : ${n} chiffres${r[2] ? ", sans le 0 du début" : ""}.`, `${nomPays || code} (+${r[0]}): ${n} digits${r[2] ? ", without the leading 0" : ""}.`, lang);
}

/* Regroupe le numéro pour l'affichage : +229 01 62 62 77 13 */
export function formater(e164) {
  const d = chiffres(e164); if (!d) return "";
  const dial = DIALS.find((x) => d.startsWith(x)) || "";
  const reste = d.slice(dial.length);
  const g = (dial === "229") ? (reste.match(/.{1,2}/g) || []) : (reste.match(/.{1,3}/g) || []);
  return "+" + dial + " " + g.join(" ");
}

/* Devine le pays d'après un numéro écrit avec « + » ou « 00 ». Renvoie "" si on ne sait pas. */
export function devinerPays(numero) {
  const t = String(numero || "").trim(); let d = chiffres(t);
  if (t.startsWith("+")) { /* d est déjà sans le + */ } else if (d.startsWith("00")) d = d.slice(2); else return "";
  const dial = DIALS.find((x) => d.startsWith(x));
  return dial ? PAYS_PAR_DIAL[dial] : "";
}

/* Applique la règle d'un pays au numéro national (sans indicatif). Renvoie le numéro national correct, ou null. */
function appliquer(code, reste) {
  const r = REGLES[code]; if (!r) return null;
  let n = reste;
  if (code === "BJ") {
    if (n.length === 8 && !n.startsWith("01")) return "01" + n;   // ancien format à 8 chiffres : on ajoute le 01 (un numéro à 8 chiffres qui commence déjà par 01 est incomplet)
    if (n.length === 10 && n.startsWith("01")) return n;
    return null;
  }
  if (r[2] && n.startsWith("0")) { if (r[1].includes(n.length - 1)) n = n.slice(1); else return null; }   // 0 initial local retiré ; un numéro national ne commence jamais par 0
  if ((code === "US" || code === "CA") && n.length === 11 && n.startsWith("1")) n = n.slice(1);
  return r[1].includes(n.length) ? n : null;
}

/* normaliser("62 62 77 13", "BJ") → { ok: true, e164: "+2290162627713", pays: "BJ", affichage: "+229 01 62 62 77 13" }
   normaliser("123", "GH", "fr", "Ghana") → { ok: false, message: "…" } */
export function normaliser(saisie, codePays, lang, nomPays) {
  const brut = String(saisie || "").trim();
  let d = chiffres(brut);
  if (!d) return { ok: false, message: fr("Écris ton numéro de téléphone.", "Enter your phone number.", lang) };
  const intl = brut.startsWith("+") || d.startsWith("00") && brut.replace(/\s/g, "").startsWith("00");
  if (intl) {
    if (d.startsWith("00") && !brut.startsWith("+")) d = d.slice(2);
    const dial = DIALS.find((x) => d.startsWith(x));
    if (dial) {
      const code = (codePays && REGLES[codePays] && REGLES[codePays][0] === dial) ? codePays : PAYS_PAR_DIAL[dial];
      const nat = appliquer(code, d.slice(dial.length));
      if (nat) return fin(code, dial, nat);
      return { ok: false, message: erreurPays(code, d.slice(dial.length).length, lang, nomPays) };
    }
    if (d.length >= 8 && d.length <= 15) return { ok: true, e164: "+" + d, pays: "", affichage: "+" + d };   // pays hors liste, écrit en entier
    return { ok: false, message: fr("Numéro invalide : écris-le en entier avec l'indicatif du pays (de 8 à 15 chiffres).", "Invalid number: type it in full with the country code (8 to 15 digits).", lang) };
  }
  const r = REGLES[codePays];
  if (!r) return { ok: false, message: fr("Pour ce pays, écris le numéro en entier avec l'indicatif, en commençant par + (ex. +49 …).", "For this country, type the full number starting with + and the country code (e.g. +49 …).", lang) };
  const dial = r[0];
  // numéro écrit avec l'indicatif mais sans le « + » (ex. 229 01 62 62 77 13)
  if (d.startsWith(dial)) { const nat0 = appliquer(codePays, d.slice(dial.length)); if (nat0 && !appliquer(codePays, d)) return fin(codePays, dial, nat0); }
  const nat = appliquer(codePays, d);
  if (nat) return fin(codePays, dial, nat);
  return { ok: false, message: erreurPays(codePays, d.length, lang, nomPays) };
}

function fin(code, dial, nat) { const e = "+" + dial + nat; return { ok: true, e164: e, pays: code, affichage: formater(e) }; }

function erreurPays(code, n, lang, nomPays) {
  const nom = nomPays || code;
  if (code === "BJ") return fr(`Numéro invalide pour le Bénin : il faut 10 chiffres qui commencent par 01 (ex. 01 62 62 77 13), ou les 8 derniers chiffres. Tu en as écrit ${n}.`, `Invalid number for Benin: 10 digits starting with 01 are needed (e.g. 01 62 62 77 13), or just the last 8 digits. You typed ${n}.`, lang);
  const r = REGLES[code]; const att = r ? r[1].join(fr(" ou ", " or ", lang)) : "";
  return fr(`Numéro invalide pour ${nom} : ${att} chiffres attendus${r && r[2] ? " (sans le 0 du début)" : ""}. Tu en as écrit ${n}.`, `Invalid number for ${nom}: ${att} digits expected${r && r[2] ? " (without the leading 0)" : ""}. You typed ${n}.`, lang);
}

/* Numéro prêt pour https://wa.me/… (chiffres seulement). Les anciens numéros béninois à 8 chiffres reçoivent leur 01. */
export function versWhatsApp(tel, codePays) {
  const t = String(tel || "").trim(); if (!chiffres(t)) return "";
  const r = normaliser(t, codePays || devinerPays(t) || "BJ", "fr");
  if (r.ok) return chiffres(r.e164);
  const d = chiffres(t);                                           // numéro qu'on ne sait pas vérifier : comportement d'avant
  if (t.startsWith("+")) return d;
  if (d.startsWith("00")) return d.slice(2);
  if (d.startsWith("229") && d.length >= 11) return d;
  return d.length <= 10 ? "229" + d : d;
}
