import { versWhatsApp } from "./telephone.js";
/* Aides WhatsApp : numéro au bon format et prénom pour le message. */
export function numWhatsApp(tel) { return versWhatsApp(tel); }   // règles par pays dans telephone.js (le Bénin garde son 01)
export function prenomDe(nom) {
  const t = String(nom || "").trim().split(/\s+/).filter(Boolean);
  const casse = (s) => s === s.toUpperCase() && s !== s.toLowerCase();   // NOM en majuscules
  return t.find((s) => !casse(s)) || t[0] || "";
}
export const lienWhatsApp = (num, msg) => `https://wa.me/${num}?text=${encodeURIComponent(msg)}`;
