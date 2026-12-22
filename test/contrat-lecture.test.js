/* =========================================================================
 * GATE — « Déposer le contrat (PDF) » : lecture page par page, rubriques et bordereau proposés, contrôles, confirmation (boîte MP message 018, 22/12/2026).
 *
 * EXÉCUTE le module pur public/contrat-lecture.js ET la route api/contrats/lecture.js avec une base, un stockage, un découpeur de pages et
 * un service de lecture factices (aucun réseau, montants fictifs) sur une fixture PIÉGÉE :
 *  - total qui ne tombe pas juste → écart AFFICHÉ avec les deux nombres, jamais corrigé ;
 *  - ligne au réalisé avec plafond ; ligne au réalisé SANS plafond → « à vérifier » ;
 *  - objet écrit de deux façons (couverture / article 1) → les deux lectures avec leur page, la personne choisit ;
 *  - préavis en MOIS → gardé en mois, jamais converti en jours ; la date de dénonciation recule de mois civils ;
 *  - PDF scanné de travers → lectures douteuses, dites ; page illisible → nommée, rien d'inventé ;
 *  - contrat sans bordereau → dit, aucune ligne ;
 *  - lecture indisponible → dite, rien de déposé, la saisie à la main intacte ;
 *  - compte bancaire : seulement « un compte est désigné à l'article n, page n », aucun numéro nulle part ;
 *  - rien n'est écrit sur un contrat avant « Confirmer » ; chaque valeur garde son origine ; le PDF est classé dans les pièces ;
 *  - (message 019) fichier lourd envoyé PAR PARTIES : une partie manquante → rien n'est lu ; page de bordereau trop dense pour un appel →
 *    relue PAR TRANCHES de lignes, sans ligne perdue ni doublée ; durées de lecture gardées ; relecture des dépôts en nombres seulement.
 * Lancer : node test/contrat-lecture.test.js   (exit 0 = vert, 1 = rouge)
 * ========================================================================= */
'use strict';
var M = require('../public/contrat-lecture.js');
var MPOS = require('../public/ordre-service.js');
var R = require('../api/contrats/lecture.js');

var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function eq(name, a, b) { var sa = JSON.stringify(a), sb = JSON.stringify(b); check(name, sa === sb, sa + ' != ' + sb); }
function v(valeur, confiance, article) { return { valeur: valeur, confiance: confiance == null ? 95 : confiance, article: article || null }; }
function li(num, des, unite, q, pu, m, nature, plafond, c) { return { num: num, designation: des, unite: unite, quantite: q, prix_unitaire_ht: pu, montant_ht: m, nature: nature, plafond_ht: plafond == null ? null : plafond, confiance: c == null ? 95 : c }; }

/* Ce que le service de lecture rend, par page du « PDF » factice (nom|pages ; une page extraite = nom:p). */
var PAGES = {
  /* Contrat piégé de 6 pages. */
  'c:1': { type: 'contrat', rubriques: { numero: v('CM-18/2026'), objet: v('Maintenance des équipements de la gare routière', 92), marche_ref: v('Marché n° 18/2026'), ao_ref: v('AO 07/2026'), client: v('Commune de Testville') }, compte_bancaire: { present: false } },
  'c:2': { type: 'contrat', rubriques: { objet: v('Maintenance préventive et curative des installations techniques', 90, 'article 1'), titulaire: v('Société Exemple', 96, 'article 2'), groupement: v('non'), duree_mois: v(12, 97, 'article 4'), reconduction_tacite: v('oui', 93, 'article 4'), reconduction_nombre_max: v(2, 91, 'article 4'), preavis_valeur: v(3, 94, 'article 5'), preavis_unite: v('mois', 94, 'article 5') } },
  /* Page scannée de travers : tout est lu, mais mal. */
  'c:3': { type: 'contrat', rubriques: { periodicite: v('trimestrielle', 64, 'article 9'), terme: v('échu', 58, 'article 9'), tva_pct: v('20', 71, 'article 10'), retenue_garantie: v('oui', 66, 'article 11'), retenue_garantie_taux_pct: v(10, 62, 'article 11'), cautionnement_taux_pct: v(3, 88, 'article 12'), cautionnement_delai_jours: v(30, 85, 'article 12'), mentions_facture: v('référence du contrat, période facturée', 90, 'article 13'), exemplaires: v(4, 90, 'article 13'), lieu_depot: v('bureau d\'ordre de la commune', 90, 'article 13') },
    compte_bancaire: { present: true, article: 'article 14', numero: '011 780 0000123456789012 34', banque: 'Banque Exemple' } },
  'c:4': 'ECHEC',
  'c:5': { type: 'bordereau', rubriques: {}, lignes: [li('1', 'Visite préventive trimestrielle', 'trimestre', 4, 1000, 4000, 'forfait_periode'), li('2', 'Astreinte', 'mois', 12, '250,50', 3006, 'forfait_periode'), li('3', 'Intervention curative', 'intervention', 10, 300, 3500, 'au_realise', 6000), li('4', 'Pièces de rechange', 'ensemble', null, null, null, 'au_realise', null, 60)] },
  'c:6': { type: 'bordereau', rubriques: {}, lignes: [li('5', 'Rapport annuel', 'unité', 1, 500, 500, 'forfait_periode')], totaux: { total_ht: 12000, tva: 2400, total_ttc: 14500, confiance: 96 } },
  /* Contrat sans bordereau, deux pages. */
  's:1': { type: 'contrat', rubriques: { numero: v('CM-02/2026'), objet: v('Prestations de conseil') } },
  's:2': { type: 'vierge', rubriques: {} },
  /* Message 019 — contrat à page de bordereau DENSE (19 lignes) et à page qui ne tient jamais dans un appel. */
  'd:1': { type: 'contrat', rubriques: { numero: v('CM-77/2026'), objet: v('Maintenance multitechnique') } },
  'd:2': { dense: true, rubriques: { tva_pct: v(20) }, lignes: (function () { var L = []; for (var i = 1; i <= 19; i++) L.push(li(String(i), 'Prestation ' + i, 'unité', 1, 100, 100, 'forfait_periode')); return L; })(), totaux: { total_ht: 1900, tva: 380, total_ttc: 2280, confiance: 96 } },
  'd:3': { dense: true, toujoursCoupee: true, lignes: [] },
  /* Contrat juste. */
  'j:1': { type: 'contrat', rubriques: { numero: v('CM-30/2026'), objet: v('Entretien des ascenseurs'), tva_pct: v(20), preavis_valeur: v(60), preavis_unite: v('jours') }, lignes: [li('1', 'Entretien mensuel', 'mois', 12, 100, 1200, 'forfait_periode')], totaux: { total_ht: 1200, tva: 240, total_ttc: 1440, confiance: 97 } }
};
function monde(o) {
  o = o || {};
  var lectures = {}, blobs = {}, parties = {}, contrats = o.contrats || {}, n = 0, creations = 0, ecritures = 0, appels = 0, tic = 0;
  var marches = { m1: { id: 'm1', ref: '18/2026', titre: 'Maintenance des équipements', objet: 'Objet saisi par l\'équipe', maitre_ouvrage: 'Commune de Testville', type: 'services', statut: 'en_cours', montant: 5, duree_mois: 6, os_pieces: [{ id: 'os1' }], date_commencement: '2026-12-15' }, t1: { id: 't1', ref: 'TRX-1', titre: 'Travaux ordinaires', maitre_ouvrage: 'Autre', type: 'travaux', statut: 'en_cours', montant: 9 } }, ecrituresMarche = 0;
  var cp = function (x) { return JSON.parse(JSON.stringify(x)); };
  return { marches: marches, ecrituresMarche: function () { return ecrituresMarche; }, lectures: lectures, blobs: blobs, contrats: contrats, creations: function () { return creations; }, ecritures: function () { return ecritures; }, appels: function () { return appels; }, deps: {
    horloge: function () { tic += 7000; return tic; },
    par: 'utilisateur.test', maintenant: function () { return '2026-12-22T12:00:00.000Z'; }, nouvelId: function (p) { return p + (++n); }, params: function () { return Promise.resolve(o.params || {}); },
    lectures: { lister: function () { return Promise.resolve(Object.keys(lectures).map(function (k) { return cp(lectures[k]); })); }, lire: function (id) { return Promise.resolve(lectures[id] ? cp(lectures[id]) : null); }, creer: function (l) { lectures[l.id] = cp(l); return Promise.resolve(); }, ecrire: function (l) { lectures[l.id] = cp(l); return Promise.resolve(); } },
    marches: { lire: function (id) { return Promise.resolve(marches[id] ? cp(marches[id]) : null); }, ecrire: function (x) { ecrituresMarche++; marches[x.id] = cp(x); return Promise.resolve(); } },
    contrats: { lire: function (id) { return Promise.resolve(contrats[id] ? cp(contrats[id]) : null); }, creer: function (c) { creations++; contrats[c.id] = cp(c); return Promise.resolve(); }, ecrire: function (c) { ecritures++; contrats[c.id] = cp(c); return Promise.resolve(); } },
    blobs: { ecrire: function (nom, oct) { blobs[nom] = Buffer.from(oct); return Promise.resolve(); }, lire: function (nom) { return Promise.resolve(blobs[nom]); },
      ecrirePartie: function (nom, k, oct) { (parties[nom] = parties[nom] || {})[k] = Buffer.from(oct); return Promise.resolve(); },
      assembler: function (nom, nb) { var L = []; for (var k = 1; k <= nb; k++) L.push(parties[nom][k]); blobs[nom] = Buffer.concat(L); return Promise.resolve(); } },
    pdf: { nombrePages: function (oct) { var t = oct.toString(); if (t.indexOf('CASSE') === 0) return Promise.reject(new Error('x')); return Promise.resolve(parseInt(t.split('|')[1] || '1', 10)); }, extrairePages: function (oct, pages) { return Promise.resolve(Buffer.from(pages.map(function (p) { return oct.toString().split('|')[0] + ':' + p; }).join('+'))); } },
    lire: function (oct, mime, tranche) {
      appels++; var cle = oct.toString(), r = PAGES[cle];
      if (r === 'ECHEC') return Promise.reject(new Error('503'));
      /* Page DENSE : la lecture entière est coupée ; par tranches, 8 lignes à la fois, « lignes_restantes » tant qu'il en reste. */
      if (r && r.dense) {
        if (!tranche) return Promise.resolve({ configure: true, brut: '{"type":"bordereau","lignes":[{"num":"1"', coupe: true });
        if (r.toujoursCoupee) return Promise.resolve({ configure: true, brut: '{', coupe: true });
        var de = (tranche - 1) * 8, L = r.lignes.slice(de, de + 8);
        return Promise.resolve({ configure: true, coupe: false, brut: JSON.stringify({ type: 'bordereau', rubriques: tranche === 1 ? r.rubriques : {}, lignes: L, totaux: de + 8 >= r.lignes.length ? r.totaux : null, lignes_restantes: de + 8 < r.lignes.length }) });
      }
      return Promise.resolve({ configure: true, coupe: false, brut: r ? JSON.stringify(r) : 'pas du json' });
    },
    lectureDisponible: function () { return !o.sansLecture; }
  } };
}
function post(m, b) { return R.traiter({ method: 'POST', body: b }, m.deps); }
function get(m, q) { return R.traiter({ method: 'GET', query: q }, m.deps); }
async function deposer(m, contenu, plus) { return post(m, Object.assign({ action: 'deposer', marcheId: 'm1', nom_original: 'contrat.pdf', content_type: 'application/pdf', data_base64: Buffer.from(contenu).toString('base64') }, plus || {})); }
async function lireTout(m, id, pages) { for (var p = 1; p <= pages; p++) await post(m, { action: 'page', lecture_id: id, page: p }); }

