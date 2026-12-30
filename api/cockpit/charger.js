/* =========================================================================
 * cockpit/charger.js — Lectures Cosmos de la synthèse du cockpit (GET /api/cockpit-synthese, DG 21/12/2026).
 * LECTURE SEULE. Chaque source est lue séparément : une lecture qui échoue devient { erreur } et la synthèse la DIT
 * (compteurs null, raison nommée) au lieu de la compter zéro. Les projections ne ramènent que les champs utiles au calcul ;
 * les cautions et le coffre sont lus entiers car les règles (MPCaution, MPEtude) lisent leurs champs — ils ne sortent jamais du serveur.
 * `rh_jobs_battements` (battement du job RH mp-relance-hebdo) est lu tel quel, sans jamais être écrit : il appartient à la session RH.
 * ========================================================================= */
'use strict';

const MPEtude = require('../etude-calc.js');
const ECHEC = require('./echec-veille.js');

const C_VEILLE = 'mp_veille_ao', C_AOS = 'mp_aos', C_CAUTIONS = 'mp_cautions', C_MARCHES = 'mp_marches', C_COFFRE = 'mp_coffre_docs', C_CONFIG = 'mp_config';
const C_BATTEMENTS_RH = 'rh_jobs_battements', JOB_RELANCE = 'mp-relance-hebdo';

function erreur(e) { return { erreur: (e && e.code ? 'code ' + e.code : (e && e.name) || 'erreur') + (e && e.message ? ' : ' + String(e.message).slice(0, 120) : '') }; }
async function requete(db, conteneur, sql) { return (await db.container(conteneur).items.query(sql).fetchAll()).resources; }
async function lire(fn) { try { return await fn(); } catch (e) { return erreur(e); } }
function illisible(x) { return !!(x && !Array.isArray(x) && typeof x === 'object' && x.erreur); }

/* deps : { etudesPretes(db), PARAMS_DEFAUT } — fournis par api/etude/routes.js (_interne) pour ne pas dupliquer la projection des études. */
async function charger(db, deps, nowMs) {
  deps = deps || {};
  nowMs = typeof nowMs === 'number' ? nowMs : Date.now();
  const auj = new Date(nowMs).toISOString().slice(0, 10);

  const CHAMPS_DATES = 'c.id, c.statut, c.termine_le, c.date_notification, c.delai_caution_definitive_jours, c.date_commencement, c.duree_mois, c.reconduction_tacite, c.preavis_denonciation_jours, c.preavis_denonciation, c.facturation_recurrente';
  const [veille, aos, cautions, marches, coffreDocs, params, battement, contrats] = await Promise.all([
    lire(() => requete(db, C_VEILLE, 'SELECT c.id, c.ao_id_lie, c.date_limite, c.heure_limite, c.date_premiere_decouverte FROM c')),
    lire(() => requete(db, C_AOS, 'SELECT c.id, c.veille_id, c.ref, c.objet, c.statut, c.date_limite, c.heure_limite, c.caution_prov FROM c')),
    lire(() => requete(db, C_CAUTIONS, 'SELECT * FROM c')),
    lire(() => requete(db, C_MARCHES, 'SELECT ' + CHAMPS_DATES + ', c.ref, c.contrat_pieces, c.retenue_garantie, c.cautionnement_definitif FROM c')),
    lire(() => requete(db, C_COFFRE, 'SELECT * FROM c')),
    lire(async () => { const r = (await db.container(C_CONFIG).item('etude_params', 'etude_params').read()).resource; return Object.assign({}, deps.PARAMS_DEFAUT || {}, r || {}); }),
    lire(async () => { const r = (await db.container(C_BATTEMENTS_RH).item('battement_' + JOB_RELANCE, JOB_RELANCE).read()).resource; return r ? (r.dernierSucces || null) : null; }),
    /* Contrats rattachés (mp_contrats) : mêmes champs de dates que les marchés, plus le marché d'origine (cautions lues sur lui). */
    lire(() => requete(db, 'mp_contrats', 'SELECT ' + CHAMPS_DATES + ', c.marche_id FROM c'))
  ]);

  const regles = illisible(params) ? {} : (params.coffre_validite || {});
  const coffre = illisible(coffreDocs) ? coffreDocs : { documents: coffreDocs, regles };

  /* Études prêtes : même projection que la rubrique « à traiter » (etudesPretes), date de dépôt de la fiche AO sinon de la veille. */
  const etudes = await lire(async () => {
    if (typeof deps.etudesPretes !== 'function') throw new Error('etudesPretes non fourni');
    const parVeille = {}, ficheParVeille = {}, ficheParId = {};
    if (Array.isArray(veille)) veille.forEach((v) => { parVeille[v.id] = v; });
    if (Array.isArray(aos)) aos.forEach((a) => { ficheParId[a.id] = a; if (a.veille_id) ficheParVeille[a.veille_id] = a; });
    const out = [];
    for (const et of await deps.etudesPretes(db)) {
      const v = parVeille[et.veilleId] || null, fiche = (v && v.ao_id_lie && ficheParId[v.ao_id_lie]) || ficheParVeille[et.veilleId] || null;
      const dl = (fiche && fiche.date_limite) || MPEtude.dateISO(v && v.date_limite);
      const docs = illisible(coffre) ? [] : coffre.documents;
      const lignes = et.type === 'pre' ? null : (et.pieces || []).map((pc) => MPEtude.ligneDossier(pc, { coffre: docs, dateDepot: dl, aujourdhui: auj, validations: et.validations, regles }));
      out.push({ type: et.type, date_limite: dl, heure_limite: (fiche && fiche.heure_limite) || (v && v.heure_limite) || null, ref: et.ref || null, objet: et.objet || null, veilleId: et.veilleId || null, lignes, additif: et.additif || null });
    }
    return out;
  });

  /* Dernier passage réussi de la veille : la date que le robot écrit lui-même (message 038). Jamais déduite de la mise à jour d'un
     appel d'offres, que l'écran change aussi. Document absent = pas encore de passage reçu : inconnu, dit comme tel. */
  const veilleAo = await lire(async () => ECHEC.lirePassage((await db.container(C_CONFIG).item(ECHEC.ID_PASSAGE, ECHEC.ID_PASSAGE).read()).resource));

  /* Délai d'alerte « en attente de la banque » : le paramètre du directeur (mp_config/parametres), sinon le défaut de l'écran Cautions. */
  const delaiBanque = await lire(async () => { const r = (await db.container(C_CONFIG).item('parametres', 'parametres').read()).resource; return r && Number.isInteger(r.delai_alerte_banque_jours) ? r.delai_alerte_banque_jours : null; });
  /* Dernier échec écrit par le robot de veille (message 037) ; document absent = aucun échec reçu. */
  const echecVeille = await lire(async () => (await db.container(C_CONFIG).item(ECHEC.ID, ECHEC.ID).read()).resource || null);
  return {
    echec_veille: echecVeille,
    veille, aos, cautions, marches, contrats, coffre, etudes,
    delai_alerte_banque_jours: illisible(delaiBanque) ? null : delaiBanque,
    params: illisible(params) ? {} : { rappels_ao_jours: params.rappels_ao_jours, coffre_rappel_jours: params.coffre_rappel_jours, cockpit_jours: params.cockpit_jours },
    automatismes: { veille_ao: veilleAo, relance_hebdo: battement }
  };
}

module.exports = { charger, C_BATTEMENTS_RH, JOB_RELANCE };
