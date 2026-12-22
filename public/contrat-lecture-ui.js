/* =========================================================================
 * Écran « Déposer le contrat (PDF) » — lecture en regard de la page (boîte MP message 018, 22/12/2026).
 *
 * Réemploie les composants validés : la page en regard de l'ordre de service (page à gauche, valeurs à droite, encart « Ce que
 * Confirmer fera ») et les cadres de confiance de l'import des certificats (trait plein = lecture sûre, pointillé = douteuse, cadre
 * vide = non trouvée, « Corriger », « Confirmer »). Couleurs par les jetons de la charte seulement.
 *  - MPContratLectureUI.html(rv, etat) : constructeur HTML PUR (aucun accès au DOM), exécuté par la gate d'écran et par la maquette ;
 *  - le branchement navigateur (dépôt, lecture page par page, correction, confirmation) en bas, si window existe.
 * ES5 strict. Texte jamais sous 12 px ; aucune troncature de donnée.
 * ========================================================================= */
(function (root, factory) {
  var ui = factory();
  if (typeof module === 'object' && module.exports) module.exports = ui;
  else root.MPContratLectureUI = ui;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function e(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function nb(n) { if (n == null) return ''; var s = (Math.round(n * 100) / 100).toFixed(2).split('.'); return s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ',' + s[1]; }
  function entier(n) { return n == null ? '' : (Math.round(n) === n ? String(n) : String(n).replace('.', ',')); }
  function pluriel(n, un, plusieurs) { return n + ' ' + (n > 1 ? plusieurs : un); }

  var CSS = '<style>' +
    '.ctl{font-size:14px;line-height:1.45;color:var(--charte-encre)}' +
    '.ctl-fil{font-size:13px;color:var(--charte-encre2);margin-bottom:6px}' +
    '.ctl h3{font-size:20px;font-weight:600;margin:0 0 4px}' +
    '.ctl-sous{font-size:14px;color:var(--charte-encre2);margin:0 0 12px}.ctl-sous b{color:var(--charte-encre)}' +
    '.ctl-legende{font-size:13px;color:var(--charte-encre2);background:var(--charte-marque-fond);border:1px solid var(--charte-marque-bord);border-radius:6px;padding:10px 12px;margin:0 0 12px}' +
    '.ctl-grille{display:grid;grid-template-columns:minmax(0,10fr) minmax(0,10fr);gap:16px;align-items:start}' +
    '.ctl-carte{background:var(--charte-carte);border:1px solid var(--charte-bord);border-radius:8px;padding:14px;margin-bottom:14px}' +
    '.ctl-carte h4{font-size:16px;font-weight:600;margin:0 0 10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}' +
    '.ctl-muet{font-size:12px;color:var(--charte-encre2);font-weight:400}' +
    '.ctl-pages{display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap}' +
    '.ctl-page{border:1px solid var(--charte-bord);background:var(--charte-fond);border-radius:999px;padding:5px 11px;font-size:13px;color:var(--charte-encre2);cursor:pointer;font-family:inherit}' +
    '.ctl-page.actif{background:var(--charte-marque);border-color:var(--charte-marque);color:var(--nav-texte)}.ctl-page.echec{border-color:var(--charte-statut-refus-bord);color:var(--charte-statut-refus-texte)}' +
    '.ctl-feuille{display:block;width:100%;height:620px;border:1px solid var(--charte-bord);background:var(--charte-carte)}' +
    '.ctl-statut{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:600;border:1px solid var(--charte-bord);white-space:nowrap;color:var(--charte-statut-desactive-texte);background:var(--charte-statut-desactive-fond)}' +
    '.ctl-statut.succes{color:var(--charte-statut-succes-texte);background:var(--charte-statut-succes-fond);border-color:var(--charte-statut-succes-bord)}' +
    '.ctl-statut.alerte{color:var(--charte-statut-alerte-texte);background:var(--charte-statut-alerte-fond);border-color:var(--charte-statut-alerte-bord)}' +
    '.ctl-statut.refus{color:var(--charte-statut-refus-texte);background:var(--charte-statut-refus-fond);border-color:var(--charte-statut-refus-bord)}' +
    '.ctl-statut.marque{color:var(--charte-marque);background:var(--charte-marque-fond);border-color:var(--charte-marque-bord)}' +
    '.ctl-btn{font:inherit;font-size:14px;padding:8px 13px;border-radius:6px;border:1px solid var(--charte-bord);background:var(--charte-carte);color:var(--charte-encre);cursor:pointer}' +
    '.ctl-btn.prim{background:var(--charte-marque);border-color:var(--charte-marque);color:var(--nav-texte);font-weight:600}.ctl-btn.sm{font-size:13px;padding:5px 10px}.ctl-btn[disabled]{opacity:.5;cursor:not-allowed}' +
    '.ctl-btn:focus,.ctl input:focus,.ctl select:focus,.ctl textarea:focus{outline:3px solid var(--charte-marque-bord);outline-offset:1px}' +
    '.ctl-lien{color:var(--charte-marque);text-decoration:underline;font-size:12px;background:transparent;border:0;padding:0;cursor:pointer;font-family:inherit}' +
    '.ctl-groupe{font-size:13px;font-weight:600;color:var(--charte-encre2);margin:12px 0 4px;text-transform:none}' +
    '.ctl-champ{padding:8px 0;border-top:1px solid var(--charte-bord)}.ctl-champ.premier{border-top:0}' +
    '.ctl-champ label{display:block;font-size:12px;color:var(--charte-encre2);margin-bottom:3px}' +
    '.ctl-champ input[type=text],.ctl-champ select,.ctl-champ textarea{width:100%;font:inherit;font-size:14px;padding:7px 9px;border-radius:6px;background:var(--charte-carte);color:var(--charte-encre)}' +
    '.ctl-champ textarea{min-height:56px;resize:vertical}' +
    '.ctl .sur{border:2px solid var(--charte-marque)}.ctl .douteux{border:2px dashed var(--charte-statut-alerte-texte)}.ctl .non_trouvee{border:2px solid var(--charte-bord)}.ctl .main{border:2px solid var(--charte-statut-succes-texte)}.ctl .a_choisir{border:2px dashed var(--charte-statut-refus-texte)}' +
    '.ctl-note{font-size:12px;color:var(--charte-encre2);margin-top:3px}.ctl-note.al{color:var(--charte-statut-alerte-texte)}' +
    '.ctl-choix{border-radius:6px;padding:8px 10px;margin-top:4px;background:var(--charte-statut-alerte-fond);border:1px solid var(--charte-statut-alerte-bord);font-size:13px}' +
    '.ctl-choix label{display:flex;gap:8px;align-items:flex-start;font-size:13px;color:var(--charte-encre);margin:4px 0}' +
    '.ctl-legende2{display:flex;gap:16px;flex-wrap:wrap;font-size:13px;color:var(--charte-encre2);margin:0 0 6px}.ctl-legende2 i{display:inline-block;width:34px;height:16px;border-radius:4px;vertical-align:-3px;margin-right:6px;background:var(--charte-carte)}' +
    '.ctl-tbl{overflow-x:auto}.ctl-tbl table{width:100%;border-collapse:collapse;font-size:13px}' +
    '.ctl-tbl th{text-align:left;font-size:12px;color:var(--charte-encre2);font-weight:600;padding:6px 8px;border-bottom:2px solid var(--charte-bord);white-space:nowrap}' +
    '.ctl-tbl td{padding:6px 8px;border-bottom:1px solid var(--charte-bord);vertical-align:top}.ctl-tbl td.n,.ctl-tbl th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}' +
    '.ctl-tbl tr.av td{background:var(--charte-statut-alerte-fond)}' +
    '.ctl-tbl input,.ctl-tbl select{font:inherit;font-size:13px;padding:4px 6px;border:1px solid var(--charte-bord);border-radius:4px;width:100%;min-width:70px;background:var(--charte-carte);color:var(--charte-encre)}' +
    '.ctl-etat{border-radius:6px;padding:10px 12px;font-size:13px;margin-top:8px}' +
    '.ctl-etat.refus{background:var(--charte-statut-refus-fond);border:1px solid var(--charte-statut-refus-bord)}.ctl-etat.alerte{background:var(--charte-statut-alerte-fond);border:1px solid var(--charte-statut-alerte-bord)}.ctl-etat.ok{background:var(--charte-statut-succes-fond);border:1px solid var(--charte-statut-succes-bord)}' +
    '.ctl-fera{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:6px;background:var(--charte-statut-succes-fond);border:1px solid var(--charte-statut-succes-bord);font-size:13px;margin:12px 0}.ctl-fera b{color:var(--charte-statut-succes-texte)}' +
    '.ctl-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;align-items:center}' +
    '@media (max-width:900px){.ctl-grille{grid-template-columns:minmax(0,1fr)}.ctl-feuille{height:420px}.ctl h3{font-size:18px}}' +
    '</style>';
  var NOTE = { douteux: 'Lecture douteuse : à vérifier sur la page.', non_trouvee: 'Non trouvée dans le contrat.', main: 'Saisie ou choisie à la main.', a_choisir: 'Le contrat l\'écrit de deux façons : choisir la bonne lecture.' };
  var LIB_ENUM = { oui: 'oui', non: 'non', jours: 'jours', mois: 'mois', echu: 'terme échu', a_echoir: 'terme à échoir', mensuelle: 'mensuelle', bimestrielle: 'bimestrielle', trimestrielle: 'trimestrielle', semestrielle: 'semestrielle', annuelle: 'annuelle', a_la_prestation: 'à la prestation', forfait_periode: 'forfait par période', au_realise: 'au réalisé' };
  function origine(x) { return x.page ? '<button class="ctl-lien" data-ctl-page="' + x.page + '">contrat, page ' + x.page + (x.article ? ', ' + e(x.article) : '') + '</button>' : ''; }
  function champ(r, x, ed, premier) {
    var id = 'ctl_' + r.cle, val = x.valeur == null ? '' : (r.t === 'enum' ? x.valeur : (r.t === 'nombre' ? entier(x.valeur) : x.valeur)), corps;
    if (r.t === 'enum') {
      var o = '<option value="">' + (ed ? '— non trouvée dans le contrat —' : (x.cadre === 'a_choisir' ? 'à choisir' : 'non trouvée dans le contrat')) + '</option>';
      for (var i = 0; i < r.v.length; i++) o += '<option value="' + r.v[i] + '"' + (x.valeur === r.v[i] ? ' selected' : '') + '>' + e(LIB_ENUM[r.v[i]] || r.v[i]) + '</option>';
      corps = '<select id="' + id + '" class="' + x.cadre + '" data-ctl-rubrique="' + r.cle + '" data-origine="' + e(val) + '" data-cadre="' + x.cadre + '"' + (ed ? '' : ' disabled') + '>' + o + '</select>';
    } else if (r.t === 'texte' && (String(val).length > 60 || r.cle === 'objet' || r.cle === 'mentions_facture' || r.cle === 'pieces_a_joindre')) {
      corps = '<textarea id="' + id + '" class="' + x.cadre + '" data-ctl-rubrique="' + r.cle + '" data-origine="' + e(val) + '" data-cadre="' + x.cadre + '"' + (ed ? '' : ' readonly') + (x.cadre === 'non_trouvee' && !ed ? ' placeholder="non trouvée dans le contrat"' : '') + '>' + e(val) + '</textarea>';
    } else corps = '<input type="text" id="' + id + '" class="' + x.cadre + '" data-ctl-rubrique="' + r.cle + '" data-origine="' + e(val) + '" data-cadre="' + x.cadre + '" value="' + e(val) + '"' + (ed ? '' : ' readonly') + (x.cadre === 'non_trouvee' && !ed ? ' placeholder="non trouvée dans le contrat"' : '') + '>';
    var choix = '';
    if (x.lectures) {
      var prop = x.proposee != null && x.choisie == null;
      choix = '<div class="ctl-choix" data-ctl-contradiction="' + r.cle + '"' + (prop ? ' data-ctl-proposee="' + x.proposee_motif + '"' : '') + '><b>Le contrat écrit cette rubrique de ' + x.lectures.length + ' façons.</b> ' + (prop ? 'La lecture ' + (x.proposee_motif === 'article' ? 'de l\'article qui la définit' : (x.proposee_motif === 'premiere_page' ? 'de la première page qui l\'écrit' : 'de la page de garde')) + ' est proposée ; les autres restent ci-dessous, avec leur page : en choisir une autre si besoin.' : 'Choisir la bonne lecture :');
      for (var k = 0; k < x.lectures.length; k++) choix += '<label><input type="radio" name="ctl_choix_' + r.cle + '" data-ctl-choix="' + r.cle + '" value="' + k + '"' + (x.choisie === k ? ' checked' : '') + '><span>« ' + e(r.t === 'enum' ? (LIB_ENUM[x.lectures[k].valeur] || x.lectures[k].valeur) : x.lectures[k].valeur) + ' » — ' + origine(x.lectures[k]) + (x.proposee === k && x.choisie == null ? ' <span class="ctl-statut marque" data-ctl-marque-proposee="1">proposée</span>' : '') + '</span></label>';
      choix += '</div>';
    }
    var note = (NOTE[x.cadre] ? '<span class="' + (x.cadre === 'main' ? '' : 'al') + '">' + NOTE[x.cadre] + '</span> ' : '') + (x.cadre !== 'a_choisir' ? origine(x) : '');
    return '<div class="ctl-champ' + (premier ? ' premier' : '') + '" data-rubrique="' + r.cle + '" data-cadre="' + x.cadre + '"><label for="' + id + '">' + e(r.l) + '</label>' + corps + choix + (note ? '<div class="ctl-note' + (x.cadre === 'douteux' || x.cadre === 'a_choisir' ? ' al' : '') + '">' + note + '</div>' : '') + '</div>';
  }
  function bordereau(rv, ed) {
    var B = rv.bordereau;
    if (!B.present) return '<section class="ctl-carte" data-ctl-bordereau="0" aria-label="Bordereau des prix"><h4>Bordereau des prix</h4><div class="ctl-etat alerte">Aucun bordereau des prix trouvé dans le contrat. Aucune ligne n\'est proposée : rien n\'est inventé.</div></section>';
    var rows = '', i;
    for (i = 0; i < B.lignes.length; i++) {
      var l = B.lignes[i], ix = ' data-ctl-ligne="' + l.index + '"';
      var cel = function (k, v, num) { return ed ? '<input type="text"' + ix + ' data-ctl-cellule="' + k + '" data-origine="' + e(v) + '" value="' + e(v) + '" aria-label="' + k + ' de la ligne ' + e(l.num || l.index + 1) + '">' : (v === '' ? '<span class="ctl-muet">non lu</span>' : e(v)); };
      var nat = ed ? '<select' + ix + ' data-ctl-cellule="nature" data-origine="' + e(l.nature || '') + '" aria-label="nature de la ligne"><option value="">non lue</option><option value="forfait_periode"' + (l.nature === 'forfait_periode' ? ' selected' : '') + '>forfait par période</option><option value="au_realise"' + (l.nature === 'au_realise' ? ' selected' : '') + '>au réalisé</option></select>' : (l.nature ? e(LIB_ENUM[l.nature]) : '<span class="ctl-muet">non lue</span>');
      rows += '<tr data-ligne="' + l.index + '" data-a-verifier="' + (l.a_verifier ? 1 : 0) + '"' + (l.a_verifier ? ' class="av"' : '') + '><td>' + cel('num', l.num || '') + '</td><td>' + cel('designation', l.designation || '') + '</td><td>' + cel('unite', l.unite || '') + '</td><td class="n">' + cel('quantite', entier(l.quantite)) + '</td><td class="n">' + cel('prix_unitaire_ht', nb(l.prix_unitaire_ht)) + '</td><td class="n">' + cel('montant_ht', nb(l.montant_ht)) + '</td><td>' + nat + '</td><td class="n">' + (l.nature === 'au_realise' || ed ? cel('plafond_ht', nb(l.plafond_ht)) : '') + '</td>' +
        '<td>' + (l.a_verifier ? '<span class="ctl-statut alerte">à vérifier</span><div class="ctl-note al">' + e(l.motifs.join(' ; ')) + (l.ecart ? ' : ' + nb(l.ecart.attendu) + ' calculé, ' + nb(l.ecart.lu) + ' lu' : '') + '</div>' : '<span class="ctl-statut ' + (l.cadre === 'main' ? 'succes' : 'marque') + '">' + (l.cadre === 'main' ? 'vérifiée' : 'lecture sûre') + '</span>') + '<div><button class="ctl-lien" data-ctl-page="' + l.page + '">page ' + l.page + '</button></div></td></tr>';
    }
    var T = B.totaux || {}, ctrl = '';
    for (i = 0; i < B.controles.length; i++) {
      var c = B.controles[i], lib = c.type === 'total_ht' ? 'Somme des lignes = total hors taxes' : 'Total hors taxes + TVA = total TTC';
      ctrl += c.etat === 'juste' ? '<div class="ctl-etat ok" data-ctl-controle="' + c.type + '" data-etat="juste"><span class="ctl-statut succes">Juste</span> ' + lib + ' : ' + nb(c.lu) + '.</div>'
        : (c.etat === 'ecart' ? '<div class="ctl-etat refus" data-ctl-controle="' + c.type + '" data-etat="ecart"><span class="ctl-statut refus">Écart</span> ' + lib + ' : <b>' + nb(c.attendu) + '</b> calculé, <b>' + nb(c.lu) + '</b> lu dans le contrat. Les deux nombres sont gardés ; rien n\'est corrigé.</div>'
          : '<div class="ctl-etat alerte" data-ctl-controle="' + c.type + '" data-etat="non_calculable"><span class="ctl-statut alerte">Non comparable</span> ' + lib + ' : ' + e(c.motif) + '.</div>');
    }
    return '<section class="ctl-carte" data-ctl-bordereau="1" aria-label="Bordereau des prix"><h4>Bordereau des prix <span class="ctl-muet">— ' + pluriel(B.lignes.length, 'ligne lue', 'lignes lues') + ' · ' + pluriel(B.a_verifier, 'à vérifier', 'à vérifier') + ' ; rien n\'est calculé à la place du contrat</span></h4>' +
      '<div class="ctl-tbl"><table><thead><tr><th>N°</th><th>Désignation</th><th>Unité</th><th class="n">Quantité</th><th class="n">Prix unitaire HT</th><th class="n">Montant HT</th><th>Nature</th><th class="n">Plafond HT</th><th>Lecture</th></tr></thead><tbody>' + rows + '</tbody>' +
      '<tfoot><tr><td colspan="5" class="n">Total hors taxes lu' + (T.page ? ' (page ' + T.page + ')' : '') + '</td><td class="n" data-ctl-total="ht">' + (T.total_ht == null ? '<span class="ctl-muet">non lu</span>' : nb(T.total_ht)) + '</td><td colspan="3"></td></tr>' +
      '<tr><td colspan="5" class="n">TVA lue</td><td class="n">' + (T.tva == null ? '<span class="ctl-muet">non lue</span>' : nb(T.tva)) + '</td><td colspan="3"></td></tr>' +
      '<tr><td colspan="5" class="n">Total TTC lu</td><td class="n">' + (T.total_ttc == null ? '<span class="ctl-muet">non lu</span>' : nb(T.total_ttc)) + '</td><td colspan="3"></td></tr></tfoot></table></div>' + ctrl + '</section>';
  }
  /* etat = { page: page affichée, edition: bool, erreur: texte, progres: texte, base: adresse de la route } */
  function html(rv, etat) {
    etat = etat || {};
    var L = rv.lecture, ed = !!etat.edition, page = etat.page || 1, base = etat.base || '/api/contrat-lecture', i, R = rv.rubriques, defs = rv.rubriques_def || [];
    var nonLues = {}; for (i = 0; i < (rv.pages_non_lues || []).length; i++) nonLues[rv.pages_non_lues[i].n] = rv.pages_non_lues[i].motif;
    var onglets = '';
    for (i = 1; i <= L.pages; i++) onglets += '<button class="ctl-page' + (i === page ? ' actif' : '') + (nonLues[i] ? ' echec' : '') + '" data-ctl-page="' + i + '"' + (i === page ? ' aria-current="page"' : '') + '>Page ' + i + (nonLues[i] ? ' — non lue' : '') + '</button>';
    var groupes = '', courant = null, premier = true;
    for (i = 0; i < defs.length; i++) {
      if (defs[i].s !== courant) { courant = defs[i].s; groupes += '<div class="ctl-groupe">' + e(courant) + '</div>'; premier = true; }
      groupes += champ(defs[i], R[defs[i].cle], ed, premier); premier = false;
    }
    var b = rv.bilan, compte = rv.compte_bancaire ? '<div class="ctl-etat alerte" data-ctl-compte="1"><span class="ctl-statut alerte">Compte bancaire</span> Un compte est désigné ' + (rv.compte_bancaire.article ? 'à l\'' + e(rv.compte_bancaire.article) + ', ' : '') + 'page ' + rv.compte_bancaire.page + '. Il n\'est pas repris ici : le bon compte se choisit dans l\'ERP.</div>' : '';
    var etats = '';
    if (rv.marche_origine_cite) etats += '<div class="ctl-etat alerte" data-ctl-origine-citee="1"><span class="ctl-statut marque">Marché d\'origine</span> Le contrat cite ' + (rv.marche_origine_cite.marche ? 'le marché « ' + e(rv.marche_origine_cite.marche) + ' »' : '') + (rv.marche_origine_cite.appel_d_offres ? (rv.marche_origine_cite.marche ? ' et ' : '') + 'l\'appel d\'offres « ' + e(rv.marche_origine_cite.appel_d_offres) + ' »' : '') + '. Rien n\'est rattaché d\'office : la rubrique « Marché d\'origine » se renseigne dans la fiche du marché.</div>';
    if (rv.alerte_marche) etats += '<div class="ctl-etat refus" data-ctl-alerte-marche="1"><span class="ctl-statut refus">Autre marché</span> ' + e(rv.alerte_marche) + ' Vérifier que le bon fichier a été déposé.</div>';
    for (i = 0; i < (rv.pages_non_lues || []).length; i++) etats += '<div class="ctl-etat refus" data-ctl-page-non-lue="' + rv.pages_non_lues[i].n + '"><span class="ctl-statut refus">Page non lue</span> Page ' + rv.pages_non_lues[i].n + ' : ' + e(rv.pages_non_lues[i].motif) + '. Rien n\'est proposé pour cette page. <button class="ctl-btn sm" data-ctl="relire" data-page="' + rv.pages_non_lues[i].n + '">Relire la page</button></div>';
    var fera = L.confirmee ? '<div class="ctl-fera"><span>✓</span><div><b>Lecture confirmée</b> le ' + e(String(L.confirmee.le).slice(0, 10).split('-').reverse().join('/')) + ' par ' + e(L.confirmee.par || 'utilisateur non renseigné') + '.</div></div>'
      : '<div class="ctl-fera" data-ctl-fera="1"><span>✓</span><div><b>Ce que « Confirmer » fera</b> : ' + (L.cible === 'marche' ? 'compléter la fiche du marché ' + e(L.marche_ref || '') + ' (sa référence et son intitulé ne changent pas) et la marquer « Contrat à facturation récurrente »' : (L.contrat_existant ? 'compléter la fiche du contrat' : 'créer le contrat rattaché au marché ' + e(L.marche_ref || ''))) + ' avec ' + pluriel(b.sures + b.douteuses + b.a_la_main, 'rubrique', 'rubriques') + (rv.bordereau.present ? ' et ' + pluriel(b.lignes, 'ligne', 'lignes') + ' de bordereau' : ', sans bordereau') + ' ; classer le PDF dans les pièces du contrat ; garder pour chaque valeur son origine (« contrat, page n ») et votre nom. Une lecture douteuse ou une ligne « à vérifier » le reste, dit sur la fiche. Rien n\'est écrit avant.</div></div>';
    var actions = L.confirmee ? '<button class="ctl-btn" data-ctl="fermer">Fermer</button>'
      : (ed ? '<button class="ctl-btn prim" data-ctl="enregistrer">Enregistrer la correction</button><button class="ctl-btn" data-ctl="annuler-correction">Annuler</button><span class="ctl-muet">Une valeur enregistrée ici compte comme vérifiée à la main.</span>'
        : '<button class="ctl-btn prim" data-ctl="confirmer"' + (rv.confirmable && L.lues >= L.pages ? '' : ' disabled') + '>Confirmer</button><button class="ctl-btn" data-ctl="corriger">Corriger</button><button class="ctl-lien" style="font-size:14px" data-ctl="fermer">Ne rien poser, fermer</button>' +
          (rv.reste && rv.reste.length ? '<span class="ctl-muet" data-ctl-reste="' + rv.reste.length + '">Reste à faire : ' + e(rv.reste.join(', ')) + '.</span>' : ''));
    return CSS + '<div class="ctl" data-vue="lecture-contrat" data-lecture="' + e(L.id) + '" data-edition="' + (ed ? 1 : 0) + '">' +
      '<div class="ctl-fil">Marchés › ' + e(L.marche_ref || 'marché') + (L.cible === 'marche' ? ' › Contrat (PDF) de ce marché' : ' › Contrat rattaché') + ' › Lecture du contrat</div>' +
      '<h3>Contrat — lecture en regard de la page</h3>' +
      '<p class="ctl-sous">Fichier déposé : <b>' + e(L.fichier) + '</b> · ' + pluriel(L.pages, 'page', 'pages') + ' · lu page par page. Chaque valeur est une proposition, avec sa page ; rien n\'est posé sur la fiche avant « Confirmer ».</p>' +
      '<div class="ctl-legende" data-ctl-bilan="1">' + pluriel(b.sures, 'lecture sûre', 'lectures sûres') + ' · ' + pluriel(b.douteuses, 'douteuse', 'douteuses') + ' · ' + pluriel(b.a_choisir, 'à choisir', 'à choisir') + ' · ' + pluriel(b.non_trouvees, 'rubrique non trouvée dans le contrat', 'rubriques non trouvées dans le contrat') + ' · ' + pluriel(b.lignes, 'ligne de bordereau', 'lignes de bordereau') + ' dont ' + b.lignes_a_verifier + ' à vérifier · ' + pluriel(b.ecarts, 'écart', 'écarts') + ' · ' + pluriel(b.pages_non_lues, 'page non lue', 'pages non lues') + ' · ' + pluriel(b.pages_vierges, 'page vierge', 'pages vierges') + '.</div>' +
      (etat.progres ? '<div class="ctl-etat alerte" data-ctl-progres="1" role="status">' + e(etat.progres) + '</div>' : '') + (etat.erreur ? '<div class="ctl-etat refus" data-ctl-erreur="1" role="alert">' + e(etat.erreur) + '</div>' : '') + etats +
      '<div class="ctl-grille"><section class="ctl-carte" aria-label="La page du contrat"><h4>La page <span class="ctl-muet">— le fichier déposé, tel quel</span></h4><div class="ctl-pages">' + onglets + '</div>' +
      '<iframe class="ctl-feuille" id="ctl_feuille" title="Page ' + page + ' du contrat déposé" src="' + base + '?lecture_id=' + encodeURIComponent(L.id) + '&quoi=page&page=' + page + '#toolbar=0&navpanes=0"></iframe></section>' +
      '<section class="ctl-carte" aria-label="Rubriques lues"><h4>Ce que MP a lu — proposition à confirmer</h4><div class="ctl-legende2"><span><i class="sur"></i>lecture sûre</span><span><i class="douteux"></i>douteuse</span><span><i class="non_trouvee"></i>non trouvée</span></div>' + groupes + compte + '</section></div>' +
      bordereau(rv, ed) + fera + '<div class="ctl-actions">' + actions + '</div></div>';
  }
  return { CSS: CSS, html: html, nb: nb };
}));

