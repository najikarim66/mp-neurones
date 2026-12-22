/* =========================================================================
 * MPContratLecture — « Déposer le contrat (PDF) » : règles PURES (boîte MP message 018, 22/12/2026).
 *
 * Demande du directeur : ne plus rien ressaisir dans l'ERP. On dépose le PDF du contrat rattaché ; il est lu page par page ; ses rubriques
 * et son bordereau des prix sont PROPOSÉS en regard de la page ; une personne revoit puis confirme ; l'ERP lit la fiche du contrat.
 * Ce module ne touche ni au réseau, ni à la base, ni au DOM : exécuté tel quel par le navigateur, par le serveur (copie
 * api/contrat-lecture.js tenue par la gate module-copy) et par la gate test/contrat-lecture.test.js.
 *
 * Règles tenues ici :
 *  - chaque valeur lue est une proposition avec sa page, son article et sa confiance : sûre (>= seuil, paramètre), douteuse, ou
 *    « non trouvée dans le contrat » — jamais devinée ;
 *  - quand le document se contredit (deux lectures différentes d'une même rubrique), les deux sont montrées avec leur page : la
 *    personne choisit, rien n'est tranché d'office ;
 *  - bordereau : quantité × prix = montant de la ligne ; somme des lignes = total hors taxes lu ; total + TVA = TTC lu. Un écart est
 *    AFFICHÉ avec les deux nombres, jamais corrigé en silence ; une ligne incertaine reste « à vérifier » ;
 *  - un contrat sans bordereau est dit, aucune ligne n'est inventée ;
 *  - le compte bancaire n'est JAMAIS repris : seulement « un compte est désigné à l'article n, page n » ;
 *  - rien n'est écrit sur la fiche avant « Confirmer » ; chaque valeur garde son origine (« contrat, page n ») et qui l'a confirmée.
 * ES5 strict.
 * ========================================================================= */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MPContratLecture = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SEUIL_DEFAUT = 80, MAX_PAGES = 60, MAX_MO = 20, TOLERANCE = 0.011, REGLES = 4;
  var OUI_NON = ['oui', 'non'];
  /* Les rubriques lues, sous des NOMS STABLES (ils sont servis à l'ERP : ne jamais les renommer). t = texte | nombre | enum. */
  var RUBRIQUES = [
    { cle: 'numero', l: 'Numéro du contrat', t: 'texte', s: 'Contrat' },
    { cle: 'objet', l: 'Objet', t: 'texte', s: 'Contrat' },
    { cle: 'marche_ref', l: 'Marché d\'origine cité', t: 'texte', s: 'Contrat' },
    { cle: 'ao_ref', l: 'Appel d\'offres d\'origine', t: 'texte', s: 'Contrat' },
    { cle: 'client', l: 'Client', t: 'texte', s: 'Contrat' },
    { cle: 'titulaire', l: 'Titulaire', t: 'texte', s: 'Parties' },
    { cle: 'groupement', l: 'Groupement', t: 'enum', v: OUI_NON, s: 'Parties' },
    { cle: 'mandataire', l: 'Mandataire du groupement', t: 'texte', s: 'Parties' },
    { cle: 'duree_mois', l: 'Durée (mois)', t: 'nombre', s: 'Durée' },
    { cle: 'reconduction_tacite', l: 'Reconduction tacite', t: 'enum', v: OUI_NON, s: 'Durée' },
    { cle: 'reconduction_nombre_max', l: 'Nombre de reconductions', t: 'nombre', s: 'Durée' },
    { cle: 'reconduction_duree_max_mois', l: 'Durée maximale, reconductions comprises (mois)', t: 'nombre', s: 'Durée' },
    { cle: 'preavis_valeur', l: 'Préavis de dénonciation', t: 'nombre', s: 'Durée' },
    { cle: 'preavis_unite', l: 'Unité du préavis', t: 'enum', v: ['jours', 'mois'], s: 'Durée' },
    { cle: 'periodicite', l: 'Périodicité de facturation', t: 'enum', v: ['mensuelle', 'bimestrielle', 'trimestrielle', 'semestrielle', 'annuelle', 'a_la_prestation'], s: 'Facturation' },
    { cle: 'terme', l: 'Terme', t: 'enum', v: ['echu', 'a_echoir'], s: 'Facturation' },
    { cle: 'tva_pct', l: 'Taux de TVA (%)', t: 'nombre', s: 'Facturation' },
    { cle: 'retenue_garantie', l: 'Retenue de garantie', t: 'enum', v: OUI_NON, s: 'Facturation' },
    { cle: 'retenue_garantie_taux_pct', l: 'Taux de la retenue de garantie (%)', t: 'nombre', s: 'Facturation' },
    { cle: 'cautionnement_taux_pct', l: 'Cautionnement définitif (%)', t: 'nombre', s: 'Facturation' },
    { cle: 'cautionnement_delai_jours', l: 'Délai de dépôt du cautionnement (jours)', t: 'nombre', s: 'Facturation' },
    { cle: 'mentions_facture', l: 'Mentions exigées sur la facture', t: 'texte', s: 'Factures' },
    { cle: 'pieces_a_joindre', l: 'Pièces à joindre', t: 'texte', s: 'Factures' },
    { cle: 'exemplaires', l: 'Nombre d\'exemplaires', t: 'nombre', s: 'Factures' },
    { cle: 'lieu_depot', l: 'Lieu de dépôt des factures', t: 'texte', s: 'Factures' }
  ];
  var NATURES = ['forfait_periode', 'au_realise'];
  var CHAMPS_LIGNE = ['num', 'designation', 'unite', 'quantite', 'prix_unitaire_ht', 'montant_ht', 'nature', 'plafond_ht'];

  function sansAccents(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function texte(v) { var t = String(v == null ? '' : v).replace(/\s+/g, ' ').replace(/^ | $/g, ''); return t || null; }
  /* Un nombre lu : un nombre fini, ou une écriture française (« 1 250,50 ») ; tout le reste est non lu, jamais approché. */
  function nombre(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (v == null) return null;
    var t = String(v).replace(/[\s  ]/g, '').replace(/(dh|mad|dhs|%)$/i, '');
    if (!/^-?\d+([.,]\d+)?$/.test(t) && !/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return null;
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '');
    var n = Number(t.replace(',', '.'));
    return isFinite(n) ? n : null;
  }
  function conf(v) { var n = Number(v); return isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0; }
  function arrondi(n) { return Math.round(n * 100) / 100; }
  function rubrique(cle) { for (var i = 0; i < RUBRIQUES.length; i++) if (RUBRIQUES[i].cle === cle) return RUBRIQUES[i]; return null; }
  function params(p) { p = p || {}; var x = Number(p.contrat_seuil_lecture_sure != null ? p.contrat_seuil_lecture_sure : p.certificats_seuil_lecture_sure); return { seuil: isFinite(x) && x >= 1 && x <= 100 ? x : SEUIL_DEFAUT }; }
  /* Une valeur ramenée au type de sa rubrique ; null = « non trouvée » (une valeur hors de la liste d'une énumération n'est pas gardée). */
  function valeurDe(r, v) {
    if (v == null || v === '') return null;
    if (r.t === 'nombre') { var n = nombre(v); return n == null || n < 0 ? null : n; }
    if (r.t === 'enum') { var k = sansAccents(v).replace(/[^a-z]+/g, '_').replace(/^_|_$/g, ''); if (v === true) k = 'oui'; if (v === false) k = 'non'; return r.v.indexOf(k) >= 0 ? k : null; }
    return texte(v);
  }
  /* Règles 2 (message 022, premier contrat réel : l'objet était lu de six façons sur six pages) — un contrat redit son objet, son client, son titulaire
   * à chaque page avec des mots un peu différents. Deux textes sont la MÊME lecture quand l'un contient l'autre, ou quand ils partagent au moins
   * quatre cinquièmes de leurs mots. Deux textes réellement différents restent une contradiction, montrée avec ses pages. Jamais pour un nombre. */
  function motsDe(v) { return sansAccents(v).replace(/[^a-z0-9]+/g, ' ').split(' ').filter(function (x) { return x.length > 2; }); }
  function memeValeur2(r, a, b) {
    if (memeValeur(r, a, b)) return true;
    if (r.t !== 'texte') return false;
    var x = sansAccents(a).replace(/[^a-z0-9]+/g, ' ').replace(/^ | $/g, ''), y = sansAccents(b).replace(/[^a-z0-9]+/g, ' ').replace(/^ | $/g, '');
    if (x.length >= 4 && y.length >= 4 && (x.indexOf(y) >= 0 || y.indexOf(x) >= 0)) return true;
    var A = motsDe(a), B = motsDe(b), commun = 0, vus = {}, i; if (A.length < 3 || B.length < 3) return false;
    for (i = 0; i < A.length; i++) vus[A[i]] = 1;
    var uni = Object.keys(vus).length; for (i = 0; i < B.length; i++) { if (vus[B[i]] === 1) { commun++; vus[B[i]] = 2; } else if (!vus[B[i]]) { vus[B[i]] = 3; uni++; } }
    return commun / uni >= 0.8;
  }
  /* Règles 3 (décision par délégation du directeur, boîte MP message 025, 22/12/2026) — objet, client, titulaire : un contrat les redit à chaque page
   * (nom entier puis sigle, groupement puis ses membres, objet court puis objet détaillé). La lecture de la PAGE DE GARDE, à défaut celle de l'article
   * qui les définit, est PROPOSÉE d'office quand toutes les autres lectures n'en sont que des variantes d'écriture. Les autres lectures restent
   * montrées avec leur page et la personne peut en changer. Une VRAIE contradiction (une lecture qui n'est pas une variante) reste « à choisir ».
   * Variante d'un nom (client, titulaire) : mêmes mots propres une fois retirés les mots de forme (société, groupement, SARL…), ou sigle du nom entier.
   * Variante d'un objet : les trois quarts au moins des mots du plus court se retrouvent dans l'autre. */
  /* Règles 4 (boîte MP message 026, 22/12/2026) : le mandataire du groupement suit la même règle. Il n'est presque jamais sur la page de garde ni dans un
   * article numéroté (il est dans l'exposé des parties) : à défaut des deux, c'est la PREMIÈRE page qui l'écrit qui est proposée — toujours et seulement
   * quand toutes les lectures sont des variantes d'écriture. Le repli « première page » vaut pour les quatre rubriques. */
  var PROPOSABLES = { objet: 'objet', client: 'nom', titulaire: 'nom', mandataire: 'nom' }, PROPOSABLES_4 = { mandataire: 1 };
  var MOTS_DE_FORME = { de: 1, du: 1, des: 1, la: 1, le: 1, les: 1, et: 1, en: 1, au: 1, aux: 1, sa: 1, sarl: 1, sarlau: 1, sas: 1, snc: 1, ste: 1, societe: 1, groupement: 1, par: 1, pour: 1 };
  function motsPropres(v) { return sansAccents(v).replace(/[^a-z0-9]+/g, ' ').split(' ').filter(function (x) { return x.length >= 2 && !MOTS_DE_FORME[x]; }); }
  function sigleDe(v) { return sansAccents(v).replace(/[^a-z0-9]+/g, ' ').split(' ').filter(function (x) { return x && !MOTS_DE_FORME[x]; }).map(function (x) { return x.charAt(0); }).join(''); }
  function partCommune(A, B) { var vus = {}, i, n = 0, ua = 0, ub = 0, dans = {}; for (i = 0; i < A.length; i++) if (!vus[A[i]]) { vus[A[i]] = 1; ua++; } for (i = 0; i < B.length; i++) if (!dans[B[i]]) { dans[B[i]] = 1; ub++; if (vus[B[i]]) n++; } var petit = Math.min(ua, ub); return petit ? n / petit : 0; }
  function varianteDe(cle, a, b) {
    var r = { t: 'texte' }; if (memeValeur2(r, a, b)) return true;
    if (PROPOSABLES[cle] === 'objet') { var A = motsDe(a), B = motsDe(b); return A.length >= 3 && B.length >= 3 && partCommune(A, B) >= 0.75; }
    var X = motsPropres(a), Y = motsPropres(b); if (!X.length || !Y.length) return false;
    if (X.length === 1 && Y.length >= 3 && X[0] === sigleDe(b)) return true;
    if (Y.length === 1 && X.length >= 3 && Y[0] === sigleDe(a)) return true;
    return partCommune(X, Y) === 1;
  }
  function memeValeur(r, a, b) { return r.t === 'texte' ? sansAccents(a).replace(/[^a-z0-9]+/g, ' ').replace(/^ | $/g, '') === sansAccents(b).replace(/[^a-z0-9]+/g, ' ').replace(/^ | $/g, '') : a === b; }

  /* ---------- Lecture d'UNE page : la réponse du service → normalisée. Ce qui n'est pas lu reste absent ---------- */
  function lireReponsePage(brut) {
    var o = brut, i;
    if (typeof brut === 'string') { var m = brut.match(/\{[\s\S]*\}/); try { o = m ? JSON.parse(m[0]) : null; } catch (e) { o = null; } }
    if (!o || typeof o !== 'object') return { illisible: 'réponse du service de lecture illisible' };
    var type = ['contrat', 'bordereau', 'vierge', 'autre'].indexOf(o.type) >= 0 ? o.type : 'autre';
    var R = {}, src = o.rubriques && typeof o.rubriques === 'object' ? o.rubriques : {};
    for (i = 0; i < RUBRIQUES.length; i++) {
      var r = RUBRIQUES[i], x = src[r.cle]; if (x == null) continue;
      var brutV = x && typeof x === 'object' && !Array.isArray(x) ? x.valeur : x, v = valeurDe(r, brutV);
      if (v == null) continue;
      R[r.cle] = { valeur: v, confiance: conf(x && typeof x === 'object' ? x.confiance : 0), article: texte(x && typeof x === 'object' ? x.article : null) };
    }
    var L = [], lignes = Array.isArray(o.lignes) ? o.lignes : [];
    for (i = 0; i < lignes.length && L.length < 200; i++) {
      var l = lignes[i] || {}, des = texte(l.designation); if (!des && nombre(l.prix_unitaire_ht) == null && nombre(l.montant_ht) == null) continue;
      L.push({ num: texte(l.num), designation: des, unite: texte(l.unite), quantite: nombre(l.quantite), prix_unitaire_ht: nombre(l.prix_unitaire_ht), montant_ht: nombre(l.montant_ht),
        nature: NATURES.indexOf(l.nature) >= 0 ? l.nature : null, plafond_ht: nombre(l.plafond_ht), confiance: conf(l.confiance) });
    }
    var t = o.totaux && typeof o.totaux === 'object' ? o.totaux : {}, T = null;
    if (nombre(t.total_ht) != null || nombre(t.tva) != null || nombre(t.total_ttc) != null) T = { total_ht: nombre(t.total_ht), tva: nombre(t.tva), total_ttc: nombre(t.total_ttc), confiance: conf(t.confiance) };
    /* Compte bancaire : on ne garde QUE le fait qu'un compte est désigné, et où. Aucun numéro, aucune banque, quoi que rende la lecture. */
    var cb = o.compte_bancaire && typeof o.compte_bancaire === 'object' && o.compte_bancaire.present === true ? { article: texte(o.compte_bancaire.article) } : null;
    return { type: type, rubriques: R, lignes: L, totaux: T, compte_bancaire: cb, lignes_restantes: o.lignes_restantes === true };
  }
  /* Une page dense lue par TRANCHES de lignes (un appel par tranche) → une seule lecture de page : les rubriques de la première tranche qui les porte,
   * les lignes dans l'ordre des tranches, les derniers totaux lus. Une ligne rendue deux fois à l'identique par deux tranches n'est gardée qu'une fois. */
  function fusionnerTranches(parties) {
    var R = {}, L = [], T = null, cb = null, type = 'bordereau', vus = {}, i, k;
    for (i = 0; i < (parties || []).length; i++) {
      var p = parties[i] || {};
      if (i === 0 && p.type) type = p.type;
      for (k in (p.rubriques || {})) if (Object.prototype.hasOwnProperty.call(p.rubriques, k) && !R[k]) R[k] = p.rubriques[k];
      for (k = 0; k < (p.lignes || []).length; k++) { var l = p.lignes[k], cle = [l.num, l.designation, l.unite, l.quantite, l.prix_unitaire_ht, l.montant_ht].join('|'); if (vus[cle]) continue; vus[cle] = 1; L.push(l); }
      if (p.totaux) T = p.totaux;
      if (p.compte_bancaire && !cb) cb = p.compte_bancaire;
    }
    if (L.length && type !== 'contrat') type = 'bordereau';
    return { type: type, rubriques: R, lignes: L, totaux: T, compte_bancaire: cb };
  }

  /* ---------- Assemblage des pages : une proposition par rubrique, les contradictions gardées, le bordereau dans l'ordre des pages ---------- */
  /* pages = [{ n, type, rubriques, lignes, totaux, compte_bancaire } | { n, echec }] */
  function assembler(pages, o) {
    var meme = o && o.regles >= 2 ? memeValeur2 : memeValeur;
    var P = (pages || []).slice().sort(function (a, b) { return a.n - b.n; }), rub = {}, lignes = [], totaux = null, compte = null, echecs = [], vierges = [], autres = [], i, k;
    for (i = 0; i < P.length; i++) {
      var p = P[i];
      if (p.echec) { echecs.push({ n: p.n, motif: p.echec }); continue; }
      if (p.type === 'vierge') { vierges.push(p.n); continue; }
      if (p.type === 'autre' && !Object.keys(p.rubriques || {}).length && !(p.lignes || []).length) { autres.push(p.n); continue; }
      for (k in (p.rubriques || {})) if (Object.prototype.hasOwnProperty.call(p.rubriques, k)) { (rub[k] = rub[k] || []).push({ valeur: p.rubriques[k].valeur, confiance: p.rubriques[k].confiance, article: p.rubriques[k].article, page: p.n }); }
      for (k = 0; k < (p.lignes || []).length; k++) lignes.push(Object.assign({ page: p.n }, p.lignes[k]));
      if (p.totaux) totaux = Object.assign({ page: p.n }, p.totaux);
      if (p.compte_bancaire && !compte) compte = { article: p.compte_bancaire.article, page: p.n };
    }
    var rubriques = {}, regles3 = !!(o && o.regles >= 3), regles4 = !!(o && o.regles >= 4), garde = null;
    for (k in rub) if (Object.prototype.hasOwnProperty.call(rub, k)) for (i = 0; i < rub[k].length; i++) if (garde == null || rub[k][i].page < garde) garde = rub[k][i].page;
    for (i = 0; i < RUBRIQUES.length; i++) {
      var r = RUBRIQUES[i], L = rub[r.cle] || [], distincts = [], proposable = regles3 && !!PROPOSABLES[r.cle] && (regles4 || !PROPOSABLES_4[r.cle]);
      for (k = 0; k < L.length; k++) { var deja = false; for (var d = 0; d < distincts.length; d++) if (meme(r, distincts[d].valeur, L[k].valeur)) { deja = true; if (proposable && distincts[d].page === garde) continue; if (L[k].confiance > distincts[d].confiance || (L[k].confiance === distincts[d].confiance && !distincts[d].article && L[k].article)) distincts[d] = L[k]; } if (!deja) distincts.push(L[k]); }
      rubriques[r.cle] = !distincts.length ? { trouvee: false } : (distincts.length === 1 ? { trouvee: true, valeur: distincts[0].valeur, confiance: distincts[0].confiance, page: distincts[0].page, article: distincts[0].article }
        : { trouvee: true, contradiction: true, lectures: distincts });
      if (proposable && distincts.length > 1) {
        var ip = -1, motif = null;
        for (k = 0; k < distincts.length; k++) if (distincts[k].page === garde) { ip = k; motif = 'page_de_garde'; break; }
        if (ip < 0) for (k = 0; k < distincts.length; k++) if (distincts[k].article) { ip = k; motif = 'article'; break; }
        if (ip < 0 && regles4) { ip = 0; motif = 'premiere_page'; for (k = 1; k < distincts.length; k++) if (distincts[k].page < distincts[ip].page) ip = k; }
        var toutes = ip >= 0;
        for (k = 0; toutes && k < distincts.length; k++) if (k !== ip && !varianteDe(r.cle, distincts[ip].valeur, distincts[k].valeur)) toutes = false;
        if (toutes) { rubriques[r.cle].proposee = ip; rubriques[r.cle].proposee_motif = motif; }
      }
    }
    return { rubriques: rubriques, bordereau: { present: lignes.length > 0, lignes: lignes, totaux: totaux }, compte_bancaire: compte, pages_non_lues: echecs, pages_vierges: vierges, pages_sans_rubrique: autres, pages: P.length };
  }

  /* ---------- Revue : ce que l'écran montre et ce que le serveur exige ---------- */
  /* saisie = { rubriques: { cle: valeur }, choix: { cle: index de la lecture retenue }, lignes: { index: { champ: valeur } }, lignes_retirees: [index] } */
  function ligneRevue(l, s, seuil) {
    var o = {}, main = false, k;
    for (var i = 0; i < CHAMPS_LIGNE.length; i++) { k = CHAMPS_LIGNE[i]; o[k] = l[k]; }
    if (s) for (k in s) if (Object.prototype.hasOwnProperty.call(s, k) && CHAMPS_LIGNE.indexOf(k) >= 0) {
      main = true;
      o[k] = (k === 'quantite' || k === 'prix_unitaire_ht' || k === 'montant_ht' || k === 'plafond_ht') ? nombre(s[k]) : (k === 'nature' ? (NATURES.indexOf(s[k]) >= 0 ? s[k] : null) : texte(s[k]));
    }
    var motifs = [], ecart = null;
    if (!o.designation) motifs.push('désignation non lue');
    if (o.prix_unitaire_ht == null) motifs.push('prix unitaire non lu');
    if (o.nature === 'au_realise' && o.plafond_ht == null) motifs.push('ligne au réalisé sans plafond lu');
    if (o.nature == null) motifs.push('nature non lue (forfait par période ou au réalisé)');
    if (o.quantite != null && o.prix_unitaire_ht != null && o.montant_ht != null && Math.abs(arrondi(o.quantite * o.prix_unitaire_ht) - o.montant_ht) > TOLERANCE) {
      ecart = { type: 'ligne', ligne: o.num, attendu: arrondi(o.quantite * o.prix_unitaire_ht), lu: o.montant_ht };
      motifs.push('quantité × prix ≠ montant de la ligne');
    }
    if (!main && conf(l.confiance) < seuil) motifs.push('lecture douteuse');
    o.page = l.page; o.cadre = main ? 'main' : (conf(l.confiance) >= seuil ? 'sur' : 'douteux'); o.a_verifier = motifs.length > 0; o.motifs = motifs; o.ecart = ecart;
    return o;
  }
  function revue(prop, saisie, p, contexte) {
    var seuil = params(p).seuil, S = saisie || {}, sr = S.rubriques || {}, sc = S.choix || {}, sl = S.lignes || {}, retirees = S.lignes_retirees || [];
    var R = {}, reste = [], i, k, contradictions = 0;
    for (i = 0; i < RUBRIQUES.length; i++) {
      var r = RUBRIQUES[i], x = prop.rubriques[r.cle] || { trouvee: false }, o;
      if (Object.prototype.hasOwnProperty.call(sr, r.cle)) { var v = valeurDe(r, sr[r.cle]); o = { valeur: v, cadre: v == null ? 'non_trouvee' : 'main', page: null, article: null }; }
      else if (x.contradiction) {
        var ix = sc[r.cle];
        if (ix != null && x.lectures[ix]) o = { valeur: x.lectures[ix].valeur, cadre: 'main', page: x.lectures[ix].page, article: x.lectures[ix].article, choisie: +ix };
        else if (x.proposee != null && x.lectures[x.proposee]) { var lp = x.lectures[x.proposee]; o = { valeur: lp.valeur, cadre: conf(lp.confiance) >= seuil ? 'sur' : 'douteux', page: lp.page, article: lp.article, confiance: conf(lp.confiance), proposee: x.proposee, proposee_motif: x.proposee_motif }; }
        else { o = { valeur: null, cadre: 'a_choisir', page: null, article: null }; contradictions++; reste.push('choisir la bonne lecture : ' + r.l.toLowerCase()); }
        o.lectures = x.lectures;
      }
      else if (x.trouvee) o = { valeur: x.valeur, cadre: conf(x.confiance) >= seuil ? 'sur' : 'douteux', page: x.page, article: x.article, confiance: conf(x.confiance) };
      else o = { valeur: null, cadre: 'non_trouvee', page: null, article: null };
      R[r.cle] = o;
    }
    var surMarche = !!(contexte && contexte.cible === 'marche');
    if (!surMarche) { if (!R.numero.valeur) reste.push('renseigner le numéro du contrat'); if (!R.objet.valeur && R.objet.cadre !== 'a_choisir') reste.push('renseigner l\'objet'); }
    if (R.preavis_valeur.valeur != null && !R.preavis_unite.valeur) reste.push('préciser l\'unité du préavis (jours ou mois)');
    /* Bordereau et contrôles. */
    var lignes = [], ecarts = [], somme = 0, nonChiffrees = 0;
    for (i = 0; i < prop.bordereau.lignes.length; i++) {
      if (retirees.indexOf(i) >= 0) continue;
      var l = ligneRevue(prop.bordereau.lignes[i], sl[i], seuil); l.index = i; lignes.push(l);
      if (l.ecart) ecarts.push(l.ecart);
      var m = l.montant_ht != null ? l.montant_ht : (l.quantite != null && l.prix_unitaire_ht != null ? arrondi(l.quantite * l.prix_unitaire_ht) : null);
      if (m == null) nonChiffrees++; else somme = arrondi(somme + m);
    }
    var T = prop.bordereau.totaux, controles = [];
    if (prop.bordereau.present) {
      if (!T || T.total_ht == null) controles.push({ type: 'total_ht', etat: 'non_calculable', motif: 'total hors taxes non lu dans le contrat' });
      else if (nonChiffrees) controles.push({ type: 'total_ht', etat: 'non_calculable', motif: nonChiffrees + ' ligne' + (nonChiffrees > 1 ? 's' : '') + ' sans montant : la somme ne peut pas être comparée au total lu' });
      else if (Math.abs(somme - T.total_ht) > TOLERANCE) { controles.push({ type: 'total_ht', etat: 'ecart', attendu: somme, lu: T.total_ht }); ecarts.push({ type: 'total_ht', attendu: somme, lu: T.total_ht }); }
      else controles.push({ type: 'total_ht', etat: 'juste', attendu: somme, lu: T.total_ht });
      if (T && T.total_ht != null && T.total_ttc != null) {
        var tva = T.tva != null ? T.tva : (R.tva_pct.valeur != null ? arrondi(T.total_ht * R.tva_pct.valeur / 100) : null);
        if (tva == null) controles.push({ type: 'total_ttc', etat: 'non_calculable', motif: 'ni montant ni taux de TVA lu' });
        else if (Math.abs(arrondi(T.total_ht + tva) - T.total_ttc) > TOLERANCE) { controles.push({ type: 'total_ttc', etat: 'ecart', attendu: arrondi(T.total_ht + tva), lu: T.total_ttc }); ecarts.push({ type: 'total_ttc', attendu: arrondi(T.total_ht + tva), lu: T.total_ttc }); }
        else controles.push({ type: 'total_ttc', etat: 'juste', attendu: arrondi(T.total_ht + tva), lu: T.total_ttc });
      } else controles.push({ type: 'total_ttc', etat: 'non_calculable', motif: 'total hors taxes ou TTC non lu dans le contrat' });
    }
    /* Le marché cité par le contrat doit être celui de la fiche : sinon c'est dit (la personne tranche). */
    var alerteMarche = null, refFiche = surMarche ? null : (contexte && contexte.marche_ref);
    if (refFiche && R.marche_ref.valeur && sansAccents(R.marche_ref.valeur).replace(/[^a-z0-9]+/g, '').indexOf(sansAccents(refFiche).replace(/[^a-z0-9]+/g, '')) < 0) alerteMarche = 'Le contrat cite le marché « ' + R.marche_ref.valeur + ' », la fiche est celle du marché « ' + refFiche + ' ».';
    var compter = function (c) { var n = 0; for (var q in R) if (R[q].cadre === c) n++; return n; };
    return { rubriques: R, bordereau: { present: prop.bordereau.present, lignes: lignes, totaux: T || null, somme_lignes: prop.bordereau.present ? somme : null, controles: controles, ecarts: ecarts, a_verifier: lignes.filter(function (x) { return x.a_verifier; }).length },
      compte_bancaire: prop.compte_bancaire, alerte_marche: alerteMarche, cible: surMarche ? 'marche' : 'contrat',
      marche_origine_cite: surMarche && (R.marche_ref.valeur || R.ao_ref.valeur) ? { marche: R.marche_ref.valeur, appel_d_offres: R.ao_ref.valeur, page: R.marche_ref.page || R.ao_ref.page } : null,
      reste: reste, confirmable: !reste.length,
      bilan: { pages: prop.pages, pages_non_lues: prop.pages_non_lues.length, pages_vierges: prop.pages_vierges.length, sures: compter('sur'), douteuses: compter('douteux'), a_la_main: compter('main'), non_trouvees: compter('non_trouvee'), a_choisir: contradictions, lignes: lignes.length, lignes_a_verifier: lignes.filter(function (x) { return x.a_verifier; }).length, ecarts: ecarts.length } };
  }

  /* ---------- Confirmer : ce qui est posé sur la fiche du contrat, sous des noms stables, sans renommer l'existant ---------- */
  /* Rend les champs à fusionner dans la fiche mp_contrats. Chaque valeur garde son origine. null si la revue n'est pas confirmable. */
  function champsContrat(rv, o) {
    if (!rv || !rv.confirmable) return null;
    o = o || {};
    var R = rv.rubriques, V = function (k) { return R[k].valeur; }, origines = {}, k;
    for (k in R) if (R[k].valeur != null) origines[k] = { source: R[k].cadre === 'main' && R[k].page == null ? 'saisie' : 'contrat', page: R[k].page, article: R[k].article, cadre: R[k].cadre, confirme_par: o.par || null, confirme_le: o.le || null };
    var oui = function (k) { return V(k) == null ? null : V(k) === 'oui'; };
    var c = {
      ref: V('numero'), objet: V('objet'), marche_ref_lu: V('marche_ref'), ao_ref: V('ao_ref'), client_lu: V('client'),
      titulaire: V('titulaire'), groupement: oui('groupement'), mandataire: V('mandataire'),
      duree_mois: V('duree_mois'), reconduction_tacite: oui('reconduction_tacite') === true,
      reconduction: { tacite: oui('reconduction_tacite'), nombre_max: V('reconduction_nombre_max'), duree_max_mois: V('reconduction_duree_max_mois') },
      preavis_denonciation: V('preavis_valeur') == null ? null : { valeur: V('preavis_valeur'), unite: V('preavis_unite') },
      preavis_denonciation_jours: V('preavis_valeur') != null && V('preavis_unite') === 'jours' ? V('preavis_valeur') : null,
      facturation: { periodicite: V('periodicite'), terme: V('terme'), tva_pct: V('tva_pct'), mentions_facture: V('mentions_facture'), pieces_a_joindre: V('pieces_a_joindre'), exemplaires: V('exemplaires'), lieu_depot: V('lieu_depot') },
      retenue_garantie: { applicable: oui('retenue_garantie'), taux_pct: V('retenue_garantie_taux_pct') },
      cautionnement_definitif: { taux_pct: V('cautionnement_taux_pct'), delai_depot_jours: V('cautionnement_delai_jours') },
      delai_caution_definitive_jours: V('cautionnement_delai_jours'),
      compte_bancaire_mention: rv.compte_bancaire ? { article: rv.compte_bancaire.article, page: rv.compte_bancaire.page } : null,
      bordereau: !rv.bordereau.present ? { present: false, lignes: [], totaux: null, ecarts: [], origine: { source: 'contrat', mention: 'aucun bordereau des prix trouvé dans le contrat', confirme_par: o.par || null, confirme_le: o.le || null } } : {
        present: true,
        lignes: rv.bordereau.lignes.map(function (l) { return { num: l.num, designation: l.designation, unite: l.unite, quantite: l.quantite, prix_unitaire_ht: l.prix_unitaire_ht, montant_ht: l.montant_ht, nature: l.nature, plafond_ht: l.plafond_ht, a_verifier: l.a_verifier, motifs: l.motifs, cadre: l.cadre, page: l.page }; }),
        totaux: rv.bordereau.totaux ? { total_ht: rv.bordereau.totaux.total_ht, tva: rv.bordereau.totaux.tva, total_ttc: rv.bordereau.totaux.total_ttc, page: rv.bordereau.totaux.page } : null,
        somme_lignes_ht: rv.bordereau.somme_lignes, ecarts: rv.bordereau.ecarts,
        origine: { source: 'contrat', confirme_par: o.par || null, confirme_le: o.le || null }
      },
      origines: origines
    };
    return c;
  }
  /* Fusion dans une fiche existante : seules les rubriques qui portent une valeur écrasent la fiche ; le reste est préservé (rien n'est vidé). */
  function fusionner(contrat, champs, o) {
    var c = JSON.parse(JSON.stringify(contrat || {})), k, surMarche = !!(o && o.cible === 'marche');
    /* Fiche de MARCHÉ (message 023) : sa référence et son objet restent ceux saisis par l'équipe ; ce que le contrat écrit va dans ref_lu et objet_lu. */
    if (surMarche) { if (champs.ref != null) c.ref_lu = champs.ref; if (champs.objet != null) c.objet_lu = champs.objet; }
    (surMarche ? [] : ['ref', 'objet']).concat(['ao_ref', 'titulaire', 'groupement', 'mandataire', 'duree_mois', 'preavis_denonciation', 'delai_caution_definitive_jours', 'marche_ref_lu', 'client_lu']).forEach(function (x) { if (champs[x] != null) c[x] = champs[x]; });
    if (champs.origines.reconduction_tacite) c.reconduction_tacite = champs.reconduction_tacite;
    if (champs.preavis_denonciation) c.preavis_denonciation_jours = champs.preavis_denonciation_jours;
    c.reconduction = Object.assign({}, c.reconduction || {}); for (k in champs.reconduction) if (champs.reconduction[k] != null) c.reconduction[k] = champs.reconduction[k];
    c.facturation = Object.assign({}, c.facturation || {}); for (k in champs.facturation) if (champs.facturation[k] != null) c.facturation[k] = champs.facturation[k];
    c.retenue_garantie = Object.assign({}, c.retenue_garantie || {}); for (k in champs.retenue_garantie) if (champs.retenue_garantie[k] != null) c.retenue_garantie[k] = champs.retenue_garantie[k];
    c.cautionnement_definitif = Object.assign({}, c.cautionnement_definitif || {}); for (k in champs.cautionnement_definitif) if (champs.cautionnement_definitif[k] != null) c.cautionnement_definitif[k] = champs.cautionnement_definitif[k];
    c.compte_bancaire_mention = champs.compte_bancaire_mention;
    c.bordereau = champs.bordereau;
    c.origines = Object.assign({}, c.origines || {}, champs.origines);
    return c;
  }

  return { varianteDe: varianteDe, REGLES: REGLES, SEUIL_DEFAUT: SEUIL_DEFAUT, MAX_PAGES: MAX_PAGES, MAX_MO: MAX_MO, RUBRIQUES: RUBRIQUES, NATURES: NATURES, CHAMPS_LIGNE: CHAMPS_LIGNE, params: params, nombre: nombre, rubrique: rubrique,
    lireReponsePage: lireReponsePage, fusionnerTranches: fusionnerTranches, assembler: assembler, revue: revue, champsContrat: champsContrat, fusionner: fusionner };
}));
