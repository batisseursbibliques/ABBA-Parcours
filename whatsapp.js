/* Aides WhatsApp : numéro au bon format et prénom pour le message. */
export function numWhatsApp(tel) {
  const t = String(tel || "").trim(), d = t.replace(/\D/g, "");
  if (!d) return "";
  if (t.startsWith("+")) return d;
  if (d.startsWith("00")) return d.slice(2);
  if (d.startsWith("229") && d.length >= 11) return d;
  return d.length <= 10 ? "229" + d : d;   // numéro béninois saisi sans l'indicatif
}
export function prenomDe(nom) {
  const t = String(nom || "").trim().split(/\s+/).filter(Boolean);
  const casse = (s) => s === s.toUpperCase() && s !== s.toLowerCase();   // NOM en majuscules
  return t.find((s) => !casse(s)) || t[0] || "";
}
export const lienWhatsApp = (num, msg) => `https://wa.me/${num}?text=${encodeURIComponent(msg)}`;
