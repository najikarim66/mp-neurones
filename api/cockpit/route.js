/* =========================================================================
 * cockpit/route.js — GET /api/cockpit-synthese (DG 21/12/2026, « échange entre serveurs »).
 * Garde : en-tête x-mp-relance-secret, la MÊME clé que /api/relance-hebdo (MP_RELANCE_HEBDO_SECRET, déjà posée) ; sans fail-open
 * (enteteRelanceValide refuse si le secret attendu est vide). Refus = 401 SANS corps ni indice. La clé n'est ni affichée ni journalisée.
 * Route anonyme au niveau SWA (staticwebapp.config.json) : l'en-tête EST la garde. Lecture seule, aucune écriture.
 * Testable sans serveur : traiter(req, deps) avec deps = { db, secretAttendu, now, etudesPretes, PARAMS_DEFAUT }.
 * ========================================================================= */
'use strict';

const MPMainlevee = require('../pv-mainlevee.js');
const { synthese, formeValide } = require('./synthese.js');
const { charger } = require('./charger.js');
const { listes, sansInterdit } = require('./listes.js');

function enteteDe(req) {
  const h = (req && req.headers) || {};
  return h['x-mp-relance-secret'] || h['X-MP-Relance-Secret'] || '';
}

async function traiter(req, deps) {
  deps = deps || {};
  if (!MPMainlevee.enteteRelanceValide(enteteDe(req), deps.secretAttendu)) return { status: 401 };
  const nowMs = typeof deps.now === 'number' ? deps.now : Date.now();
  const src = await charger(deps.db, { etudesPretes: deps.etudesPretes, PARAMS_DEFAUT: deps.PARAMS_DEFAUT }, nowMs);
  const corps = synthese(src, nowMs);
  if (!formeValide(corps)) return { status: 500, body: { erreur: 'synthèse hors forme' } };
  /* Listes du cockpit (message 032) : seulement sur demande, pour ne rien changer à la forme convenue de la synthèse. */
  const q = (req && req.query) || {};
  if (String(q.listes || '') === '1') {
    const L = listes(src, nowMs, { base: deps.base });
    if (!sansInterdit(L)) return { status: 500, body: { erreur: 'listes hors forme' } };
    corps.listes = L;
  }
  return { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: corps };
}

module.exports = { traiter, enteteDe };
