/* =========================================================================
 * MPEtude — règles PURES de l'étude d'AO (lot « Étude d'AO automatisée »).
 *
 * Chargé par le navigateur (window.MPEtude) ET par node (require) : la même
 * implémentation sert l'écran, l'API (copie api/etude-calc.js, identité gardée par
 * test/module-copy.test.js) et les gates. ES5 strict : ni let/const, ni fonctions
 * fléchées, ni gabarits.
 *
 * Principe : l'étude est un BROUILLON. Toute information extraite porte sa source
 * (document, page, extrait exact rendu par les citations de l'API Claude) ; sans
 * citation, elle est marquée « à vérifier », jamais affichée comme sûre.
 * ========================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MPEtude = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var A_VERIFIER = 'à vérifier';

  /* ---------- Libellés ---------- */
  var FAITS = [
    { cle: 'caution_provisoire', l: 'Caution provisoire' },
    { cle: 'delai_execution', l: "Délai d'exécution" },
    { cle: 'visite_lieux', l: 'Visite des lieux' },
    { cle: 'qualification', l: 'Qualification exigée' },
    { cle: 'criteres_attribution', l: 'Attribution' },
    { cle: 'eclaircissements', l: 'Éclaircissements' },
    { cle: 'estimation', l: "Estimation du maître d'ouvrage" },
    { cle: 'date_limite', l: 'Date limite de dépôt' },
    { cle: 'heure_limite', l: 'Heure limite de dépôt' },
    { cle: 'lieu_depot', l: 'Lieu et mode de dépôt' },
    /* Kit AO (DG 04/12/2026) : validité des offres et régime de TVA, lus dans le RC et le CPS. */
    { cle: 'validite_offres', l: 'Validité des offres' },
    { cle: 'tva', l: 'Régime de TVA' }
  ];
  var RISQUE_TYPES = { EVICTION: 'Éviction', TECHNIQUE: 'Technique', EXECUTION: 'Exécution', FINANCIER: 'Financier' };
  var CLAUSES = [
    { cle: 'penalites', l: 'Pénalités de retard et plafond' },
    { cle: 'retenue_garantie', l: 'Retenue de garantie' },
    { cle: 'caution_definitive', l: 'Caution définitive' },
    { cle: 'revision_prix', l: 'Révision des prix' },
    { cle: 'delai_paiement', l: 'Délai de paiement' },
    { cle: 'reception', l: 'Réception' },
    { cle: 'assurances', l: 'Assurances' }
  ];
  var VERDICTS = {
    DEFAVORABLE: { l: 'Défavorable', c: 'bad' },
    HABITUEL: { l: 'Habituel', c: 'ok' },
    A_SURVEILLER: { l: 'À surveiller', c: 'neg' },
    A_DEMANDER: { l: 'À demander', c: 'neg' }
  };
  var DOSSIERS = [
    { cle: 'ADMINISTRATIF', l: 'Dossier administratif' },
    { cle: 'TECHNIQUE', l: 'Dossier technique' },
    { cle: 'ADDITIF', l: 'Dossier additif' },
    { cle: 'OFFRE_TECHNIQUE', l: 'Offre technique' },
    { cle: 'FINANCIER', l: 'Offre financière' }
  ];
  var AVIS = {
    ON_Y_VA: 'On y va',
    ON_N_Y_VA_PAS: "On n'y va pas",
    A_DISCUTER: 'À discuter'
  };
  /* Qualifications J et K (demande d'Imane, 03/12/2026) : deux rubriques distinctes ; l'intitulé officiel du secteur et la classe
   * se lisent sur le certificat (rien n'est deviné), la famille « qualification » répond à toute exigence de qualification du RC. */
  var COFFRE_TYPES = [
    { cle: 'attestation_fiscale', l: 'Attestation fiscale' },
    { cle: 'cnss', l: 'Attestation CNSS' },
    { cle: 'registre_commerce', l: 'Registre de commerce (modèle 7)' },
    { cle: 'statuts', l: 'Statuts' },
    { cle: 'pouvoirs', l: 'Pouvoirs du signataire' },
    { cle: 'qualification_j', l: 'Qualification et classification — secteur J', famille: 'qualification', secteur: 'J' },
    { cle: 'qualification_k', l: 'Qualification et classification — secteur K', famille: 'qualification', secteur: 'K' },
    { cle: 'qualification', l: 'Autre qualification, classification ou agrément', famille: 'qualification' },
    { cle: 'certificat', l: 'Certificat (ISO, agrément…)' },
    { cle: 'attestation_reference', l: 'Attestation de bonne exécution (par marché)', validite: 'sans_objet' },
    /* DG 04/12/2026 : « c'est ce document qu'il faut toujours garder dans les AO et offres » : la présentation de la société (moyens humains
     * et techniques, références) déposée au coffre est jointe à TOUT dossier de réponse, dans le dossier technique. */
    { cle: 'presentation_societe', l: 'Présentation de la société — moyens humains et techniques', toujours_jointe: true },
    /* DG 20/12/2026 : un RIB par banque (le libellé nomme la banque), le rapprochement du RC les trouve. */
    { cle: 'rib', l: 'RIB (un par banque)', par_banque: true },
    { cle: 'autre', l: 'Autre document' }
  ];
  /* Rappel de renouvellement : jours avant la fin de validité (paramètre « coffre_rappel_jours », DG). */
  var COFFRE_RAPPEL_JOURS = 30;
  /* Rappels suivants d'une pièce qui expire (DG 31/12/2026, message 040), en plus du premier : paramètre « coffre_rappels_suivants ». */
  var COFFRE_RAPPELS_SUIVANTS = [7, 3, 1];
  /* Règle de validité par type (DG 20/12/2026) : paramètre « coffre_validite » { type: { regle, jours } }. AUCUNE durée en dur ni supposée :
   * une règle non renseignée laisse la pièce « validité à renseigner » (rubrique à traiter) tant qu'aucune date de fin n'est saisie ou confirmée. */
  var COFFRE_REGLES = [
    { cle: 'document', l: 'Date de fin lue sur le document (saisie ou confirmée)' },
    { cle: 'duree', l: 'Durée usuelle depuis la date d\'émission (jours)' },
    { cle: 'sans_expiration', l: 'Sans expiration' }
  ];
  /* Rappels d'échéance d'un AO en étude (DG 20/12/2026) : J-7 inventaire des pièces, J-3 pièces obligatoires manquantes, J-1 revue finale ; paramètre « rappels_ao_jours ». */
  var RAPPELS_AO_JOURS = [7, 3, 1];
  /* Formats que l'IA sait lire au dépôt (clé = extension enregistrée sur la version). Word : dates saisies à la main. */
  var LISIBLE_IA = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' };
  function libelleDe(liste, cle) {
    for (var i = 0; i < liste.length; i++) if (liste[i].cle === cle) return liste[i].l;
    return cle ? String(cle) : 'non renseigné';
  }

  /* ---------- Texte ---------- */
  var ACC = { 'à': 'a', 'â': 'a', 'ä': 'a', 'á': 'a', 'ç': 'c', 'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e',
    'î': 'i', 'ï': 'i', 'í': 'i', 'ô': 'o', 'ö': 'o', 'ó': 'o', 'ù': 'u', 'û': 'u', 'ü': 'u', 'ú': 'u',
    'œ': 'oe', 'æ': 'ae', '’': "'", '‘': "'" };
  function sansAccents(s) {
    s = String(s == null ? '' : s).toLowerCase();
    var out = '';
    for (var i = 0; i < s.length; i++) { var ch = s.charAt(i); out += (ACC[ch] !== undefined ? ACC[ch] : ch); }
    return out;
  }
  var VIDES = { de: 1, du: 1, des: 1, la: 1, le: 1, les: 1, et: 1, en: 1, au: 1, aux: 1, pour: 1, par: 1,
    sur: 1, compris: 1, yc: 1, un: 1, une: 1, ou: 1, avec: 1, dans: 1, fourniture: 1, pose: 1, fourni: 1, pose_: 1 };
  function mots(s) {
    var t = sansAccents(s).replace(/[^a-z0-9]+/g, ' ').split(' ');
    var r = [];
    for (var i = 0; i < t.length; i++) if (t[i] && t[i].length > 1 && !VIDES[t[i]]) r.push(t[i]);
    return r;
  }
  /* Indice de Jaccard sur les mots significatifs (0 à 1). */
  function similarite(a, b) {
    var ma = mots(a), mb = mots(b);
    if (!ma.length || !mb.length) return 0;
    var setB = {}, nb = 0, i;
    for (i = 0; i < mb.length; i++) if (!setB[mb[i]]) { setB[mb[i]] = 1; nb++; }
    var setA = {}, inter = 0, na = 0;
    for (i = 0; i < ma.length; i++) { if (setA[ma[i]]) continue; setA[ma[i]] = 1; na++; if (setB[ma[i]]) inter++; }
    return inter / (na + nb - inter);
  }

  /* ---------- Classement des fichiers du DCE ---------- */
  /* Renvoie { classe, motif }. Un fichier écarté porte TOUJOURS son motif (doctrine §7). */
  function classerFichier(chemin) {
    var nom = String(chemin || '').split('/').pop();
    var n = sansAccents(nom);
    if (!nom) return { classe: 'ignore', motif: 'dossier (pas un fichier)' };
    if (/^~\$/.test(nom)) return { classe: 'ignore', motif: 'fichier temporaire de Word ou Excel (~$)' };
    if (/\.tmp$/i.test(nom)) return { classe: 'ignore', motif: 'fichier temporaire (.tmp)' };
    if (/^\._/.test(nom) || n === '.ds_store' || n === 'thumbs.db') return { classe: 'ignore', motif: 'fichier système' };
    var ext = (n.match(/\.([a-z0-9]+)$/) || [])[1] || '';
    var LISIBLES = { pdf: 1, docx: 1, doc: 1, xlsx: 1, xls: 1, xlsm: 1, txt: 1 };
    var PLANS = { dwg: 1, dxf: 1, jpg: 1, jpeg: 1, png: 1, tif: 1, tiff: 1, bmp: 1 };
    var base = n.replace(/\.[a-z0-9]+$/, '');
    if (ext === 'zip') return { classe: 'archive', motif: 'archive à déplier' };
    if (ext === 'rar' || ext === '7z') return { classe: 'ignore', motif: 'archive .' + ext + ' non lue : à déplier à la main' };
    if (PLANS[ext] || /(^|[^a-z])plans?([^a-z]|$)/.test(base)) return { classe: 'plans', motif: 'plan ou image : non étudié' };
    if (!LISIBLES[ext]) return { classe: 'ignore', motif: 'format .' + (ext || 'sans extension') + ' non lu' };
    var marques = /(^|[^a-z])bpa([^a-z]|$)|marques?/.test(base);
    /* « BR », « BR de PR » (bordereau des prix, AO Kénitra 40/2026, DG 05/12/2026) comptent comme bordereau. */
    if (/(^|[^a-z])(bpde|bpu|dqe|bp|br|brd|bordereau|devis estimatif)([^a-z]|$)|details? estimatif/.test(base) && !marques) {
      return { classe: 'bordereau', motif: 'nom du fichier : bordereau des prix' };
    }
    if (marques) return { classe: 'autres', motif: 'bordereau des marques ou références' };
    if (/(^|[^a-z])(rc|reglement)([^a-z]|$)|reglement de (la )?consultation/.test(base)) return { classe: 'rc', motif: 'nom du fichier : règlement de consultation' };
    if (/(^|[^a-z])(cps|cpt|cctp|ccap)([^a-z]|$)|cahier des prescriptions/.test(base)) return { classe: 'cps', motif: 'nom du fichier : cahier des prescriptions spéciales' };
    if (/(^|[^a-z])avis([^a-z]|$)/.test(base)) {
      if (/(^|[^a-z])ar([^a-z]|$)|arabe/.test(base)) return { classe: 'autres', motif: 'avis en arabe (la version française est étudiée)' };
      return { classe: 'avis', motif: "nom du fichier : avis d'appel d'offres" };
    }
    if (/acte.{0,3}(d.)?engagement|(^|[^a-z])ae([^a-z]|$)/.test(base)) return { classe: 'modele', motif: "modèle d'acte d'engagement fourni par le maître d'ouvrage" };
    if (/declaration.{0,5}(sur )?l?.?honneur|(^|[^a-z])dh([^a-z]|$)/.test(base)) return { classe: 'modele', motif: "modèle de déclaration sur l'honneur fourni par le maître d'ouvrage" };
    return { classe: 'autres', motif: 'aucun motif de classement reconnu dans le nom' };
  }
  var LIBELLES_CLASSES = { avis: 'Avis', rc: 'RC', cps: 'CPS', bordereau: 'Bordereau des prix', plans: 'Plans',
    modele: "Modèle du maître d'ouvrage", autres: 'Autre document', archive: 'Archive', ignore: 'Écarté' };

  /* Format du fichier de chaque pièce produite par MP (DG 06/12/2026 : « ouvrir et vérifier un document rédigé ») : Word → aperçu
   * dans MP et téléchargement ; PDF → affiché par le navigateur ; Excel → ouvert dans Excel (formules vivantes). Par défaut : Word. */
  var FORMAT_PIECES = { bordereau: 'xlsx', bordereau_prix: 'xlsx', sous_detail: 'xlsx', planning: 'pdf', dossier: 'zip' };
  function formatPiece(type) { return FORMAT_PIECES[type] || 'docx'; }

  /* ---------- Lecture de la réponse (lignes + citations) ---------- */
  /* Page d'un caractère dans un document texte envoyé avec ses repères « === Page N === ». */
  function pageDe(docMeta, charIndex) {
    var pages = (docMeta && docMeta.pages) || [];
    var p = null;
    for (var i = 0; i < pages.length; i++) { if (pages[i].debut <= charIndex) p = pages[i].num; else break; }
    return p;
  }
  function contexteDe(texte, debut, fin, marge) {
    texte = String(texte || ''); marge = marge || 260;
    var a = Math.max(0, debut - marge), b = Math.min(texte.length, fin + marge);
    while (a > 0 && /\S/.test(texte.charAt(a - 1)) && debut - a < marge + 40) a--;
    while (b < texte.length && /\S/.test(texte.charAt(b)) && b - fin < marge + 40) b++;
    return { avant: texte.slice(a, debut), cite: texte.slice(debut, fin), apres: texte.slice(fin, b) };
  }
  function nettoyerRepere(s) { return String(s || '').replace(/=== Page \d+ ===/g, ' '); }
  /* Une citation de l'API → source affichable. docs[i] = { titre, fichier, classe, pages:[{num,debut}], texte? }. */
  function sourceDeCitation(c, docs) {
    if (!c || typeof c.cited_text !== 'string' || !c.cited_text.replace(/\s/g, '')) return null;
    var d = docs && docs[c.document_index];
    if (!d) return null;
    var page = null, debut = null, fin = null;
    if (c.type === 'char_location') { debut = c.start_char_index; fin = c.end_char_index; page = pageDe(d, debut); }
    else if (c.type === 'page_location') { page = c.start_page_number; }
    var s = { fichier: d.fichier || d.titre, classe: d.classe || 'autres', page: page, extrait: nettoyerRepere(c.cited_text).replace(/^\s+|\s+$/g, '') };
    if (debut != null && d.texte) {
      var cx = contexteDe(d.texte, debut, fin);
      s.avant = nettoyerRepere(cx.avant); s.apres = nettoyerRepere(cx.apres);
    }
    return s;
  }
  /* blocks = content de la réponse (text + citations). Renvoie [{ type, champs[], sources[] }]. */
  function lireLignes(blocks, docs) {
    var texte = '', spans = [], i;
    for (i = 0; i < (blocks || []).length; i++) {
      var b = blocks[i];
      if (!b || b.type !== 'text') continue;
      var deb = texte.length; texte += String(b.text || '');
      if (b.citations && b.citations.length) spans.push({ debut: deb, fin: texte.length, citations: b.citations });
    }
    var lignes = [], pos = 0, morceaux = texte.split('\n');
    for (var j = 0; j < morceaux.length; j++) {
      var brut = morceaux[j], d0 = pos, f0 = pos + brut.length; pos = f0 + 1;
      var m = brut.match(/^\s*[-*•]?\s*\**([A-Z_]{3,20})\**\s*:\s*(.*)$/);
      if (!m) {
        /* Une ligne sans étiquette qui suit une ligne étiquetée la prolonge (citations comprises). */
        if (lignes.length && brut.replace(/\s/g, '')) { lignes[lignes.length - 1]._fin = f0; lignes[lignes.length - 1]._suite += ' ' + brut; }
        continue;
      }
      lignes.push({ type: m[1], _brut: m[2], _suite: '', _debut: d0, _fin: f0 });
    }
    for (i = 0; i < lignes.length; i++) {
      var L = lignes[i], sources = [], vus = {};
      for (var k = 0; k < spans.length; k++) {
        var sp = spans[k];
        if (sp.fin <= L._debut || sp.debut >= L._fin) continue;
        for (var q = 0; q < sp.citations.length; q++) {
          var s = sourceDeCitation(sp.citations[q], docs);
          if (!s) continue;
          var cle = s.fichier + '|' + s.page + '|' + s.extrait;
          if (vus[cle]) continue; vus[cle] = 1; sources.push(s);
        }
      }
      var champs = (L._brut + L._suite).split('|');
      for (var z = 0; z < champs.length; z++) champs[z] = champs[z].replace(/^\s+|\s+$/g, '');
      lignes[i] = { type: L.type, champs: champs, sources: sources };
    }
    return lignes;
  }
  function estAbsent(v) { return /^absent/i.test(String(v || '').replace(/^\s+/, '')); }
  function vide(v) { return !v || /^[-–—]?$/.test(String(v).replace(/\s/g, '')); }
  function sourceItem(valeur, article, sources) {
    return { valeur: valeur, article: vide(article) ? null : article, sources: sources || [] };
  }
  function cleVerdict(v) {
    var s = sansAccents(v).toUpperCase().replace(/[^A-Z]+/g, '_').replace(/^_|_$/g, '');
    return VERDICTS[s] ? s : null;
  }
  /* Assemble le résultat structuré de l'étude à partir des lignes lues. */
  function construireResultat(lignes, opts) {
    opts = opts || {};
    var r = { avis: null, conditions: [], raisons: [], faits: {}, clauses: [], pieces: [], questions: [],
      articles: [], conformite: [], memoire: [], sous_detail: [], ignorees: [],
      /* Kit AO (DG 04/12/2026) : jalons CPS, notation et seuil, éviction, marques imposées, exigences de l'offre, hypothèses, risques. */
      jalons: [], notation: [], seuil: null, eviction: [], marques: [], exigences: [], assomptions: [], risques: [] };
    var chap = null;
    for (var i = 0; i < (lignes || []).length; i++) {
      var L = lignes[i], c = L.champs;
      switch (L.type) {
        case 'AVIS': {
          var d = String(c[0] || '').toUpperCase().replace(/[^A-Z]+/g, '_').replace(/^_|_$/g, '');
          r.avis = { decision: AVIS[d] ? d : 'A_DISCUTER', resume: c[1] || '', sources: L.sources };
          break;
        }
        case 'CONDITION': r.conditions.push(sourceItem(c[0], c[1], L.sources)); break;
        case 'RAISON': r.raisons.push(sourceItem(c[0], c[1], L.sources)); break;
        case 'FAIT': if (c[0]) r.faits[c[0]] = sourceItem(c[1], c[2], L.sources); break;
        case 'CLAUSE': {
          var v = cleVerdict(c[2]);
          r.clauses.push({ cle: c[0], valeur: c[1], absent: estAbsent(c[1]), verdict: v || 'A_SURVEILLER',
            article: vide(c[3]) ? null : c[3], pourquoi: c[4] || '', sources: L.sources });
          break;
        }
        case 'PIECE': r.pieces.push({ dossier: String(c[0] || '').toUpperCase().replace(/[^A-Z]+/g, '_').replace(/^_|_$/g, ''), piece: c[1], article: vide(c[2]) ? null : c[2], precision: c[3] || '', sources: L.sources }); break;
        case 'QUESTION': r.questions.push({ question: c[0], motif: c[1] || '', article: vide(c[2]) ? null : c[2], sources: L.sources }); break;
        case 'ARTICLE': r.articles.push({ num: c[0], designation: c[1], unite: c[2], quantite: nombre(c[3]), sources: L.sources }); break;
        case 'CONF': r.conformite.push({ num: c[0], exigence: c[1], reponse: 'Conforme', fourniture: /option/i.test(c[3] || '') ? 'option' : 'standard', article: vide(c[4]) ? null : c[4],
          /* Kit AO (DG 04/12/2026) : produit conforme à 100 % et prix d'achat estimé pour chaque article. */
          marque: vide(c[5]) ? null : c[5], reference: vide(c[6]) ? null : c[6], pa_estime: vide(c[7]) || estAbsent(c[7]) ? null : nombre(c[7]), base_pa: estAbsent(c[7]) ? String(c[7] || '') + (c[8] ? ' — ' + c[8] : '') : (c[8] || ''), justification: c[9] || '', sources: L.sources }); break;
        case 'SOUSDETAIL': r.sous_detail.push({ num: c[0], motif: c[1] || '', sources: L.sources }); break;
        case 'JALON': r.jalons.push({ libelle: c[0], echeance: c[1] || '', article: vide(c[2]) ? null : c[2], sanction: estAbsent(c[3]) || vide(c[3]) ? null : c[3], sources: L.sources }); break;
        case 'NOTATION': r.notation.push({ critere: c[0], points: nombre(c[1]), points_texte: c[1] || '', bareme: c[2] || '', article: vide(c[3]) ? null : c[3], sources: L.sources }); break;
        case 'SEUIL': r.seuil = sourceItem(c[0], c[1], L.sources); break;
        case 'EVICTION': r.eviction.push({ critere: c[0], exigence: c[1] || '', article: vide(c[2]) ? null : c[2], sources: L.sources }); break;
        case 'MARQUE': r.marques.push({ equipement: c[0], imposee: c[1] || '', equivalent: /^oui/i.test(c[2] || '') ? true : (/^non/i.test(c[2] || '') ? false : null), article: vide(c[3]) ? null : c[3], sources: L.sources }); break;
        case 'EXIGENCE': r.exigences.push({ document: c[0], detail: c[1] || '', article: vide(c[2]) ? null : c[2], sources: L.sources }); break;
        case 'ASSOMPTION': r.assomptions.push({ hypothese: c[0], motif: c[1] || '', article: vide(c[2]) ? null : c[2], sources: L.sources }); break;
        case 'RISQUE': { var tr = String(c[0] || '').toUpperCase().replace(/[^A-Z]+/g, '_').replace(/^_|_$/g, ''); r.risques.push({ type: RISQUE_TYPES[tr] ? tr : 'TECHNIQUE', risque: c[1] || c[0], parade: c[2] || '', article: vide(c[3]) ? null : c[3], sources: L.sources }); break; }
        case 'CHAPITRE': chap = { num: c[0], titre: c[1] || '', paragraphes: [] }; r.memoire.push(chap); break;
        case 'PARA': if (chap) chap.paragraphes.push({ texte: c.join(' | '), sources: L.sources }); break;
        default: r.ignorees.push(L.type);
      }
    }
    /* Clause attendue jamais mentionnée : signalée comme absente (et à vérifier). */
    if (opts.clauses !== false) {
      for (var k = 0; k < CLAUSES.length; k++) {
        var trouve = false;
        for (var q = 0; q < r.clauses.length; q++) if (r.clauses[q].cle === CLAUSES[k].cle) trouve = true;
        if (!trouve) r.clauses.push({ cle: CLAUSES[k].cle, valeur: 'Absent', absent: true, verdict: 'A_DEMANDER', article: null,
          pourquoi: "L'analyse n'a relevé aucune clause sur ce point.", sources: [] });
      }
    }
    return r;
  }

  /* Produit et prix d'achat proposés par l'IA appliqués aux articles : le PA du catalogue d'achats prime, l'estimation IA comble les trous et se nomme. */
  function appliquerConformite(articles, conformite) {
    var par = {}; (conformite || []).forEach(function (c) { par[String(c.num)] = c; });
    (articles || []).forEach(function (a) {
      var c = par[String(a.num)]; if (!c) return;
      a.marque = c.marque || null; a.reference = c.reference || null; a.justification = c.justification || null; a.pa_ia = c.pa_estime != null ? c.pa_estime : null;
      if (a.pa != null) a.pa_source = 'catalogue';
      else if (c.pa_estime != null) { a.pa = c.pa_estime; a.pa_source = 'ia'; a.pa_origine = 'estimation IA ± 25 % (' + (c.base_pa || 'base non précisée') + ') — à remplacer par un devis'; }
      else if (c.base_pa) a.pa_origine = 'IA sans estimation : ' + c.base_pa;
    });
    return articles;
  }
  /* Total des points de la grille de notation lue (null si aucun critère chiffré) et libellé de l'équivalence de marque. */
  function totalNotation(notation) { var t = 0, n = 0; (notation || []).forEach(function (x) { if (x.points != null) { t += x.points; n++; } }); return n ? t : null; }
  function libelleEquivalent(m) { return m.equivalent === true ? '« ou équivalent » admis' : (m.equivalent === false ? 'sans équivalence : marque imposée' : 'équivalence non précisée'); }

  /* ---------- Règle d'affichage : une source, ou « à vérifier » ---------- */
  /* Vrai seulement si au moins une citation porte un extrait exact. */
  function aSource(item) { return !!(item && item.sources && item.sources.length && item.sources[0].extrait); }
  function etatSource(item) {
    if (aSource(item)) {
      var s = item.sources[0];
      var ou = s.feuille ? ('feuille ' + s.feuille + ', ligne ' + s.ligne) : (s.page ? 'p. ' + s.page : '');
      /* D'abord le document où l'extrait a VRAIMENT été cité (et sa page), puis l'article annoncé par l'analyse :
         « Avis, p. 1 · RC art. 10 » (recette du 01/11/2026 : « RC art. 10, p. 1 » pointait la page 1 de l'avis). */
      var lib = (LIBELLES_CLASSES[s.classe] || s.fichier) + (ou ? ', ' + ou : '') + (item.article ? ' · ' + item.article : '');
      return { etat: 'source', libelle: lib };
    }
    if (item && item.absent) return { etat: 'a_verifier', libelle: 'Absent du dossier : ' + A_VERIFIER, motif: 'aucun article trouvé dans le dossier' };
    return { etat: 'a_verifier', libelle: A_VERIFIER + (item && item.article ? ' : ' + item.article : ''), motif: "aucune citation exacte renvoyée par l'analyse" };
  }

  /* ---------- Dates et montants ---------- */
  function nombre(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v == null ? '' : v).replace(/[\s  ]/g, '').replace(/(dhs|dh|mad|ttc|ht)\.?$/i, '');
    if (!s || !/\d/.test(s)) return null;
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    else s = s.replace(/,/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? n : null;
  }
  function pad(n) { n = String(parseInt(n, 10)); return n.length < 2 ? '0' + n : n; }
  /* Accepte JJ/MM/AAAA, AAAA-MM-JJ, et « 13 novembre 2026 ». Renvoie AAAA-MM-JJ ou null. */
  var MOIS = { janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12 };
  function dateISO(v) {
    if (!v) return null;
    var s = sansAccents(String(v)).replace(/^\s+|\s+$/g, '');
    var m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return m[1] + '-' + pad(m[2]) + '-' + pad(m[3]);
    m = s.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/);
    if (m) return m[3] + '-' + pad(m[2]) + '-' + pad(m[1]);
    m = s.match(/(\d{1,2})(?:er)?\s+([a-z]+)\s+(\d{4})/);
    if (m && MOIS[m[2]]) return m[3] + '-' + pad(MOIS[m[2]]) + '-' + pad(m[1]);
    return null;
  }
  function heureHM(v) {
    var m = String(v || '').match(/(\d{1,2})\s*(?:h|:)\s*(\d{2})?/i);
    return m ? pad(m[1]) + ':' + (m[2] || '00') : null;
  }
  function dateFR(iso) { var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : 'non renseignée'; }
  function ajouterJours(iso, j) {
    var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return null;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]) + j * 86400000);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  /* Date limite des éclaircissements : TOUJOURS calculée, donc TOUJOURS « à vérifier ». */
  function dateEclaircissements(dateLimite, texteDelai) {
    var iso = dateISO(dateLimite);
    var m = String(texteDelai || '').match(/(\d{1,2})\s*(?:\(\s*\d+\s*\)\s*)?jours?/i);
    if (!m) { var m2 = sansAccents(texteDelai).match(/(sept|dix|quinze|cinq|trois|vingt)\s*(?:\(\s*\d+\s*\)\s*)?jours?/); if (m2) m = [m2[0], { sept: 7, dix: 10, quinze: 15, cinq: 5, trois: 3, vingt: 20 }[m2[1]]]; }
    if (!iso || !m) return { date: null, a_verifier: true, motif: !iso ? 'date limite de dépôt inconnue' : 'délai des éclaircissements non lu' };
    var j = parseInt(m[1], 10);
    return { date: ajouterJours(iso, -j), jours: j, a_verifier: true, motif: 'date calculée : ' + dateFR(iso) + ' moins ' + j + ' jours, à confirmer sur le portail' };
  }
  function montantFR(n) {
    if (n == null || !isFinite(n)) return 'non renseigné';
    var neg = n < 0; n = Math.abs(Math.round(n * 100) / 100);
    var ent = Math.floor(n), dec = Math.round((n - ent) * 100);
    var s = String(ent), o = '';
    while (s.length > 3) { o = ' ' + s.slice(-3) + o; s = s.slice(0, -3); }
    return (neg ? '−' : '') + s + o + ',' + (dec < 10 ? '0' : '') + dec;
  }
  /* Écarts dossier ↔ fiche AO (date et heure limite, estimation). Tout écart sort en rouge. */
  function ecartsFiche(faits, fiche) {
    faits = faits || {}; fiche = fiche || {};
    var out = [];
    var dDos = faits.date_limite ? dateISO(faits.date_limite.valeur) : null;
    var dFic = dateISO(fiche.date_limite);
    out.push({ champ: 'date_limite', libelle: 'Date limite de dépôt', dossier: dDos ? dateFR(dDos) : 'non lue dans le dossier',
      fiche: dFic ? dateFR(dFic) : 'non renseignée sur la fiche', ecart: !!(dDos && dFic && dDos !== dFic), incomplet: !(dDos && dFic) });
    var hDos = faits.heure_limite ? heureHM(faits.heure_limite.valeur) : null;
    if (!hDos && faits.date_limite) hDos = heureHM(String(faits.date_limite.valeur).replace(/^.*?\d{4}/, ''));
    var hFic = heureHM(fiche.heure_limite);
    out.push({ champ: 'heure_limite', libelle: 'Heure limite de dépôt', dossier: hDos || 'non lue dans le dossier',
      fiche: hFic || 'non renseignée sur la fiche', ecart: !!(hDos && hFic && hDos !== hFic), incomplet: !(hDos && hFic) });
    var eDos = faits.estimation ? nombre(String(faits.estimation.valeur).replace(/[^\d,.\s]/g, ' ').replace(/^\s+|\s+$/g, '').split(/\s{2,}/)[0]) : null;
    var eFic = fiche.estimation != null && fiche.estimation !== '' ? nombre(fiche.estimation) : null;
    out.push({ champ: 'estimation', libelle: "Estimation du maître d'ouvrage", dossier: eDos != null ? montantFR(eDos) + ' DH' : 'non lue dans le dossier',
      fiche: eFic != null ? montantFR(eFic) + ' DH' : 'non renseignée sur la fiche', ecart: !!(eDos != null && eFic != null && Math.abs(eDos - eFic) > 1), incomplet: !(eDos != null && eFic != null) });
    return out;
  }

  /* ---------- Montant en lettres (acte d'engagement) ---------- */
  var U = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize'];
  var DIZ = { 2: 'vingt', 3: 'trente', 4: 'quarante', 5: 'cinquante', 6: 'soixante' };
  function moinsDeCent(n) {
    if (n <= 16) return U[n];
    if (n < 20) return 'dix-' + U[n - 10];
    var d = Math.floor(n / 10), u = n % 10;
    if (d === 7) return 'soixante' + (n === 71 ? ' et ' : '-') + moinsDeCent(n - 60);
    if (d === 9) return 'quatre-vingt-' + moinsDeCent(n - 80);
    if (d === 8) return 'quatre-vingt' + (u ? '-' + U[u] : 's');
    return DIZ[d] + (u === 1 ? ' et un' : (u ? '-' + U[u] : ''));
  }
  function moinsDeMille(n, final) {
    var c = Math.floor(n / 100), r = n % 100, s = '';
    if (c) s = (c > 1 ? U[c] + ' cent' + (r || !final ? '' : 's') : 'cent');
    if (r) s += (s ? ' ' : '') + moinsDeCent(r);
    if (!final) s = s.replace(/quatre-vingts$/, 'quatre-vingt');
    return s || 'zéro';
  }
  function entierEnLettres(n) {
    if (n === 0) return 'zéro';
    var parts = [], ECH = [[1e9, 'milliard'], [1e6, 'million'], [1e3, 'mille']];
    for (var i = 0; i < ECH.length; i++) {
      var q = Math.floor(n / ECH[i][0]);
      if (q) {
        if (ECH[i][1] === 'mille') parts.push(q === 1 ? 'mille' : moinsDeMille(q, false) + ' mille');
        else parts.push(moinsDeMille(q, true) + ' ' + ECH[i][1] + (q > 1 ? 's' : ''));
        n -= q * ECH[i][0];
      }
    }
    if (n) parts.push(moinsDeMille(n, true));
    return parts.join(' ');
  }
  function montantEnLettres(montant) {
    var n = Math.round(Number(montant) * 100);
    if (!isFinite(n) || n < 0) return 'montant non renseigné';
    var ent = Math.floor(n / 100), cts = n % 100;
    var s = entierEnLettres(ent) + (ent >= 1e6 && ent % 1e6 === 0 ? ' de' : '') + ' dirham' + (ent > 1 ? 's' : '');
    if (cts) s += ' et ' + entierEnLettres(cts) + ' centime' + (cts > 1 ? 's' : '');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  /* ---------- Coffre des documents de la société ---------- */
  /* Version courante = la dernière déposée NON annulée (une version annulée reste dans l'historique, jamais jointe). */
  function versionCourante(doc) {
    var v = (doc && doc.versions) || [];
    for (var i = v.length - 1; i >= 0; i--) if (!v[i].annulee) return v[i];
    return null;
  }
  function nomFichierVersion(v) {
    if (!v) return 'aucune version';
    var n = v.nom_fichier || ('document.' + (v.ext || 'fichier'));
    return v.taille ? n + ' (' + (v.taille >= 1048576 ? String(Math.round(v.taille / 104857.6) / 10).replace('.', ',') + ' Mo' : Math.max(1, Math.round(v.taille / 1024)) + ' Ko') + ')' : n;
  }
  function typeCoffre(cle) { for (var i = 0; i < COFFRE_TYPES.length; i++) if (COFFRE_TYPES[i].cle === cle) return COFFRE_TYPES[i]; return null; }
  function regleValidite(regles, type) {
    var r = regles && regles[type];
    if (!r || !r.regle || !COFFRE_REGLES.some(function (x) { return x.cle === r.regle; })) return null;
    if (r.regle === 'duree' && !(Number(r.jours) > 0)) return null;
    return { regle: r.regle, jours: r.regle === 'duree' ? Math.round(Number(r.jours)) : null };
  }
  /* Une date de la version compte seulement SAISIE ou CONFIRMÉE : une date « ia » non confirmée reste une proposition (DG 20/12/2026). */
  function dateConfirmee(v, k) { return v && v[k] && v[k + '_source'] !== 'ia' ? dateISO(v[k]) : null; }
  /* Proposition de l'IA sur un champ : lue, non confirmée, et le champ est vide (ou porte une ancienne valeur « ia » non confirmée). */
  function propositionIa(v, k) {
    var a = v && v.analyse;
    if (!a || a.etat !== 'lue' || !a[k]) return null;
    if (a.confirmees && a.confirmees[k]) return null;
    if (v[k] && v[k + '_source'] !== 'ia') return null;
    return { champ: k, valeur: a[k], confiance: a.confiance || 'basse' };
  }
  function propositionsIa(v) { var out = [], ks = ['date_emission', 'date_validite', 'emetteur']; for (var i = 0; i < ks.length; i++) { var p = propositionIa(v, ks[i]); if (p) out.push(p); } return out; }
  function valeurProposee(p) { return p.champ === 'emetteur' ? p.valeur : dateFR(p.valeur); }
  /* Validité d'un document : date (saisie ou confirmée), duree (émission + règle du type), sans_expiration (règle), sans_objet (nature de la pièce),
   * a_renseigner (rien de tout cela : la proposition de l'IA, s'il y en a une, est portée pour confirmation). */
  function validiteDocument(doc, regles) {
    var T = doc ? typeCoffre(doc.type) : null, v = versionCourante(doc);
    if (T && T.validite === 'sans_objet') return { etat: 'sans_objet', date: null, detail: 'pièce sans date de validité par nature' };
    if (!v) return { etat: 'absent', date: null, detail: 'aucune version active' };
    var d = dateConfirmee(v, 'date_validite');
    if (d) return { etat: 'date', date: d, source: v.date_validite_source || 'saisie', detail: v.date_validite_source === 'ia_confirmee' ? 'date de fin lue par l\'IA et confirmée' : 'date de fin saisie' };
    var R = regleValidite(regles, doc.type);
    if (R && R.regle === 'sans_expiration') return { etat: 'sans_expiration', date: null, detail: 'sans expiration (règle du type)' };
    if (R && R.regle === 'duree') {
      var em = dateConfirmee(v, 'date_emission');
      if (em) return { etat: 'duree', date: ajouterJours(em, R.jours), source: 'duree', detail: R.jours + ' jours depuis l\'émission du ' + dateFR(em) + ' (règle du type)' };
      return { etat: 'a_renseigner', date: null, detail: 'règle « durée » du type sans date d\'émission saisie ou confirmée', proposition: propositionIa(v, 'date_emission') };
    }
    return { etat: 'a_renseigner', date: null, detail: R ? 'date de fin à lire sur le document, non saisie' : 'aucune règle de validité pour ce type (Paramètres) et aucune date de fin saisie', proposition: propositionIa(v, 'date_validite') };
  }
  /* État d'une pièce du coffre à la date de dépôt. 'expire' et 'expire_avant_depot' sortent en rouge ; 'a_renseigner' est « à vérifier ». */
  function etatPieceCoffre(doc, dateDepot, aujourdhui, regles) {
    if (!doc || !versionCourante(doc)) return { etat: 'absent', rouge: true, libelle: 'Absente du coffre' };
    var V = validiteDocument(doc, regles), dep = dateISO(dateDepot), auj = dateISO(aujourdhui);
    if (V.etat === 'sans_objet') return { etat: 'sans_objet', rouge: false, libelle: 'Sans date de validité par nature', validite: V };
    if (V.etat === 'sans_expiration') return { etat: 'sans_expiration', rouge: false, libelle: 'Sans expiration (règle du type)', validite: V };
    if (V.etat === 'a_renseigner') return { etat: 'a_renseigner', rouge: false, verifier: true, libelle: 'Validité à renseigner' + (V.proposition ? ' (l\'IA propose ' + valeurProposee(V.proposition) + ', à confirmer)' : ''), validite: V };
    var val = V.date;
    if (auj && val < auj) return { etat: 'expire', rouge: true, libelle: 'Expirée le ' + dateFR(val), validite: V };
    if (dep && val < dep) return { etat: 'expire_avant_depot', rouge: true, libelle: 'Expire le ' + dateFR(val) + ', avant le dépôt du ' + dateFR(dep), validite: V };
    return { etat: 'valide', rouge: false, libelle: "Valide jusqu'au " + dateFR(val) + (V.etat === 'duree' ? ' (durée du type)' : ''), validite: V };
  }
  /* Documents qui expirent dans les N jours, déjà expirés, ou dont la validité est à renseigner : rubrique « à traiter » et courrier au DG. */
  function alertesCoffre(docs, aujourdhui, jours, regles) {
    jours = jours == null ? COFFRE_RAPPEL_JOURS : jours;
    var auj = dateISO(aujourdhui), lim = ajouterJours(auj, jours), out = [];
    for (var i = 0; i < (docs || []).length; i++) {
      var d = docs[i], v = versionCourante(d);
      if (!v || d.archive) continue;
      var V = validiteDocument(d, regles), lib = d.libelle || libelleDe(COFFRE_TYPES, d.type);
      if (V.etat === 'a_renseigner') {
        out.push({ id: d.id, type: d.type, libelle: lib, validite: null, expire: false, genre: 'a_renseigner', version: v.v,
          texte: 'Validité à renseigner : ' + V.detail + (V.proposition ? ' ; l\'IA propose ' + valeurProposee(V.proposition) + ' (confiance ' + V.proposition.confiance + '), à confirmer' : '') });
        continue;
      }
      var val = V.date;
      if (!val || val > lim) continue;
      out.push({ id: d.id, type: d.type, libelle: lib, validite: val, expire: val < auj, genre: val < auj ? 'expire' : 'expire_bientot',
        texte: (val < auj ? 'Expiré le ' : 'Expire le ') + dateFR(val), version: v.v });
    }
    out.sort(function (a, b) { var ka = a.validite || '9999', kb = b.validite || '9999'; return ka < kb ? -1 : (ka > kb ? 1 : 0); });
    return out;
  }

  /* ---------- Coffre : exigence du RC → document (familles, secteur) ---------- */
  function typesCoffreCompatibles(type) {
    var out = [];
    for (var i = 0; i < COFFRE_TYPES.length; i++) if (COFFRE_TYPES[i].cle === type || COFFRE_TYPES[i].famille === type) out.push(COFFRE_TYPES[i].cle);
    return out.length ? out : [type];
  }
  function secteurDemande(libelle) {
    var m = sansAccents(libelle).match(/secteur\s*:?\s*([a-z])\b/);
    return m ? m[1].toUpperCase() : null;
  }
  /* Document du coffre pour une pièce exigée : type compatible, non annulé, avec une version ; le secteur nommé par le RC
   * (« secteur J ») l'emporte, puis une pièce encore valide, sinon la première trouvée (elle sortira en rouge).
   * certain = false (DG 20/12/2026 : « à vérifier ») quand le secteur demandé manque au coffre, ou que plusieurs documents peuvent répondre (dont plusieurs RIB). */
  function rapprochementCoffre(docs, type, libellePiece, aujourdhui, regles) {
    var types = typesCoffreCompatibles(type), sect = secteurDemande(libellePiece || ''), cands = [], i, motif = null;
    for (i = 0; i < (docs || []).length; i++) { var d = docs[i]; if (!d || d.archive || types.indexOf(d.type) < 0 || !versionCourante(d)) continue; cands.push(d); }
    if (!cands.length) return { doc: null, certain: false, motif: 'absente du coffre' };
    if (sect) {
      var duSecteur = [];
      for (i = 0; i < cands.length; i++) { var T = typeCoffre(cands[i].type); if (T && T.secteur === sect) duSecteur.push(cands[i]); }
      if (duSecteur.length) cands = duSecteur; else motif = 'le RC demande le secteur ' + sect + ', aucun document de ce secteur au coffre';
    }
    var T0 = typeCoffre(cands[0].type), valides = [];
    for (i = 0; i < cands.length; i++) if (!etatPieceCoffre(cands[i], null, aujourdhui, regles).rouge) valides.push(cands[i]);
    /* Plusieurs documents encore valides pour la même pièce : lequel joindre n'est pas certain (un seul valide : certain ; aucun : le premier, rouge). */
    if (valides.length > 1) motif = T0 && T0.par_banque ? valides.length + ' RIB au coffre (un par banque) : préciser la banque à joindre' : valides.length + ' documents du coffre peuvent répondre à cette pièce : à choisir';
    return { doc: valides[0] || cands[0], certain: !motif, motif: motif };
  }
  function chercherDocCoffre(docs, type, libellePiece, aujourdhui, regles) { return rapprochementCoffre(docs, type, libellePiece, aujourdhui, regles).doc; }
  /* Motifs qui rendent une pièce du coffre « à vérifier » : validité à renseigner, écart saisie / lecture IA, lecture en confiance basse non confirmée. */
  function motifsVerification(doc, regles) {
    var out = [], v = versionCourante(doc); if (!v) return out;
    var V = validiteDocument(doc, regles);
    if (V.etat === 'a_renseigner') out.push('validité à renseigner (' + V.detail + ')');
    var a = v.analyse;
    if (a && a.etat === 'lue') {
      var ec = ecartsLectureCoffre(v);
      for (var i = 0; i < ec.length; i++) out.push('écart entre la saisie et la lecture IA sur la ' + libelleChampCoffre(ec[i].champ));
      if (a.confiance === 'basse' && !a.saisie_confirmee && !(a.confirmees && Object.keys(a.confirmees).length)) out.push('lecture IA en confiance basse, non confirmée');
    }
    return out;
  }

  /* ---------- Coffre : modification, annulation (bouton « Modifier », demande d'Imane 03/12/2026) ----------
   * Tout changement s'inscrit dans doc.historique { le, par, action, version, changements[] }. Rien n'est effacé : un document annulé
   * reste listé (archive = true, annulation { le, par, motif }), une version annulée reste dans l'historique (annulee { le, par, motif }). */
  var CHAMPS_DOC = ['type', 'libelle', 'marche_ref'], CHAMPS_VERSION = ['date_emission', 'date_validite'], CHAMPS_VERSION_TEXTE = ['emetteur'];
  function journal(doc, entree) { (doc.historique = doc.historique || []).push(entree); }
  function versionDe(doc, v) { var vs = (doc && doc.versions) || []; for (var i = 0; i < vs.length; i++) if (String(vs[i].v) === String(v)) return vs[i]; return null; }
  /* Document du coffre joint à tout dossier (type marqué toujours_jointe, actif, avec une version active) ; null sinon. */
  function documentPresentation(coffre) {
    var types = {}; COFFRE_TYPES.forEach(function (t) { if (t.toujours_jointe) types[t.cle] = 1; });
    var docs = (coffre || []).filter(function (d) { return d && !d.archive && types[d.type] && versionCourante(d); });
    docs.sort(function (a, b) { var va = versionCourante(a), vb = versionCourante(b); return String(vb.depose_le || '').localeCompare(String(va.depose_le || '')); });
    return docs[0] || null;
  }
  function modifierDocCoffre(doc, champs, par, le) {
    champs = champs || {};
    if (champs.type != null && !COFFRE_TYPES.some(function (t) { return t.cle === champs.type; })) return { ok: false, erreur: 'Type de document inconnu' };
    var i, k, v = champs.v != null ? versionDe(doc, champs.v) : versionCourante(doc), changements = [];
    for (i = 0; i < CHAMPS_VERSION.length; i++) { k = CHAMPS_VERSION[i]; if (champs[k] !== undefined && champs[k] !== null && champs[k] !== '' && !dateISO(champs[k])) return { ok: false, erreur: (k === 'date_validite' ? 'Date de fin de validité' : 'Date d\'émission') + ' illisible' }; }
    for (i = 0; i < CHAMPS_VERSION.length; i++) if (champs[CHAMPS_VERSION[i]] !== undefined && !v) return { ok: false, erreur: 'Aucune version à modifier' };
    for (i = 0; i < CHAMPS_VERSION_TEXTE.length; i++) if (champs[CHAMPS_VERSION_TEXTE[i]] !== undefined && !v) return { ok: false, erreur: 'Aucune version à modifier' };
    for (i = 0; i < CHAMPS_DOC.length; i++) {
      k = CHAMPS_DOC[i]; if (champs[k] === undefined) continue;
      var apres = k === 'libelle' ? (String(champs[k] || '').slice(0, 200) || libelleDe(COFFRE_TYPES, champs.type || doc.type)) : (champs[k] || null);
      if ((doc[k] == null ? null : doc[k]) !== apres) { changements.push({ champ: k, avant: doc[k] == null ? null : doc[k], apres: apres }); doc[k] = apres; }
    }
    for (i = 0; i < CHAMPS_VERSION.length; i++) {
      k = CHAMPS_VERSION[i]; if (champs[k] === undefined) continue;
      var ap = champs[k] ? dateISO(champs[k]) : null;
      if ((v[k] == null ? null : v[k]) !== ap) { changements.push({ champ: k, avant: v[k] == null ? null : v[k], apres: ap, version: v.v }); v[k] = ap; v[k + '_source'] = 'saisie'; }
    }
    /* Organisme émetteur (DG 20/12/2026) : texte libre sur la version, proposé par l'IA et confirmable. */
    for (i = 0; i < CHAMPS_VERSION_TEXTE.length; i++) {
      k = CHAMPS_VERSION_TEXTE[i]; if (champs[k] === undefined) continue;
      var at = champs[k] ? String(champs[k]).replace(/^\s+|\s+$/g, '').slice(0, 200) || null : null;
      if ((v[k] == null ? null : v[k]) !== at) { changements.push({ champ: k, avant: v[k] == null ? null : v[k], apres: at, version: v.v }); v[k] = at; v[k + '_source'] = 'saisie'; }
    }
    if (changements.length) journal(doc, { le: le, par: par, action: 'modification', version: v ? v.v : null, changements: changements });
    return { ok: true, changements: changements };
  }
  function annulerDocCoffre(doc, motif, par, le) {
    motif = String(motif || '').replace(/^\s+|\s+$/g, '');
    if (!motif) return { ok: false, erreur: 'Motif d\'annulation obligatoire' };
    if (doc.archive) return { ok: false, erreur: 'Document déjà annulé' };
    doc.archive = true; doc.annulation = { le: le, par: par, motif: motif.slice(0, 300) };
    journal(doc, { le: le, par: par, action: 'annulation', motif: doc.annulation.motif });
    return { ok: true };
  }
  function retablirDocCoffre(doc, par, le) {
    if (!doc.archive) return { ok: false, erreur: 'Document non annulé' };
    doc.archive = false; doc.retablissement = { le: le, par: par, annulation: doc.annulation || null }; doc.annulation = null;
    journal(doc, { le: le, par: par, action: 'retablissement' });
    return { ok: true };
  }
  function annulerVersionCoffre(doc, numV, motif, par, le) {
    motif = String(motif || '').replace(/^\s+|\s+$/g, '');
    if (!motif) return { ok: false, erreur: 'Motif d\'annulation obligatoire' };
    var v = versionDe(doc, numV);
    if (!v) return { ok: false, erreur: 'Version introuvable' };
    if (v.annulee) return { ok: false, erreur: 'Version déjà annulée' };
    v.annulee = { le: le, par: par, motif: motif.slice(0, 300) };
    journal(doc, { le: le, par: par, action: 'annulation_version', version: v.v, motif: v.annulee.motif });
    return { ok: true, courante: versionCourante(doc) };
  }
  function garderSaisieCoffre(doc, numV, par, le) {
    var v = numV != null ? versionDe(doc, numV) : versionCourante(doc);
    if (!v || !v.analyse) return { ok: false, erreur: 'Aucune lecture IA sur cette version' };
    v.analyse.saisie_confirmee = { le: le, par: par };
    journal(doc, { le: le, par: par, action: 'saisie_confirmee', version: v.v });
    return { ok: true };
  }

  /* ---------- Coffre : lecture des dates par l'IA (une ligne par donnée, analysée ici) ---------- */
  var CHAMPS_LECTURE = { TYPE: 'type_detecte', EMETTEUR: 'emetteur', SOCIETE: 'societe', DATE_EMISSION: 'date_emission', DATE_VALIDITE: 'date_validite', VALIDITE_SOURCE: 'validite_source', CONFIANCE: 'confiance', RESUME: 'resume' };
  function lireReponseCoffre(texte) {
    var out = { type_detecte: null, emetteur: null, societe: null, date_emission: null, date_validite: null, validite_source: null, confiance: 'basse', resume: null, lignes_ignorees: [] };
    var lignes = String(texte || '').split(/\r?\n/);
    for (var i = 0; i < lignes.length; i++) {
      var l = lignes[i].replace(/^\s+|\s+$/g, ''); if (!l) continue;
      var m = l.match(/^([A-Z_]+)\s*:\s*(.*)$/), cle = m ? CHAMPS_LECTURE[m[1]] : null;
      if (!cle) { out.lignes_ignorees.push(l); continue; }
      var val = m[2].replace(/^\s+|\s+$/g, '');
      if (!val || /^absent/i.test(val) || /^non precise/i.test(sansAccents(val))) { out[cle] = null; continue; }
      if (cle === 'date_emission' || cle === 'date_validite') { var d = dateISO(val); if (!d) out.lignes_ignorees.push(l); out[cle] = d; continue; }
      if (cle === 'confiance') { var c = sansAccents(val); out.confiance = /haute/.test(c) ? 'haute' : (/moyenne/.test(c) ? 'moyenne' : 'basse'); continue; }
      if (cle === 'validite_source') { var s = sansAccents(val); out.validite_source = /calcul/.test(s) ? 'calculee' : (/ecrit/.test(s) ? 'ecrite' : null); continue; }
      out[cle] = val.slice(0, 300);
    }
    return out;
  }
  /* La lecture ne modifie JAMAIS la version (DG 20/12/2026) : une donnée lue (dates, organisme émetteur) est une PROPOSITION à confirmer
   * (confirmerLectureCoffre) ; une date déjà saisie qui diffère est un écart signalé. appliquees reste vide (compatibilité du journal). */
  function appliquerLectureCoffre(version, lecture) {
    var propositions = [], ecarts = [], ks = ['date_emission', 'date_validite', 'emetteur'];
    for (var i = 0; i < ks.length; i++) {
      var k = ks[i], lu = lecture && lecture[k];
      if (!lu) continue;
      if (!version[k] || version[k + '_source'] === 'ia') propositions.push(k);
      else if (version[k] !== lu && k !== 'emetteur') ecarts.push({ champ: k, saisie: version[k], lue: lu });
    }
    return { appliquees: [], propositions: propositions, ecarts: ecarts };
  }
  /* Confirmation humaine d'une ou plusieurs données lues : copiées sur la version (source « ia_confirmee »), journalisées. */
  function confirmerLectureCoffre(doc, numV, champs, par, le) {
    var v = numV != null ? versionDe(doc, numV) : versionCourante(doc), tous = ['date_emission', 'date_validite', 'emetteur'];
    if (!v || !v.analyse || v.analyse.etat !== 'lue') return { ok: false, erreur: 'Aucune lecture IA sur cette version' };
    var ks = (champs && champs.length ? champs : tous).filter(function (k) { return tous.indexOf(k) >= 0 && v.analyse[k]; });
    if (!ks.length) return { ok: false, erreur: 'Rien à confirmer : l\'IA n\'a rien lu sur ce champ' };
    var changements = [];
    for (var i = 0; i < ks.length; i++) {
      var k = ks[i];
      changements.push({ champ: k, avant: v[k] == null ? null : v[k], apres: v.analyse[k], version: v.v });
      v[k] = v.analyse[k]; v[k + '_source'] = 'ia_confirmee';
      (v.analyse.confirmees = v.analyse.confirmees || {})[k] = { le: le, par: par };
    }
    journal(doc, { le: le, par: par, action: 'confirmation_ia', version: v.v, changements: changements });
    return { ok: true, changements: changements };
  }
  /* Écarts VIVANTS entre une date SAISIE et la lecture (recalculés à l'affichage ; tus une fois la saisie confirmée). */
  function ecartsLectureCoffre(v) {
    var a = v && v.analyse, out = [];
    if (!a || a.etat !== 'lue' || a.saisie_confirmee) return out;
    for (var i = 0; i < CHAMPS_VERSION.length; i++) { var k = CHAMPS_VERSION[i]; if (a[k] && v[k] && v[k + '_source'] !== 'ia' && a[k] !== v[k]) out.push({ champ: k, saisie: v[k], lue: a[k] }); }
    return out;
  }
  function libelleChampCoffre(k) { return k === 'date_validite' ? 'date de fin de validité' : (k === 'date_emission' ? 'date d\'émission' : (k === 'emetteur' ? 'organisme émetteur' : k)); }

  /* ---------- Référentiels de réponse (demande du DG, 03/12/2026) : références clients et certifications des salariés ----------
   * Deux fiches saisies une à une ou importées d'un tableau (Excel, CSV). Tout changement est journalisé (historique), rien n'est effacé :
   * une fiche s'annule avec un motif et se rétablit. Elles alimentent le dossier de réponse de chaque AO : les références s'y choisissent
   * parmi TOUTES celles de la société (triées par proximité avec l'objet de l'AO, marchés MP compris), les certifications suivent le
   * personnel choisi dans « Moyens humains ». Aucun identifiant technique n'est montré (doctrine §1). */
  var REFERENCE_CHAMPS = ['client', 'objet', 'marche_ref', 'annee', 'date_debut', 'date_fin', 'montant', 'lieu', 'domaine', 'contact', 'remarque'];
  var CERTIFICATION_CHAMPS = ['personne_id', 'personne_nom', 'poste', 'organisme', 'intitule', 'niveau', 'numero', 'date_obtention', 'date_validite', 'remarque'];
  var TYPES_CHAMP = { date_debut: 'date', date_fin: 'date', date_obtention: 'date', date_validite: 'date', montant: 'nombre', annee: 'annee' };
  var LIBELLES_CHAMPS = { client: 'Client (maître d\'ouvrage)', objet: 'Objet', marche_ref: 'Référence du marché', annee: 'Année', date_debut: 'Début', date_fin: 'Fin (réception)',
    montant: 'Montant (DH TTC)', lieu: 'Lieu', domaine: 'Domaine', contact: 'Contact', remarque: 'Remarque', personne_id: 'Salarié', personne_nom: 'Salarié', poste: 'Fonction',
    organisme: 'Organisme', intitule: 'Certification', niveau: 'Niveau', numero: 'Numéro du certificat', date_obtention: 'Obtenue le', date_validite: 'Fin de validité' };
  function libelleChampFiche(k) { return LIBELLES_CHAMPS[k] || k; }
  /* Normalise une valeur selon le type du champ. Renvoie { ok, valeur } ou { ok: false, erreur }. Vide → null. */
  function normaliserChamp(k, v) {
    if (v === undefined || v === null) return { ok: true, valeur: null };
    var s = String(v).replace(/^\s+|\s+$/g, '');
    if (!s) return { ok: true, valeur: null };
    var t = TYPES_CHAMP[k];
    if (t === 'date') { var d = dateISO(s); return d ? { ok: true, valeur: d } : { ok: false, erreur: libelleChampFiche(k) + ' illisible : « ' + s + ' »' }; }
    if (t === 'nombre') { var n = nombre(s); return n != null ? { ok: true, valeur: n } : { ok: false, erreur: libelleChampFiche(k) + ' illisible : « ' + s + ' »' }; }
    if (t === 'annee') {
      var m = s.match(/(19|20)\d{2}/); if (!m) return { ok: false, erreur: 'Année illisible : « ' + s + ' »' };
      return { ok: true, valeur: parseInt(m[0], 10) };
    }
    return { ok: true, valeur: s.slice(0, 500) };
  }
  /* Vérifie et normalise une fiche. obligatoires : champs qui ne peuvent pas être vides. Renvoie { ok, fiche } ou { ok: false, erreur }. */
  function normaliserFiche(champs, liste, obligatoires) {
    var fiche = {}, i, k;
    for (i = 0; i < liste.length; i++) {
      k = liste[i];
      var r = normaliserChamp(k, champs ? champs[k] : null);
      if (!r.ok) return { ok: false, erreur: r.erreur };
      fiche[k] = r.valeur;
    }
    if (liste === REFERENCE_CHAMPS && fiche.annee == null) { var fin = fiche.date_fin || fiche.date_debut; if (fin) fiche.annee = parseInt(fin.slice(0, 4), 10); }
    for (i = 0; i < obligatoires.length; i++) { k = obligatoires[i]; if (fiche[k] == null || fiche[k] === '') return { ok: false, erreur: libelleChampFiche(k) + ' obligatoire' }; }
    return { ok: true, fiche: fiche };
  }
  var REFERENCE_OBLIGATOIRES = ['client', 'objet'], CERTIFICATION_OBLIGATOIRES = ['personne_nom', 'intitule'];
  function normaliserReference(champs) { return normaliserFiche(champs, REFERENCE_CHAMPS, REFERENCE_OBLIGATOIRES); }
  function normaliserCertification(champs) { return normaliserFiche(champs, CERTIFICATION_CHAMPS, CERTIFICATION_OBLIGATOIRES); }
  /* Crée la fiche complète (id fourni par l'appelant). source : saisie | import. */
  function creerFiche(typeDoc, champs, id, par, le, source) {
    var n = typeDoc === 'reference' ? normaliserReference(champs) : normaliserCertification(champs);
    if (!n.ok) return n;
    var f = n.fiche; f.id = id; f.type_doc = typeDoc; f.source = source || 'saisie'; f.cree_le = le; f.cree_par = par; f.archive = false; f.historique = [{ le: le, par: par, action: 'creation', source: f.source }];
    return { ok: true, fiche: f };
  }
  /* Modifie une fiche existante : chaque champ changé est journalisé (avant / après). */
  function modifierFiche(doc, champs, par, le) {
    var liste = doc.type_doc === 'reference' ? REFERENCE_CHAMPS : CERTIFICATION_CHAMPS, changements = [], i, k;
    var fusion = {}; for (i = 0; i < liste.length; i++) { k = liste[i]; fusion[k] = champs && champs[k] !== undefined ? champs[k] : doc[k]; }
    var n = normaliserFiche(fusion, liste, doc.type_doc === 'reference' ? REFERENCE_OBLIGATOIRES : CERTIFICATION_OBLIGATOIRES);
    if (!n.ok) return n;
    for (i = 0; i < liste.length; i++) {
      k = liste[i];
      var avant = doc[k] == null ? null : doc[k], apres = n.fiche[k] == null ? null : n.fiche[k];
      if (avant !== apres) { changements.push({ champ: k, avant: avant, apres: apres }); doc[k] = apres; }
    }
    if (changements.length) journal(doc, { le: le, par: par, action: 'modification', changements: changements });
    return { ok: true, changements: changements };
  }

  /* ---------- Import d'un tableau (Excel ou CSV) : en-tête reconnu par synonymes, chaque ligne écartée porte son motif (§7) ---------- */
  var SCHEMA_REFERENCES = { type_doc: 'reference', obligatoires: REFERENCE_OBLIGATOIRES, colonnes: [
    ['client', /client|maitre d.?ouvrage|donneur d.?ordre|organisme|administration|beneficiaire/],
    ['objet', /objet|designation|intitule|prestation|travaux|projet|description/],
    ['montant', /montant|prix|valeur|cout/],
    ['annee', /annee|exercice/],
    ['date_debut', /debut|commencement|ordre de service|demarrage/],
    ['date_fin', /fin|achevement|reception|livraison/],
    ['marche_ref', /marche|reference|ref\b|^n[°o]?\b|numero|contrat|commande/],
    ['lieu', /lieu|ville|site|localisation/],
    ['domaine', /domaine|secteur|nature|type|famille/],
    ['contact', /contact|telephone|interlocuteur|mail/],
    ['remarque', /remarque|observation|commentaire|note/]
  ] };
  var SCHEMA_CERTIFICATIONS = { type_doc: 'certification', obligatoires: CERTIFICATION_OBLIGATOIRES, colonnes: [
    ['personne_nom', /nom|salarie|personne|employe|collaborateur|titulaire|technicien|ingenieur/],
    ['poste', /poste|fonction|emploi/],
    ['organisme', /organisme|editeur|constructeur|delivre|autorite|fournisseur|marque/],
    ['intitule', /certification|certificat|intitule|titre|diplome|habilitation|libelle/],
    ['niveau', /niveau|grade|level/],
    ['numero', /numero|^n[°o]?\b|identifiant|id\b|reference/],
    ['date_obtention', /obten|delivr|date d.?emission|passe|debut/],
    ['date_validite', /validite|expir|fin|echeance|renouvel/],
    ['remarque', /remarque|observation|commentaire|note/]
  ] };
  function reconnaitreEntete(cellules, schema) {
    var map = {}, pris = {}, n = 0;
    for (var c = 0; c < (cellules || []).length; c++) {
      var t = sansAccents(cellules[c]).replace(/^\s+|\s+$/g, ''); if (!t) continue;
      for (var k = 0; k < schema.colonnes.length; k++) {
        var champ = schema.colonnes[k][0];
        if (pris[champ] || !schema.colonnes[k][1].test(t)) continue;
        map[champ] = c; pris[champ] = 1; n++; break;
      }
    }
    for (var o = 0; o < schema.obligatoires.length; o++) if (map[schema.obligatoires[o]] == null) return null;
    return n >= 2 ? map : null;
  }
  /* lignes : tableaux de cellules (texte, nombre ou date AAAA-MM-JJ), index = numéro de ligne − 1. */
  function lireTableauImport(lignes, schema) {
    var out = { entete: null, colonnes: null, fiches: [], ecartees: [], vides: 0 }, i;
    lignes = lignes || [];
    for (i = 0; i < Math.min(lignes.length, 15) && !out.colonnes; i++) { var m = reconnaitreEntete(lignes[i], schema); if (m) { out.entete = i + 1; out.colonnes = m; } }
    if (!out.colonnes) { out.erreur = 'Aucune ligne d\'en-tête reconnue : il faut au moins les colonnes ' + schema.obligatoires.map(libelleChampFiche).join(' et ') + ' (dans les 15 premières lignes).'; return out; }
    for (i = out.entete; i < lignes.length; i++) {
      var row = lignes[i] || [], champs = {}, plein = false, k;
      for (k in out.colonnes) if (out.colonnes.hasOwnProperty(k)) { var v = row[out.colonnes[k]]; if (v !== undefined && v !== null && String(v).replace(/\s/g, '')) plein = true; champs[k] = v; }
      if (!plein) { out.vides++; continue; }
      var n = normaliserFiche(champs, schema.type_doc === 'reference' ? REFERENCE_CHAMPS : CERTIFICATION_CHAMPS, schema.obligatoires);
      if (!n.ok) { out.ecartees.push({ ligne: i + 1, motif: n.erreur, cellules: row.map(function (x) { return x == null ? '' : String(x); }) }); continue; }
      n.fiche.ligne = i + 1; out.fiches.push(n.fiche);
    }
    return out;
  }
  /* CSV : séparateur deviné sur la première ligne (; , ou tabulation), guillemets doublés gérés. */
  function lireCsv(texte) {
    texte = String(texte || '').replace(/^\uFEFF/, '');
    var premiere = texte.split(/\r?\n/)[0] || '', sep = ';';
    var cmp = { ';': (premiere.match(/;/g) || []).length, ',': (premiere.match(/,/g) || []).length, '\t': (premiere.match(/\t/g) || []).length };
    if (cmp['\t'] > cmp[';'] && cmp['\t'] >= cmp[',']) sep = '\t'; else if (cmp[','] > cmp[';']) sep = ',';
    var lignes = [], row = [], cell = '', q = false, i, ch;
    for (i = 0; i < texte.length; i++) {
      ch = texte.charAt(i);
      if (q) { if (ch === '"') { if (texte.charAt(i + 1) === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
      if (ch === '"') { q = true; continue; }
      if (ch === sep) { row.push(cell); cell = ''; continue; }
      if (ch === '\n' || ch === '\r') { if (ch === '\r' && texte.charAt(i + 1) === '\n') i++; row.push(cell); lignes.push(row); row = []; cell = ''; continue; }
      cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); lignes.push(row); }
    return lignes;
  }

  /* ---------- Références : lecture d'une attestation de bonne exécution par l'IA (DG 03/12/2026, « scanner et uploader ») ----------
   * Une ligne par donnée, analysée ici. Ce qui n'est pas lu reste null ; la fiche créée est « à confirmer » (a_confirmer) et garde la lecture. */
  var CHAMPS_LECTURE_REF = { CLIENT: 'client', OBJET: 'objet', MARCHE_REF: 'marche_ref', DATE_DEBUT: 'date_debut', DATE_FIN: 'date_fin', ANNEE: 'annee', DATE_ATTESTATION: 'date_attestation', MONTANT: 'montant', MONTANT_NATURE: 'montant_nature', LIEU: 'lieu', DOMAINE: 'domaine', SIGNATAIRE: 'signataire', APPRECIATION: 'appreciation', CONFIANCE: 'confiance', RESUME: 'resume', PAGE: 'page' };
  function lireReponseReference(texte) {
    var out = { client: null, objet: null, marche_ref: null, date_debut: null, date_fin: null, annee: null, date_attestation: null, montant: null, montant_nature: null, lieu: null, domaine: null, signataire: null, appreciation: null, confiance: 'basse', resume: null, page: null, lignes_ignorees: [] };
    var lignes = String(texte || '').split(/\r?\n/);
    for (var i = 0; i < lignes.length; i++) {
      var l = lignes[i].replace(/^\s+|\s+$/g, ''); if (!l) continue;
      var m = l.match(/^([A-Z_]+)\s*:\s*(.*)$/), cle = m ? CHAMPS_LECTURE_REF[m[1]] : null;
      if (!cle) { out.lignes_ignorees.push(l); continue; }
      var val = m[2].replace(/^\s+|\s+$/g, '');
      if (!val || /^absent/i.test(val) || /^non precise/i.test(sansAccents(val))) { out[cle] = null; continue; }
      if (/^date_/.test(cle)) { var d = dateISO(val); if (!d) out.lignes_ignorees.push(l); out[cle] = d; continue; }
      if (cle === 'annee') { var a = val.match(/(19|20)\d{2}/); out.annee = a ? parseInt(a[0], 10) : null; continue; }
      if (cle === 'montant') { out.montant = nombre(val); if (out.montant == null) out.lignes_ignorees.push(l); continue; }
      if (cle === 'montant_nature') { var n = val.toUpperCase(); out.montant_nature = /TTC/.test(n) ? 'TTC' : (/HT/.test(n) ? 'HT' : null); continue; }
      if (cle === 'confiance') { var c = sansAccents(val); out.confiance = /haute/.test(c) ? 'haute' : (/moyenne/.test(c) ? 'moyenne' : 'basse'); continue; }
      if (cle === 'page') { var pg = sansAccents(val).toLowerCase(); out.page = /^debut/.test(pg) ? 'debut' : (/^suite/.test(pg) ? 'suite' : (/^vierge/.test(pg) ? 'vierge' : null)); if (!out.page) out.lignes_ignorees.push(l); continue; }
      out[cle] = val.slice(0, 500);
    }
    if (out.annee == null && (out.date_fin || out.date_debut || out.date_attestation)) out.annee = parseInt(String(out.date_fin || out.date_debut || out.date_attestation).slice(0, 4), 10);
    /* Le client n'est jamais Neurones elle-même : si l'IA s'est trompée de partie, la donnée est écartée (à confirmer). */
    if (out.client && /neurones/.test(sansAccents(out.client))) { out.lignes_ignorees.push('CLIENT: ' + out.client + ' (c\'est le titulaire, pas le client)'); out.client = null; }
    return out;
  }
  var A_CONFIRMER_REF = 'À CONFIRMER : non lu sur l\'attestation';
  /* Champs de la fiche à créer depuis une lecture : rien d'inventé, les obligatoires non lus portent la mention explicite. */
  function ficheDepuisLecture(lecture, nomFichier) {
    lecture = lecture || {};
    var f = { client: lecture.client || A_CONFIRMER_REF, objet: lecture.objet || A_CONFIRMER_REF, marche_ref: lecture.marche_ref || null, annee: lecture.annee || null, date_debut: lecture.date_debut || null, date_fin: lecture.date_fin || null,
      montant: lecture.montant == null ? null : lecture.montant, lieu: lecture.lieu || null, domaine: lecture.domaine || null, contact: lecture.signataire || null,
      remarque: [lecture.appreciation ? 'Appréciation du client : ' + lecture.appreciation : null, lecture.montant_nature ? 'Montant ' + lecture.montant_nature : null, nomFichier ? 'Lu sur « ' + nomFichier + ' »' : null].filter(function (x) { return x; }).join(' · ') || null };
    f.manquants = [];
    if (!lecture.client) f.manquants.push('client');
    if (!lecture.objet) f.manquants.push('objet');
    return f;
  }
  function confirmerFiche(doc, par, le) {
    if (!doc.a_confirmer) return { ok: false, erreur: 'Fiche déjà confirmée' };
    if (/^À CONFIRMER/.test(String(doc.client || '')) || /^À CONFIRMER/.test(String(doc.objet || ''))) return { ok: false, erreur: 'Client et objet à renseigner avant de confirmer (bouton Modifier)' };
    doc.a_confirmer = false; doc.confirmation = { le: le, par: par };
    journal(doc, { le: le, par: par, action: 'confirmation' });
    return { ok: true };
  }

  /* ---------- Chaîne automatique (DG 04/12/2026 : « il faut que ce soit automatique ; confiance haute → confirmée ») ----------
   * 1) Une attestation lue en confiance HAUTE, avec client, objet et un n° de marché ou un montant, est confirmée à la création (mode « automatique »,
   *    tracé dans l'historique). Les autres restent « à confirmer ».
   * 2) Une attestation qui couvre un marché déjà au référentiel (même n° de marché normalisé et même montant ; sans n° : même client et même montant)
   *    ne crée pas de seconde fiche : elle se RATTACHE à la fiche existante (doctrine §8) et complète ses champs vides. */
  /* Numéro de marché ramené à sa forme comparable : sans « Marché / négocié / N° », sans parenthèses (« passé par A/O … »), sans mention
   * d'avenant (« et son avenant n°1 », « +AV n°1 »), sans zéros de tête (« 02/DEF/2021 » = « n°2/DEF/2021 », lot du 04/12/2026). Clé interne, jamais affichée. */
  function normaliserMarche(s) {
    return sansAccents(String(s || '')).toUpperCase().replace(/\([^)]*\)/g, '').replace(/MARCHE|NEGOCIE|CONTRAT|BON DE COMMANDE|N[°O]\s*|\s/g, '')
      .replace(/(ETSONAVENANT|ETAVENANT|\+AV|AVENANT).*$/, '').replace(/(^|[^0-9])0+(?=[0-9])/g, '$1').replace(/[-;:,.]+$/, '');
  }
  function cleDoublonReference(f) {
    if (!f) return null;
    /* DG 04/12/2026 « toujours supprimer les doublons » : un numéro de marché = une fiche, même si le montant lu diffère (avenant, décompte
     * définitif, attestation réémise) ; l'attestation la plus récente met la fiche à jour (miseAJourDoublon). Sans marché : client + montant. */
    var m = normaliserMarche(f.marche_ref), mt = f.montant == null || f.montant === '' ? null : Math.round(Number(f.montant));
    if (m) return 'M:' + m;
    var c = sansAccents(String(f.client || '')).toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/^\s+|\s+$/g, '');
    if (c && mt != null) return 'C:' + c + '|' + mt;
    return null;
  }
  function trouverDoublonReference(lecture, refs) {
    var k = cleDoublonReference(lecture); if (!k) return null;
    for (var i = 0; i < (refs || []).length; i++) { var r = refs[i]; if (r && !r.archive && cleDoublonReference(r) === k) return r; }
    return null;
  }
  function confirmationAutomatique(lecture) {
    return !!(lecture && lecture.confiance === 'haute' && lecture.client && lecture.objet && (lecture.marche_ref || lecture.montant != null));
  }
  var CHAMPS_COMPLETABLES = ['date_debut', 'date_fin', 'annee', 'montant', 'lieu', 'domaine'];
  /* Champs vides de la fiche que la nouvelle lecture renseigne (jamais d'écrasement). */
  /* Attestation plus récente que celle déjà lue pour la fiche (date d'attestation strictement postérieure) et montant, date de fin ou
   * année différents : la fiche prend les valeurs de la plus récente ; les anciennes sont rendues pour l'historique. Sinon null. */
  var CHAMPS_MISE_A_JOUR = ['montant', 'date_fin', 'annee'];
  function miseAJourDoublon(fiche, lecture) {
    var dAnc = fiche && fiche.lecture && fiche.lecture.date_attestation || null, dNouv = lecture && lecture.date_attestation || null;
    if (!dAnc || !dNouv || !(dNouv > dAnc)) return null;
    var champs = {}, anciens = {}, n = 0;
    CHAMPS_MISE_A_JOUR.forEach(function (c) { if (lecture[c] != null && lecture[c] !== '' && String(lecture[c]) !== String(fiche[c] == null ? '' : fiche[c])) { champs[c] = lecture[c]; anciens[c] = fiche[c] == null ? null : fiche[c]; n++; } });
    return n ? { champs: champs, anciens: anciens, date_attestation: dNouv, ancienne_date_attestation: dAnc } : null;
  }
  function complementsDoublon(fiche, lecture) {
    var out = {}, n = 0;
    CHAMPS_COMPLETABLES.forEach(function (c) { if ((fiche[c] == null || fiche[c] === '') && lecture && lecture[c] != null && lecture[c] !== '') { out[c] = lecture[c]; n++; } });
    return n ? out : null;
  }

  /* ---------- Lot scanné : plusieurs attestations à la suite dans UN PDF (DG 04/12/2026, « toutes les attestations d'un coup dans le chargeur ») ----------
   * Chaque page est lue séparément par l'IA, qui dit si elle COMMENCE une attestation (debut), la CONTINUE (suite) ou est VIERGE.
   * Le code regroupe : une attestation = une page « debut » suivie de ses pages « suite ». Sans classement lisible : une page où rien
   * n'est lu continue la précédente (rien n'est perdu) ; une page qui nomme le même client que la précédente la continue ; sinon elle
   * commence une attestation. La première page lue commence toujours. Une page NON LUE (échec, plafond) fait une attestation à part,
   * avec son motif : jamais fusionnée en silence (doctrine §7). */
  function classerPageLot(lecture, precedente, numero) {
    if (lecture && lecture.page === 'vierge') return 'vierge';
    if (numero === 1 || !precedente) return 'debut';
    if (lecture && (lecture.page === 'debut' || lecture.page === 'suite')) return lecture.page;
    if (!lecture || (!lecture.client && !lecture.objet && !lecture.marche_ref)) return 'suite';
    if (lecture.client && precedente.client && sansAccents(lecture.client) === sansAccents(precedente.client)) return 'suite';
    return 'debut';
  }
  var RANG_CONFIANCE = { haute: 3, moyenne: 2, basse: 1 };
  /* Lecture d'une attestation à partir de ses pages : première valeur lue par champ, confiance la plus basse, lignes ignorées cumulées. */
  function fusionnerLecturesLot(lectures) {
    var ls = (lectures || []).filter(function (l) { return l; });
    if (!ls.length) return null;
    var out = {}, k;
    for (k in ls[0]) if (Object.prototype.hasOwnProperty.call(ls[0], k)) out[k] = null;
    out.lignes_ignorees = []; out.confiance = 'haute'; out.page = 'debut';
    ls.forEach(function (l) {
      for (var c in l) {
        if (!Object.prototype.hasOwnProperty.call(l, c) || c === 'lignes_ignorees' || c === 'confiance' || c === 'page') continue;
        if (out[c] == null && l[c] != null && l[c] !== '') out[c] = l[c];
      }
      if ((RANG_CONFIANCE[l.confiance] || 1) < (RANG_CONFIANCE[out.confiance] || 1)) out.confiance = l.confiance;
      out.lignes_ignorees = out.lignes_ignorees.concat(l.lignes_ignorees || []);
    });
    return out;
  }
  /* pages : [{ n, lecture|null, analyse: { etat, motif, cout_usd } }] → { groupes: [{ pages: [n…], lecture|null, etat, motif }], vierges: [{ n, motif }] }. */
  function grouperPagesLot(pages) {
    var tri = (pages || []).slice().sort(function (a, b) { return a.n - b.n; });
    var groupes = [], vierges = [], courant = null, precedente = null, rang = 0;
    tri.forEach(function (p) {
      var lue = p.analyse && p.analyse.etat === 'lue' && p.lecture;
      if (!lue) {
        groupes.push({ pages: [p.n], lecture: null, etat: p.analyse && p.analyse.etat || 'non_lue', motif: 'page ' + p.n + ' non lue' + (p.analyse && p.analyse.motif ? ' : ' + p.analyse.motif : '') + ' — attestation à saisir à la main', cout_usd: p.analyse && p.analyse.cout_usd || 0 });
        courant = null; return;
      }
      rang++;
      var classe = classerPageLot(p.lecture, courant ? precedente : null, courant ? rang : 1);
      if (classe === 'vierge') { vierges.push({ n: p.n, motif: 'page vierge ou sans contenu utile : écartée' }); return; }
      if (classe === 'suite' && courant) { courant.pages.push(p.n); courant.lectures.push(p.lecture); courant.cout_usd += p.analyse.cout_usd || 0; precedente = p.lecture; return; }
      courant = { pages: [p.n], lectures: [p.lecture], etat: 'lue', motif: null, cout_usd: p.analyse.cout_usd || 0 };
      groupes.push(courant); precedente = p.lecture;
    });
    groupes.forEach(function (g) { if (g.lectures) { g.lecture = fusionnerLecturesLot(g.lectures); delete g.lectures; } });
    return { groupes: groupes, vierges: vierges };
  }
  function libellePages(pages) { return pages.length === 1 ? 'page ' + pages[0] : 'pages ' + pages[0] + '-' + pages[pages.length - 1]; }

  /* ---------- Tableau des références, de la plus récente à la plus ancienne (DG 03/12/2026) ----------
   * Date de référence d'une fiche : fin (réception) > début > année seule. Sans aucune date : en fin de tableau, nommée « date non renseignée ». */
  function dateReference(r) {
    if (!r) return null;
    if (r.date_fin) return r.date_fin;
    if (r.date_debut) return r.date_debut;
    if (r.annee) return String(r.annee) + '-00-00';
    return null;
  }
  function trierReferencesRecentes(refs) {
    var out = (refs || []).filter(function (r) { return r && !r.archive; });
    out.sort(function (a, b) {
      var da = dateReference(a), db = dateReference(b);
      if (da && db && da !== db) return da < db ? 1 : -1;
      if (!!da !== !!db) return da ? -1 : 1;
      return String(a.client || '').localeCompare(String(b.client || ''));
    });
    return out;
  }

  /* ---------- Références pour un AO : toutes celles de la société, triées par proximité avec l'objet ---------- */
  function attestationDe(coffre, marcheRef, coffreId) {
    var cible = sansAccents(marcheRef || ''), i, d;
    for (i = 0; i < (coffre || []).length; i++) {
      d = coffre[i];
      if (!d || d.archive || d.type !== 'attestation_reference' || !versionCourante(d)) continue;
      if ((coffreId && d.id === coffreId) || (cible && d.marche_ref && sansAccents(d.marche_ref) === cible)) return { etat: 'dans le coffre', coffreId: d.id, rouge: etatPieceCoffre(d, null, null).rouge };
    }
    return { etat: 'absente du coffre', coffreId: null };
  }
  /* references : fiches du référentiel ; marches : marchés MP { id, ref, titre, objet, maitre_ouvrage, montant, statut } ; n : nombre proposé (défaut 3). */
  function proposerReferences(references, marches, objetAo, coffre, n) {
    /* attestation : par l'identifiant du coffre quand la fiche vient d'un scan, sinon par n° de marché */
    n = n == null ? 3 : n;
    var out = [], vus = {}, i, r;
    for (i = 0; i < (references || []).length; i++) {
      r = references[i]; if (!r || r.archive) continue;
      if (r.marche_ref) vus[sansAccents(r.marche_ref)] = 1;
      out.push({ id: r.id, source: 'referentiel', _coffreId: r.attestation_coffre_id || null, a_confirmer: !!r.a_confirmer, client: r.client || 'client non renseigné', objet: r.objet || 'objet non renseigné', marche_ref: r.marche_ref || null, annee: r.annee || null,
        montant: r.montant == null ? null : r.montant, domaine: r.domaine || null, lieu: r.lieu || null, score: Math.round(similarite(objetAo, [r.objet, r.domaine].join(' ')) * 100) / 100 });
    }
    for (i = 0; i < (marches || []).length; i++) {
      r = marches[i]; if (!r || (r.ref && vus[sansAccents(r.ref)])) continue;
      out.push({ id: 'marche_' + r.id, source: 'marche_mp', client: r.maitre_ouvrage || 'maître d\'ouvrage non renseigné', objet: r.objet || r.titre || 'objet non renseigné', marche_ref: r.ref || null,
        annee: r.date_debut || r.date_notification ? parseInt(String(r.date_debut || r.date_notification).slice(0, 4), 10) || null : null, montant: r.montant == null ? null : r.montant, domaine: null, lieu: null,
        statut: r.statut || null, score: Math.round(similarite(objetAo, r.objet || r.titre) * 100) / 100 });
    }
    for (i = 0; i < out.length; i++) { var a = attestationDe(coffre, out[i].marche_ref, out[i]._coffreId || null); out[i].attestation = a.etat; out[i].attestation_coffre_id = a.coffreId; delete out[i]._coffreId; }
    out.sort(function (x, y) { return (y.score - x.score) || ((y.annee || 0) - (x.annee || 0)) || String(x.client).localeCompare(String(y.client)); });
    for (i = 0; i < out.length; i++) out[i].propose = i < n && out[i].score > 0;
    return out;
  }

  /* ---------- Certifications des salariés : état, rattachement au personnel, alertes ---------- */
  function etatCertification(c, dateDepot, aujourdhui, joursBientot) {
    if (!c || c.archive) return { etat: 'absente', rouge: true, libelle: 'Certification annulée' };
    var val = dateISO(c.date_validite), dep = dateISO(dateDepot), auj = dateISO(aujourdhui);
    if (!val) return { etat: 'sans_validite', rouge: false, libelle: 'Sans date de fin de validité (permanente ou non renseignée)' };
    if (auj && val < auj) return { etat: 'expire', rouge: true, libelle: 'Expirée le ' + dateFR(val) };
    if (dep && val < dep) return { etat: 'expire_avant_depot', rouge: true, libelle: 'Expire le ' + dateFR(val) + ', avant le dépôt du ' + dateFR(dep) };
    /* « Expire bientôt » (boîte MP 013 et 015) : fin de validité dans les N jours qui suivent la date de jugement (le dépôt, sinon ce jour) ; N = rappel du coffre. */
    var refJ = dep || auj;
    if (joursBientot != null && refJ) { var nj = joursEntreDates(refJ, val); if (nj <= joursBientot) return { etat: 'bientot', rouge: false, bientot: true, libelle: 'Expire bientôt : le ' + dateFR(val) + ', ' + nj + ' jour' + (nj > 1 ? 's' : '') + (dep ? ' après le dépôt' : ' après ce jour') }; }
    return { etat: 'valide', rouge: false, libelle: 'Valide jusqu\'au ' + dateFR(val) };
  }
  /* Choix « Moyens humains » revérifié au serveur (boîte MP 015) : une certification expirée ne part dans le dossier que par une confirmation
   * écrite (10 caractères au moins) ; elle doit appartenir à la personne choisie, être expirée et porter une attestation.
   * choix = [{ id, nom, poste, confirmations: [{ cert_id, texte }] }] ; personnel = personnes avec leurs certifications et leur état. */
  function validerChoixMoyensHumains(choix, personnel) {
    var erreurs = [], out = [], i, k, n;
    if (!Array.isArray(choix)) return { ok: false, erreurs: ['choix illisible'], choix: [] };
    for (i = 0; i < choix.length; i++) {
      var ch = choix[i] || {}, p = null, confs = [];
      for (k = 0; k < (personnel || []).length; k++) if (personnel[k].id === ch.id) p = personnel[k];
      var L = Array.isArray(ch.confirmations) ? ch.confirmations : [];
      for (k = 0; k < L.length; k++) {
        var cf = L[k] || {}, texte = String(cf.texte == null ? '' : cf.texte).replace(/\s+/g, ' ').replace(/^ | $/g, ''), ct = null;
        if (!texte) continue;
        for (n = 0; p && n < (p.certifications || []).length; n++) if (p.certifications[n].id === cf.cert_id) ct = p.certifications[n];
        var nomP = ch.nom || 'personne non renseignée';
        if (!ct) { erreurs.push(nomP + ' : la certification confirmée n\'existe plus pour cette personne'); continue; }
        var et = ct.etat || {};
        if (et.etat !== 'expire' && et.etat !== 'expire_avant_depot') { erreurs.push(nomP + ' — ' + ct.intitule + ' : la certification n\'est pas expirée, aucune confirmation à donner'); continue; }
        if (!ct.scan) { erreurs.push(nomP + ' — ' + ct.intitule + ' : attestation absente, rien à joindre'); continue; }
        if (texte.length < CONFIRMATION_EXPIREE_MIN) { erreurs.push(nomP + ' — ' + ct.intitule + ' : confirmation écrite trop courte (' + CONFIRMATION_EXPIREE_MIN + ' caractères au moins)'); continue; }
        confs.push({ cert_id: ct.id, texte: texte.slice(0, 500), mention: 'expirée le ' + dateFR(dateISO(ct.date_validite)) });
      }
      var o = { id: ch.id, nom: ch.nom, poste: ch.poste }; if (confs.length) o.confirmations = confs;
      out.push(o);
    }
    return { ok: !erreurs.length, erreurs: erreurs, choix: out };
  }
  /* Le certificat d'une personne choisie part-il dans le dossier, et sous quel nom ? Sans attestation : non. Expirée : seulement par la
   * confirmation écrite du choix, et la pièce porte la mention de l'expiration. Rend null ou { nom, expiree }. */
  function pieceCertificat(personne, ct) {
    if (!ct || !ct.scan || !ct.scan.blob) return null;
    var rouge = !!(ct.etat && ct.etat.rouge), conf = rouge ? confirmationExpiree(personne, ct.id) : null;
    if (rouge && (!conf || (ct.etat.etat !== 'expire' && ct.etat.etat !== 'expire_avant_depot'))) return null;
    var sur = function (x) { return String(x || '').replace(/[\\/:*?"<>|]/g, '-'); };
    return { nom: 'Certificat - ' + sur(personne && personne.nom) + ' - ' + sur(ct.intitule) + (conf ? ' (' + sur(conf.mention) + ')' : '') + '.' + (ct.scan.ext || 'pdf'), expiree: !!conf };
  }
  /* La confirmation écrite d'une certification expirée dans un choix validé, ou null. */
  function confirmationExpiree(personne, certId) {
    var L = (personne && personne.confirmations) || [];
    for (var i = 0; i < L.length; i++) if (L[i] && L[i].cert_id === certId && L[i].texte) return L[i];
    return null;
  }
  function libelleCertification(c) { return (c.intitule || 'certification non renseignée') + (c.niveau ? ' ' + c.niveau : '') + (c.organisme ? ' (' + c.organisme + ')' : ''); }
  /* Certifications actives d'une personne du RH : par identifiant, sinon par nom (sans accents ni casse). */
  function certificationsDe(certs, personne) {
    var out = [], nom = sansAccents(personne && personne.nom || '').replace(/\s+/g, ' ');
    for (var i = 0; i < (certs || []).length; i++) {
      var c = certs[i]; if (!c || c.archive) continue;
      var meme = (personne && personne.id && c.personne_id === personne.id) || (nom && sansAccents(c.personne_nom || '').replace(/\s+/g, ' ') === nom);
      if (meme) out.push(c);
    }
    out.sort(function (a, b) { return String(a.intitule || '').localeCompare(String(b.intitule || '')); });
    return out;
  }
  function alertesCertifications(certs, aujourdhui, jours) {
    jours = jours == null ? COFFRE_RAPPEL_JOURS : jours;
    var auj = dateISO(aujourdhui), lim = ajouterJours(auj, jours), out = [];
    for (var i = 0; i < (certs || []).length; i++) {
      var c = certs[i]; if (!c || c.archive) continue;
      var val = dateISO(c.date_validite); if (!val || val > lim) continue;
      out.push({ id: c.id, personne_nom: c.personne_nom, libelle: (c.personne_nom || 'salarié non renseigné') + ' — ' + libelleCertification(c), validite: val, expire: val < auj, texte: (val < auj ? 'Expirée le ' : 'Expire le ') + dateFR(val) });
    }
    out.sort(function (a, b) { return a.validite < b.validite ? -1 : (a.validite > b.validite ? 1 : 0); });
    return out;
  }
  /* ---------- Certifications des salariés LUES CHEZ RH pour le dossier de réponse (boîte MP messages 012 et 013, 21-22/12/2026) ----------
   * RH est la source unique : MP lit à l'ouverture de l'écran, ne garde aucune copie de l'annuaire, et ne copie dans le dossier que
   * l'attestation choisie. Les états sont jugés à la date de dépôt de l'offre ; sans date de dépôt, au jour, et l'écran le dit.
   * « expire bientôt » = fin de validité dans les N jours qui suivent la date de jugement, N = le rappel du coffre (paramètre). */
  function baseCertifsRH(dateDepot, aujourdhui) {
    var dep = dateISO(dateDepot), auj = dateISO(aujourdhui) || new Date().toISOString().slice(0, 10);
    return dep ? { base: 'depot', date: dep, aujourdhui: auj } : { base: 'jour', date: auj, aujourdhui: auj };
  }
  function joursEntreDates(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }
  function etatCertifRH(cert, dateDepot, aujourdhui, joursBientot) {
    var B = baseCertifsRH(dateDepot, aujourdhui), n = joursBientot == null ? COFFRE_RAPPEL_JOURS : joursBientot;
    var brut = cert ? cert.valide_jusqu_au : null, fin = dateISO(brut);
    if (brut === null || brut === undefined || brut === '') return { cle: 'sans_fin', libelle: 'sans date de fin', detail: '', expiree: false };
    if (!fin) return { cle: 'illisible', libelle: 'date de fin illisible', detail: 'la date de fin rendue par RH ne se lit pas : à corriger chez RH', expiree: false, illisible: true };
    if (fin < B.aujourdhui) return { cle: 'expiree', libelle: 'expirée', detail: 'depuis le ' + dateFR(fin), expiree: true, fin: fin };
    if (fin < B.date) return { cle: 'expiree', libelle: 'expirée', detail: 'le ' + dateFR(fin) + ', avant le dépôt du ' + dateFR(B.date), expiree: true, fin: fin };
    var j = joursEntreDates(B.date, fin);
    if (j <= n) return { cle: 'bientot', libelle: 'expire bientôt', detail: 'le ' + dateFR(fin) + ', ' + j + ' jour' + (j > 1 ? 's' : '') + (B.base === 'depot' ? ' après le dépôt' : ' après ce jour'), expiree: false, fin: fin };
    return { cle: 'valide', libelle: 'valide', detail: 'jusqu\'au ' + dateFR(fin), expiree: false, fin: fin };
  }
  /* La réponse de RH → ce que l'écran propose. Une réponse qui n'a pas la forme convenue est ILLISIBLE (jamais une liste vide) ;
   * une personne sortie n'est jamais proposée, elle est comptée à part (doctrine §7). o = { dateDepot, aujourdhui, jours }. */
  function lectureCertifsRH(rep, o) {
    o = o || {};
    if (!rep || typeof rep !== 'object' || !Array.isArray(rep.personnes)) return { illisible: 'la réponse de RH n\'a pas la forme convenue (liste des personnes absente)' };
    var B = baseCertifsRH(o.dateDepot, o.aujourdhui), out = [], sorties = 0, sansCle = 0, nbCert = 0;
    for (var i = 0; i < rep.personnes.length; i++) {
      var p = rep.personnes[i];
      if (!p || typeof p !== 'object' || !/^[0-9a-f]{16}$/.test(String(p.cle || ''))) { sansCle++; continue; }
      if (p.statut !== 'actif') { sorties++; continue; }
      var certs = [], L = Array.isArray(p.certifications) ? p.certifications : [];
      for (var k = 0; k < L.length; k++) {
        var c = L[k]; if (!c || !/^[0-9a-f]{16}$/.test(String(c.cle || '')) || !c.intitule) { sansCle++; continue; }
        var et = etatCertifRH(c, o.dateDepot, o.aujourdhui, o.jours);
        certs.push({ cle: c.cle, intitule: String(c.intitule), organisme: c.organisme ? String(c.organisme) : null, obtenue_le: dateISO(c.obtenue_le) || null,
          valide_jusqu_au: dateISO(c.valide_jusqu_au) || null, scan: c.scan === true, etat: et, joignable: c.scan === true && !et.illisible });
        nbCert++;
      }
      certs.sort(function (a, b) { return String(a.intitule).localeCompare(String(b.intitule)); });
      out.push({ cle: p.cle, nom: [p.prenom, p.nom].filter(function (x) { return x; }).join(' ') || 'nom non renseigné', poste: p.poste || 'fonction non renseignée', certifications: certs });
    }
    out.sort(function (a, b) { return sansAccents(a.nom) < sansAccents(b.nom) ? -1 : (sansAccents(a.nom) > sansAccents(b.nom) ? 1 : 0); });
    return { lu_le: rep.lu_le || null, base: B.base, date_reference: B.date, jours_bientot: o.jours == null ? COFFRE_RAPPEL_JOURS : o.jours, personnes: out,
      nb_personnes: out.length, nb_certifications: nbCert, sorties_ecartees: sorties,
      illisibles: (Array.isArray(rep.illisibles) ? rep.illisibles.length : 0) + sansCle };
  }
  /* Le choix de l'écran, revérifié contre la lecture de RH : seule une attestation existante d'une personne active se joint ; une
   * certification expirée demande une confirmation écrite (10 caractères au moins), tracée. choix = [{ personne, certification, confirmation }]. */
  var CONFIRMATION_EXPIREE_MIN = 10;
  function validerChoixCertifsRH(choix, lecture) {
    var erreurs = [], ok = [], vus = {};
    if (!lecture || lecture.illisible) return { ok: false, erreurs: ['RH illisible : rien ne peut être joint'], aJoindre: [] };
    if (!Array.isArray(choix)) return { ok: false, erreurs: ['choix illisible'], aJoindre: [] };
    for (var i = 0; i < choix.length; i++) {
      var ch = choix[i] || {}, p = null, c = null, k;
      for (k = 0; k < lecture.personnes.length; k++) if (lecture.personnes[k].cle === ch.personne) p = lecture.personnes[k];
      if (!p) { erreurs.push('une personne cochée n\'est plus proposée par RH (sortie ou inconnue) : relire'); continue; }
      for (k = 0; k < p.certifications.length; k++) if (p.certifications[k].cle === ch.certification) c = p.certifications[k];
      if (!c) { erreurs.push(p.nom + ' : la certification cochée n\'existe plus chez RH : relire'); continue; }
      if (vus[p.cle + '|' + c.cle]) continue; vus[p.cle + '|' + c.cle] = 1;
      if (!c.joignable) { erreurs.push(p.nom + ' — ' + c.intitule + ' : attestation absente chez RH, rien à joindre'); continue; }
      var conf = String(ch.confirmation == null ? '' : ch.confirmation).replace(/\s+/g, ' ').replace(/^ | $/g, '');
      if (c.etat.expiree && conf.length < CONFIRMATION_EXPIREE_MIN) { erreurs.push(p.nom + ' — ' + c.intitule + ' : certification expirée, confirmation écrite requise (' + CONFIRMATION_EXPIREE_MIN + ' caractères au moins)'); continue; }
      ok.push({ personne_cle: p.cle, certification_cle: c.cle, personne_nom: p.nom, intitule: c.intitule, organisme: c.organisme, valide_jusqu_au: c.valide_jusqu_au,
        expiree: !!c.etat.expiree, mention: c.etat.expiree ? 'expirée le ' + dateFR(c.etat.fin) : null, confirmation: c.etat.expiree ? conf.slice(0, 500) : null });
    }
    return { ok: !erreurs.length, erreurs: erreurs, aJoindre: ok };
  }
  /* Nom de la pièce dans le dossier : la personne, l'intitulé, et la mention d'expiration quand elle a été jointe malgré tout. */
  function nomPieceCertifRH(j) {
    var sur = function (s) { return String(s || '').replace(/[\\/:*?"<>|]/g, '-'); };
    return 'Certificat - ' + sur(j.personne_nom) + ' - ' + sur(j.intitule) + (j.expiree && j.mention ? ' (' + sur(j.mention) + ')' : '') + '.' + (j.ext || 'pdf');
  }
  /* Salarié en activité : MÊME règle que RH (btp-pointage, assiduite-roster / alerte-depassements, relue le 03/12/2026) : ni « suspendu »
   * ni « parti », et pas de date de sortie passée. Le champ « statut » seul ne suffit pas (constat DG 03/12 : effectif faux avec statut = actif). */
  function personnelActif(fiches, aujourdhui) {
    var auj = dateISO(aujourdhui) || new Date().toISOString().slice(0, 10), out = [];
    for (var i = 0; i < (fiches || []).length; i++) {
      var p = fiches[i]; if (!p) continue;
      if (p.statut === 'suspendu' || p.statut === 'parti') continue;
      var sortie = p.dateSortie || p.date_sortie;
      if (sortie && dateISO(sortie) && dateISO(sortie) < auj) continue;
      out.push({ id: p.id, nom: [p.prenom, p.nom].filter(function (x) { return x; }).join(' ') || 'nom non renseigné', poste: p.poste || 'fonction non renseignée', matricule: p.matricule || null });
    }
    out.sort(function (a, b) { return sansAccents(a.nom) < sansAccents(b.nom) ? -1 : 1; });
    return out;
  }
  /* Effectif par grande catégorie (DG 03/12/2026 : « merger les techniciens, ouvriers, chefs de chantier dans Techniciens »). La fonction RH
   * (texte libre) est classée par mots-clés ; une fonction non reconnue va dans « Autres fonctions » et reste NOMMÉE dans le détail (§7). */
  var CATEGORIES_EFFECTIF = [
    { cle: 'direction', l: 'Direction', re: /directeur|directrice|gerant|president|dg\b/ },
    { cle: 'ingenieurs', l: 'Ingénieurs et chefs de projet', re: /ingenieur|chef de projet|chef projet|architecte|consultant/ },
    { cle: 'techniciens', l: 'Techniciens', re: /technicien|ouvrier|chef de chantier|chef chantier|cablage|cableur|monteur|installateur|electricien|magasinier|aide|manoeuvre|sono|maintenance/ },
    { cle: 'administratif', l: 'Personnel administratif et logistique', re: /administratif|assistant|agent de bureau|bureau|achat|personnel|commercial|comptab|financ|secretaire|rh\b|logistique|chauffeur|gardien|coursier/ }
  ];
  function categorieEffectif(poste) {
    var n = sansAccents(poste || '');
    if (!n.replace(/\s/g, '')) return 'autres';
    for (var i = 0; i < CATEGORIES_EFFECTIF.length; i++) if (CATEGORIES_EFFECTIF[i].re.test(n)) return CATEGORIES_EFFECTIF[i].cle;
    return 'autres';
  }
  /* → [{ cle, categorie, n, detail: [{ fonction, n }] }] dans l'ordre des catégories, « Autres fonctions » en dernier si besoin. */
  function effectifParCategorie(effectif) {
    var par = {}, i, k;
    for (i = 0; i < (effectif || []).length; i++) {
      var p = effectif[i] || {}, brut = String(p.poste || '').replace(/\s+/g, ' ').replace(/^\s|\s$/g, '');
      k = categorieEffectif(brut);
      var lib = brut ? brut.toUpperCase() : 'FONCTION NON RENSEIGNÉE', nk = sansAccents(lib);
      if (!par[k]) par[k] = { n: 0, detail: {}, ordre: [] };
      par[k].n++;
      if (!par[k].detail[nk]) { par[k].detail[nk] = { fonction: lib, n: 0 }; par[k].ordre.push(nk); }
      par[k].detail[nk].n++;
    }
    var out = [], cles = CATEGORIES_EFFECTIF.map(function (c) { return c.cle; }).concat(['autres']);
    for (i = 0; i < cles.length; i++) {
      k = cles[i]; if (!par[k]) continue;
      var det = par[k].ordre.map(function (x) { return par[k].detail[x]; });
      det.sort(function (a, b) { return b.n - a.n || (a.fonction < b.fonction ? -1 : 1); });
      out.push({ cle: k, categorie: k === 'autres' ? 'Autres fonctions' : libelleDe(CATEGORIES_EFFECTIF, k), n: par[k].n, detail: det });
    }
    return out;
  }
  /* Regroupe les certifications actives par salarié (pour l'écran et la pièce Word). */
  function grouperCertifications(certs) {
    var par = {}, ordre = [], parNom = {}, i, c, k, nn, passe;
    var nomN = function (x) { return sansAccents(x.personne_nom || '').replace(/\s+/g, ' ').replace(/^\s|\s$/g, ''); };
    /* Deux passes : d'abord les fiches rattachées à une personne RH (le nom normalisé mène à ce groupe), puis les fiches au nom seul. */
    for (passe = 0; passe < 2; passe++) for (i = 0; i < (certs || []).length; i++) {
      c = certs[i]; if (!c || c.archive || (passe === 0 ? !c.personne_id : !!c.personne_id)) continue;
      nn = nomN(c); k = c.personne_id || parNom[nn] || ('nom:' + nn);
      if (!par[k]) { par[k] = { cle: k, personne_id: c.personne_id || null, nom: c.personne_nom || 'salarié non renseigné', poste: c.poste || null, certifications: [] }; ordre.push(k); }
      if (nn && !parNom[nn]) parNom[nn] = k;
      par[k].certifications.push(c); if (!par[k].poste && c.poste) par[k].poste = c.poste;
    }
    var out = []; for (i = 0; i < ordre.length; i++) out.push(par[ordre[i]]);
    out.sort(function (a, b) { var x = sansAccents(a.nom).replace(/\s+/g, ' '), y = sansAccents(b.nom).replace(/\s+/g, ' '); return x < y ? -1 : (x > y ? 1 : 0); });
    return out;
  }

  /* ---------- Dossier de réponse : origine de chaque pièce du RC ---------- */
  /* origine : redige (MP rédige un brouillon) | coffre (MP joint) | propose (un humain valide) | signale (MP ne peut pas). */
  var REGLES_PIECES = [
    /* Cas particuliers (groupement, concurrent étranger, coopérative…) : sans objet pour Neurones, montrés, jamais comptés manquants. */
    { re: /convention constitutive|en cas de groupement|lorsque le concurrent est un groupement|non installes? au maroc|equivalent des attestations|cooperative|auto.?entrepreneur|etablissement public/, origine: 'signale', type: 'cas_particulier', motif: 'Cas particulier (groupement, concurrent étranger, coopérative, établissement public) : sans objet pour Neurones, à confirmer.' },
    { re: /recepisse|caution(nement)? provisoire|cautionnement/, origine: 'signale', type: 'caution_provisoire', motif: 'Récépissé délivré par la banque : la lettre de demande est rédigée, la caution est suivie dans Cautions.' },
    { re: /declaration.{0,14}honneur/, origine: 'redige', type: 'declaration_honneur' },
    { re: /acte.{0,4}engagement/, origine: 'redige', type: 'acte_engagement' },
    { re: /sous.?detail/, origine: 'redige', type: 'sous_detail' },
    { re: /bordereau.{0,12}(prix|detail)|detail estimatif|bpde|bpu|dqe/, origine: 'redige', type: 'bordereau_prix' },
    { re: /reference|bonne execution|attestations? de (realisation|reference)|similaires?/, origine: 'propose', type: 'references' },
    /* Note sur les moyens humains ET techniques (ou matériels) : une seule pièce (DG 03/12/2026), les noms se choisissent comme pour « moyens humains ». */
    { re: /moyens? humains?,? ?(et|&) ?(techniques?|materiels?)|moyens? (techniques?|materiels?),? ?(et|&) ?humains?|moyens? de l.?entreprise|moyens? (techniques?|materiels?) et humains?/, origine: 'propose', type: 'moyens_humains_techniques' },
    { re: /moyens? humains?|personnel|encadrement|organigramme|\bcv\b|curriculum/, origine: 'propose', type: 'moyens_humains' },
    { re: /moyens? materiels?|materiel|outillage|engins?/, origine: 'redige', type: 'moyens_materiels' },
    { re: /planning|calendrier|programme (previsionnel )?d.?execution/, origine: 'redige', type: 'planning' },
    { re: /note methodologique|memoire|methodologie|note technique|offre technique/, origine: 'redige', type: 'memoire' },
    { re: /conformite|fiches? techniques?|documentation technique|prospectus|catalogue/, origine: 'redige', type: 'conformite' },
    { re: /marques?/, origine: 'redige', type: 'bordereau_references' },
    { re: /attestation fiscale|situation fiscale|impots|\bdgi\b/, origine: 'coffre', type: 'attestation_fiscale' },
    { re: /cnss|securite sociale/, origine: 'coffre', type: 'cnss' },
    { re: /registre (de|du) commerce|modele 7|immatriculation/, origine: 'coffre', type: 'registre_commerce' },
    { re: /pouvoirs?|procuration|habilitation/, origine: 'coffre', type: 'pouvoirs' },
    { re: /statuts?/, origine: 'coffre', type: 'statuts' },
    { re: /qualification|classification|agrement/, origine: 'coffre', type: 'qualification' },
    { re: /certificat|\biso\b/, origine: 'coffre', type: 'certificat' },
    { re: /\brib\b|identite bancaire/, origine: 'coffre', type: 'rib' },
    { re: /paraphe|signe|\bcps\b|cahier des prescriptions|reglement de (la )?consultation/, origine: 'signale', type: 'signature', motif: 'Paraphe et signature : seul le signataire habilité peut les apposer.' }
  ];
  function originePiece(libelle) {
    var n = sansAccents(libelle);
    for (var i = 0; i < REGLES_PIECES.length; i++) {
      if (REGLES_PIECES[i].re.test(n)) return { origine: REGLES_PIECES[i].origine, type: REGLES_PIECES[i].type, motif: REGLES_PIECES[i].motif || null };
    }
    return { origine: 'signale', type: 'autre', motif: 'Pièce non reconnue par MP : à préparer à la main.' };
  }
  var ETATS_LIGNE = {
    redige: { l: 'Rédigé', c: 'ok', groupe: 'pretes' },
    jointe: { l: 'Jointe', c: 'ok', groupe: 'pretes' },
    valide: { l: 'Validé', c: 'ok', groupe: 'pretes' },
    a_valider: { l: 'À valider', c: 'neg', groupe: 'a_completer' },
    a_completer: { l: 'À compléter', c: 'neg', groupe: 'a_completer' },
    a_signer: { l: 'À signer', c: 'neg', groupe: 'a_completer' },
    demande_prete: { l: 'Demande prête', c: 'neg', groupe: 'a_completer' },
    /* DG 20/12/2026 : pièce du coffre rapprochée mais incertaine (validité à renseigner, écart saisie / IA, confiance basse, plusieurs candidats). Bloque « dossier prêt ». */
    a_verifier: { l: 'À vérifier', c: 'neg', groupe: 'a_verifier' },
    expiree: { l: 'Expirée', c: 'bad', groupe: 'manquantes' },
    a_obtenir: { l: 'À obtenir', c: 'bad', groupe: 'manquantes' },
    sans_objet: { l: 'Sans objet pour Neurones', c: 'ok', groupe: 'sans_objet' },
    non_exige: { l: 'Non exigé par le RC', c: 'ok', groupe: 'sans_objet' }
  };
  /* Une ligne du dossier : pièce du RC → origine + état. ctx.coffre = docs du coffre ; ctx.validations = choix humains. */
  function ligneDossier(piece, ctx) {
    ctx = ctx || {};
    var o = originePiece(piece.piece);
    if (/^\s*absent/i.test(String(piece.piece || ''))) o = { origine: 'signale', type: 'non_exige', motif: "L'analyse note que le RC n'exige pas cette pièce." };
    var L = { dossier: piece.dossier, piece: piece.piece, article: piece.article, precision: piece.precision || '', sources: piece.sources || [], origine: o.origine, type: o.type, a_revoir: !!piece.a_revoir };
    if (o.origine === 'coffre') {
      var rp = rapprochementCoffre(ctx.coffre, o.type, piece.piece, ctx.aujourdhui, ctx.regles), doc = rp.doc;
      var e = etatPieceCoffre(doc, ctx.dateDepot, ctx.aujourdhui, ctx.regles), motifs = doc ? motifsVerification(doc, ctx.regles) : [];
      if (doc && !rp.certain) motifs.unshift(rp.motif);
      L.coffreId = doc ? doc.id : null; L.detail = (doc ? 'Coffre des documents : ' : '') + e.libelle;
      if (e.etat === 'absent') { L.etat = 'a_obtenir'; L.action = 'Déposer dans le coffre'; }
      else if (e.rouge) { L.etat = 'expiree'; L.action = 'Demander la nouvelle'; }
      else if (motifs.length) { L.etat = 'a_verifier'; L.motifs = motifs; L.detail += ' — à vérifier : ' + motifs.join(' ; '); L.action = 'Vérifier dans le coffre'; }
      else L.etat = 'jointe';
    } else if (o.origine === 'propose') {
      var val = (ctx.validations || {})[o.type] || (o.type === 'moyens_humains_techniques' ? (ctx.validations || {}).moyens_humains : null);
      L.etat = val ? 'valide' : 'a_valider';
      L.detail = o.type === 'references' ? 'Références à choisir parmi toutes celles de la société (référentiel et marchés MP, triées par proximité), attestations du coffre' : 'Personnel proposé depuis RH avec ses certifications : choisir les noms';
      if (val) L.detail = 'Choix validé par ' + (val.par || 'un utilisateur') + ' le ' + dateFR(val.le);
    } else if (o.origine === 'redige') {
      L.etat = (o.type === 'conformite') ? 'a_completer' : 'redige';
      L.detail = o.type === 'conformite' ? 'Une ligne par article, « Conforme » partout ; fiches techniques à rattacher' : 'Brouillon généré par MP, à relire';
    } else {
      L.etat = o.type === 'caution_provisoire' ? 'demande_prete' : (o.type === 'signature' ? 'a_signer' : (o.type === 'cas_particulier' ? 'sans_objet' : (o.type === 'non_exige' ? 'non_exige' : 'a_obtenir')));
      L.detail = o.motif;
    }
    return L;
  }
  function compteursDossier(lignes) {
    /* « Sans objet » (cas particuliers, pièces non exigées) : hors des 4 compteurs, mais comptés et nommés. */
    var c = { exigees: 0, pretes: 0, a_completer: 0, a_verifier: 0, manquantes: 0, sans_objet: 0 };
    for (var i = 0; i < (lignes || []).length; i++) {
      var g = (ETATS_LIGNE[lignes[i].etat] || {}).groupe || 'manquantes';
      c[g]++;
      if (g !== 'sans_objet') c.exigees++;
    }
    return c;
  }
  /* Dossier « prêt » (DG 20/12/2026) : aucune pièce à vérifier, expirée, à obtenir ni à compléter ; sinon les bloquantes sont nommées. */
  function dossierPret(lignes) {
    var bloquantes = [];
    for (var i = 0; i < (lignes || []).length; i++) {
      var L = lignes[i], g = (ETATS_LIGNE[L.etat] || {}).groupe || 'manquantes';
      if (g === 'a_verifier' || g === 'manquantes' || g === 'a_completer') bloquantes.push({ piece: L.piece, type: L.type, etat: L.etat, libelle: (ETATS_LIGNE[L.etat] || { l: L.etat }).l, motifs: L.motifs || null });
    }
    return { pret: !!(lignes && lignes.length) && !bloquantes.length, bloquantes: bloquantes };
  }

  /* ---------- Échéances d'un AO en étude, additifs au DCE, rubrique « à traiter », courrier au DG (DG 20/12/2026) ---------- */
  function joursAvantDepot(dateLimite, aujourdhui) {
    var d = dateISO(dateLimite), a = dateISO(aujourdhui); if (!d || !a) return null;
    return Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
  }
  /* Le courrier ne part que les jours ouvrés : un rappel qui tombe un samedi ou un dimanche part le vendredi (DG 31/12/2026, message 040).
   * Rend le nombre de jours à prendre d'avance : 2 le vendredi, 1 le samedi, 0 sinon. Le texte garde toujours le nombre de jours réel. */
  function joursAvance(aujourdhui) {
    var a = dateISO(aujourdhui); if (!a) return 0;
    var d = new Date(a + 'T00:00:00Z').getUTCDay();
    return d === 5 ? 2 : (d === 6 ? 1 : 0);
  }
  /* Seuils saisis à l'écran : tous entiers et dans les bornes, sinon refus (jamais écartés en silence). Rend les seuils triés sans doublon, ou null. */
  function seuilsSaisis(liste, min, max) {
    var out = [];
    for (var i = 0; i < (liste || []).length; i++) {
      var n = liste[i];
      if (typeof n !== 'number' || !isFinite(n) || Math.floor(n) !== n || n < min || n > max) return null;
      if (out.indexOf(n) < 0) out.push(n);
    }
    return out.sort(function (a, b) { return b - a; });
  }
  /* Seuils d'expiration d'une pièce : le premier rappel et les suivants, réunis. Suivants absents = défaut ; liste vide = le premier rappel seul. */
  function seuilsExpiration(premier, suivants) {
    return seuilsRappels([premier == null ? COFFRE_RAPPEL_JOURS : premier].concat(Array.isArray(suivants) ? suivants : COFFRE_RAPPELS_SUIVANTS));
  }
  /* Pièces de la société qui expirent : le seuil le plus proche atteint, une clé par pièce, version, date de fin et seuil → un seul courriel par seuil. */
  function rappelsExpiration(docs, aujourdhui, premier, suivants, regles) {
    var S = seuilsExpiration(premier, suivants), av = joursAvance(aujourdhui), out = [];
    for (var i = 0; i < (docs || []).length; i++) {
      var d = docs[i], v = versionCourante(d);
      if (!v || d.archive) continue;
      var val = validiteDocument(d, regles).date, j = val ? joursAvantDepot(val, aujourdhui) : null;
      if (j == null || j < 0 || j - av > S[0]) continue;
      var k = 0, s;
      for (s = 0; s < S.length; s++) if (j - av <= S[s]) k = s;
      var lib = d.libelle || libelleDe(COFFRE_TYPES, d.type);
      out.push({ cle: 'expiration:' + d.id + ':v' + v.v + ':' + val + ':' + S[k], docId: d.id, libelle: lib, validite: val, jours: j, seuil: S[k],
        texte: lib + ' expire le ' + dateFR(val) + (j === 0 ? ', aujourd\'hui' : (j === 1 ? ', demain' : ', dans ' + j + ' jours')) + ' : demander la nouvelle' });
    }
    out.sort(function (a, b) { return a.validite < b.validite ? -1 : (a.validite > b.validite ? 1 : 0); });
    return out;
  }
  function seuilsRappels(seuils) {
    var s = (seuils && seuils.length ? seuils : RAPPELS_AO_JOURS).map(Number).filter(function (n) { return isFinite(n) && n >= 0; }), out = [];
    s.sort(function (a, b) { return b - a; });
    for (var i = 0; i < s.length; i++) if (out.indexOf(s[i]) < 0) out.push(s[i]);
    return out;
  }
  var NIVEAUX_RAPPEL = { inventaire: 'inventaire des pièces', obligatoires: 'pièces obligatoires manquantes', revue_finale: 'revue finale' };
  /* etudes = [{ veilleId, ref, objet, date_limite, heure_limite, lignes }]. Un rappel par AO dont le dépôt est à J-seuil ou moins : le seuil le plus proche
   * atteint ; niveau par rang du seuil (le plus grand = inventaire, le plus petit = revue finale, entre les deux = pièces obligatoires manquantes). */
  function rappelsEcheance(etudes, aujourdhui, seuils) {
    var S = seuilsRappels(seuils), av = joursAvance(aujourdhui), out = [];
    for (var i = 0; i < (etudes || []).length; i++) {
      var et = etudes[i], j = joursAvantDepot(et.date_limite, aujourdhui);
      if (!et.lignes || j == null || j < 0 || !S.length || j - av > S[0]) continue; /* lignes = null : pré-étude sans dossier de réponse */
      var k = 0, s;
      for (s = 0; s < S.length; s++) if (j - av <= S[s]) k = s;
      var niveau = S.length === 1 ? 'revue_finale' : (k === 0 ? 'inventaire' : (k === S.length - 1 ? 'revue_finale' : 'obligatoires'));
      var lignes = et.lignes || [], P = dossierPret(lignes), c = compteursDossier(lignes), textes = [], l;
      if (niveau === 'inventaire') {
        textes.push(c.exigees + ' pièce(s) exigée(s) : ' + c.pretes + ' prête(s), ' + c.a_completer + ' à compléter, ' + c.a_verifier + ' à vérifier, ' + c.manquantes + ' manquante(s) ou expirée(s)');
        for (l = 0; l < lignes.length; l++) textes.push(lignes[l].piece + ' — ' + (ETATS_LIGNE[lignes[l].etat] || { l: lignes[l].etat }).l);
      } else {
        textes.push(P.pret ? 'Dossier prêt' + (niveau === 'revue_finale' ? ' : revue finale et dépôt' + (et.heure_limite ? ' avant ' + et.heure_limite : '') : '') : 'Dossier NON prêt : ' + P.bloquantes.length + ' pièce(s) bloquante(s)');
        for (l = 0; l < P.bloquantes.length; l++) textes.push(P.bloquantes[l].piece + ' — ' + P.bloquantes[l].libelle + (P.bloquantes[l].motifs ? ' (' + P.bloquantes[l].motifs.join(' ; ') + ')' : ''));
      }
      out.push({ cle: 'echeance:' + et.veilleId + ':' + S[k], veilleId: et.veilleId, ref: et.ref || 'AO sans référence', objet: et.objet || '', date_limite: dateISO(et.date_limite), heure_limite: et.heure_limite || null,
        jours: j, seuil: S[k], niveau: niveau, pret: P.pret, textes: textes,
        titre: (j === 0 ? 'Dépôt aujourd\'hui' : 'J-' + j) + ' — ' + NIVEAUX_RAPPEL[niveau] + ' — AO ' + (et.ref || 'sans référence') });
    }
    return out;
  }
  function nomBase(chemin) { return sansAccents(String(chemin || '').split('/').pop()); }
  /* Additif : anciens = etude.dce.fichiers [{ fichier, taille }], nouveaux = fichiers du nouveau zip. Comparaison par nom de fichier (le dossier racine peut changer). */
  function detecterAdditif(anciens, nouveaux) {
    var A = {}, N = {}, i, k, r = { nouveaux: [], modifies: [], retires: [] };
    for (i = 0; i < (anciens || []).length; i++) A[nomBase(anciens[i].fichier)] = anciens[i];
    for (i = 0; i < (nouveaux || []).length; i++) N[nomBase(nouveaux[i].fichier)] = nouveaux[i];
    for (k in N) if (N.hasOwnProperty(k)) {
      if (!A[k]) r.nouveaux.push({ fichier: N[k].fichier, taille: N[k].taille == null ? null : N[k].taille });
      else if (A[k].taille != null && N[k].taille != null && A[k].taille !== N[k].taille) r.modifies.push({ fichier: N[k].fichier, taille_avant: A[k].taille, taille_apres: N[k].taille });
    }
    for (k in A) if (A.hasOwnProperty(k) && !N[k]) r.retires.push({ fichier: A[k].fichier });
    r.change = !!(r.nouveaux.length || r.modifies.length || r.retires.length);
    return r;
  }
  /* Marque « à revoir » tout élément du résultat dont une source cite un fichier modifié ou retiré ; retire la marque sinon. */
  function marquerARevoir(resultat, additif) {
    var touches = {}, n = 0, liste = [], r = resultat || {}, k;
    ((additif && additif.modifies) || []).concat((additif && additif.retires) || []).forEach(function (f) { touches[nomBase(f.fichier)] = 1; });
    function visite(item, section, libelle) {
      if (!item) return;
      var hit = false;
      (item.sources || []).forEach(function (s) { if (s && touches[nomBase(s.fichier)]) hit = true; });
      if (hit) { item.a_revoir = true; n++; liste.push({ section: section, libelle: libelle }); } else if (item.a_revoir) delete item.a_revoir;
    }
    for (k in (r.faits || {})) if (r.faits.hasOwnProperty(k)) visite(r.faits[k], 'faits', libelleDe(FAITS, k));
    (r.clauses || []).forEach(function (c) { visite(c, 'clauses', libelleDe(CLAUSES, c.cle)); });
    (r.pieces || []).forEach(function (p) { visite(p, 'pieces', p.piece); });
    [['jalons', 'libelle'], ['notation', 'critere'], ['eviction', 'critere'], ['marques', 'equipement'], ['exigences', 'document'], ['assomptions', 'hypothese'], ['risques', 'risque'], ['questions', 'question']]
      .forEach(function (x) { (r[x[0]] || []).forEach(function (it) { visite(it, x[0], it[x[1]]); }); });
    return { nombre: n, elements: liste };
  }
  function texteAdditif(ad) {
    var p = [];
    if (ad.nouveaux && ad.nouveaux.length) p.push(ad.nouveaux.length + ' nouveau(x) fichier(s) : ' + ad.nouveaux.map(function (f) { return f.fichier; }).join(', '));
    if (ad.modifies && ad.modifies.length) p.push(ad.modifies.length + ' fichier(s) modifié(s) : ' + ad.modifies.map(function (f) { return f.fichier; }).join(', '));
    if (ad.retires && ad.retires.length) p.push(ad.retires.length + ' fichier(s) retiré(s) : ' + ad.retires.map(function (f) { return f.fichier; }).join(', '));
    p.push((ad.a_revoir || 0) + ' élément(s) de l\'étude marqué(s) « à revoir »' + (ad.a_revoir ? ' ; relancer l\'étude sur le nouveau DCE' : ''));
    return p.join(' ; ');
  }
  /* Rubrique « à traiter » : ctx = { coffre, etudes: [{ veilleId, ref, objet, date_limite, heure_limite, lignes, additif }], aujourdhui, regles, rappel_jours, rappels, rappels_expiration }.
   * « expirations » = rappels par seuil des pièces déjà listées dans « coffre » (ou qui y entrent ce week-end) : hors du total, pour ne pas compter deux fois. */
  function aTraiter(ctx) {
    ctx = ctx || {};
    var auj = dateISO(ctx.aujourdhui) || new Date().toISOString().slice(0, 10);
    var coffre = (ctx.coffre || []).filter(function (d) { return d && !d.archive; });
    var out = { aujourdhui: auj, coffre: alertesCoffre(coffre, auj, ctx.rappel_jours, ctx.regles), echeances: rappelsEcheance(ctx.etudes, auj, ctx.rappels), avant_depot: [], additifs: [],
      expirations: rappelsExpiration(coffre, auj, ctx.rappel_jours, ctx.rappels_expiration, ctx.regles) };
    (ctx.etudes || []).forEach(function (et) {
      var dep = dateISO(et.date_limite), ref = et.ref || 'AO sans référence';
      if (dep && dep >= auj) {
        (et.lignes || []).forEach(function (L) {
          if (L.origine !== 'coffre' || !L.coffreId) return;
          var d = null; for (var i = 0; i < coffre.length; i++) if (coffre[i].id === L.coffreId) d = coffre[i];
          var e = etatPieceCoffre(d, dep, auj, ctx.regles);
          if (e.etat !== 'expire_avant_depot') return;
          var lib = d.libelle || libelleDe(COFFRE_TYPES, d.type);
          out.avant_depot.push({ cle: 'avant_depot:' + d.id + ':v' + versionCourante(d).v + ':' + et.veilleId, docId: d.id, libelle: lib, validite: e.validite.date, veilleId: et.veilleId, ref: ref, date_limite: dep, piece: L.piece,
            texte: lib + ' expire le ' + dateFR(e.validite.date) + ', avant le dépôt de l\'AO ' + ref + ' le ' + dateFR(dep) + ' : demander la nouvelle maintenant' });
        });
      }
      if (et.additif && et.additif.change) out.additifs.push({ cle: 'additif:' + et.veilleId + ':' + (et.additif.blob || ''), veilleId: et.veilleId, ref: ref, detecte_le: et.additif.detecte_le || null,
        nouveaux: (et.additif.nouveaux || []).length, modifies: (et.additif.modifies || []).length, retires: (et.additif.retires || []).length, a_revoir: et.additif.a_revoir || 0, texte: 'AO ' + ref + ' : DCE modifié (additif) — ' + texteAdditif(et.additif) });
    });
    out.total = out.coffre.length + out.echeances.length + out.avant_depot.length + out.additifs.length;
    return out;
  }
  function empreinte(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function semaineISO(auj) {
    var d = new Date(auj + 'T00:00:00Z'), j = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - j + 3);
    var y = d.getUTCFullYear(), d1 = new Date(Date.UTC(y, 0, 4)), w = 1 + Math.round(((d - d1) / 86400000 - 3 + ((d1.getUTCDay() + 6) % 7)) / 7);
    return y + '-S' + (w < 10 ? '0' + w : w);
  }
  function htmlEsc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  /* Courrier au DG : dès qu'un élément NOUVEAU existe (clé absente de journal.envoyes). Alertes « expire avant le dépôt », rappels J-x et additifs : une fois par clé ;
   * pièce qui expire : une fois par pièce et par seuil (message 040), donc hors du récapitulatif ;
   * récapitulatif du coffre (pièces expirées ou validité à renseigner) : clé = semaine + contenu (au plus une fois par semaine à contenu égal). Le courrier reprend TOUT l'état courant, les nouveautés marquées. */
  function courrierDG(at, journal) {
    var deja = (journal && journal.envoyes) || {}, nouvelles = [], sections = [];
    var bientot = at.expirations || [], recap = at.coffre.filter(function (a) { return a.genre !== 'expire_bientot'; });
    function section(titre, items) { if (items.length) sections.push({ titre: titre, items: items }); }
    function item(cle, texte) { var n = !deja[cle]; if (n) nouvelles.push(cle); return { cle: cle, texte: texte, nouveau: n }; }
    section('Pièces du coffre qui expirent avant un dépôt', at.avant_depot.map(function (x) { return item(x.cle, x.texte); }));
    section('Échéances des AO en étude', at.echeances.map(function (x) { return item(x.cle, x.titre + ' — dépôt le ' + dateFR(x.date_limite) + (x.heure_limite ? ' à ' + x.heure_limite : '') + '\n    ' + x.textes.join('\n    ')); }));
    section('Additifs au DCE', at.additifs.map(function (x) { return item(x.cle, x.texte); }));
    section('Documents de la société qui expirent bientôt', bientot.map(function (x) { return item(x.cle, x.texte); }));
    if (recap.length) {
      var sig = recap.map(function (a) { return a.id + ':' + (a.validite || a.genre); }).sort().join('|');
      var rec = item('recap:' + semaineISO(at.aujourdhui) + ':' + empreinte(sig), recap.map(function (a) { return a.libelle + ' — ' + a.texte; }).join('\n'));
      section('Documents de la société expirés ou à renseigner', [rec]);
    }
    if (!nouvelles.length) return null;
    var nb = at.avant_depot.length + at.echeances.length + at.additifs.length + bientot.length + recap.length;
    var sujet = 'MP — ' + nb + ' élément(s) à traiter' + (at.avant_depot.length ? ' — pièce expirant avant un dépôt' : (at.echeances.length ? ' — échéance d\'AO' : (at.additifs.length ? ' — additif au DCE' : (bientot.length ? ' — document de la société qui expire' : ' — documents de la société'))));
    var texte = 'À traiter dans MP au ' + dateFR(at.aujourdhui) + ' (' + nouvelles.length + ' nouveauté(s), marquées *) :\n\n';
    var html = '<div style="font-family:Arial,Helvetica,sans-serif;max-width:720px"><h2>À traiter dans MP au ' + htmlEsc(dateFR(at.aujourdhui)) + '</h2><p>' + nouvelles.length + ' nouveauté(s), marquée(s) « nouveau ». Tout se traite dans MP Manager : Documents de la société, Études d\'AO.</p>';
    for (var s = 0; s < sections.length; s++) {
      texte += sections[s].titre.toUpperCase() + '\n';
      html += '<h3 style="margin:14px 0 6px">' + htmlEsc(sections[s].titre) + '</h3><ul style="margin:0;padding-left:18px;font-size:14px">';
      for (var i = 0; i < sections[s].items.length; i++) {
        var it = sections[s].items[i];
        texte += (it.nouveau ? '* ' : '  ') + it.texte.split('\n').join('\n  ') + '\n';
        html += '<li style="margin:4px 0">' + (it.nouveau ? '<b>nouveau</b> — ' : '') + htmlEsc(it.texte).split('\n').join('<br>') + '</li>';
      }
      texte += '\n'; html += '</ul>';
    }
    html += '<p style="font-size:12px"><i>Courrier automatique de MP au DG seul : décidé par MP, envoyé par le passage de la veille (une fois par élément).</i></p></div>';
    return { cles: nouvelles, sujet: sujet, texte: texte, html: html, nb_nouveaux: nouvelles.length, nb_total: nb };
  }

  /* ---------- Bordereau ---------- */
  /* Lit les feuilles d'un tableur (lignes = tableaux de cellules) → articles sourcés, feuilles exclues avec motif. */
  function lireBordereauFeuilles(fichier, feuilles) {
    var res = { articles: [], feuilles: [], exclues: [] };
    for (var f = 0; f < (feuilles || []).length; f++) {
      var F = feuilles[f], nom = String(F.nom || ''), n = sansAccents(nom);
      if (/metre|quantitatif/.test(n)) { res.exclues.push({ feuille: nom, motif: 'feuille de métré (quantités de détail)' }); continue; }
      var rows = F.lignes || [], ent = -1, col = null;
      for (var r = 0; r < Math.min(rows.length, 40) && ent < 0; r++) {
        var c = { num: -1, des: -1, u: -1, q: -1 };
        for (var k = 0; k < (rows[r] || []).length; k++) {
          var t = sansAccents(rows[r][k]).replace(/^\s+/, '');
          if (c.num < 0 && /^(n\s*[°o]|n\.|numero|art|prix n)/.test(t)) c.num = k;
          else if (c.des < 0 && /designation|libelle|nature des/.test(t)) c.des = k;
          else if (c.u < 0 && /^unit/.test(t)) c.u = k;
          else if (c.q < 0 && /quantit|^qte/.test(t)) c.q = k;
        }
        if (c.des >= 0 && c.q >= 0) { ent = r; col = c; }
      }
      if (ent < 0) { res.exclues.push({ feuille: nom, motif: 'aucun en-tête Désignation / Quantité reconnu' }); continue; }
      var arts = [], section = null;
      for (var r2 = ent + 1; r2 < rows.length; r2++) {
        var row = rows[r2] || [];
        var des = String(row[col.des] == null ? '' : row[col.des]).replace(/^\s+|\s+$/g, '');
        var q = nombre(row[col.q]);
        var num = col.num >= 0 ? String(row[col.num] == null ? '' : row[col.num]).replace(/^\s+|\s+$/g, '') : '';
        var nd = sansAccents(des);
        if (/^(total|t\.?v\.?a|montant|arrete|sous.?total)/.test(nd)) continue;
        if (des && q == null) { section = des; continue; }
        if (!des || q == null) continue;
        arts.push({ num: num || String(arts.length + 1), designation: des, unite: col.u >= 0 ? String(row[col.u] == null ? '' : row[col.u]).replace(/^\s+|\s+$/g, '') : '',
          quantite: q, section: section, feuille: nom, sources: [{ fichier: fichier, classe: 'bordereau', feuille: nom, ligne: r2 + 1, page: null,
            extrait: [num, des, col.u >= 0 ? row[col.u] : '', row[col.q]].join(' | ') }] });
      }
      if (!arts.length) { res.exclues.push({ feuille: nom, motif: 'en-tête trouvé mais aucun article avec quantité' }); continue; }
      res.feuilles.push({ feuille: nom, articles: arts.length });
      for (var a = 0; a < arts.length; a++) res.articles.push(arts[a]);
    }
    return res;
  }
  /* Choix des feuilles quand un tableur en porte plusieurs : une feuille nommée BPDE/détail estimatif
     écarte une feuille « BP » d'un autre projet. Les écartées portent leur motif. */
  function choisirFeuilles(lecture) {
    var fs = lecture.feuilles, nommees = [];
    for (var i = 0; i < fs.length; i++) if (/bpde|detail|dqe|estimatif/.test(sansAccents(fs[i].feuille))) nommees.push(fs[i].feuille);
    if (!nommees.length) return lecture;
    var garde = {}, out = { articles: [], feuilles: [], exclues: lecture.exclues.slice() };
    for (var j = 0; j < nommees.length; j++) garde[nommees[j]] = 1;
    for (var k = 0; k < fs.length; k++) {
      if (garde[fs[k].feuille]) out.feuilles.push(fs[k]);
      else out.exclues.push({ feuille: fs[k].feuille, motif: 'feuille non nommée « BPDE / détail estimatif » alors qu\'une autre l\'est' });
    }
    for (var a = 0; a < lecture.articles.length; a++) if (garde[lecture.articles[a].feuille]) out.articles.push(lecture.articles[a]);
    return out;
  }
  /* Bordereau tableur du DCE (DG 05/12/2026, étude Kénitra : « BR de PR.xlsx » classé « autres » par son nom, l'étude était partie
     sans marques ni PA) : d'abord un fichier classé « bordereau » par son nom ; sinon TOUT tableur dont une feuille porte un en-tête
     Désignation / Quantité et au moins trois articles est reconnu par son contenu. Le choix porte son motif ; rien n'est deviné. */
  function tableurBordereau(textes) {
    var best = null;
    for (var i = 0; i < (textes || []).length; i++) {
      var t = textes[i]; if (!t || !t.feuilles || !t.feuilles.length) continue;
      var l = choisirFeuilles(lireBordereauFeuilles(t.fichier, t.feuilles)), parNom = t.classe === 'bordereau';
      if (!l.articles.length || (!parNom && l.articles.length < 3)) continue;
      var cand = { fichier: t.fichier, articles: l.articles, feuilles: l.feuilles, exclues: l.exclues, par_nom: parNom,
        motif: parNom ? 'fichier classé bordereau par son nom' : 'reconnu par son contenu : ' + l.articles.length + ' articles avec désignation et quantité (nom du fichier non reconnu)' };
      if (!best || (cand.par_nom && !best.par_nom) || (cand.par_nom === best.par_nom && cand.articles.length > best.articles.length)) best = cand;
    }
    return best;
  }
  /* ---------- Dialogue avec l'IA sur une étude prête (DG 05/12/2026) ---------- */
  /* Contexte envoyé au modèle : bâti en code, jamais le DCE entier. Articles en lignes compactes ; détail complet (exigence, justification,
     base du PA) pour les articles dont le numéro figure dans le message. Tout est borné et le compte des articles est annoncé. */
  function coupe(s, n) { s = String(s == null ? '' : s).replace(/\s+/g, ' ').replace(/^\s|\s$/g, ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function numerosCites(message) {
    var out = {}, m = String(message || '').match(/\b\d+(?:\.\d+)+\b|\b[A-Z]?\d{1,4}\b/g) || [];
    for (var i = 0; i < m.length; i++) out[m[i]] = 1;
    return out;
  }
  /* Guide de l'application pour l'IA du dialogue (DG 06/12/2026 : « que l'IA puisse répondre à tout… me dire où se trouvent les fichiers,
     afficher l'avis d'appel d'offres ») : où sont les choses dans MP, comment les ouvrir. Stable, donc en cache avec le reste du contexte. */
  var GUIDE_MP = [
    'OÙ SE TROUVENT LES CHOSES DANS MP (application MP Manager de Neurones) :',
    '- Écran Étude d\'un AO, onglets : « Étude » (fiche, faits, clauses, points à vérifier ; chaque donnée cliquable montre l\'extrait exact du dossier avec un bouton « Ouvrir à la page N ») ; « Bordereau » (articles, marques, références, PA, marges ; « Ouvrir dans Excel ») ; « Dossier de réponse » (toutes les pièces exigées par le RC : rédigées par MP → « Ouvrir » affiche l\'aperçu et « Télécharger le Word » ; jointes depuis le coffre → « Voir » ; à obtenir → signalées) ; « Fichiers du DCE » (chaque fichier du dossier de consultation : « Ouvrir » pour un PDF, « Télécharger » pour un tableur ou un plan) ; « Dialogue avec l\'IA » (ici).',
    '- Les fichiers du DCE listés ci-dessous sont la copie privée faite au lancement de l\'étude ; le zip d\'origine vient de la Veille AO (bouton ⬇ sur l\'AO) et s\'efface au bout de 30 jours.',
    '- Boutons en tête de l\'étude : « Ouvrir l\'étude » (aperçu), « Exporter en Word », « Ouvrir le bordereau dans Excel », « Compléter par l\'IA » (articles sans marque ni référence).',
    '- Menus de MP : Veille AO (appels d\'offres relevés sur les portails, téléchargement du DCE, lancement d\'une étude), Études d\'AO (toutes les études), Documents de la société (coffre : attestations fiscale et CNSS, registre de commerce, qualifications, pouvoirs…), Références clients, Certifications des salariés, Paramètres (plafonds en USD, marges par catégorie, coefficient PA, modèles).',
    '- Pour montrer un fichier du DCE ou une pièce produite par MP à l\'utilisateur : appeler l\'outil afficher_documents (chemin exact ou type exact des listes ci-dessous) ; des boutons d\'ouverture apparaissent sous la réponse.'
  ].join('\n');
  /* Contexte large (DG 06/12/2026 : « il faut donner à l'IA un contexte plus large ») : le TEXTE des documents du DCE, par ordre d'utilité
     (avis, RC, CPS, bordereau, modèles, autres ; les petits d'abord dans une classe), jusqu'au budget de caractères. Un document qui dépasse est
     coupé à une frontière de page et la coupure est NOMMÉE ; un document hors budget est nommé avec le moyen de le lire (lire_document). */
  var ORDRE_CLASSES = ['avis', 'rc', 'cps', 'bordereau', 'modele', 'autres', 'plans', 'archive', 'ignore'];
  var PARTIEL_MIN = 20000;
  function pagesDe(texte) {
    var out = [], re = /^=== Page (\d+) ===$/gm, m, prec = null;
    while ((m = re.exec(texte))) { if (prec) prec.fin = m.index; prec = { num: +m[1], debut: m.index, fin: texte.length }; out.push(prec); }
    if (!out.length) out.push({ num: 1, debut: 0, fin: texte.length });
    return out;
  }
  function documentsDialogue(textes, budget) {
    budget = budget == null ? 300000 : +budget;
    var docs = (textes || []).filter(function (t) { return t && t.texte && t.texte.replace(/=== Page \d+ ===|\s/g, '').length > 0; });
    docs.sort(function (a, b) { var ca = ORDRE_CLASSES.indexOf(a.classe), cb = ORDRE_CLASSES.indexOf(b.classe); if (ca < 0) ca = 99; if (cb < 0) cb = 99; return ca !== cb ? ca - cb : a.texte.length - b.texte.length; });
    var reste = budget, L = [], inclus = [], exclus = [];
    for (var i = 0; i < docs.length; i++) {
      var d = docs[i], pages = pagesDe(d.texte), total = pages[pages.length - 1].num;
      if (d.texte.length <= reste) {
        L.push('<document fichier="' + d.fichier + '" classe="' + (LIBELLES_CLASSES[d.classe] || d.classe) + '" pages="' + total + '" complet="oui">\n' + d.texte + '\n</document>');
        inclus.push({ fichier: d.fichier, classe: d.classe, caracteres: d.texte.length, complet: true, pages: '1–' + total }); reste -= d.texte.length; continue;
      }
      if (reste >= PARTIEL_MIN) {
        var coupe = 0, derniere = 0;
        for (var p = 0; p < pages.length; p++) { if (pages[p].fin <= reste) { coupe = pages[p].fin; derniere = pages[p].num; } else break; }
        if (!coupe) { coupe = reste; derniere = pages[0].num; }
        var suite = derniere < total ? (derniere + 1) + ' à ' + total : 'fin du texte';
        L.push('<document fichier="' + d.fichier + '" classe="' + (LIBELLES_CLASSES[d.classe] || d.classe) + '" pages="' + total + '" complet="non" pages_incluses="1–' + derniere + '">\n' + d.texte.slice(0, coupe) + '\n[COUPÉ : pages ' + suite + ' non incluses — lire_document("' + d.fichier + '", page_debut, page_fin) pour les lire]\n</document>');
        inclus.push({ fichier: d.fichier, classe: d.classe, caracteres: coupe, complet: false, pages: '1–' + derniere + ' sur ' + total }); reste = 0;
      } else exclus.push({ fichier: d.fichier, classe: d.classe, caracteres: d.texte.length, motif: 'hors budget du contexte (' + d.texte.length + ' caractères) — lisible avec lire_document' });
    }
    var tete = 'DOCUMENTS DU DCE (texte extrait, ' + inclus.length + ' document(s) sur ' + docs.length + ', budget ' + budget + ' caractères) :';
    if (exclus.length) tete += '\nNon inclus ici (à lire avec lire_document) : ' + exclus.map(function (x) { return x.fichier + ' (' + x.caracteres + ' car.)'; }).join(' ; ');
    if (!docs.length) tete += '\n- aucun texte disponible';
    return { texte: tete + (L.length ? '\n\n' + L.join('\n\n') : ''), inclus: inclus, exclus: exclus, caracteres: tete.length + L.join('').length };
  }
  /* Extrait d'un document pour l'outil lire_document : plage de pages, ou fenêtres autour d'un mot-clé ; plafond de caractères, coupure nommée. */
  function extraitDocument(doc, o) {
    o = o || {}; var max = o.max || 60000, texte = (doc && doc.texte) || '', pages = pagesDe(texte), total = pages[pages.length - 1].num;
    if (!texte) return { pages: null, texte: 'Aucun texte extrait pour ce fichier (' + ((doc && doc.motif_lecture) || 'non lu') + ').', coupe: false, motif: 'sans texte' };
    if (o.recherche) {
      var cle = sansAccents(String(o.recherche)).toLowerCase(), bas = sansAccents(texte).toLowerCase(), occ = [], pos = 0, idx;
      while ((idx = bas.indexOf(cle, pos)) >= 0 && occ.length < 12) { occ.push(idx); pos = idx + cle.length + 600; }
      if (!occ.length) return { pages: null, texte: 'Aucune occurrence de « ' + o.recherche + ' » dans ' + doc.fichier + ' (' + total + ' pages).', coupe: false, motif: 'aucune occurrence' };
      var morceaux = occ.map(function (k) { var pg = 1; for (var q = 0; q < pages.length; q++) if (pages[q].debut <= k) pg = pages[q].num; return '[page ' + pg + '] …' + texte.slice(Math.max(0, k - 700), k + 700).replace(/\s+/g, ' ') + '…'; });
      var corps = morceaux.join('\n\n'), coupeR = corps.length > max;
      return { pages: 'occurrences', texte: occ.length + ' occurrence(s) de « ' + o.recherche + ' » dans ' + doc.fichier + (occ.length >= 12 ? ' (12 premières)' : '') + ' :\n' + (coupeR ? corps.slice(0, max) + '\n[COUPÉ à ' + max + ' caractères]' : corps), coupe: coupeR, motif: coupeR ? 'coupé à ' + max : null };
    }
    var de = Math.max(1, Math.floor(+o.page_debut || 1)), a = Math.min(total, Math.floor(+o.page_fin || total)); if (a < de) a = de;
    var sel = pages.filter(function (p) { return p.num >= de && p.num <= a; }), out = '', fin = de - 1, coupe = false;
    for (var s = 0; s < sel.length; s++) { var morceau = texte.slice(sel[s].debut, sel[s].fin); if (out.length + morceau.length > max) { if (!out) { out = morceau.slice(0, max); fin = sel[s].num; } coupe = true; break; } out += morceau; fin = sel[s].num; }
    if (coupe) out += '\n[COUPÉ : lecture arrêtée à la page ' + fin + ' (' + max + ' caractères au plus par lecture) — relire à partir de la page ' + (fin + 1) + ']';
    return { pages: de + '–' + fin + (total > 1 ? ' sur ' + total : ''), texte: out, coupe: coupe, motif: coupe ? 'coupé à la page ' + fin : null };
  }
  function contexteDialogue(etude, extras, message) {
    var r = (etude && etude.resultat) || {}, b = r.bordereau || {}, arts = b.articles || [], L = [], cites = numerosCites(message), detail = 0;
    L.push('AO n° ' + (etude.ref || 'non renseigné') + ' — ' + coupe(etude.objet, 200) + ' — maître d\'ouvrage : ' + coupe(etude.moa, 120) + ' — type : ' + (etude.type_ao || 'non renseigné'));
    var t = extras && extras.totaux;
    if (t) L.push('Totaux du bordereau : HT ' + montantFR(t.ht) + ' DH, TTC ' + montantFR(t.ttc) + ' DH ; estimation du maître d\'ouvrage TTC ' + (t.estimation != null ? montantFR(t.estimation) + ' DH' : 'non renseignée') + ' ; écart ' + (t.ecart == null ? 'non calculable' : t.ecart + ' %') + ' ; ' + (t.sans_pa || 0) + ' article(s) sans PA.');
    var faits = r.faits || {}, kf = Object.keys(faits);
    if (kf.length) { L.push('\nFAITS (clé : valeur [article]) :'); for (var i = 0; i < kf.length; i++) { var f = faits[kf[i]] || {}; L.push('- ' + kf[i] + ' : ' + coupe(f.valeur, 160) + (f.article ? ' [' + coupe(f.article, 40) + ']' : '')); } }
    var cl = r.clauses || []; if (cl.length) { L.push('\nCLAUSES :'); for (var j = 0; j < cl.length; j++) L.push('- ' + cl[j].cle + ' : ' + (cl[j].absent ? 'absente' : coupe(cl[j].resume || cl[j].valeur || '', 200)) + (cl[j].article ? ' [' + coupe(cl[j].article, 40) + ']' : '')); }
    var kit = [['jalons', 'JALONS', function (x) { return x.libelle + ' : ' + x.echeance; }], ['notation', 'NOTATION', function (x) { return x.critere + ' : ' + x.points + ' pt'; }], ['eviction', 'ÉVICTION', function (x) { return x.critere + ' : ' + x.exigence; }],
      ['marques', 'MARQUES IMPOSÉES', function (x) { return x.equipement + ' : ' + x.imposee + ' (' + libelleEquivalent(x) + ')'; }], ['exigences', 'EXIGENCES DU PLI', function (x) { return x.document + (x.detail ? ' — ' + x.detail : ''); }],
      ['assomptions', 'HYPOTHÈSES', function (x) { return x.texte || x.libelle || ''; }], ['risques', 'RISQUES', function (x) { return (x.risque || x.libelle || '') + (x.parade ? ' → ' + x.parade : ''); }]];
    for (var k = 0; k < kit.length; k++) { var liste = r[kit[k][0]] || []; if (liste.length) { L.push('\n' + kit[k][1] + ' :'); for (var q = 0; q < liste.length; q++) L.push('- ' + coupe(kit[k][2](liste[q]), 220)); } }
    if (r.seuil) L.push('SEUIL : ' + coupe(r.seuil.valeur, 100));
    L.push('\nBORDEREAU (' + arts.length + ' articles, origine ' + (b.origine || 'inconnue') + ') — une ligne par article : n° | désignation | unité | quantité | marque | référence | PA HT (source) | catégorie | section');
    /* Le contexte est STABLE d'un tour à l'autre (mis en cache côté API) ; le détail des articles cités part à part, avec le message. */
    var conf = {}; (r.conformite || []).forEach(function (c) { conf[String(c.num)] = c; });
    var D = [];
    for (var a = 0; a < arts.length; a++) {
      var x = arts[a], c = conf[String(x.num)], cite = !!cites[String(x.num)];
      L.push(x.num + ' | ' + coupe(x.designation, 90) + ' | ' + (x.unite || '') + ' | ' + (x.quantite == null ? '' : x.quantite) + ' | ' + coupe(x.marque || 'à compléter', 60) + ' | ' + coupe(x.reference || 'à compléter', 100) + ' | ' + (x.pa != null ? x.pa + ' (' + (x.pa_source || 'inconnue') + ')' : 'à consulter') + ' | ' + (x.categorie || '') + ' | ' + coupe(x.section || '', 60));
      if (cite) { detail++; D.push('Article ' + x.num + ' — ' + coupe(x.designation, 400)); D.push('   référence : ' + coupe(x.reference || 'à compléter', 400)); D.push('   exigence du CPS : ' + coupe(c && c.exigence, 600) + (c && c.article ? ' [' + coupe(c.article, 40) + ']' : '')); D.push('   justification : ' + coupe(x.justification || (c && c.justification), 800)); D.push('   base du PA : ' + coupe(x.pa_origine || (c && c.base_pa), 300)); }
    }
    var mem = r.memoire || []; if (mem.length) { L.push('\nMÉMOIRE TECHNIQUE (chapitres rédigés par l\'analyse) :'); for (var m = 0; m < mem.length; m++) { var ch = mem[m]; L.push('- chapitre ' + ch.num + ' « ' + coupe(ch.titre, 80) + ' » : ' + (ch.paragraphes || []).map(function (p) { return coupe(p.texte, 300); }).join(' / ')); } }
    if ((etude.coupures || []).length) L.push('\nRéponses de l\'analyse coupées (contenu incomplet) : ' + etude.coupures.join(', '));
    /* Fichiers du DCE et pièces produites (DG 06/12/2026) : l'IA sait ce qui existe, où c'est, et peut le faire ouvrir ; elle ne lit pas leur contenu ici. */
    var fs = (etude.dce && etude.dce.fichiers) || [], ex = (etude.dce && etude.dce.ecartes) || [];
    L.push('\nFICHIERS DU DCE (' + fs.length + ' lus' + (ex.length ? ', ' + ex.length + ' écartés' : '') + ') — classe | chemin exact (à reprendre tel quel dans afficher_documents) | lecture | pages | caractères de texte extraits :');
    for (var fi = 0; fi < fs.length; fi++) L.push('- ' + (LIBELLES_CLASSES[fs[fi].classe] || fs[fi].classe) + ' | ' + fs[fi].fichier + ' | ' + (fs[fi].lecture || 'non lu') + ' | ' + (fs[fi].pages_total || '-') + ' | ' + (fs[fi].caracteres != null ? (fs[fi].caracteres < 50 ? fs[fi].caracteres + ' (image ou page vide : texte non lisible)' : fs[fi].caracteres) : 'inconnu'));
    if (!fs.length) L.push('- aucun fichier déplié (le DCE n\'a pas été lu par cette étude)');
    var docsD = extras && extras.documents;
    if (docsD) L.push('Texte inclus plus bas (section DOCUMENTS DU DCE) : ' + (docsD.inclus.length ? docsD.inclus.map(function (x) { return x.fichier.split('/').pop() + ' (' + (x.complet ? 'intégral' : 'pages ' + x.pages) + ')'; }).join(' ; ') : 'aucun') + '. Les autres fichiers se lisent avec lire_document (pages ou mot-clé).');
    var pieces = (extras && extras.pieces) || [];
    if (pieces.length) { L.push('\nPIÈCES PRODUITES PAR MP (dossier de réponse) — type exact (pour afficher_documents) | fichier | dossier :'); for (var pi = 0; pi < pieces.length; pi++) L.push('- ' + pieces[pi].type + ' | ' + pieces[pi].nom + ' | ' + (pieces[pi].dossier || 'hors dossier')); }
    L.push('\n' + GUIDE_MP);
    if (docsD && docsD.texte) L.push('\n' + docsD.texte);
    var texte = L.join('\n'), details = D.length ? 'DÉTAIL DES ARTICLES CITÉS :\n' + D.join('\n') : '';
    return { texte: texte, details: details, caracteres: texte.length + details.length, articles: arts.length, detailles: detail };
  }
  /* Applique les modifications COCHÉES par l'utilisateur. Chaque modification appliquée s'inscrit dans resultat.modifications (par, le,
     motif) ; chaque écartée porte son motif. Un PA saisi ici prime sur l'estimation IA (source « dg »). Rien n'est effacé sans trace. */
  var TYPES_MODIF = { article: 1, nouvel_article: 1, supprimer_article: 1, memoire: 1, fait: 1 };
  function appliquerModifications(resultat, modifs, par, le) {
    var r = resultat || {}, b = r.bordereau = r.bordereau || { articles: [] }, arts = b.articles = b.articles || [], out = { appliquees: [], ecartees: [] };
    r.conformite = r.conformite || []; r.memoire = r.memoire || []; r.faits = r.faits || {}; r.modifications = r.modifications || [];
    var parNum = {}; for (var i = 0; i < arts.length; i++) parNum[String(arts[i].num)] = arts[i];
    var confNum = {}; for (var c = 0; c < r.conformite.length; c++) confNum[String(r.conformite[c].num)] = r.conformite[c];
    function journal(m, detail) { var j = { le: le, par: par, type: m.type, num: m.num || null, cle: m.cle || null, champs: m.champs || {}, motif: m.motif || '', detail: detail || null, origine: 'dialogue' }; r.modifications.push(j); out.appliquees.push(j); }
    function ecarte(m, motif) { out.ecartees.push({ modification: m, motif: motif }); }
    function texte(v) { return v == null ? null : String(v).replace(/^\s+|\s+$/g, ''); }
    for (var k = 0; k < (modifs || []).length; k++) {
      var m = modifs[k] || {}, ch = m.champs || {};
      if (!TYPES_MODIF[m.type]) { ecarte(m, 'type inconnu : ' + m.type); continue; }
      if (m.type === 'article') {
        var a = parNum[String(m.num)]; if (!a) { ecarte(m, 'article ' + m.num + ' inconnu du bordereau'); continue; }
        var change = [], co = confNum[String(m.num)];
        if (texte(ch.marque)) { a.marque = texte(ch.marque); if (co) co.marque = a.marque; change.push('marque'); }
        if (texte(ch.reference)) { a.reference = texte(ch.reference); if (co) co.reference = a.reference; change.push('référence'); }
        if (texte(ch.justification)) { a.justification = texte(ch.justification); if (co) co.justification = a.justification; change.push('justification'); }
        if (texte(ch.designation)) { a.designation = texte(ch.designation); if (co) co.designation = a.designation; change.push('désignation'); }
        if (texte(ch.unite)) { a.unite = texte(ch.unite); change.push('unité'); }
        if (ch.quantite != null && nombre(ch.quantite) != null) { a.quantite = nombre(ch.quantite); change.push('quantité'); }
        if (ch.pa != null) { var pa = nombre(ch.pa); if (pa == null || pa < 0) { ecarte(m, 'PA « ' + ch.pa + ' » n\'est pas un nombre'); continue; } a.pa = pa; a.pa_source = 'dg'; a.pa_origine = 'saisi dans le dialogue par ' + par + ' le ' + dateFR(String(le).slice(0, 10)) + (m.motif ? ' — ' + m.motif : ''); if (co) { co.pa_estime = pa; co.base_pa = a.pa_origine; } change.push('PA'); }
        if (!change.length) { ecarte(m, 'aucun champ modifiable renseigné'); continue; }
        journal(m, change.join(', '));
      } else if (m.type === 'nouvel_article') {
        if (!texte(ch.designation)) { ecarte(m, 'désignation manquante'); continue; }
        var num = texte(m.num || ch.num); if (!num || parNum[num]) { var n = 1; while (parNum['D' + n]) n++; num = 'D' + n; }
        var cat = categorieArticle(ch.designation), ref0 = arts[0] || {};
        var neuf = { num: num, designation: texte(ch.designation), unite: texte(ch.unite) || '', quantite: nombre(ch.quantite) == null ? 1 : nombre(ch.quantite), section: texte(ch.section) || null, sources: [],
          marque: texte(ch.marque) || null, reference: texte(ch.reference) || null, justification: texte(ch.justification) || null, categorie: cat, marge: ref0.marge != null ? ref0.marge : MARGES_DEFAUT[cat], coef_pa: ref0.coef_pa != null ? ref0.coef_pa : COEF_PA_DEFAUT,
          ajoute: { par: par, le: le, motif: m.motif || '' } };
        if (ch.pa != null && nombre(ch.pa) != null) { neuf.pa = nombre(ch.pa); neuf.pa_source = 'dg'; neuf.pa_origine = 'saisi dans le dialogue par ' + par + ' le ' + dateFR(String(le).slice(0, 10)) + (m.motif ? ' — ' + m.motif : ''); } else { neuf.pa = null; neuf.pa_origine = null; }
        arts.push(neuf); parNum[num] = neuf;
        journal(Object.assign({}, m, { num: num }), 'ajouté');
      } else if (m.type === 'supprimer_article') {
        var s = parNum[String(m.num)]; if (!s) { ecarte(m, 'article ' + m.num + ' inconnu du bordereau'); continue; }
        if (!texte(m.motif)) { ecarte(m, 'suppression sans motif'); continue; }
        arts.splice(arts.indexOf(s), 1); delete parNum[String(m.num)];
        r.articles_supprimes = (r.articles_supprimes || []).concat([Object.assign({}, s, { supprime: { par: par, le: le, motif: m.motif } })]);
        journal(m, 'retiré du bordereau (conservé dans articles_supprimes)');
      } else if (m.type === 'memoire') {
        if (!texte(ch.texte)) { ecarte(m, 'texte du chapitre manquant'); continue; }
        var chap = null; for (var x = 0; x < r.memoire.length; x++) if (String(r.memoire[x].num) === String(m.num)) chap = r.memoire[x];
        if (!chap) { if (!texte(ch.titre)) { ecarte(m, 'chapitre ' + m.num + ' inconnu et sans titre : rien à créer'); continue; } chap = { num: texte(m.num) || String(r.memoire.length + 1), titre: texte(ch.titre), paragraphes: [] }; r.memoire.push(chap); }
        else if (texte(ch.titre)) chap.titre = texte(ch.titre);
        var para = { texte: texte(ch.texte), sources: [], saisi: { par: par, le: le } };
        if (ch.mode === 'remplacer') chap.paragraphes = [para]; else (chap.paragraphes = chap.paragraphes || []).push(para);
        journal(m, (ch.mode === 'remplacer' ? 'chapitre remplacé' : 'paragraphe ajouté') + ' (' + chap.titre + ')');
      } else if (m.type === 'fait') {
        if (!texte(m.cle) || !texte(ch.valeur)) { ecarte(m, 'clé ou valeur du fait manquante'); continue; }
        var anc = r.faits[m.cle];
        r.faits[m.cle] = { valeur: texte(ch.valeur), article: texte(ch.article) || (anc && anc.article) || null, sources: [], saisi: { par: par, le: le, motif: m.motif || '' }, ancien: anc ? anc.valeur : null };
        journal(m, anc ? 'remplace « ' + anc.valeur + ' »' : 'fait ajouté');
      }
    }
    return out;
  }
  /* Libellé d'une proposition pour l'écran (jamais un identifiant nu). */
  function libelleModification(m) {
    var ch = m.champs || {}, cles = Object.keys(ch).filter(function (k) { return ch[k] != null && String(ch[k]) !== ''; });
    var quoi = { article: 'Article ' + (m.num || '?'), nouvel_article: 'Nouvel article' + (m.num ? ' ' + m.num : ''), supprimer_article: 'Retirer l\'article ' + (m.num || '?'), memoire: 'Mémoire, chapitre ' + (m.num || '?'), fait: 'Fait « ' + (m.cle || '?') + ' »' }[m.type] || ('Type inconnu : ' + m.type);
    var det = cles.map(function (k) { return k + ' = ' + coupe(ch[k], 160); }).join(' ; ');
    return quoi + (det ? ' — ' + det : '') + (m.motif ? ' (' + coupe(m.motif, 200) + ')' : '');
  }
  /* Cherche un PA connu : catalogue = [{ designation, pa, origine, ref }]. Seuil de similarité 0,5. */
  function chercherPA(designation, catalogue, seuil) {
    seuil = seuil == null ? 0.5 : seuil;
    var best = null, bs = 0;
    for (var i = 0; i < (catalogue || []).length; i++) {
      var c = catalogue[i]; if (!(c.pa > 0)) continue;
      var s = similarite(designation, c.designation);
      if (s > bs) { bs = s; best = c; }
    }
    if (!best || bs < seuil) return null;
    return { pa: best.pa, origine: best.origine, ref: best.ref || null, designation: best.designation, score: Math.round(bs * 100) / 100 };
  }
  /* Kit AO (DG 04/12/2026, méthode Kénitra v4) : trois catégories de marge et un coefficient sur le prix d'achat (1,00 = tarif, 0,75 = remise négociée). */
  var MARGES_DEFAUT = { active: 0.08, passive: 0.15, service: 0.2 }, COEF_PA_DEFAUT = 0.75;
  var CATEGORIES = [{ cle: 'active', l: 'Actif' }, { cle: 'passive', l: 'Passif' }, { cle: 'service', l: 'Service' }];
  var RE_SERVICE = /\b(pose|installation|mise en service|mes\b|formation|etude|etudes|configuration|parametrage|programmation|maintenance|genie civil|tranchee|terrassement|main d.?oeuvre|raccordement|essai|recette|transport|deplacement|nettoyage|depose|demontage|integration|migration|supervision de chantier|assistance|garantie)/;
  var RE_ACTIF = /\b(switch|commutateur|routeur|firewall|pare.?feu|serveur|onduleur|camera|enregistreur|nvr|dvr|borne|point d.?acces|access point|telephone|ipbx|pabx|autocom|lecteur|controleur|centrale|amplificateur|ampli|haut.?parleur|enceinte|ecran|moniteur|afficheur|projecteur|videoprojecteur|transformateur|groupe electrogene|antenne|lnb|station|middleware|logiciel|licence|sfp|transceiver|convertisseur|modem|baie de stockage|nas|san|console|micro|microphone|detecteur|sirene|barriere|tourniquet|portique|interphone|visiophone|horloge|gateway|passerelle|ordinateur|pc\b|portable|imprimante|tablette|televiseur|terminal)/;
  function categorieArticle(designation) {
    var d = sansAccents(String(designation || '')).toLowerCase();
    if (RE_SERVICE.test(d) && !RE_ACTIF.test(d)) return 'service';
    if (RE_ACTIF.test(d)) return 'active';
    if (RE_SERVICE.test(d)) return 'service';
    return 'passive';
  }
  function prixVente(pa, marge, coef) { return (pa == null || !isFinite(pa)) ? null : Math.round(pa * (coef == null ? 1 : coef) * (1 + (marge == null ? 0.3 : marge)) * 100) / 100; }
  function totauxBordereau(articles, estimationTTC, tva) {
    tva = tva == null ? 0.2 : tva;
    var ht = 0, sansPA = 0;
    for (var i = 0; i < (articles || []).length; i++) {
      var a = articles[i], pu = prixVente(a.pa, a.marge, a.coef_pa);
      if (pu == null) { sansPA++; continue; }
      ht += pu * a.quantite;
    }
    ht = Math.round(ht * 100) / 100;
    var ttc = Math.round(ht * (1 + tva) * 100) / 100;
    var est = nombre(estimationTTC);
    return { ht: ht, tva: Math.round(ht * tva * 100) / 100, ttc: ttc, estimation: est, sans_pa: sansPA, articles: (articles || []).length,
      ecart: (est ? Math.round((ttc - est) / est * 10000) / 100 : null) };
  }

  /* ---------- Pré-étude automatique, plafonds de coût ---------- */
  function eligiblePreEtude(veille, params, dejaEtudie) {
    params = params || {};
    var seuil = params.seuil_pre_etude == null ? 50 : params.seuil_pre_etude;
    if (!veille) return { ok: false, motif: 'AO inconnu' };
    if (params.pre_etude_active === false) return { ok: false, motif: 'pré-étude automatique désactivée' };
    if (veille.dce_status !== 'ready' || !veille.dce_blob_name) return { ok: false, motif: 'DCE non téléchargé' };
    if (veille.statut === 'no_go') return { ok: false, motif: 'AO classé « no go »' };
    if (!(Number(veille.score) >= seuil)) return { ok: false, motif: 'score ' + (veille.score == null ? 'inconnu' : veille.score) + ' sous le seuil ' + seuil };
    if (dejaEtudie) return { ok: false, motif: typeof dejaEtudie === 'string' ? dejaEtudie : 'déjà étudié sur ce DCE' };
    return { ok: true, motif: 'score ' + veille.score + ' au-dessus du seuil ' + seuil };
  }
  /* Clé d'un refus : une étude refusée n'est relancée automatiquement que si l'un de ces termes change
   * (mois, modèle, plafonds, méthode d'estimation) ou si le DCE change. Constat DG du 01/12/2026 : sans cette
   * clé, le tick relançait la pré-étude à chaque passage (87 versions refusées sur un même AO). */
  function cleRefus(params, mois, versionEstimation) {
    params = params || {};
    return [mois || '', params.modele || '', params.plafond_etude_usd == null ? 20 : params.plafond_etude_usd,
      params.plafond_mois_usd == null ? 40 : params.plafond_mois_usd, versionEstimation || ''].join('|');
  }
  /* Motif pour ne PAS relancer la pré-étude sur ce DCE (null = à lancer). etudes : versions de l'AO, toutes. */
  function motifDejaEtudie(etudes, dceBlob, cle) {
    var memes = (etudes || []).filter(function (e) { return !e.dce || !dceBlob || e.dce.blob === dceBlob; });
    var i, e, echecs = 0;
    for (i = 0; i < memes.length; i++) {
      e = memes[i];
      if (e.statut !== 'echec' && e.statut !== 'refusee') return 'déjà étudié sur ce DCE (version ' + e.version + ', ' + e.statut + ')';
    }
    for (i = 0; i < memes.length; i++) {
      e = memes[i];
      if (e.statut === 'refusee' && e.refus && e.refus.cle === cle) return 'refusée (version ' + e.version + ') pour ces plafonds : relancer à la main ou relever le plafond';
      if (e.statut === 'echec') echecs++;
    }
    if (echecs >= 3) return echecs + ' échecs sur ce DCE : relancer à la main';
    return null;
  }
  /* Purge (décision DG 01/12/2026) : seules les versions REFUSÉES (jamais envoyées, coût 0) se purgent ;
   * tout le reste (prête, en cours, échec, préparation) est gardé et nommé. */
  function etudesAPurger(etudes) {
    var purger = [], gardees = [];
    (etudes || []).forEach(function (e) {
      if (e.type_doc && e.type_doc !== 'etude') return;
      if (e.statut === 'refusee' && !(e.cout_usd > 0) && !(e.lots && e.lots.length)) purger.push(e);
      else gardees.push({ id: e.id, version: e.version, statut: e.statut, motif: e.statut === 'refusee' ? 'refusée mais a consommé (lot ou coût) : gardée' : 'version ' + e.statut });
    });
    purger.sort(function (a, b) { return (a.version || 0) - (b.version || 0); });
    return { purger: purger, gardees: gardees };
  }
  /* Purge AUTOMATIQUE (DG 01/12/2026, « oui » à l'automatisation) : comme etudesAPurger, mais la DERNIÈRE version refusée
   * est gardée : elle porte la clé du refus qui empêche le tick de relancer l'étude en boucle. */
  function etudesAPurgerAuto(etudes) {
    var sel = etudesAPurger(etudes);
    if (!sel.purger.length) return sel;
    var derniere = sel.purger[sel.purger.length - 1];
    sel.purger = sel.purger.slice(0, -1);
    sel.gardees.push({ id: derniere.id, version: derniere.version, statut: derniere.statut, motif: 'dernière version refusée gardée : elle porte la clé du refus (anti-boucle)' });
    return sel;
  }

  /* ---------- Page « Études » (DG 02/12/2026) : une ligne par AO, sa dernière version en tête ---------- */
  var ETATS_ETUDE = { prete: 'Prête', preparation: 'En cours', ocr_en_cours: 'En cours', analyse_en_cours: 'En cours', refusee: 'Non envoyée', echec: 'Échec' };
  function libelleEtatEtude(statut) { return ETATS_ETUDE[statut] || (statut ? String(statut) : 'état inconnu'); }
  function listeEtudes(docs) {
    var parAo = {}, i, d, l, k;
    for (i = 0; i < (docs || []).length; i++) {
      d = docs[i];
      if (!d || !d.veilleId || (d.type_doc && d.type_doc !== 'etude')) continue;
      l = parAo[d.veilleId];
      if (!l) l = parAo[d.veilleId] = { veilleId: d.veilleId, nb_versions: 0, cout_total_usd: 0, derniere: null };
      l.nb_versions++;
      l.cout_total_usd = Math.round((l.cout_total_usd + (Number(d.cout_usd) || 0)) * 10000) / 10000;
      if (!l.derniere || (d.version || 0) > (l.derniere.version || 0)) l.derniere = d;
    }
    var out = [];
    for (k in parAo) if (parAo.hasOwnProperty(k)) {
      l = parAo[k]; d = l.derniere;
      out.push({ veilleId: l.veilleId, aoId: d.aoId || null, ref: d.ref || 'AO sans référence', objet: d.objet || 'objet non renseigné', moa: d.moa || 'maître d\'ouvrage non renseigné',
        version: d.version, nb_versions: l.nb_versions, type: d.type === 'pre' ? 'pre' : 'complete', statut: d.statut, etat: libelleEtatEtude(d.statut),
        en_cours: d.statut === 'preparation' || d.statut === 'ocr_en_cours' || d.statut === 'analyse_en_cours',
        statut_libelle: d.statut_libelle || '', date: d.terminee_le || d.maj_le || d.cree_le || null, cree_par: d.cree_par || null,
        cout_usd: Number(d.cout_usd) || 0, cout_total_usd: l.cout_total_usd, dce_telecharge_le: d.dce_telecharge_le || (d.dce && d.dce.telecharge_le) || null });
    }
    out.sort(function (a, b) {
      if (a.en_cours !== b.en_cours) return a.en_cours ? -1 : 1;
      var da = String(a.date || ''), db = String(b.date || '');
      return db < da ? -1 : (db > da ? 1 : 0);
    });
    return out;
  }
  function compteursEtudes(lignes) {
    var c = { total: 0, en_cours: 0, pretes: 0, non_envoyees: 0, echecs: 0, cout_total_usd: 0 };
    (lignes || []).forEach(function (l) {
      c.total++;
      if (l.en_cours) c.en_cours++; else if (l.statut === 'prete') c.pretes++; else if (l.statut === 'refusee') c.non_envoyees++; else if (l.statut === 'echec') c.echecs++;
      c.cout_total_usd = Math.round((c.cout_total_usd + (l.cout_total_usd || 0)) * 10000) / 10000;
    });
    return c;
  }
  /* Tarifs USD par million de jetons (docs.claude.com, relus le 01/11/2026) ; traitement par lot = moitié prix. */
  var TARIFS = {
    'claude-opus-5-5': { entree: 4, sortie: 20, lecture_cache: 0.2, ecriture_cache_5m: 5, ecriture_cache_1h: 8 },
    'claude-sonnet-5-5': { entree: 2, sortie: 10, lecture_cache: 0.1, ecriture_cache_5m: 2.5, ecriture_cache_1h: 4 },
    'claude-fable-5-1': { entree: 10, sortie: 50, lecture_cache: 0.25, ecriture_cache_5m: 12.5, ecriture_cache_1h: 20 }
  };
  function coutUsd(usage, modele, lot) {
    var t = TARIFS[modele]; if (!t || !usage) return null;
    var cw = usage.cache_creation || {};
    var w1h = cw.ephemeral_1h_input_tokens || 0;
    var w5m = cw.ephemeral_5m_input_tokens != null ? cw.ephemeral_5m_input_tokens : Math.max(0, (usage.cache_creation_input_tokens || 0) - w1h);
    var c = ((usage.input_tokens || 0) * t.entree + (usage.output_tokens || 0) * t.sortie + (usage.cache_read_input_tokens || 0) * t.lecture_cache +
      w5m * t.ecriture_cache_5m + w1h * t.ecriture_cache_1h) / 1e6;
    if (lot) c = c / 2;
    return Math.round(c * 10000) / 10000;
  }
  /* Estimation avant envoi : 1,7 caractère par jeton mesuré sur les DCE réels (recette du 01/11/2026), sortie au plafond. */
  function estimerCout(caracteres, sortieMax, modele, lot) {
    return coutUsd({ input_tokens: Math.ceil(caracteres / 1.7), output_tokens: sortieMax || 0 }, modele, lot);
  }
  function controlePlafonds(estimation, consoMois, params) {
    params = params || {};
    var pe = params.plafond_etude_usd == null ? 20 : params.plafond_etude_usd, pm = params.plafond_mois_usd == null ? 40 : params.plafond_mois_usd;
    if (estimation == null) return { ok: false, motif: 'coût non estimable' };
    if (estimation > pe) return { ok: false, motif: 'coût estimé ' + estimation.toFixed(2) + ' USD au-dessus du plafond par étude (' + pe + ' USD)' };
    if ((consoMois || 0) + estimation > pm) return { ok: false, motif: 'plafond du mois atteint : ' + (consoMois || 0).toFixed(2) + ' + ' + estimation.toFixed(2) + ' USD dépasse ' + pm + ' USD' };
    return { ok: true, motif: 'estimé ' + estimation.toFixed(2) + ' USD (plafonds ' + pe + ' USD par étude, ' + pm + ' USD par mois)' };
  }

  /* ---------- Noms de fichiers d'un zip (lot « noms du DCE lisibles », 21/12/2026) ----------
   * Un zip sans drapeau UTF-8 porte ses noms en octets d'une page de code : Windows-1252 (zips du portail des
   * marchés, outils Windows « ANSI ») ou OEM 437 (anciens outils). Défaut payé : « Déclaration N°40 » affiché
   * « DΘclaration N░40 » (octets 1252 relus en 437). Règle : UTF-8 valide d'abord, puis la page de code dont le
   * résultat est le plus plausible pour un nom français (lettres accentuées, °, € ; jamais grec, pavés, symboles). */
  var CP437 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';
  var CP1252_80_9F = [0x20AC, 0x81, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0160, 0x2039, 0x0152, 0x8D, 0x017D, 0x8F,
    0x90, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x9D, 0x017E, 0x0178];
  var RX_FR = /[àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇœŒæÆñÑ°€]/;
  var RX_IMPLAUSIBLE = /[Ͱ-Ͽ─-◿∀-⋿⌐ⁿ¬₧ƒªº¢¥¡¿¼-¾⌠⌡·∙√²\u0080-\u009F‚„‡‰ˆ‹›˜™•]/;
  function _decoderCp(codes, page) {
    var s = '';
    for (var i = 0; i < codes.length; i++) {
      var b = codes[i];
      if (b < 0x80) s += String.fromCharCode(b);
      else if (page === 437) s += CP437.charAt(b - 0x80);
      else s += (b < 0xA0) ? String.fromCharCode(CP1252_80_9F[b - 0x80]) : String.fromCharCode(b);
    }
    return s;
  }
  /* Décodage UTF-8 strict : null si invalide, ou si aucune séquence multi-octets (l'ASCII pur n'a rien à décider). */
  function _decoderUtf8(codes) {
    var s = '', i = 0, multi = false;
    while (i < codes.length) {
      var b = codes[i];
      if (b < 0x80) { s += String.fromCharCode(b); i++; continue; }
      var n = (b >= 0xC2 && b <= 0xDF) ? 1 : (b >= 0xE0 && b <= 0xEF) ? 2 : (b >= 0xF0 && b <= 0xF4) ? 3 : -1;
      if (n < 0 || i + n >= codes.length) return null;
      var cp = n === 1 ? (b & 0x1F) : n === 2 ? (b & 0x0F) : (b & 0x07);
      for (var k = 1; k <= n; k++) {
        var c = codes[i + k];
        if ((c & 0xC0) !== 0x80) return null;
        cp = (cp << 6) | (c & 0x3F);
      }
      if ((n === 2 && cp < 0x800) || (n === 3 && (cp < 0x10000 || cp > 0x10FFFF)) || (cp >= 0xD800 && cp <= 0xDFFF)) return null;
      multi = true;
      if (cp > 0xFFFF) { cp -= 0x10000; s += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF)); } else s += String.fromCharCode(cp);
      i += n + 1;
    }
    return multi ? s : null;
  }
  function _scoreNom(s) {
    var sc = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch.charCodeAt(0) < 0x80) continue;
      if (RX_IMPLAUSIBLE.test(ch)) sc -= 5; else if (RX_FR.test(ch)) sc += 2; else sc -= 1;
    }
    return sc;
  }
  /* codes = octets (0-255) du nom tel qu'il est écrit dans le zip. */
  function decoderNomZip(codes) {
    var u = _decoderUtf8(codes);
    if (u !== null) return u;
    var a = _decoderCp(codes, 1252), b = _decoderCp(codes, 437);
    return _scoreNom(b) > _scoreNom(a) ? b : a;
  }
  /* Nom déjà présent en base, éventuellement abîmé par l'ancien décodage (octets 1252 lus en 437) : on remonte aux
   * octets par la table 437 puis on redécode. Un nom sans caractère implausible est rendu tel quel. */
  function nomFichierLisible(nom) {
    nom = String(nom == null ? '' : nom);
    if (!RX_IMPLAUSIBLE.test(nom)) return nom;
    /* Un nom peut être MIXTE (zip à drapeau UTF-8 relu par l'ancienne table) : les caractères au-delà de 0xFF qui ne sont pas
     * dans la table 437 (’, –, …) étaient déjà justes et restent tels quels ; le reste remonte aux octets puis se redécode. */
    var r = '', codes = [];
    function vider() { if (codes.length) { r += decoderNomZip(codes); codes = []; } }
    for (var i = 0; i < nom.length; i++) {
      var c = nom.charCodeAt(i);
      if (c <= 0xFF) { codes.push(c); continue; }
      var idx = CP437.indexOf(nom.charAt(i));
      if (idx < 0) { vider(); r += nom.charAt(i); continue; }
      codes.push(0x80 + idx);
    }
    vider();
    return _scoreNom(r) > _scoreNom(nom) ? r : nom;
  }

  return {
    decoderNomZip: decoderNomZip, nomFichierLisible: nomFichierLisible,
    A_VERIFIER: A_VERIFIER, FAITS: FAITS, CLAUSES: CLAUSES, VERDICTS: VERDICTS, DOSSIERS: DOSSIERS, AVIS: AVIS,
    COFFRE_TYPES: COFFRE_TYPES, ETATS_LIGNE: ETATS_LIGNE, LIBELLES_CLASSES: LIBELLES_CLASSES, TARIFS: TARIFS,
    libelleDe: libelleDe, sansAccents: sansAccents, similarite: similarite, classerFichier: classerFichier,
    pageDe: pageDe, contexteDe: contexteDe, sourceDeCitation: sourceDeCitation, lireLignes: lireLignes, construireResultat: construireResultat,
    aSource: aSource, etatSource: etatSource, nombre: nombre, dateISO: dateISO, heureHM: heureHM, dateFR: dateFR, ajouterJours: ajouterJours,
    dateEclaircissements: dateEclaircissements, ecartsFiche: ecartsFiche, montantFR: montantFR, montantEnLettres: montantEnLettres,
    versionCourante: versionCourante, etatPieceCoffre: etatPieceCoffre, alertesCoffre: alertesCoffre, COFFRE_REGLES: COFFRE_REGLES, RAPPELS_AO_JOURS: RAPPELS_AO_JOURS, regleValidite: regleValidite, validiteDocument: validiteDocument, typeCoffre: typeCoffre,
    propositionsIa: propositionsIa, valeurProposee: valeurProposee, confirmerLectureCoffre: confirmerLectureCoffre, rapprochementCoffre: rapprochementCoffre, motifsVerification: motifsVerification, dossierPret: dossierPret,
    joursAvantDepot: joursAvantDepot, rappelsEcheance: rappelsEcheance, rappelsExpiration: rappelsExpiration, seuilsExpiration: seuilsExpiration, seuilsSaisis: seuilsSaisis, joursAvance: joursAvance, COFFRE_RAPPELS_SUIVANTS: COFFRE_RAPPELS_SUIVANTS, detecterAdditif: detecterAdditif, marquerARevoir: marquerARevoir, texteAdditif: texteAdditif, aTraiter: aTraiter, courrierDG: courrierDG, NIVEAUX_RAPPEL: NIVEAUX_RAPPEL,
    COFFRE_RAPPEL_JOURS: COFFRE_RAPPEL_JOURS, LISIBLE_IA: LISIBLE_IA, nomFichierVersion: nomFichierVersion, typesCoffreCompatibles: typesCoffreCompatibles, chercherDocCoffre: chercherDocCoffre,
    modifierDocCoffre: modifierDocCoffre, annulerDocCoffre: annulerDocCoffre, retablirDocCoffre: retablirDocCoffre, annulerVersionCoffre: annulerVersionCoffre, garderSaisieCoffre: garderSaisieCoffre,
    lireReponseCoffre: lireReponseCoffre, appliquerLectureCoffre: appliquerLectureCoffre, ecartsLectureCoffre: ecartsLectureCoffre, libelleChampCoffre: libelleChampCoffre,
    REFERENCE_CHAMPS: REFERENCE_CHAMPS, CERTIFICATION_CHAMPS: CERTIFICATION_CHAMPS, SCHEMA_REFERENCES: SCHEMA_REFERENCES, SCHEMA_CERTIFICATIONS: SCHEMA_CERTIFICATIONS, libelleChampFiche: libelleChampFiche,
    normaliserChamp: normaliserChamp, normaliserReference: normaliserReference, normaliserCertification: normaliserCertification, creerFiche: creerFiche, modifierFiche: modifierFiche,
    annulerFiche: annulerDocCoffre, retablirFiche: retablirDocCoffre, lireTableauImport: lireTableauImport, lireCsv: lireCsv, attestationDe: attestationDe, proposerReferences: proposerReferences,
    lireReponseReference: lireReponseReference, ficheDepuisLecture: ficheDepuisLecture, confirmerFiche: confirmerFiche, A_CONFIRMER_REF: A_CONFIRMER_REF,
    classerPageLot: classerPageLot, fusionnerLecturesLot: fusionnerLecturesLot, grouperPagesLot: grouperPagesLot, libellePages: libellePages,
    documentPresentation: documentPresentation, RISQUE_TYPES: RISQUE_TYPES, appliquerConformite: appliquerConformite, totalNotation: totalNotation, libelleEquivalent: libelleEquivalent, normaliserMarche: normaliserMarche, cleDoublonReference: cleDoublonReference, trouverDoublonReference: trouverDoublonReference, confirmationAutomatique: confirmationAutomatique, complementsDoublon: complementsDoublon, miseAJourDoublon: miseAJourDoublon, dateReference: dateReference, trierReferencesRecentes: trierReferencesRecentes,
    etatCertification: etatCertification, libelleCertification: libelleCertification, certificationsDe: certificationsDe, alertesCertifications: alertesCertifications, grouperCertifications: grouperCertifications, personnelActif: personnelActif, validerChoixMoyensHumains: validerChoixMoyensHumains, confirmationExpiree: confirmationExpiree, pieceCertificat: pieceCertificat, etatCertifRH: etatCertifRH, lectureCertifsRH: lectureCertifsRH, validerChoixCertifsRH: validerChoixCertifsRH, nomPieceCertifRH: nomPieceCertifRH, CONFIRMATION_EXPIREE_MIN: CONFIRMATION_EXPIREE_MIN, CATEGORIES_EFFECTIF: CATEGORIES_EFFECTIF, categorieEffectif: categorieEffectif, effectifParCategorie: effectifParCategorie,
    originePiece: originePiece, ligneDossier: ligneDossier, compteursDossier: compteursDossier,
    lireBordereauFeuilles: lireBordereauFeuilles, choisirFeuilles: choisirFeuilles, tableurBordereau: tableurBordereau, contexteDialogue: contexteDialogue, appliquerModifications: appliquerModifications, libelleModification: libelleModification, numerosCites: numerosCites, chercherPA: chercherPA, prixVente: prixVente, categorieArticle: categorieArticle, MARGES_DEFAUT: MARGES_DEFAUT, COEF_PA_DEFAUT: COEF_PA_DEFAUT, CATEGORIES: CATEGORIES, totauxBordereau: totauxBordereau,
    eligiblePreEtude: eligiblePreEtude, cleRefus: cleRefus, motifDejaEtudie: motifDejaEtudie, etudesAPurger: etudesAPurger, etudesAPurgerAuto: etudesAPurgerAuto,
    ETATS_ETUDE: ETATS_ETUDE, libelleEtatEtude: libelleEtatEtude, listeEtudes: listeEtudes, compteursEtudes: compteursEtudes,
    coutUsd: coutUsd, estimerCout: estimerCout, controlePlafonds: controlePlafonds,
    FORMAT_PIECES: FORMAT_PIECES, formatPiece: formatPiece, GUIDE_MP: GUIDE_MP, documentsDialogue: documentsDialogue, extraitDocument: extraitDocument, pagesDe: pagesDe
  };
}));
