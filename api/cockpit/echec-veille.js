/* =========================================================================
 * cockpit/echec-veille.js — le dernier échec du robot de veille (message 037, 30/12/2026). PUR.
 * Le robot écrit `veille_dernier_echec` dans mp_config quand un passage échoue (dépôt neurones-veille-ao, src/alerte_echec.py).
 * MP lit ce document à deux endroits : la page « Cerveau » de RH (listes du cockpit) et le bandeau de l'écran Veille AO.
 * La cause est un message technique : adresses, identifiants et textes longs en sont retirés avant de sortir, quoi que le robot ait écrit.
 * ========================================================================= */
'use strict';
var ID = 'veille_dernier_echec', ID_PASSAGE = 'veille_dernier_passage', LONGUEUR = 240, DEPUIS = '30/12/2026';

function causePropre(c) {
  var t = String(c == null ? '' : c).split(/\r?\n/)[0].replace(/\s+/g, ' ')
    .replace(/[^\s<>"'(),;:]+@[^\s<>"'(),;:]+/g, '(adresse retirée)')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '(identifiant retiré)')
    .replace(/[A-Za-z0-9+\/_=~.-]{40,}/g, '(valeur longue retirée)').replace(/^ | $/g, '');
  if (!t) return null;
  return t.length > LONGUEUR ? t.slice(0, LONGUEUR).replace(/\s+\S*$/, '') + ' (suite dans le courriel d\'alerte)' : t;
}
/* doc : le document lu (null s'il n'existe pas). Rend null sans échec reçu ; sinon { le, cause, repare }.
   repare : le robot a dit qu'un passage a réussi depuis (repare_le). La date de mise à jour des AO ne le prouve pas : l'écran la change aussi. */
function lireEchec(doc) {
  if (!doc) return null;
  var t = Date.parse(doc.le); if (isNaN(t)) return { le: null, cause: causePropre(doc.cause), repare: null };
  var r = Date.parse(doc.repare_le);
  return { le: new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z'), cause: causePropre(doc.cause), repare: !isNaN(r) && r >= t };
}
/* Date du dernier passage réussi (message 038), écrite par le robot seul. Absente ou illisible : null, jamais déduite d'une autre date. */
function lirePassage(doc) {
  var t = Date.parse(doc && doc.le);
  return isNaN(t) ? null : new Date(t).toISOString().slice(0, 19) + 'Z';
}
module.exports = { ID: ID, ID_PASSAGE: ID_PASSAGE, lirePassage: lirePassage, DEPUIS: DEPUIS, causePropre: causePropre, lireEchec: lireEchec };