/* =========================================================================
 * Branchement navigateur
 * ========================================================================= */
if (typeof window !== 'undefined' && typeof document !== 'undefined') (function () {
  'use strict';
  var U = window.MPContratLectureUI, BASE = '/api/contrat-lecture';
  var C = { rv: null, page: 1, edition: false, erreur: null, progres: null, en_cours: false, retour: null };
  function api(url, opts) { return window.apiFetch(url, opts); }
  function message(x) { var t = String((x && x.message) || x || ''), m = t.match(/"error"\s*:\s*"((?:[^"\\]|\\.)*)"/); if (m) { try { return JSON.parse('"' + m[1] + '"'); } catch (z) { return m[1]; } } return t; }
  function post(corps) { return api(BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }); }
  function dessiner() {
    var corps = document.querySelector('#mbox .mb2'), pied = document.querySelector('#mbox .mf'); if (!corps) return;
    if (!C.rv) { corps.innerHTML = U.CSS + '<div class="ctl" data-vue="lecture-contrat-attente"><div class="ctl-etat alerte" data-ctl-progres="1" role="status">' + window.esc(C.progres || 'Lecture du contrat…') + '</div>' + (C.erreur ? '<div class="ctl-etat refus" data-ctl-erreur="1" role="alert">' + window.esc(C.erreur) + '</div>' : '') + '</div>'; }
    else corps.innerHTML = U.html(C.rv, { page: C.page, edition: C.edition, erreur: C.erreur, progres: C.progres, base: BASE });
    if (pied) pied.innerHTML = '<button class="btn" onclick="closeMod()">Fermer</button>';
  }
  function ouvrirFenetre(titre) { window.openMod(titre, '', null); document.getElementById('mbox').classList.add('large'); dessiner(); }
  function relire() { return api(BASE + '?lecture_id=' + encodeURIComponent(C.rv ? C.rv.lecture.id : C.id) + (C.cible ? '&cible=' + C.cible : '')).then(function (r) { C.rv = r; dessiner(); return r; }); }
  function lireFichier(f) { return new Promise(function (ok, ko) { var r = new FileReader(); r.onload = function () { ok(String(r.result).replace(/^data:[^,]*,/, '')); }; r.onerror = function () { ko(new Error('fichier illisible par le navigateur')); }; r.readAsDataURL(f); }); }
  function lirePages(id, pages, depuis) {
    var chaine = Promise.resolve(), arret = false;
    for (var p = depuis || 1; p <= pages; p++) (function (n) {
      chaine = chaine.then(function () {
        if (arret) return null;
        C.progres = 'Lecture de la page ' + n + ' sur ' + pages + '…'; dessiner();
        /* Une page dense est relue par tranches de lignes, un appel court par tranche ; une page non lue est relancée UNE fois, puis dite. */
        var relance = false, tranche = 0;
        var un = function (relire) {
          return post({ action: 'page', lecture_id: id, page: n, relire: relire === true }).then(function (r) {
            if (r && r.lecture_indisponible) { arret = true; return null; }
            if (r && r.tranche_suivante) { tranche = r.tranche_suivante; C.progres = 'Lecture de la page ' + n + ' sur ' + pages + ' : page dense, tranche ' + tranche + ' des lignes…'; dessiner(); return un(false); }
            if (r && r.echec && !relance) { relance = true; C.progres = 'Page ' + n + ' sur ' + pages + ' non lue : nouvelle tentative…'; dessiner(); return un(true); }
            return null;
          });
        };
        return un(false);
      });
    })(p);
    return chaine.then(function () { return arret; });
  }
  /* Dépôt : le fichier part seul ; chaque page est lue par un appel court. Le champ porte son propre déclencheur (il agit même si l'écran se réaffiche). */
  window.contratDeposer = function (fichiers, marcheId, contratId, cible) {
    var f = fichiers && fichiers[0]; if (!f || C.en_cours) return;
    C = { rv: null, id: null, page: 1, edition: false, erreur: null, progres: 'Dépôt de « ' + f.name + ' »…', en_cours: true, cible: cible === 'marche' ? 'marche' : null, retour: { marcheId: marcheId, contratId: contratId || null } };
    ouvrirFenetre('Lecture du contrat');
    if (f.type !== 'application/pdf') { C.en_cours = false; C.progres = null; C.erreur = 'Le contrat se dépose en PDF (un PDF scanné convient). Rien n\'est déposé.'; dessiner(); return; }
    /* Le fichier part PAR PARTIES (un scan pèse vite plus de 10 Mo) : aucune requête ne porte plus de quelques mégaoctets. */
    post({ action: 'deposer_ouvrir', marcheId: marcheId, contratId: contratId || null, cible: cible === 'marche' ? 'marche' : null, nom_original: f.name, content_type: f.type, taille: f.size })
      .then(function (o) {
        if (o && o.lecture_indisponible) return o;
        var pas = Math.min(o.partie_octets || 2097152, 2097152), nb = Math.max(1, Math.ceil(f.size / pas)), chaine = Promise.resolve();
        for (var i = 0; i < nb; i++) (function (k) {
          chaine = chaine.then(function () {
            C.progres = 'Envoi de « ' + f.name + ' » : partie ' + (k + 1) + ' sur ' + nb + '…'; dessiner();
            return lireFichier(f.slice(k * pas, Math.min(f.size, (k + 1) * pas))).then(function (b64) { return post({ action: 'deposer_partie', lecture_id: o.lecture_id, n: k + 1, data_base64: b64 }); });
          });
        })(i);
        return chaine.then(function () { C.progres = 'Vérification du fichier…'; dessiner(); return post({ action: 'deposer_fermer', lecture_id: o.lecture_id, parties: nb }); });
      })
      .then(function (d) {
        if (d && d.lecture_indisponible) { C.en_cours = false; C.progres = null; C.erreur = d.raison; dessiner(); return null; }
        C.id = d.lecture_id;
        return lirePages(d.lecture_id, d.pages).then(function (arret) { return relire().then(function () { C.en_cours = false; C.progres = null; if (arret) C.erreur = 'Lecture indisponible : les pages restantes ne sont pas lues. Rien n\'est écrit sur le contrat.'; dessiner(); }); });
      })
      .catch(function (x) { C.en_cours = false; C.progres = null; C.erreur = 'Dépôt interrompu : ' + message(x) + '. Rien n\'est écrit sur le contrat.'; dessiner(); });
  };
  window.contratLectureOuvrir = function (lectureId, retour, cible) { C = { rv: null, id: lectureId, page: 1, edition: false, erreur: null, progres: 'Chargement de la lecture…', en_cours: false, cible: cible === 'marche' ? 'marche' : null, retour: retour || null }; ouvrirFenetre('Lecture du contrat'); relire().then(function () { C.progres = null; dessiner(); }).catch(function (x) { C.progres = null; C.erreur = message(x); dessiner(); }); };
  function saisieDeLEcran() {
    var s = { rubriques: {}, choix: {}, lignes: {} };
    document.querySelectorAll('#mbox [data-ctl-rubrique]').forEach(function (el) {
      var k = el.getAttribute('data-ctl-rubrique'), v = String(el.value).replace(/\s+/g, ' ').replace(/^ | $/g, ''), cadre = el.getAttribute('data-cadre');
      /* Une lecture sûre laissée telle quelle reste une lecture ; une rubrique à choisir se règle par son choix ; le reste est enregistré comme vérifié. */
      if (cadre === 'a_choisir' && !v) return;
      if ((cadre === 'sur' || cadre === 'non_trouvee' || cadre === 'main') && v === el.getAttribute('data-origine')) return;
      s.rubriques[k] = v || null;
    });
    document.querySelectorAll('#mbox [data-ctl-choix]:checked').forEach(function (el) { var k = el.getAttribute('data-ctl-choix'); if (!Object.prototype.hasOwnProperty.call(s.rubriques, k)) s.choix[k] = +el.value; });
    document.querySelectorAll('#mbox [data-ctl-cellule]').forEach(function (el) {
      if (String(el.value) === el.getAttribute('data-origine')) return;
      var i = el.getAttribute('data-ctl-ligne'); (s.lignes[i] = s.lignes[i] || {})[el.getAttribute('data-ctl-cellule')] = el.value;
    });
    return s;
  }
  function action(corps, apres) {
    corps.lecture_id = C.rv.lecture.id; if (C.cible) corps.cible = C.cible; C.erreur = null;
    return post(corps).then(function (r) { if (apres) apres(r); return r; }).catch(function (x) { C.erreur = message(x); dessiner(); });
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-ctl-page],[data-ctl]') : null; if (!t || !document.getElementById('mbox') || !document.getElementById('mbox').contains(t)) return;
    if (t.hasAttribute('data-ctl-page') && C.rv) {
      /* Changer de page sans perdre une correction en cours : seuls l'aperçu et les onglets changent. */
      C.page = +t.getAttribute('data-ctl-page');
      var f = document.getElementById('ctl_feuille'); if (f) { f.src = BASE + '?lecture_id=' + encodeURIComponent(C.rv.lecture.id) + '&quoi=page&page=' + C.page + '#toolbar=0&navpanes=0'; f.title = 'Page ' + C.page + ' du contrat déposé'; }
      document.querySelectorAll('#mbox .ctl-page').forEach(function (b) { var a = +b.getAttribute('data-ctl-page') === C.page; b.classList.toggle('actif', a); if (a) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
      if (f && f.scrollIntoView && window.innerWidth < 900) f.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    var a = t.getAttribute('data-ctl'); if (!a) return;
    if (a === 'fermer') { window.closeMod(); return; }
    if (!C.rv || C.en_cours) return;
    if (a === 'corriger') { C.edition = true; C.erreur = null; dessiner(); return; }
    if (a === 'annuler-correction') { C.edition = false; dessiner(); return; }
    if (a === 'enregistrer') { action({ action: 'corriger', saisie: saisieDeLEcran() }, function (r) { C.rv = r; C.edition = false; dessiner(); }); return; }
    if (a === 'relire') { var n = +t.getAttribute('data-page'); C.progres = 'Nouvelle lecture de la page ' + n + '…'; dessiner(); action({ action: 'page', page: n, relire: true }, function () { relire().then(function () { C.progres = null; dessiner(); }); }); return; }
    if (a === 'confirmer') {
      C.en_cours = true;
      action({ action: 'confirmer' }, function (r) {
        C.en_cours = false;
        if (r.cible === 'marche') {
          /* Le contrat est la fiche de marché : elle est relue au serveur puis rouverte. */
          window.apiGetOne('marches', r.marche_id, r.marche_id).then(function (doc) {
            window.S.marches.forEach(function (x, k) { if (String(x.id) === String(doc.id)) window.S.marches[k] = doc; });
            window.toast('Contrat lu et posé sur la fiche du marché — ' + r.lignes + (r.lignes > 1 ? ' lignes de bordereau' : ' ligne de bordereau'));
            window.editMarche(doc.id);
          }).catch(function (x) { C.erreur = 'Fiche enregistrée, mais elle ne se relit pas : ' + message(x); relire(); });
          return;
        }
        /* La fiche du contrat est relue au serveur puis ouverte : l'écran ne fabrique rien lui-même. */
        window.apiGetOne('contrats', r.contrat_id, r.contrat_id).then(function (doc) {
          if (!window.S.contrats) window.S.contrats = [];
          var i = -1; window.S.contrats.forEach(function (x, k) { if (String(x.id) === String(doc.id)) i = k; });
          if (i >= 0) window.S.contrats[i] = doc; else window.S.contrats.push(doc);
          window.toast((r.cree ? 'Contrat créé' : 'Contrat complété') + ' depuis le PDF — ' + r.lignes + (r.lignes > 1 ? ' lignes de bordereau' : ' ligne de bordereau'));
          window.ouvrirContrat(doc.id);
        }).catch(function (x) { C.erreur = 'Contrat enregistré, mais la fiche ne se relit pas : ' + message(x); relire(); });
      }).then(function () { C.en_cours = false; });
      return;
    }
  });
  /* Choisir une lecture quand le contrat se contredit : enregistré tout de suite (hors correction en cours), pour que « Confirmer » s'ouvre. */
  document.addEventListener('change', function (ev) {
    var t = ev.target; if (!t || !t.hasAttribute || !t.hasAttribute('data-ctl-choix') || !C.rv || C.edition) return;
    var s = { choix: {} }; s.choix[t.getAttribute('data-ctl-choix')] = +t.value;
    action({ action: 'corriger', saisie: s }, function (r) { C.rv = r; dessiner(); });
  });
}());
