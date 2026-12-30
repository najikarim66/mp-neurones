/* =========================================================================
 * cockpit/echec-veille.js — le dernier échec du robot de veille (message 037, 30/12/2026). PUR.
 * Le robot écrit `veille_dernier_echec` dans mp_config quand un passage échoue (dépôt neurones-veille-ao, src/alerte_echec.py).
 * MP lit ce document à deux endroits : la page « Cerveau » de RH (listes du cockpit) et le bandeau de l'écran Veille AO.
 * La cause est un message technique : adresses, identifiants et textes longs en sont retirés avant de sortir, quoi que le robot ait écrit.
 * ========================================================================= */
'use strict';
var ID = 'veille_dernier_echec', LONGUEUR = 240, DEPUIS = '30/12/2026';

function causePropre(c) {
  var t = String(c == null ? '' : c).split(/\r?\n/)[0].replace(/\s+/g, ' ')
    .replace(/[^\s<>"'(),;:]+@[^\s<>"'(),;:]+/g, '(adresse retirée)')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '(identifiant retiré)')
    .replace(/[A-Za-z0-9+\/_=~.-]{40,}/g, '(valeur longue retirée)').replace(/^ | $/g, '');
  if (!t) return null;
  return t.length > LONGUEUR ? t.slice(0, LONGUEUR).replace(/\s+\S*$/, '') + ' (suite dans le courriel d\'alerte)' : t;
}
/* doc : le document lu (null s'il n'existe pas). dernierReussi : date du dernier passage réussi (texte ISO) ou null.
   Rend null sans échec reçu ; sinon { le, cause, repare } — repare = un passage a réussi depuis, null si on ne sait pas. */
function lireEchec(doc, dernierReussi) {
  if (!doc) return null;
  var t = Date.parse(doc.le); if (isNaN(t)) return { le: null, cause: causePropre(doc.cause), repare: null };
  var r = dernierReussi ? Date.parse(dernierReussi) : NaN;
  return { le: new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z'), cause: causePropre(doc.cause), repare: isNaN(r) ? null : r > t };
}
module.exports = { ID: ID, DEPUIS: DEPUIS, causePropre: causePropre, lireEchec: lireEchec };
