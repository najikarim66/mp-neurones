/* =========================================================================
 * MPCertImport — « Importer des certificats » : règles PURES (boîte MP messages 015 et 016, 22/12/2026).
 *
 * Décision du directeur : les certifications des salariés sont uniquement dans MP ; on dépose plusieurs certificats d'un coup, la lecture
 * propose le titulaire, l'intitulé, l'organisme et les dates, une personne revoit puis confirme. Ce module ne touche ni au réseau, ni à la
 * base, ni au DOM : il est exécuté tel quel par le navigateur, par le serveur (copie api/certificats-import.js tenue par la gate
 * module-copy) et par la gate test/certificats-import.test.js.
 *
 * Règles tenues ici :
 *  - une valeur lue est une PROPOSITION avec sa confiance : sûre (>= seuil, paramètre), douteuse, ou non lue — jamais devinée ;
 *  - pas de fin de validité lue ne veut pas dire « sans date de fin » : c'est la personne qui le coche ;
 *  - le titulaire lu est rapproché de l'annuaire : UNE fiche active exacte = proposée ; plusieurs, approchante, sortie ou aucune =
 *    « à choisir », jamais d'office ;
 *  - doublon = même personne, même intitulé, même date d'obtention ;
 *  - « lignes sûres » = salarié rattaché sans doute ET toutes les valeurs de lecture sûre ; une valeur ou une case posée à la main
 *    n'est pas une lecture sûre ;
 *  - rien n'entre dans le référentiel avant « Confirmer ».
 * ES5 strict.
 * ========================================================================= */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MPCertImport = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SEUIL_DEFAUT = 80, MAX_FICHIERS_DEFAUT = 20, MAX_MO_DEFAUT = 10, MAX_PAGES_FICHIER = 40;
  var TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
  var CHAMPS = ['titulaire', 'intitule', 'organisme', 'date_obtention', 'date_validite'];
  var LIBELLES = { titulaire: 'titulaire', intitule: 'intitulé', organisme: 'organisme', date_obtention: 'date d\'obtention', date_validite: 'fin de validité' };

  function sansAccents(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function texte(v) { var t = String(v == null ? '' : v).replace(/\s+/g, ' ').replace(/^ | $/g, ''); return t || null; }
  /* Une date n'est acceptée que strictement AAAA-MM-JJ et réelle : tout le reste est « non lue », jamais redressé. */
  function dateStricte(v) {
    var m = String(v == null ? '' : v).match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!m) return null;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
    if (+m[1] < 1950 || +m[1] > 2100) return null;
    return m[0];
  }
  function dateFR(iso) { var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : 'non renseignée'; }
  function conf(v) { var n = Number(v); return isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0; }
  function params(p) {
    p = p || {};
    var n = function (v, d, min, max) { var x = Number(v); return isFinite(x) && x >= min && x <= max ? x : d; };
    return { seuil: n(p.certificats_seuil_lecture_sure, SEUIL_DEFAUT, 1, 100), max_fichiers: n(p.certificats_lot_max_fichiers, MAX_FICHIERS_DEFAUT, 1, 100), max_mo: n(p.certificats_fichier_max_mo, MAX_MO_DEFAUT, 1, 25) };
  }

  /* ---------- Dépôt : un fichier est accepté ou refusé avec sa raison ; un refus n'arrête pas les autres ---------- */
  function controlerFichier(f, lot, p) {
    var P = params(p), nom = texte(f && f.nom_fichier) || 'fichier sans nom';
    if (!f || !TYPES[f.mime]) return { ok: false, nom: nom, raison: 'type non accepté : seuls PDF, JPEG et PNG se lisent' };
    var taille = Number(f.taille) || 0;
    if (!taille) return { ok: false, nom: nom, raison: 'fichier vide' };
    if (taille > P.max_mo * 1024 * 1024) return { ok: false, nom: nom, raison: 'trop lourd : ' + (Math.round(taille / 1024 / 1024 * 10) / 10 + '').replace('.', ',') + ' Mo, la limite est de ' + P.max_mo + ' Mo' };
    var deja = lot && lot.fichiers ? lot.fichiers.filter(function (x) { return !x.refuse; }).length : 0;
    if (deja >= P.max_fichiers) return { ok: false, nom: nom, raison: 'lot complet : ' + P.max_fichiers + ' fichiers au plus par lot, déposer le reste dans un second lot' };
    return { ok: true, nom: nom, ext: TYPES[f.mime] };
  }

  /* ---------- Lecture : la réponse du service → des certificats normalisés. Ce qui n'est pas lu reste null, confiance 0 ---------- */
  function lireReponse(brut) {
    var o = brut;
    if (typeof brut === 'string') { var m = brut.match(/\{[\s\S]*\}/); try { o = m ? JSON.parse(m[0]) : null; } catch (e) { o = null; } }
    if (!o || typeof o !== 'object') return { illisible: 'réponse du service de lecture illisible' };
    var type = ['certificat', 'suite', 'vierge', 'autre'].indexOf(o.type) >= 0 ? o.type : 'autre';
    var L = Array.isArray(o.certificats) ? o.certificats : [], out = [];
    for (var i = 0; i < L.length && out.length < 8; i++) {
      var c = L[i] || {}, cf = c.confiances || {}, lu = {}, confiances = {}, k, rien = true;
      lu.titulaire = texte(c.titulaire); lu.intitule = texte(c.intitule); lu.organisme = texte(c.organisme);
      lu.date_obtention = dateStricte(c.date_obtention); lu.date_validite = dateStricte(c.date_validite);
      for (k = 0; k < CHAMPS.length; k++) { confiances[CHAMPS[k]] = lu[CHAMPS[k]] == null ? 0 : conf(cf[CHAMPS[k]]); if (lu[CHAMPS[k]] != null) rien = false; }
      if (!rien) out.push({ lu: lu, confiances: confiances });
    }
    /* Premier lot réel (23/12/2026) : douze certificats d'examen sur quinze étaient classés « autre » et perdus. Une page que la lecture ne classe pas
     * « certificat » mais dont elle rend un titulaire ou un intitulé n'est plus jetée : elle devient un certificat À REVOIR — confiances plafonnées à 50,
     * donc jamais « sûre » : la personne vérifie sur la page. Une page sans rien de lu reste sans certificat. Le classement d'origine est gardé (classement). */
    var classement = type, incertain = false;
    if (type !== 'certificat' && out.length) {
      var utile = []; for (i = 0; i < out.length; i++) if (out[i].lu.titulaire != null || out[i].lu.intitule != null) utile.push(out[i]);
      if (utile.length) { out = utile; type = 'certificat'; incertain = true; for (i = 0; i < out.length; i++) for (k = 0; k < CHAMPS.length; k++) out[i].confiances[CHAMPS[k]] = Math.min(out[i].confiances[CHAMPS[k]], 50); }
    }
    if (type === 'certificat' && !out.length) type = 'autre';
    return { type: type, certificats: type === 'certificat' ? out : [], classement: classement, incertain: incertain, rendus: L.length };
  }
  /* Pages lues d'un fichier → lignes : une ligne par certificat ; une page « suite » rejoint l'attestation du dernier certificat de la page d'avant.
   * pages = [{ n, type, certificats, echec }] ; rend { lignes: [{ pages, lu, confiances }], sans_certificat: [n], echecs: [{ n, motif }] }. */
  function lignesDuFichier(pages) {
    var P = (pages || []).slice().sort(function (a, b) { return a.n - b.n; }), lignes = [], sans = [], echecs = [], derniere = null;
    for (var i = 0; i < P.length; i++) {
      var p = P[i];
      if (p.echec) { echecs.push({ n: p.n, motif: p.echec }); derniere = null; continue; }
      if (p.type === 'certificat') { for (var k = 0; k < p.certificats.length; k++) { derniere = { pages: [p.n], lu: p.certificats[k].lu, confiances: p.certificats[k].confiances, rang: k + 1, sur_la_page: p.certificats.length }; lignes.push(derniere); } continue; }
      if (p.type === 'suite' && derniere && derniere.pages[derniere.pages.length - 1] === p.n - 1 && derniere.sur_la_page === 1) { derniere.pages.push(p.n); continue; }
      sans.push(p.n); derniere = null;
    }
    return { lignes: lignes, sans_certificat: sans, echecs: echecs };
  }

  /* ---------- Rattachement au salarié ---------- */
  function jetons(nom) { return sansAccents(nom).replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(function (x) { return x && ['m', 'mr', 'mme', 'mlle', 'monsieur', 'madame', 'mademoiselle'].indexOf(x) < 0; }); }
  function distance1(a, b) {
    if (a === b) return true; if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
    var i = 0, j = 0, d = 0;
    while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++d > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
    return d + (a.length - i) + (b.length - j) <= 1;
  }
  /* exact = mêmes mots, dans n'importe quel ordre ; approchant = initiale pour un prénom, une lettre d'écart sur un mot, ou un mot en moins. */
  function comparerNoms(lu, fiche) {
    var A = jetons(lu), B = jetons(fiche); if (!A.length || !B.length) return 'aucun';
    if (A.slice().sort().join(' ') === B.slice().sort().join(' ')) return 'exact';
    var reste = B.slice(), approx = 0, forts = 0, i, k, trouve;
    for (i = 0; i < A.length; i++) {
      trouve = -1;
      for (k = 0; k < reste.length; k++) if (reste[k] === A[i]) { trouve = k; break; }
      if (trouve >= 0) { reste.splice(trouve, 1); forts++; continue; }
      for (k = 0; k < reste.length; k++) if (distance1(reste[k], A[i]) || (A[i].length === 1 && reste[k][0] === A[i])) { trouve = k; break; }
      if (trouve >= 0) { reste.splice(trouve, 1); approx++; continue; }
      return 'aucun';
    }
    if (!forts) return 'aucun';
    return 'approchant';
  }
  function nomFiche(p) { return [p.prenom, p.nom].filter(function (x) { return x; }).join(' ') || 'nom non renseigné'; }
  /* annuaire = [{ cle, prenom, nom, poste, statut }] (lu chez RH) ou null quand il est illisible.
   * Rend { etat: 'propose' | 'a_choisir' | 'aucune' | 'annuaire_illisible' | 'non_lu', personne, candidats, sortie, motif }. */
  function rapprocher(titulaire, annuaire) {
    if (!annuaire) return { etat: 'annuaire_illisible', personne: null, candidats: [], sortie: false, motif: 'Annuaire illisible : le salarié se saisit à la main, par son nom.' };
    if (!texte(titulaire)) return { etat: 'non_lu', personne: null, candidats: [], sortie: false, motif: 'Titulaire non lu : choisir le salarié dans la liste.' };
    var exacts = [], proches = [], i, r;
    for (i = 0; i < annuaire.length; i++) { r = comparerNoms(titulaire, nomFiche(annuaire[i])); if (r === 'exact') exacts.push(annuaire[i]); else if (r === 'approchant') proches.push(annuaire[i]); }
    var actifsExacts = exacts.filter(function (p) { return p.statut === 'actif'; });
    if (actifsExacts.length === 1 && exacts.length === 1 && !proches.length) return { etat: 'propose', personne: actifsExacts[0], candidats: [actifsExacts[0]], sortie: false, motif: 'Une seule fiche porte ce nom : proposée.' };
    var cand = exacts.concat(proches);
    if (!cand.length) return { etat: 'aucune', personne: null, candidats: [], sortie: false, motif: 'Aucune fiche de l\'annuaire ne porte ce nom : choisir le salarié dans la liste.' };
    var sortie = cand.some(function (p) { return p.statut !== 'actif'; }), seuleSortie = cand.length === 1 && sortie;
    return { etat: 'a_choisir', personne: null, candidats: cand, sortie: sortie,
      motif: seuleSortie ? 'La seule fiche à ce nom est sortie de l\'effectif : signalée, jamais rattachée d\'office.'
        : (exacts.length === 1 && proches.length ? 'Une fiche porte ce nom et ' + proches.length + ' autre' + (proches.length > 1 ? 's s\'en approchent' : ' s\'en approche') + ' : jamais rattaché d\'office.'
          : (cand.length > 1 ? 'Le nom lu peut désigner ' + cand.length + ' personnes : jamais rattaché d\'office.' : 'Orthographe approchante d\'une fiche : à confirmer, jamais rattaché d\'office.')) };
  }

  /* ---------- Revue d'une ligne ---------- */
  /* ligne = { id, fichier, pages, lu, confiances, saisie: { champ: valeur }, sans_fin, personne: { cle, nom, poste, statut } | { nom } (choisie à la main), ecartee, fait }.
   * existants = certifications actives du référentiel. Rend ce que l'écran affiche et ce que le serveur exige. */
  function memePersonne(a, b) { return !!((a.cle && b.cle && a.cle === b.cle) || (sansAccents(a.nom).replace(/\s+/g, ' ') && sansAccents(a.nom).replace(/\s+/g, ' ') === sansAccents(b.nom).replace(/\s+/g, ' '))); }
  function revueLigne(ligne, annuaire, existants, p) {
    var P = params(p), valeurs = {}, reste = [], sure = true, i, k;
    for (i = 0; i < CHAMPS.length; i++) {
      k = CHAMPS[i];
      var main = ligne.saisie && Object.prototype.hasOwnProperty.call(ligne.saisie, k), lu = ligne.lu ? ligne.lu[k] : null, cf = ligne.confiances ? conf(ligne.confiances[k]) : 0;
      var v = main ? (k.indexOf('date_') === 0 ? dateStricte(ligne.saisie[k]) : texte(ligne.saisie[k])) : lu;
      var cadre = main ? (v == null ? 'non_lu' : 'main') : (lu == null ? 'non_lu' : (cf >= P.seuil ? 'sur' : 'douteux'));
      valeurs[k] = { valeur: v, cadre: cadre, confiance: main ? null : cf, lu: lu };
      if (cadre !== 'sur') sure = false;
    }
    var sansFin = ligne.sans_fin === true;
    if (sansFin) { valeurs.date_validite = { valeur: null, cadre: 'main', confiance: null, lu: ligne.lu ? ligne.lu.date_validite : null, sans_fin: true }; sure = false; }
    var rap = rapprocher(valeurs.titulaire.valeur, annuaire), personne = null, salarie;
    if (ligne.personne && (ligne.personne.cle || texte(ligne.personne.nom))) { personne = ligne.personne; salarie = { etat: 'choisi', personne: personne, candidats: rap.candidats, sortie: personne.statut === 'sorti', motif: personne.statut === 'sorti' ? 'Personne sortie de l\'effectif, choisie à la main.' : (personne.cle ? 'Salarié choisi à la main.' : 'Nom saisi à la main, hors annuaire.') }; sure = false; }
    else if (rap.etat === 'propose') { personne = { cle: rap.personne.cle, nom: nomFiche(rap.personne), poste: rap.personne.poste || null, statut: rap.personne.statut }; salarie = rap; }
    else { salarie = rap; sure = false; }
    if (!personne) reste.push(rap.etat === 'annuaire_illisible' ? 'saisir le nom du salarié' : 'choisir le salarié');
    if (valeurs.intitule.cadre === 'non_lu') reste.push('saisir l\'intitulé'); else if (valeurs.intitule.cadre === 'douteux') reste.push('vérifier l\'intitulé');
    if (valeurs.organisme.cadre === 'douteux') reste.push('vérifier l\'organisme');
    if (valeurs.date_obtention.cadre === 'non_lu') reste.push('saisir la date d\'obtention'); else if (valeurs.date_obtention.cadre === 'douteux') reste.push('vérifier la date d\'obtention');
    if (!sansFin) { if (valeurs.date_validite.cadre === 'non_lu') reste.push('renseigner la fin de validité, ou cocher « Sans date de fin »'); else if (valeurs.date_validite.cadre === 'douteux') reste.push('vérifier la fin de validité'); }
    if (valeurs.date_obtention.valeur && valeurs.date_validite.valeur && valeurs.date_validite.valeur < valeurs.date_obtention.valeur) { reste.push('fin de validité antérieure à la date d\'obtention : corriger'); sure = false; }
    var doublon = null;
    if (personne && valeurs.intitule.valeur && valeurs.date_obtention.valeur) for (i = 0; i < (existants || []).length; i++) {
      var x = existants[i]; if (!x || x.archive) continue;
      if (memePersonne({ cle: x.personne_cle, nom: x.personne_nom }, personne) && sansAccents(x.intitule).replace(/\s+/g, ' ') === sansAccents(valeurs.intitule.valeur) && String(x.date_obtention || '').slice(0, 10) === valeurs.date_obtention.valeur) { doublon = { date_obtention: valeurs.date_obtention.valeur }; break; }
    }
    if (doublon) sure = false;
    var etat = ligne.fait ? 'confirmee' : (ligne.ecartee ? 'ecartee' : (!reste.length && !doublon ? 'prete' : 'a_revoir'));
    return { id: ligne.id, etat: etat, valeurs: valeurs, sans_fin: sansFin, salarie: salarie, personne: personne, doublon: doublon, reste: reste,
      confirmable: !ligne.fait && !ligne.ecartee && !reste.length, sure: etat === 'prete' && sure && !!personne && salarie.etat === 'propose' };
  }
  /* Bilan du lot (doctrine §7 : tout exclu porte son motif, zéro s'écrit aussi). */
  function bilan(lot, revues) {
    var F = lot.fichiers || [], b = { fichiers_deposes: F.length, fichiers_refuses: 0, certificats_lus: 0, prets: 0, a_revoir: 0, ecartes: 0, confirmes: 0, surs: 0, pages_sans_certificat: 0, pages_en_echec: 0, pages_a_lire: 0 };
    for (var i = 0; i < F.length; i++) { if (F[i].refuse) b.fichiers_refuses++; else { b.pages_sans_certificat += (F[i].sans_certificat || []).length; b.pages_en_echec += (F[i].echecs || []).length; b.pages_a_lire += Math.max(0, (F[i].pages || 0) - (F[i].lues || 0)); } }
    for (i = 0; i < (revues || []).length; i++) { var r = revues[i]; b.certificats_lus++; if (r.etat === 'prete') b.prets++; else if (r.etat === 'a_revoir') b.a_revoir++; else if (r.etat === 'ecartee') b.ecartes++; else if (r.etat === 'confirmee') b.confirmes++; if (r.sure) b.surs++; }
    return b;
  }
  /* La fiche du référentiel créée par « Confirmer » : elle garde son origine (lecture), qui a confirmé et quand. null si la ligne n'est pas confirmable. */
  function ficheDeLigne(ligne, revue, o) {
    if (!revue || !revue.confirmable || !revue.personne) return null;
    if (revue.doublon && !(o && o.doublon_accepte)) return null;
    var v = revue.valeurs, sources = {};
    for (var i = 0; i < CHAMPS.length; i++) sources[CHAMPS[i]] = v[CHAMPS[i]].cadre;
    return { personne_cle: revue.personne.cle || null, personne_nom: revue.personne.nom, poste: revue.personne.poste || null, intitule: v.intitule.valeur, organisme: v.organisme.valeur,
      date_obtention: v.date_obtention.valeur, date_validite: revue.sans_fin ? null : v.date_validite.valeur, sans_date_fin: !!revue.sans_fin,
      origine: { lecture: true, lot_id: o && o.lot_id || null, fichier: o && o.fichier || null, pages: ligne.pages || [], titulaire_lu: ligne.lu ? ligne.lu.titulaire : null, cadres: sources, rattachement: revue.salarie.etat, doublon_accepte: !!(revue.doublon && o && o.doublon_accepte) } };
  }

  return { SEUIL_DEFAUT: SEUIL_DEFAUT, MAX_FICHIERS_DEFAUT: MAX_FICHIERS_DEFAUT, MAX_MO_DEFAUT: MAX_MO_DEFAUT, MAX_PAGES_FICHIER: MAX_PAGES_FICHIER, TYPES: TYPES, CHAMPS: CHAMPS, LIBELLES: LIBELLES,
    params: params, dateStricte: dateStricte, dateFR: dateFR, controlerFichier: controlerFichier, lireReponse: lireReponse, lignesDuFichier: lignesDuFichier,
    comparerNoms: comparerNoms, nomFiche: nomFiche, rapprocher: rapprocher, revueLigne: revueLigne, bilan: bilan, ficheDeLigne: ficheDeLigne, sansAccents: sansAccents };
}));