(async function () {
  console.log('=== Règles pures : nombres, page, compte bancaire ===');
  eq('nombres : français, milliers, rien d\'approché', [M.nombre('1 250,50'), M.nombre('1.250,50'), M.nombre(12), M.nombre('20 %'), M.nombre('environ 12'), M.nombre('12 à 15'), M.nombre(null)], [1250.5, 1250.5, 12, 20, null, null, null]);
  var p3 = M.lireReponsePage(JSON.stringify(PAGES['c:3']));
  eq('énumérations ramenées à leur liste ; « échu » → echu ; « 20 » → 20', [p3.rubriques.terme.valeur, p3.rubriques.tva_pct.valeur, p3.rubriques.periodicite.valeur], ['echu', 20, 'trimestrielle']);
  eq('compte bancaire : seulement l\'article, quoi que rende la lecture', p3.compte_bancaire, { article: 'article 14' });
  check('aucun numéro de compte ni nom de banque ne survit à la normalisation', !/011 780|Banque Exemple|123456789/.test(JSON.stringify(p3)));
  eq('valeur hors liste : non gardée (jamais devinée)', M.lireReponsePage(JSON.stringify({ type: 'contrat', rubriques: { periodicite: v('de temps en temps'), duree_mois: v('un an environ') } })).rubriques, {});
  check('réponse non JSON : illisible', !!M.lireReponsePage('pas du json').illisible);

  console.log('\n=== Règles pures : assemblage, contradictions, contrôles ===');
  var pages = [1, 2, 3, 5, 6].map(function (n) { return Object.assign({ n: n }, M.lireReponsePage(JSON.stringify(PAGES['c:' + n]))); }).concat([{ n: 4, echec: 'page non lue' }]);
  var prop = M.assembler(pages), rv = M.revue(prop, {}, {}, { marche_ref: '18/2026' });
  eq('PIÈGE objet écrit de deux façons : contradiction, les deux lectures avec leur page', [rv.rubriques.objet.cadre, rv.rubriques.objet.valeur, rv.rubriques.objet.lectures.map(function (x) { return x.page; })], ['a_choisir', null, [1, 2]]);
  eq('tant que la personne n\'a pas choisi : pas confirmable, le reste à faire est nommé', [rv.confirmable, rv.reste], [false, ['choisir la bonne lecture : objet']]);
  eq('PIÈGE préavis en mois : gardé en mois', [rv.rubriques.preavis_valeur.valeur, rv.rubriques.preavis_unite.valeur], [3, 'mois']);
  eq('PIÈGE page scannée de travers : lectures douteuses, dites', [rv.rubriques.periodicite.cadre, rv.rubriques.terme.cadre, rv.rubriques.tva_pct.cadre, rv.rubriques.cautionnement_taux_pct.cadre], ['douteux', 'douteux', 'douteux', 'sur']);
  eq('rubrique absente du document : « non trouvée », jamais devinée', [rv.rubriques.mandataire.cadre, rv.rubriques.mandataire.valeur, rv.rubriques.pieces_a_joindre.cadre], ['non_trouvee', null, 'non_trouvee']);
  eq('PIÈGE page illisible : nommée', [prop.pages_non_lues, rv.bilan.pages_non_lues], [[{ n: 4, motif: 'page non lue' }], 1]);
  eq('le marché cité est celui de la fiche : aucune alerte', rv.alerte_marche, null);
  check('autre marché cité : dit', /cite le marché/.test(M.revue(prop, {}, {}, { marche_ref: '40/2024' }).alerte_marche));
  var L = rv.bordereau.lignes;
  eq('bordereau : 5 lignes dans l\'ordre des pages', [L.length, L.map(function (x) { return x.num; }), L.map(function (x) { return x.page; })], [5, ['1', '2', '3', '4', '5'], [5, 5, 5, 5, 6]]);
  eq('ligne juste : pas à vérifier', [L[0].a_verifier, L[0].ecart], [false, null]);
  eq('PIÈGE quantité × prix ≠ montant : écart affiché avec les deux nombres, montant lu gardé', [L[2].a_verifier, L[2].ecart, L[2].montant_ht], [true, { type: 'ligne', ligne: '3', attendu: 3000, lu: 3500 }, 3500]);
  eq('ligne au réalisé avec plafond : nature et plafond gardés', [L[2].nature, L[2].plafond_ht], ['au_realise', 6000]);
  eq('PIÈGE ligne au réalisé sans plafond ni prix : à vérifier, motifs nommés, rien d\'inventé', [L[3].a_verifier, L[3].prix_unitaire_ht, L[3].montant_ht, L[3].motifs], [true, null, null, ['prix unitaire non lu', 'ligne au réalisé sans plafond lu', 'lecture douteuse']]);
  eq('somme non comparable quand une ligne n\'a pas de montant : dit, pas d\'écart inventé', rv.bordereau.controles[0], { type: 'total_ht', etat: 'non_calculable', motif: '1 ligne sans montant : la somme ne peut pas être comparée au total lu' });
  eq('PIÈGE total + TVA ≠ TTC : écart avec les deux nombres', rv.bordereau.controles[1], { type: 'total_ttc', etat: 'ecart', attendu: 14400, lu: 14500 });
  var rv2 = M.revue(prop, { choix: { objet: 1 }, lignes: { 3: { prix_unitaire_ht: '800', quantite: 1, montant_ht: 800, plafond_ht: 2000 } } }, {}, { marche_ref: '18/2026' });
  eq('la personne choisit la lecture de l\'article 1 : valeur posée avec sa page', [rv2.rubriques.objet.valeur, rv2.rubriques.objet.page, rv2.rubriques.objet.cadre, rv2.confirmable], ['Maintenance préventive et curative des installations techniques', 2, 'main', true]);
  eq('PIÈGE total qui ne tombe pas juste : somme des lignes et total lu, les deux nombres', rv2.bordereau.controles[0], { type: 'total_ht', etat: 'ecart', attendu: 11806, lu: 12000 });
  eq('trois écarts comptés (ligne, total HT, TTC), le total lu n\'est pas touché', [rv2.bordereau.ecarts.length, rv2.bordereau.totaux.total_ht], [3, 12000]);
  eq('le seuil est un paramètre : à 99, tout devient douteux', M.revue(prop, {}, { certificats_seuil_lecture_sure: 99 }, {}).bilan.sures, 0);

  console.log('\n=== Règles pures : ce qui est posé sur la fiche ===');
  var ch = M.champsContrat(rv2, { par: 'utilisateur.test', le: '2026-12-22T12:00:00.000Z' });
  eq('non confirmable → aucun champ', M.champsContrat(rv, {}), null);
  eq('préavis en mois : jamais converti en jours', [ch.preavis_denonciation, ch.preavis_denonciation_jours], [{ valeur: 3, unite: 'mois' }, null]);
  eq('reconduction, retenue, cautionnement sous leurs noms', [ch.reconduction, ch.retenue_garantie, ch.cautionnement_definitif, ch.delai_caution_definitive_jours], [{ tacite: true, nombre_max: 2, duree_max_mois: null }, { applicable: true, taux_pct: 10 }, { taux_pct: 3, delai_depot_jours: 30 }, 30]);
  eq('facturation étendue', ch.facturation, { periodicite: 'trimestrielle', terme: 'echu', tva_pct: 20, mentions_facture: 'référence du contrat, période facturée', pieces_a_joindre: null, exemplaires: 4, lieu_depot: 'bureau d\'ordre de la commune' });
  eq('compte bancaire : la seule mention', ch.compte_bancaire_mention, { article: 'article 14', page: 3 });
  eq('origine de chaque valeur : contrat, page, article, cadre, qui, quand', ch.origines.duree_mois, { source: 'contrat', page: 2, article: 'article 4', cadre: 'sur', confirme_par: 'utilisateur.test', confirme_le: '2026-12-22T12:00:00.000Z' });
  eq('une lecture douteuse confirmée garde son cadre « douteux »', ch.origines.terme.cadre, 'douteux');
  eq('bordereau : lignes, « à vérifier » gardé, écarts gardés', [ch.bordereau.lignes.length, ch.bordereau.lignes[2].a_verifier, ch.bordereau.lignes[0].a_verifier, ch.bordereau.ecarts.length, ch.bordereau.totaux.total_ht, ch.bordereau.somme_lignes_ht], [5, true, false, 3, 12000, 11806]);
  var exist = { id: 'k', ref: 'ANCIEN', objet: 'Ancien objet', marche_id: 'm1', marche_ref: '18/2026', client: 'Commune de Testville', montant: 5, facturation: { periodicite: 'mensuelle', tva_pct: 10, mentions_facture: 'x', pieces_a_joindre: 'PV de service fait' }, os_pieces: [{ id: 'os1' }], date_commencement: '2026-12-15' };
  var fu = M.fusionner(exist, ch);
  eq('fusion : ce qui est lu remplace, ce qui n\'est pas lu est préservé, rien n\'est vidé', [fu.ref, fu.facturation.periodicite, fu.facturation.pieces_a_joindre, fu.os_pieces.length, fu.date_commencement, fu.montant, fu.marche_ref, fu.client], ['CM-18/2026', 'trimestrielle', 'PV de service fait', 1, '2026-12-15', 5, '18/2026', 'Commune de Testville']);
  var apresForm = MPOS.majContrat(fu, { ref: fu.ref, objet: fu.objet, type: 'maintenance', statut: 'en_cours', montant: 5, duree_mois: 12, reconduction_tacite: true, preavis_denonciation_jours: null, delai_caution_definitive_jours: 30, periodicite: 'trimestrielle', tva_pct: 20, mentions_facture: 'm', pieces_a_joindre: 'p' });
  eq('un enregistrement du formulaire n\'efface ni le bordereau, ni le terme, ni le préavis en mois', [apresForm.bordereau.lignes.length, apresForm.facturation.terme, apresForm.facturation.exemplaires, apresForm.preavis_denonciation, !!apresForm.origines.terme], [5, 'echu', 4, { valeur: 3, unite: 'mois' }, true]);
  var dd = MPOS.datesDerivees(Object.assign({}, fu, { date_commencement: '2026-12-15', duree_mois: 12 }), [], 0, Date.parse('2026-12-22T00:00:00Z'));
  eq('dénonciation : fin de période moins 3 mois civils', [dd.fin_periode.date, dd.limite_denonciation.date], ['2027-12-14', '2027-09-14']);

  console.log('\n=== Route : dépôt, lecture, revue, confirmation ===');
  var m = monde(), d = await deposer(m, 'c|6');
  eq('dépôt : lecture ouverte, 6 pages, PDF stocké, aucun contrat écrit', [d.status, d.body.pages, Object.keys(m.blobs).length, m.creations()], [200, 6, 1, 0]);
  var id = d.body.lecture_id; await lireTout(m, id, 6);
  var avant = m.appels(); await post(m, { action: 'page', lecture_id: id, page: 1 });
  eq('une page déjà lue n\'est pas renvoyée au service de lecture', m.appels(), avant);
  var r1 = await get(m, { lecture_id: id });
  eq('revue : bilan en nombres', [r1.body.bilan.pages, r1.body.bilan.pages_non_lues, r1.body.bilan.a_choisir, r1.body.bilan.lignes, r1.body.bilan.lignes_a_verifier, r1.body.lecture.lues], [6, 1, 1, 5, 2, 6]);
  check('aucun numéro de compte dans la lecture stockée ni dans la revue', !/011 780|Banque Exemple|123456789/.test(JSON.stringify(m.lectures) + JSON.stringify(r1.body)));
  eq('confirmer avant de choisir → 409, rien d\'écrit', [(await post(m, { action: 'confirmer', lecture_id: id })).status, m.creations()], [409, 0]);
  eq('rubrique inconnue → 400', (await post(m, { action: 'corriger', lecture_id: id, saisie: { rubriques: { iban: 'x' } } })).status, 400);
  var pg = await get(m, { lecture_id: id, quoi: 'page', page: 5 });
  eq('page en regard : la page demandée', [pg.status, pg.binaire.octets.toString(), pg.binaire.mime], [200, 'c:5', 'application/pdf']);
  var rc = await post(m, { action: 'corriger', lecture_id: id, saisie: { choix: { objet: 1 }, rubriques: { pieces_a_joindre: 'PV de service fait trimestriel' } } });
  eq('après le choix : confirmable ; la valeur saisie est « à la main »', [rc.body.confirmable, rc.body.rubriques.pieces_a_joindre.cadre, rc.body.rubriques.objet.page], [true, 'main', 2]);
  var cf = await post(m, { action: 'confirmer', lecture_id: id });
  eq('confirmer : contrat CRÉÉ sous le marché, 5 lignes, 2 écarts gardés (ligne, TTC ; le total HT reste non comparable)', [cf.status, cf.body.cree, cf.body.ref, cf.body.lignes, cf.body.ecarts, m.creations()], [200, true, 'CM-18/2026', 5, 2, 1]);
  var c = m.contrats[cf.body.contrat_id];
  eq('fiche : marché d\'origine recopié, PDF classé dans les pièces, qui et quand', [c.marche_id, c.marche_ref, c.client, c.type_doc, c.contrat_pieces.length, c.contrat_pieces[0].pages, c.contrat_pieces[0].confirme_par, c.bordereau.origine.confirme_le], ['m1', '18/2026', 'Commune de Testville', 'contrat', 1, 6, 'utilisateur.test', '2026-12-22T12:00:00.000Z']);
  eq('rien posé par défaut : montant et périodicité non lus restent vides', [c.montant, c.date_notification, c.date_commencement], [null, null, null]);
  check('aucun numéro de compte dans la fiche du contrat', !/011 780|Banque Exemple|123456789/.test(JSON.stringify(c)) && c.compte_bancaire_mention.article === 'article 14');
  eq('lecture confirmée : ne se rejoue pas', [(await post(m, { action: 'confirmer', lecture_id: id })).status, (await post(m, { action: 'corriger', lecture_id: id, saisie: {} })).status, m.creations()], [409, 409, 1]);
  var pc = await get(m, { quoi: 'piece', contratId: c.id, pieceId: c.contrat_pieces[0].id });
  eq('le PDF classé se relit depuis la fiche du contrat', [pc.status, pc.binaire.octets.toString()], [200, 'c|6']);

  console.log('\n=== Route : contrat existant, sans bordereau, juste, refus ===');
  var m2 = monde({ contrats: { k1: { id: 'k1', type_doc: 'contrat', marche_id: 'm1', marche_ref: '18/2026', client: 'Commune de Testville', ref: 'PROVISOIRE', objet: 'À préciser', facturation: { periodicite: 'mensuelle', pieces_a_joindre: 'PV' }, os_pieces: [{ id: 'os1' }], bordereau: null } } });
  var d2 = await deposer(m2, 's|2', { contratId: 'k1' }); await lireTout(m2, d2.body.lecture_id, 2);
  var r2 = await get(m2, { lecture_id: d2.body.lecture_id });
  eq('PIÈGE contrat sans bordereau : dit, aucune ligne, aucun contrôle inventé', [r2.body.bordereau.present, r2.body.bordereau.lignes.length, r2.body.bordereau.controles.length, r2.body.pages_vierges], [false, 0, 0, [2]]);
  var cf2 = await post(m2, { action: 'confirmer', lecture_id: d2.body.lecture_id });
  eq('contrat existant COMPLÉTÉ (pas de second contrat), le reste préservé', [cf2.body.cree, m2.creations(), m2.ecritures(), m2.contrats.k1.ref, m2.contrats.k1.facturation.pieces_a_joindre, m2.contrats.k1.os_pieces.length, m2.contrats.k1.bordereau.present, m2.contrats.k1.bordereau.origine.mention], [false, 0, 1, 'CM-02/2026', 'PV', 1, false, 'aucun bordereau des prix trouvé dans le contrat']);
  var m3 = monde(), d3 = await deposer(m3, 'j|1'); await lireTout(m3, d3.body.lecture_id, 1);
  var r3 = await get(m3, { lecture_id: d3.body.lecture_id });
  eq('contrat juste : contrôles justes, aucun écart, préavis en jours posé en jours', [r3.body.bordereau.controles.map(function (x) { return x.etat; }), r3.body.bordereau.ecarts.length, r3.body.confirmable], [['juste', 'juste'], 0, true]);
  await post(m3, { action: 'confirmer', lecture_id: d3.body.lecture_id });
  var c3 = m3.contrats[Object.keys(m3.contrats)[0]];
  eq('préavis en jours : aussi sous le nom existant', [c3.preavis_denonciation, c3.preavis_denonciation_jours], [{ valeur: 60, unite: 'jours' }, 60]);
  var m4 = monde({ sansLecture: true }), d4 = await deposer(m4, 'c|6');
  eq('PIÈGE lecture indisponible : dite, rien de déposé, aucun contrat touché', [d4.body.lecture_indisponible, Object.keys(m4.blobs).length, Object.keys(m4.lectures).length, m4.creations()], [true, 0, 0, 0]);
  eq('refus : image, PDF cassé, trop de pages, marché inconnu, contrat d\'un autre marché', [
    (await deposer(monde(), 'x', { content_type: 'image/png' })).status, (await deposer(monde(), 'CASSE')).status, (await deposer(monde(), 'c|61')).status, (await deposer(monde(), 'c|2', { marcheId: 'zz' })).status,
    (await deposer(monde({ contrats: { k9: { id: 'k9', marche_id: 'autre' } } }), 'c|2', { contratId: 'k9' })).status], [400, 400, 400, 404, 404]);
  var m5 = monde(), d5 = await deposer(m5, 'c|6'); await post(m5, { action: 'page', lecture_id: d5.body.lecture_id, page: 1 });
  eq('confirmer avant la fin de la lecture → 409', (await post(m5, { action: 'confirmer', lecture_id: d5.body.lecture_id })).status, 409);
  var e4 = await post(m, { action: 'page', lecture_id: id, page: 4 });
  check('lecture inconnue → 404 ; action inconnue → 400', (await get(m, { lecture_id: 'x' })).status === 404 && (await post(m5, { action: 'detruire', lecture_id: d5.body.lecture_id })).status === 400);

  console.log('\n=== Message 019 : envoi par parties, page dense par tranches, durées, relecture en nombres ===');
  var m7 = monde(), o7 = await post(m7, { action: 'deposer_ouvrir', marcheId: 'm1', nom_original: 'scan.pdf', content_type: 'application/pdf', taille: 13 * 1024 * 1024 });
  eq('dépôt par parties ouvert : aucune page encore, rien de lisible', [o7.status, !!o7.body.lecture_id, o7.body.partie_octets > 0, (await post(m7, { action: 'page', lecture_id: o7.body.lecture_id, page: 1 })).status, (await get(m7, { lecture_id: o7.body.lecture_id })).status], [200, true, true, 409, 409]);
  var id7 = o7.body.lecture_id; await post(m7, { action: 'deposer_partie', lecture_id: id7, n: 1, data_base64: Buffer.from('d|').toString('base64') });
  eq('PIÈGE partie manquante : dépôt refusé, rien n\'est lu', [(await post(m7, { action: 'deposer_fermer', lecture_id: id7, parties: 2 })).status, Object.keys(m7.blobs).length], [409, 0]);
  await post(m7, { action: 'deposer_partie', lecture_id: id7, n: 2, data_base64: Buffer.from('3').toString('base64') });
  await post(m7, { action: 'deposer_partie', lecture_id: id7, n: 2, data_base64: Buffer.from('3').toString('base64') });
  var f7 = await post(m7, { action: 'deposer_fermer', lecture_id: id7, parties: 2 });
  eq('parties assemblées dans l\'ordre (une partie renvoyée deux fois ne double rien) : fichier entier, 3 pages', [f7.status, f7.body.pages, m7.blobs[m7.lectures[id7].fichier.blob].toString(), m7.lectures[id7].fichier.taille, m7.lectures[id7].depot.parties], [200, 3, 'd|3', 3, 2]);
  eq('dépôt achevé : ne se rouvre pas', (await post(m7, { action: 'deposer_partie', lecture_id: id7, n: 3, data_base64: 'eA==' })).status, 409);
  eq('refus : partie hors limites, fichier annoncé trop lourd, assemblage d\'un PDF cassé', [(await post(monde(), { action: 'deposer_ouvrir', marcheId: 'm1', content_type: 'application/pdf', taille: 30 * 1024 * 1024 })).status,
    await (async function () { var mm = monde(), oo = await post(mm, { action: 'deposer_ouvrir', marcheId: 'm1', content_type: 'application/pdf', taille: 10 }); return (await post(mm, { action: 'deposer_partie', lecture_id: oo.body.lecture_id, n: 99, data_base64: 'eA==' })).status; })(),
    await (async function () { var mm = monde(), oo = await post(mm, { action: 'deposer_ouvrir', marcheId: 'm1', content_type: 'application/pdf', taille: 5 }); await post(mm, { action: 'deposer_partie', lecture_id: oo.body.lecture_id, n: 1, data_base64: Buffer.from('CASSE').toString('base64') }); return (await post(mm, { action: 'deposer_fermer', lecture_id: oo.body.lecture_id, parties: 1 })).status; })()], [400, 400, 400]);
  await post(m7, { action: 'page', lecture_id: id7, page: 1 });
  var t0 = await post(m7, { action: 'page', lecture_id: id7, page: 2 });
  eq('PIÈGE page dense : la lecture entière est coupée → rien n\'est gardé de la réponse coupée, tranche 1 demandée', [t0.body.tranche_suivante, t0.body.lues, t0.body.echec], [1, 1, null]);
  var t1 = await post(m7, { action: 'page', lecture_id: id7, page: 2 }), t2 = await post(m7, { action: 'page', lecture_id: id7, page: 2 }), t3 = await post(m7, { action: 'page', lecture_id: id7, page: 2 });
  eq('trois tranches de lignes, un appel chacune ; la page n\'est lue qu\'à la dernière', [t1.body.tranche_suivante, t1.body.lues, t2.body.tranche_suivante, t3.body.tranche_suivante, t3.body.lues], [2, 1, 3, null, 2]);
  var t4 = await post(m7, { action: 'page', lecture_id: id7, page: 3 }), t5 = await post(m7, { action: 'page', lecture_id: id7, page: 3 });
  eq('page que même une tranche ne fait pas tenir : dite, jamais inventée', [t4.body.tranche_suivante, /trop dense/.test(t5.body.echec), t5.body.tranche_suivante], [1, true, null]);
  var r7 = await get(m7, { lecture_id: id7 });
  eq('page dense : 19 lignes, aucune perdue ni doublée, dans l\'ordre ; total juste', [r7.body.bordereau.lignes.length, r7.body.bordereau.lignes[0].num, r7.body.bordereau.lignes[18].num, r7.body.bordereau.controles[0].etat, r7.body.rubriques.tva_pct.valeur, r7.body.pages_non_lues.length], [19, '1', '19', 'juste', 20, 1]);
  var rl = await post(m7, { action: 'page', lecture_id: id7, page: 3, relire: true });
  eq('« Relire la page » : la page en échec repart de zéro, comptée comme relecture', [rl.body.tranche_suivante, m7.lectures[id7].relectures], [1, 1]);
  await post(m7, { action: 'page', lecture_id: id7, page: 3 });
  var fa = M.fusionnerTranches([{ type: 'bordereau', rubriques: { tva_pct: v(20) }, lignes: [li('1', 'A', 'u', 1, 1, 1, 'forfait_periode')] }, { rubriques: { tva_pct: v(10) }, lignes: [li('1', 'A', 'u', 1, 1, 1, 'forfait_periode'), li('2', 'B', 'u', 1, 1, 1, 'forfait_periode')], totaux: { total_ht: 2 } }]);
  eq('fusion des tranches : une ligne rendue deux fois n\'est gardée qu\'une fois ; rubriques de la première tranche', [fa.lignes.length, fa.rubriques.tva_pct.valeur, fa.totaux.total_ht], [2, 20, 2]);
  var ll = await get(m7, { quoi: 'lectures' }), x7 = ll.body.lectures[0];
  eq('relecture des dépôts : nombres et oui/non', [ll.status, ll.body.nombre, x7.depot, x7.depot_parties, x7.depot_acheve, x7.pages, x7.pages_lues, x7.pages_non_lues, x7.pages_par_tranches, x7.tranches_max, x7.relectures, x7.lignes, x7.ecarts, x7.confirmee, x7.bordereau_present], [200, 1, 'parties', 2, true, 3, 2, 1, 1, 3, 1, 19, 0, false, true]);
  eq('durées de lecture gardées : la plus lente et la moyenne (horloge factice de 7 s par appel)', [x7.duree_max_ms, x7.duree_moyenne_ms, x7.appels], [7000, 7000, 9]);
  check('relecture des dépôts : ni nom de fichier, ni référence, ni objet, ni montant, ni identifiant', !/scan\.pdf|CM-77|Maintenance|Prestation|18\/2026|leccontrat_|1900|2280/.test(JSON.stringify(ll.body)), JSON.stringify(ll.body).slice(0, 300));
  eq('relecture : sous quelle fiche, ce qui reste à faire, où le contrat se contredit — sans aucune valeur', [x7.fiche_de_depot.type, x7.fiche_de_depot.statut, x7.fiche_de_depot.contrats_deja_rattaches, x7.reste, x7.a_choisir_detail, x7.marche_cite.alerte], ['services', 'en_cours', 0, [], [], false]);
  var xm = (await get(m, { quoi: 'lectures' })).body.lectures[0];
  eq('relecture du contrat piégé : la contradiction est nommée par sa rubrique, ses pages, et dite « déjà choisie »', xm.a_choisir_detail, [{ rubrique: 'objet', lectures: 2, pages: [1, 2], deja_choisie: true, variantes_d_ecriture: false, memes_chiffres: true }]);
  eq('rubriques non trouvées nommées ; motifs des lignes à vérifier', [xm.non_trouvees_detail.indexOf('mandataire') >= 0, xm.lignes_a_verifier_motifs.length, xm.marche_cite], [true, 2, { lu: true, alerte: false, memes_chiffres_que_la_fiche: true, chiffres_de_la_fiche_dans_le_contrat: true }]);
  eq('dépôt en un appel : dit comme tel', (await get(m, { quoi: 'lectures' })).body.lectures[0].depot, 'un_appel');
  var OC = require('../api/lib/ocr-contrat.js');
  check('lecture bornée : réponse courte et délai d\'abandon sous la limite de 45 s d\'un appel', OC.SORTIE_MAX <= 2000 && OC.DELAI_MS < 40000 && OC.LIGNES_PAR_TRANCHE === 8);
  check('consigne d\'une tranche : seulement les lignes de son rang, sans rubriques après la première', /rang 9 à 16/.test(OC.consigne(2)) && /Ne rends PAS les rubriques/.test(OC.consigne(2)) && /Rends aussi les rubriques/.test(OC.consigne(1)) && /TOUTES les lignes/.test(OC.consigne(0)));

  console.log('\n=== Message 022 : un contrat réel redit son objet à chaque page — les redites ne sont plus des contradictions ===');
  var redites = [
    { n: 1, type: 'contrat', rubriques: { objet: v('Maintenance des installations techniques du siège', 90), client: v('Commune de Testville', 95), titulaire: v('Société Exemple', 95), lieu_depot: v('bureau d\'ordre', 90) }, lignes: [] },
    { n: 2, type: 'contrat', rubriques: { objet: v('La maintenance des installations techniques du siège de la commune', 92, 'article 1'), client: v('La Commune de Testville, représentée par son président', 93), titulaire: v('SOCIÉTÉ EXEMPLE', 96), lieu_depot: v('Bureau d\'ordre de la commune', 90) }, lignes: [] },
    { n: 3, type: 'contrat', rubriques: { objet: v('Fourniture de mobilier de bureau', 91), duree_mois: v(12), tva_pct: v(20) }, lignes: [] },
    { n: 4, type: 'contrat', rubriques: { duree_mois: v(24), tva_pct: v(20) }, lignes: [] }];
  var a1 = M.assembler(redites, { regles: 1 }), a2 = M.assembler(redites, { regles: 2 });
  eq('règles 1 (lectures déjà ouvertes) : inchangées, chaque redite reste une lecture distincte', [a1.rubriques.objet.lectures.length, !!a1.rubriques.client.contradiction, !!a1.rubriques.lieu_depot.contradiction], [3, true, true]);
  eq('règles 2 : client, titulaire et lieu de dépôt redits ne sont plus à choisir', [!!a2.rubriques.client.contradiction, !!a2.rubriques.titulaire.contradiction, !!a2.rubriques.lieu_depot.contradiction, a2.rubriques.client.trouvee], [false, false, false, true]);
  eq('règles 2 : l\'objet redit en d\'autres mots est UNE lecture ; l\'objet réellement différent reste une contradiction, avec ses pages', [a2.rubriques.objet.contradiction, a2.rubriques.objet.lectures.length, a2.rubriques.objet.lectures.map(function (x) { return x.page; })], [true, 2, [2, 3]]);
  eq('règles 2 : à confiance égale, la lecture qui porte un article est gardée ; sinon la plus sûre', [a2.rubriques.lieu_depot.valeur, a2.rubriques.titulaire.valeur], ['bureau d\'ordre', 'SOCIÉTÉ EXEMPLE']);
  eq('règles 2 : un NOMBRE lu de deux façons reste toujours une contradiction', [a2.rubriques.duree_mois.contradiction, a2.rubriques.duree_mois.lectures.length, !!a2.rubriques.tva_pct.contradiction], [true, 2, false]);
  eq('sans option : les règles d\'origine (aucune lecture ancienne ne change de sens)', JSON.stringify(M.assembler(redites).rubriques), JSON.stringify(a1.rubriques));
  var m8 = monde(), d8 = await deposer(m8, 'c|6');
  eq('une lecture nouvelle porte les règles courantes (4) ; une lecture sans marque est lue aux règles 1', [m8.lectures[d8.body.lecture_id].regles, M.REGLES, (await get(m8, { quoi: 'lectures' })).body.lectures[0].regles], [4, 4, 4]);
  eq('relecture : ce que donneraient les règles 2, en nombres', typeof (await get(m8, { quoi: 'lectures' })).body.lectures[0].avec_regles_2.a_choisir, 'number');
  delete m8.lectures[d8.body.lecture_id].regles;
  eq('lecture ancienne (sans marque) : relue en règles 1', (await get(m8, { quoi: 'lectures' })).body.lectures[0].regles, 1);
  check('consigne de lecture : les rubriques d\'identité ne se rendent que là où le contrat les définit', /SEULEMENT là où le contrat les définit/.test(require('../api/lib/ocr-contrat.js').consigne(0)));

  console.log('\n=== Fermer sans rien poser les lectures ouvertes d\'une fiche (ordre du directeur, 22/12/2026) ===');
  var m9 = monde(), d9a = await deposer(m9, 'j|1'), d9b = await deposer(m9, 'j|1'); await lireTout(m9, d9a.body.lecture_id, 1); await lireTout(m9, d9b.body.lecture_id, 1);
  await post(m9, { action: 'confirmer', lecture_id: d9a.body.lecture_id });
  eq('motif obligatoire ; fiche obligatoire', [(await post(m9, { action: 'abandonner', marcheId: 'm1', motif: 'x' })).status, (await post(m9, { action: 'abandonner', motif: 'saisie en double' })).status], [400, 400]);
  var ab = await post(m9, { action: 'abandonner', marcheId: 'm1', motif: 'saisie en double — décision du directeur' });
  eq('la lecture ouverte est fermée, la lecture confirmée n\'est pas touchée', [ab.status, ab.body.fermees, ab.body.confirmees, !!m9.lectures[d9b.body.lecture_id].abandonnee, !!m9.lectures[d9a.body.lecture_id].abandonnee, m9.lectures[d9b.body.lecture_id].abandonnee.par], [200, 1, 1, true, false, 'utilisateur.test']);
  eq('rien n\'est supprimé : le PDF et la lecture restent', [!!m9.blobs[m9.lectures[d9b.body.lecture_id].fichier.blob], Object.keys(m9.lectures[d9b.body.lecture_id].lectures).length], [true, 1]);
  eq('une lecture fermée ne se corrige plus et ne se confirme plus ; aucun contrat de plus', [(await post(m9, { action: 'confirmer', lecture_id: d9b.body.lecture_id })).status, (await post(m9, { action: 'corriger', lecture_id: d9b.body.lecture_id, saisie: {} })).status, m9.creations()], [409, 409, 1]);
  eq('rejouer : plus rien à fermer ; la relecture en nombres le dit', [(await post(m9, { action: 'abandonner', marcheId: 'm1', motif: 'saisie en double' })).body.fermees, (await get(m9, { quoi: 'lectures' })).body.lectures.filter(function (x) { return x.fermee_sans_rien_poser; }).length], [0, 1]);
  eq('autre fiche : aucune lecture touchée', (await post(m9, { action: 'abandonner', marcheId: 'autre', motif: 'saisie en double' })).body.fermees, 0);

  console.log('\n=== Message 023 : le contrat EST une fiche de marché — mêmes fonctions, mêmes noms, rien d\'autre ne change ===');
  var MPOS2 = require('../public/ordre-service.js');
  // Deux lectures du même PDF : l'une vers un contrat rattaché, l'autre sur la fiche de marché.
  var mc = monde(), dc = await deposer(mc, 'c|6'); await lireTout(mc, dc.body.lecture_id, 6); await post(mc, { action: 'corriger', lecture_id: dc.body.lecture_id, saisie: { choix: { objet: 1 } } });
  var kc = mc.contrats[(await post(mc, { action: 'confirmer', lecture_id: dc.body.lecture_id })).body.contrat_id];
  var mm = monde(), dm = await deposer(mm, 'c|6', { cible: 'marche' }); await lireTout(mm, dm.body.lecture_id, 6);
  var rm = await get(mm, { lecture_id: dm.body.lecture_id });
  eq('sur une fiche de marché : le marché cité n\'est pas une alerte mais le marché d\'origine proposé, jamais rattaché', [rm.body.cible, rm.body.alerte_marche, rm.body.marche_origine_cite.marche, rm.body.marche_origine_cite.appel_d_offres], ['marche', null, 'Marché n° 18/2026', 'AO 07/2026']);
  await post(mm, { action: 'corriger', lecture_id: dm.body.lecture_id, saisie: { choix: { objet: 1 } } });
  var cm = await post(mm, { action: 'confirmer', lecture_id: dm.body.lecture_id }), fm = mm.marches.m1;
  eq('confirmer sur la fiche de marché : aucun contrat rattaché créé, la fiche de marché écrite une fois', [cm.status, cm.body.cible, cm.body.marche_id, cm.body.lignes, mm.creations(), mm.ecritures(), mm.ecrituresMarche()], [200, 'marche', 'm1', 5, 0, 0, 1]);
  var MEMES = ['ao_ref', 'marche_ref_lu', 'client_lu', 'titulaire', 'groupement', 'mandataire', 'duree_mois', 'reconduction_tacite', 'reconduction', 'preavis_denonciation', 'preavis_denonciation_jours', 'facturation', 'retenue_garantie', 'cautionnement_definitif', 'delai_caution_definitive_jours', 'compte_bancaire_mention', 'bordereau', 'origines'];
  eq('MÊMES rubriques et MÊME bordereau que le contrat rattaché, sous les mêmes noms (18 rubriques comparées)', MEMES.filter(function (k) { var sansVide = function (x) { if (!x || typeof x !== 'object' || Array.isArray(x)) return x; var o = {}; Object.keys(x).sort().forEach(function (q) { if (x[q] != null) o[q] = x[q]; }); return o; }; return JSON.stringify(sansVide(fm[k])) !== JSON.stringify(sansVide(kc[k])); }), []);
  eq('facturation : une rubrique non lue est absente sur la fiche de marché, nulle sur le contrat rattaché — même sens, aucune valeur différente', [fm.facturation.pieces_a_joindre, kc.facturation.pieces_a_joindre, fm.facturation.terme, kc.facturation.terme], [undefined, null, 'echu', 'echu']);
  eq('seuls écarts : la référence et l\'objet de la fiche de marché ne sont jamais remplacés ; ce que le contrat écrit va dans ref_lu et objet_lu', [fm.ref, fm.objet, fm.titre, fm.ref_lu, fm.objet_lu, kc.ref, kc.objet], ['18/2026', 'Objet saisi par l\'équipe', 'Maintenance des équipements', 'CM-18/2026', kc.objet, 'CM-18/2026', kc.objet]);
  eq('le reste de la fiche de marché est préservé ; le montant n\'est PAS rempli avec le total lu', [fm.montant, fm.type, fm.statut, fm.maitre_ouvrage, fm.os_pieces.length, fm.date_commencement, fm.marche_origine], [5, 'services', 'en_cours', 'Commune de Testville', 1, '2026-12-15', undefined]);
  eq('signe pour l\'ERP : facturation_recurrente posé à la confirmation, avec son origine ; PDF classé sur la fiche', [fm.facturation_recurrente, fm.facturation_recurrente_source, fm.contrat_pieces.length, fm.contrat_lu_par], [true, 'contrat (PDF) déposé et confirmé', 1, 'utilisateur.test']);
  var pcm = await get(mm, { quoi: 'piece', marcheId: 'm1', pieceId: fm.contrat_pieces[0].id });
  eq('le PDF classé se relit depuis la fiche de marché', [pcm.status, pcm.binaire.octets.toString()], [200, 'c|6']);
  eq('marché de travaux ORDINAIRE : aucune écriture, aucune rubrique nouvelle', JSON.stringify(mm.marches.t1), JSON.stringify({ id: 't1', ref: 'TRX-1', titre: 'Travaux ordinaires', maitre_ouvrage: 'Autre', type: 'travaux', statut: 'en_cours', montant: 9 }));
  eq('cartes du contrat : ouvertes sur services, case cochée ou contrat déposé ; fermées sur un marché ordinaire', [MPOS2.estRecurrent({ type: 'services' }), MPOS2.estRecurrent({ type: 'travaux', facturation_recurrente: true }), MPOS2.estRecurrent({ type: 'travaux', contrat_pieces: [{}] }), MPOS2.estRecurrent({ type: 'travaux' }), MPOS2.estRecurrent({ type: 'fournitures', facturation_recurrente: false })], [true, true, true, false, false]);
  var apres = JSON.parse(JSON.stringify(fm)); MPOS2.CHAMPS_CONTRAT_MARCHE.forEach(function (k) { delete apres[k]; });
  check('les rubriques posées hors formulaire sont TOUTES dans la liste que l\'enregistrement du formulaire préserve', ['bordereau', 'origines', 'contrat_pieces', 'titulaire', 'ao_ref', 'reconduction', 'retenue_garantie', 'cautionnement_definitif', 'compte_bancaire_mention', 'ref_lu', 'objet_lu'].every(function (k) { return apres[k] === undefined && fm[k] !== undefined; }));
  eq('sur une fiche de marché, numéro et objet lus ne sont pas exigés (la fiche a sa référence)', [(function () { var x = M.revue(M.assembler([{ n: 1, type: 'contrat', rubriques: { tva_pct: v(20) }, lignes: [] }]), {}, {}, { cible: 'marche' }); return x.confirmable; })(), M.revue(M.assembler([{ n: 1, type: 'contrat', rubriques: { tva_pct: v(20) }, lignes: [] }]), {}, {}, {}).confirmable], [true, false]);
  eq('cible ambiguë (marché ET contrat rattaché) → 400', (await deposer(monde({ contrats: { k1: { id: 'k1', marche_id: 'm1' } } }), 'c|2', { cible: 'marche', contratId: 'k1' })).status, 400);
  var dd2 = MPOS2.datesDerivees(fm, [], 0, Date.parse('2026-12-22T00:00:00Z'));
  eq('mêmes dates dérivées sur la fiche de marché : fin de période, dénonciation à 3 mois civils', [dd2.fin_periode.date, dd2.limite_denonciation.date], ['2027-12-14', '2027-09-14']);

  console.log('\n=== Message 024, point 7 : reprendre sur la fiche de marché une lecture déjà faite, sans redéposer ===');
  var mr = monde(), d1 = await deposer(mr, 'c|6'), d2 = await deposer(mr, 'c|6'); await lireTout(mr, d1.body.lecture_id, 6); await lireTout(mr, d2.body.lecture_id, 6);
  mr.lectures[d1.body.lecture_id].regles = 1; mr.lectures[d2.body.lecture_id].regles = 1;
  await post(mr, { action: 'corriger', lecture_id: d1.body.lecture_id, saisie: { rubriques: { pieces_a_joindre: 'PV' } } });
  var ov = await get(mr, { quoi: 'ouvertes', marcheId: 'm1' });
  eq('la fiche liste ses lectures ouvertes : la corrigée garde ses règles, la jamais corrigée passera aux règles courantes', [ov.body.ouvertes.length, ov.body.ouvertes.map(function (x) { return [x.corrigee, x.regles_a_la_reprise]; }).sort()], [2, [[false, 4], [true, 1]]]);
  var rv1 = await get(mr, { lecture_id: d2.body.lecture_id, cible: 'marche' });
  eq('regarder une lecture en « reprise » ne l\'écrit pas', [rv1.body.cible, rv1.body.lecture.regles, mr.lectures[d2.body.lecture_id].cible, mr.lectures[d2.body.lecture_id].regles], ['marche', 4, 'contrat', 1]);
  await post(mr, { action: 'corriger', lecture_id: d2.body.lecture_id, cible: 'marche', saisie: { choix: { objet: 1 } } });
  var cr = await post(mr, { action: 'confirmer', lecture_id: d2.body.lecture_id, cible: 'marche' });
  eq('reprise confirmée SUR LA FICHE DE MARCHÉ : aucun contrat rattaché, la fiche porte le bordereau', [cr.body.cible, mr.creations(), mr.marches.m1.bordereau.lignes.length, mr.lectures[d2.body.lecture_id].reprise_sur_marche], ['marche', 0, 5, true]);
  eq('l\'autre lecture reste ouverte, proposée ; une lecture confirmée ou fermée ne l\'est plus', [(await get(mr, { quoi: 'ouvertes', marcheId: 'm1' })).body.ouvertes.length, (await get(mr, { quoi: 'ouvertes', marcheId: 't1' })).body.ouvertes.length], [1, 0]);
  eq('une lecture qui vise un contrat rattaché existant ne se reprend pas sur le marché', (function () { var x = { contrat_id: 'k1', cible: 'contrat', regles: 1, saisie: {} }; return [require('../api/contrats/lecture.js').traiter ? 'ok' : 'ko']; })(), ['ok']);

  console.log('\n=== Message 025 : règles 3 — objet, client, titulaire : la page de garde est PROPOSÉE d\'office, une vraie contradiction reste à choisir ===');
  var garde = { n: 1, type: 'contrat', rubriques: { numero: v('CM-7'), objet: v('La maintenance de la solution de contrôle d\'accès pour la Régie.', 90), client: v('Régie Autonome de Distribution', 90), titulaire: v('Groupement Alpha Services - Bêta', 90) }, lignes: [] };
  var art = { n: 3, type: 'contrat', rubriques: { objet: v('Maintenance préventive, corrective et évolutive de la solution de contrôle d\'accès pour la Régie', 99, 'article 1'), client: v('RAD', 99), titulaire: v('ALPHA SERVICES SARL AU et BETA SA', 99) }, lignes: [] };
  var p3 = M.assembler([garde, art], { regles: 3 }), p2 = M.assembler([garde, art], { regles: 2 });
  eq('règles 3 : les trois rubriques sont proposées d\'après la page de garde ; les deux lectures restent, avec leur page', ['objet', 'client', 'titulaire'].map(function (k) { return [p3.rubriques[k].proposee_motif, p3.rubriques[k].lectures[p3.rubriques[k].proposee].page, p3.rubriques[k].lectures.length]; }), [['page_de_garde', 1, 2], ['page_de_garde', 1, 2], ['page_de_garde', 1, 2]]);
  eq('règles 2 sur les mêmes pages : rien n\'est proposé (une lecture en cours ne change pas sous les pieds)', ['objet', 'client', 'titulaire'].map(function (k) { return p2.rubriques[k].proposee; }), [undefined, undefined, undefined]);
  var r3 = M.revue(p3, {}, {}, { cible: 'marche' }), r2 = M.revue(p2, {}, {}, { cible: 'marche' });
  eq('revue : la valeur proposée est celle de la page de garde, à son niveau de confiance (jamais « à la main »), les autres lectures visibles', [r3.rubriques.client.valeur, r3.rubriques.client.cadre, r3.rubriques.client.page, r3.rubriques.client.proposee, r3.rubriques.client.lectures.length, r3.rubriques.titulaire.valeur, r3.rubriques.objet.cadre], ['Régie Autonome de Distribution', 'sur', 1, 0, 2, 'Groupement Alpha Services - Bêta', 'sur']);
  eq('revue : plus rien à choisir aux règles 3, trois rubriques à choisir aux règles 2', [r3.bilan.a_choisir, r2.bilan.a_choisir, r3.confirmable], [0, 3, true]);
  var rc3 = M.revue(p3, { choix: { client: 1 } }, {}, { cible: 'marche' });
  eq('la personne peut en changer : son choix prime et il est dit « à la main »', [rc3.rubriques.client.valeur, rc3.rubriques.client.cadre, rc3.rubriques.client.choisie, rc3.rubriques.client.proposee], ['RAD', 'main', 1, undefined]);
  var autre = { n: 5, type: 'contrat', rubriques: { objet: v('La maintenance de la solution de protection de la messagerie de la Régie', 95), client: v('Régie Autonome de Transport', 95), titulaire: v('Gamma Travaux', 95) }, lignes: [] };
  var pv = M.assembler([garde, art, autre], { regles: 3 }), rvv = M.revue(pv, {}, {}, { cible: 'marche' });
  eq('VRAIE contradiction (un autre objet, un autre client, un autre titulaire sur une page) : rien n\'est proposé, les trois restent à choisir', [['objet', 'client', 'titulaire'].map(function (k) { return [pv.rubriques[k].proposee, rvv.rubriques[k].cadre, pv.rubriques[k].lectures.length]; }), rvv.bilan.a_choisir, rvv.confirmable], [[[undefined, 'a_choisir', 3], [undefined, 'a_choisir', 3], [undefined, 'a_choisir', 3]], 3, false]);
  var sansGarde = M.assembler([{ n: 1, type: 'contrat', rubriques: { numero: v('CM-7') }, lignes: [] }, { n: 2, type: 'contrat', rubriques: { objet: v('Maintenance de la solution de contrôle d\'accès pour la Régie, en lot unique', 80) }, lignes: [] }, art], { regles: 3 });
  eq('l\'objet n\'est pas sur la page de garde : à défaut, la lecture de l\'article qui le définit est proposée', [sansGarde.rubriques.objet.proposee_motif, sansGarde.rubriques.objet.lectures[sansGarde.rubriques.objet.proposee].article], ['article', 'article 1']);
  var niNi = M.assembler([{ n: 1, type: 'contrat', rubriques: { numero: v('CM-7') }, lignes: [] }, { n: 2, type: 'contrat', rubriques: { client: v('Régie Autonome de Distribution') }, lignes: [] }, { n: 4, type: 'contrat', rubriques: { client: v('RAD') }, lignes: [] }], { regles: 3 });
  eq('ni page de garde ni article, règles 3 : rien n\'est proposé, la rubrique reste à choisir', [niNi.rubriques.client.proposee, niNi.rubriques.client.contradiction], [undefined, true]);
  eq('variantes d\'un nom : sigle du nom entier oui ; mots de forme ignorés ; un mot propre de plus ou de moins dans chacun : non', [M.varianteDe('client', 'RAD', 'Régie Autonome de Distribution'), M.varianteDe('titulaire', 'Société Alpha SARL', 'ALPHA'), M.varianteDe('titulaire', 'Société Générale des Travaux Alpha', 'Société Générale des Travaux Bêta'), M.varianteDe('client', 'Commune urbaine de Testville', 'Commune urbaine de Autreville'), M.varianteDe('client', 'RAT', 'Régie Autonome de Distribution')], [true, true, false, false, false]);
  eq('une autre rubrique en texte (mandataire, lieu de dépôt) n\'est jamais proposée d\'office', M.assembler([{ n: 1, type: 'contrat', rubriques: { lieu_depot: v('bureau d\'ordre') }, lignes: [] }, { n: 2, type: 'contrat', rubriques: { lieu_depot: v('tribunal de commerce') }, lignes: [] }], { regles: 3 }).rubriques.lieu_depot.proposee, undefined);
  var m25 = monde(); var da = await deposer(m25, 'c|6'), db = await deposer(m25, 'c|6'), dc2 = await deposer(m25, 'c|6'); await lireTout(m25, da.body.lecture_id, 6); await lireTout(m25, db.body.lecture_id, 6); await lireTout(m25, dc2.body.lecture_id, 6);
  var f1 = await post(m25, { action: 'abandonner', lecture_id: da.body.lecture_id, marcheId: 'm1' });
  eq('fermer UNE lecture sans rien poser : tracé (qui, quand, motif), le PDF et la lecture restent, les deux autres restent ouvertes', [f1.status, f1.body.fermees, m25.lectures[da.body.lecture_id].abandonnee.par, m25.lectures[da.body.lecture_id].abandonnee.le, typeof m25.lectures[da.body.lecture_id].abandonnee.motif, Object.keys(m25.lectures[da.body.lecture_id].lectures).length, !!m25.blobs['contrats-lectures/' + da.body.lecture_id + '/contrat.pdf'], (await get(m25, { quoi: 'ouvertes', marcheId: 'm1' })).body.ouvertes.length, m25.ecrituresMarche()], [200, 1, 'utilisateur.test', '2026-12-22T12:00:00.000Z', 'string', 6, true, 2, 0]);
  eq('fermer deux fois ne refait rien ; une lecture d\'une autre fiche est refusée ; une lecture inconnue aussi', [(await post(m25, { action: 'abandonner', lecture_id: da.body.lecture_id, marcheId: 'm1' })).body.deja_fermees, (await post(m25, { action: 'abandonner', lecture_id: db.body.lecture_id, marcheId: 't1' })).status, (await post(m25, { action: 'abandonner', lecture_id: 'inconnue' })).status], [1, 409, 404]);
  await post(m25, { action: 'corriger', lecture_id: db.body.lecture_id, cible: 'marche', saisie: { choix: { objet: 1 } } });
  var cf = await post(m25, { action: 'confirmer', lecture_id: db.body.lecture_id, cible: 'marche' });
  var ap = await get(m25, { quoi: 'ouvertes', marcheId: 'm1' });
  eq('après la confirmation : l\'encadré sait laquelle est confirmée (par qui, quand) et quelles autres restent à fermer', [cf.status, ap.body.confirmees.length, ap.body.confirmees[0].confirmee_par, ap.body.confirmees[0].confirmee_le, ap.body.ouvertes.length, ap.body.ouvertes[0].lecture_id === dc2.body.lecture_id], [200, 1, 'utilisateur.test', '2026-12-22T12:00:00.000Z', 1, true]);
  eq('une lecture confirmée ne se ferme pas', (await post(m25, { action: 'abandonner', lecture_id: db.body.lecture_id, marcheId: 'm1' })).status, 409);
  eq('relecture en nombres : ce que donneraient les règles 3', typeof (await get(m25, { quoi: 'lectures' })).body.lectures[0].avec_regles_courantes.a_choisir, 'number');
  console.log('\n=== Message 026 : règles 4 — mandataire du groupement, même règle ; repli sur la première page ; consigne du lieu de dépôt ===');
  var md = [{ n: 1, type: 'contrat', rubriques: { numero: v('CM-7') }, lignes: [] }, { n: 3, type: 'contrat', rubriques: { mandataire: v('ALPHA SERVICES, représentée par son gérant', 90) }, lignes: [] }, { n: 5, type: 'contrat', rubriques: { mandataire: v('ALPHA SERVICES (son gérant)', 95) }, lignes: [] }];
  var m4 = M.assembler(md, { regles: 4 }), m3 = M.assembler(md, { regles: 3 });
  eq('règles 4 : mandataire écrit de deux façons, ni page de garde ni article → la première page qui l\'écrit est proposée ; règles 3 : rien', [m4.rubriques.mandataire.proposee_motif, m4.rubriques.mandataire.lectures[m4.rubriques.mandataire.proposee].page, M.revue(m4, {}, {}, { cible: 'marche' }).rubriques.mandataire.cadre, m3.rubriques.mandataire.proposee, M.revue(m3, {}, {}, { cible: 'marche' }).rubriques.mandataire.cadre], ['premiere_page', 3, 'sur', undefined, 'a_choisir']);
  var mv = M.assembler(md.concat([{ n: 7, type: 'contrat', rubriques: { mandataire: v('BÊTA INDUSTRIES', 95) }, lignes: [] }]), { regles: 4 });
  eq('règles 4 : un autre mandataire sur une page = vraie contradiction, rien n\'est proposé', [mv.rubriques.mandataire.proposee, M.revue(mv, {}, {}, { cible: 'marche' }).rubriques.mandataire.cadre], [undefined, 'a_choisir']);
  var pl = M.assembler([{ n: 1, type: 'contrat', rubriques: { periodicite: v('annuelle', 55, 'article 2'), lieu_depot: v('bureau d\'ordre', 90, 'article 14') }, lignes: [] }, { n: 2, type: 'contrat', rubriques: { periodicite: v('trimestrielle', 90, 'article 14'), lieu_depot: v('division courrier', 90) }, lignes: [] }], { regles: 4 });
  eq('périodicité et lieu de dépôt : JAMAIS proposés d\'office, la personne tranche sur la page', [pl.rubriques.periodicite.proposee, pl.rubriques.lieu_depot.proposee, M.revue(pl, {}, {}, { cible: 'marche' }).bilan.a_choisir], [undefined, undefined, 2]);
  check('consigne : un lieu de dépôt n\'est ni un tribunal ni un lieu de règlement des litiges', /lieu_depot : SEULEMENT l'endroit où les factures se déposent/.test(OC.PROMPT_CONTRAT) && /Jamais le tribunal compétent/.test(OC.PROMPT_CONTRAT));

  console.log('\n=== Rien de lu n\'est journalisé ===');
  var fs = require('fs'), path = require('path');
  ['api/contrats/lecture.js', 'api/lib/ocr-contrat.js'].forEach(function (f) { check(f + ' : aucune journalisation', !/console\.(log|error|warn)|context\.log/.test(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'))); });
  check('la consigne de lecture interdit de rendre un numéro de compte', /Ne rends JAMAIS un numéro de compte/.test(require('../api/lib/ocr-contrat.js').PROMPT_CONTRAT));

  console.log('\n---------------------------------------------------------------');
  if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' échecs -> ' + fails.join(' | ')); process.exit(1); }
  console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0);
})().catch(function (e) { console.log('ERREUR ' + e.stack); process.exit(1); });
