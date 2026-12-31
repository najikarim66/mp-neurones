/* =========================================================================
 * Écran « Étude d'AO » + « Documents de la société » (maquette validée par le DG le 01/11/2026).
 *
 * Deux parties :
 *  - MPEtudeUI.* : constructeurs HTML PURS (aucun accès au DOM), exécutés tels quels par les gates
 *    node (test/etude-sources.test.js) : toute donnée affichée porte un bouton source ou « à vérifier ».
 *  - le branchement navigateur (pages, appels API, relève de l'état) en bas, si window existe.
 * ES5 strict. Texte jamais sous 12 px ; aucune troncature de données (doctrine §2).
 * ========================================================================= */
(function (root, factory) {
  var M = (typeof module === 'object' && module.exports) ? require('./etude-calc.js') : root.MPEtude;
  var ui = factory(M);
  if (typeof module === 'object' && module.exports) module.exports = ui;
  else root.MPEtudeUI = ui;
}(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';

  function e(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  var EN_COURS = { preparation: 1, ocr_en_cours: 1, analyse_en_cours: 1 };

  var CSS = '' +
    '.et-wrap{display:flex;flex-direction:column;gap:14px;font-size:14px;color:#1d2a44}' +
    /* Page « Études » (02/12/2026) : couleurs par jetons de la charte uniquement, rien sous 12 px, aucune troncature. */
    '.et-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}' +
    '.et-kpi{background:var(--charte-carte);border:1px solid var(--charte-bord);border-radius:12px;padding:12px 14px}' +
    '.et-kpi b{display:block;font-size:22px;font-weight:600;color:var(--charte-encre)}.et-kpi span{font-size:13px;color:var(--charte-encre2)}' +
    '.et-scroll{overflow-x:auto}' +
    '.et-liste{width:100%;border-collapse:collapse;font-size:14px}.et-liste th,.et-liste td{padding:8px 10px;border-bottom:1px solid var(--charte-bord);vertical-align:top;text-align:left}' +
    '.et-liste th{font-size:13px;color:var(--charte-encre2);font-weight:600;white-space:nowrap}.et-liste td.et-num{white-space:nowrap}.et-liste small{font-size:12px;color:var(--charte-encre2)}' +
    '.et-liste tr[data-veille]{cursor:pointer}' +
    '.et-ao{background:#fff;border:1px solid #d9dde5;border-radius:12px;padding:16px 20px 0}' +
    '.et-top{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap}' +
    '.et-ref{font-weight:600;color:#1d3a6e;font-size:14px}' +
    '.et-h1{margin:2px 0 4px;font-size:22px;font-weight:600;line-height:1.25;max-width:70ch}' +
    '.et-moa{color:#4a5672;font-size:14px}' +
    '.et-due{text-align:right}.et-due b{display:block;font-size:22px;color:#b3261e}.et-due span{font-size:13px;color:#4a5672}' +
    '.et-tabs{display:flex;gap:2px;margin-top:12px;flex-wrap:wrap}' +
    '.et-tabs button{padding:9px 14px;color:#4a5672;background:none;border:0;border-bottom:3px solid transparent;font-weight:600;font-size:14px;cursor:pointer}' +
    '.et-tabs button[aria-current="page"]{color:#1d3a6e;border-color:#1d3a6e}' +
    '.et-grid{display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:14px;align-items:start}' +
    '@media (max-width:980px){.et-grid{grid-template-columns:1fr}}' +
    '.et-col{display:flex;flex-direction:column;gap:14px;min-width:0}' +
    '.et-card{background:#fff;border:1px solid #d9dde5;border-radius:12px;padding:16px 18px;min-width:0}' +
    '.et-card h2{margin:0 0 10px;font-size:18px;font-weight:600}.et-card h2 small{font-weight:400;color:#4a5672;font-size:14px;margin-left:6px}' +
    '.et-run{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;background:#fff;border:1px solid #d9dde5;border-radius:12px;padding:12px 16px}' +
    '.et-run p{margin:0;font-size:14px;color:#4a5672}.et-run p b{color:#1d2a44}' +
    '.et-btns{display:flex;gap:8px;flex-wrap:wrap}' +
    '.et-btn{font-weight:600;font-size:14px;border-radius:8px;padding:8px 14px;border:1px solid #d9dde5;background:#fff;color:#1d2a44;cursor:pointer}' +
    '.et-btn.pri{background:#1d3a6e;border-color:#1d3a6e;color:#fff}.et-btn.sm{padding:4px 10px;font-size:13px}' +
    '.et-btn[disabled]{opacity:.55;cursor:not-allowed}' +
    '.et-verdict{display:grid;grid-template-columns:auto 1fr;gap:18px;align-items:center}' +
    '.et-stamp{transform:rotate(-4deg);border:3px solid #1f6b45;color:#1f6b45;border-radius:8px;padding:8px 14px;text-align:center;font-weight:700;font-size:22px;line-height:1.05}' +
    '.et-stamp.non{border-color:#b3261e;color:#b3261e}.et-stamp.dis{border-color:#9a5b00;color:#9a5b00}' +
    '.et-stamp small{display:block;font-size:13px;font-weight:600}' +
    '.et-verdict ul{margin:0;padding-left:18px}.et-verdict li{margin:3px 0}' +
    '.et-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));border:1px solid #d9dde5;border-radius:10px;overflow:hidden}' +
    '.et-fact{padding:10px 12px;border-right:1px solid #d9dde5;border-bottom:1px solid #d9dde5}' +
    '.et-fact .k{font-size:13px;color:#4a5672}.et-fact .v{font-weight:600;font-size:15px;word-break:break-word}' +
    '.et-src{display:inline-block;margin-top:2px;font-size:13px;color:#1d3a6e;background:#e6ecf7;border-radius:5px;padding:1px 6px;cursor:pointer;border:0;font-family:inherit;text-align:left}' +
    '.et-src:hover{text-decoration:underline}.et-src.warn{color:#9a5b00;background:#fdf1dc}' +
    '.et-tbl{overflow-x:auto}.et-tbl table{width:100%;border-collapse:collapse;min-width:640px}' +
    '.et-tbl th{text-align:left;font-size:13px;font-weight:600;color:#4a5672;padding:8px;border-bottom:2px solid #d9dde5}' +
    '.et-tbl td{padding:9px 8px;border-bottom:1px solid #d9dde5;vertical-align:top;font-size:14px;white-space:normal;word-break:break-word}' +
    '.et-tbl td.n{text-align:right;white-space:nowrap}' +
    '.et-tag{font-size:13px;font-weight:600;border-radius:999px;padding:1px 9px;white-space:nowrap}' +
    '.et-tag.bad{background:#fbe9e7;color:#b3261e}.et-tag.neg{background:#fdf1dc;color:#9a5b00}.et-tag.ok{background:#e3f2ea;color:#1f6b45}' +
    '.et-bord{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:10px}' +
    '.et-bord div{background:#f5f7fa;border-radius:9px;padding:10px 12px}.et-bord .k{font-size:13px;color:#4a5672}.et-bord .v{font-weight:700;font-size:19px}' +
    '.et-bord .v.d{color:#1f6b45}.et-bord .v.r{color:#b3261e}' +
    '.et-dlg{border-radius:9px;padding:10px 12px;margin:8px 0;max-width:92%}.et-dlg-u{background:var(--charte-fond);margin-left:auto}.et-dlg-ia{background:var(--charte-carte);border:1px solid var(--charte-bord)}' +
    '.et-dlg-meta{font-size:12px;color:var(--charte-encre2);margin-bottom:4px}.et-dlg-prop{display:block;padding:4px 0;font-size:13px}.et-dlg-props{margin-top:8px;border-top:1px solid var(--charte-bord);padding-top:6px}.et-dlg-docs{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}' +
    '.et-dlg-saisie{display:flex;gap:8px;align-items:flex-end;margin-top:10px}.et-dlg-saisie textarea{flex:1;min-height:60px;font:inherit;padding:8px;border:1px solid var(--charte-bord);border-radius:8px}' +
    '.et-cov{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:12px}' +
    '@media (max-width:600px){.et-cov{grid-template-columns:repeat(2,minmax(0,1fr))}}' +
    '.et-cov div{background:#f5f7fa;border-radius:9px;padding:9px 12px;display:flex;flex-direction:column}' +
    '.et-cov b{font-size:24px;line-height:1.1}.et-cov span{font-size:13px;color:#4a5672}' +
    '.et-cov .g b{color:#1f6b45}.et-cov .a b{color:#9a5b00}.et-cov .r b{color:#b3261e}' +
    '.et-note{margin:8px 0 0;font-size:13px;color:#4a5672}' +
    'tr.et-gr td{background:#f5f7fa;font-weight:600;color:#1d3a6e;padding:6px 8px}' +
    '.et-q{border-left:3px solid #1d3a6e;padding:6px 0 6px 12px;margin:8px 0;font-size:14px}.et-q .why{color:#4a5672;font-size:13px}' +
    '.et-aside{position:sticky;top:12px}' +
    '.et-aside h2{display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap}' +
    '.et-docline{font-size:13px;color:#4a5672;margin-bottom:8px;word-break:break-word}' +
    '.et-apercu{font-size:14px;line-height:1.55;color:var(--charte-encre);word-break:break-word}' +
    '.et-apercu h1{font-size:22px;margin:0 0 14px}.et-apercu h2{font-size:18px;margin:22px 0 10px}.et-apercu h3{font-size:16px;margin:16px 0 8px}.et-apercu h4,.et-apercu h5{font-size:14px;margin:12px 0 6px}' +
    '.et-apercu p{margin:0 0 8px;text-align:justify}.et-apercu p.et-ap-centre{text-align:center}.et-apercu p.et-ap-droite{text-align:right}.et-apercu ul{margin:0 0 8px 20px}' +
    '.et-apercu table{border-collapse:collapse;width:100%;margin:8px 0 14px;font-size:13px}.et-apercu th,.et-apercu td{border:1px solid var(--charte-bord);padding:4px 7px;vertical-align:top;text-align:left}.et-apercu th{background:var(--charte-fond);font-weight:600}' +
    '.et-apercu mark,.et-apercu .et-ap-note{background:var(--charte-statut-alerte-fond);color:var(--charte-statut-alerte-texte)}.et-apercu mark{font-style:italic;font-weight:600;padding:0 2px}.et-apercu .et-ap-note{padding:6px 8px;border-radius:4px}' +
    '.et-apercu hr.et-ap-page{border:0;border-top:2px dashed var(--charte-bord);margin:18px 0}.et-ap-pied{display:flex;gap:12px;align-items:flex-start;margin-top:14px;flex-wrap:wrap}.et-ap-pied ul{margin:4px 0 0 16px}' +
    '.et-excerpt{font-family:Georgia,serif;font-size:15px;line-height:1.7;background:#f5f7fa;border-radius:8px;padding:14px 16px;white-space:pre-wrap;word-break:break-word}' +
    '.et-excerpt mark{background:#fff1a8;color:inherit;padding:0 2px;border-radius:2px}' +
    '.et-why{font-size:13px;color:#4a5672;margin-top:10px}.et-why b{color:#1d2a44}' +
    '.et-files{list-style:none;margin:10px 0 0;padding:0;font-size:13px}' +
    '.et-files li{display:flex;justify-content:space-between;gap:10px;padding:5px 0;border-bottom:1px solid #d9dde5}' +
    '.et-files li span:first-child{word-break:break-word}.et-files li span:last-child{color:#4a5672;text-align:right}' +
    '.et-ecart{color:#b3261e;font-weight:700}' +
    '.et-alerte{background:#fbe9e7;border:1px solid #f0b8b2;color:#b3261e;border-radius:10px;padding:10px 14px;font-size:14px}' +
    '.et-pa-ia{background:var(--charte-statut-alerte-fond)}.et-info{background:#fdf1dc;border:1px solid #f0d49a;color:#6b4000;border-radius:10px;padding:10px 14px;font-size:14px}';

  function cssTag() { return '<style id="et-css">' + CSS + '</style>'; }

  /* Registre des sources de l'écran : chaque bouton data-src renvoie à reg[i]. */
  function Reg() { this.items = []; }
  Reg.prototype.btn = function (item, pourquoi, libelleForce) {
    var st = M.etatSource(item);
    var i = this.items.length;
    this.items.push({ item: item, etat: st, pourquoi: pourquoi || '' });
    if (st.etat === 'source') return '<button class="et-src" data-src="' + i + '">' + e(libelleForce || st.libelle) + '</button>';
    return '<button class="et-src warn" data-src="' + i + '" data-averifier="1">' + e(st.libelle) + '</button>';
  };

  function joursAvant(dateIso, maintenant) {
    var m = String(dateIso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]), n = new Date(maintenant || Date.now());
    var a = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate());
    return Math.round((t - a) / 86400000);
  }

  function enTete(d, onglet, maintenant) {
    var f = d.fiche || {}, v = d.veille || {};
    var ref = f.ref || v.reference_ao || 'AO sans référence';
    var objet = f.objet || v.objet || 'objet non renseigné';
    var moa = f.maitre_ouvrage || v.acheteur || 'non renseigné';
    var est = f.budget_estime != null ? f.budget_estime : v.estimation_mo;
    var dl = f.date_limite || M.dateISO(v.date_limite);
    var hl = f.heure_limite || v.heure_limite;
    var j = joursAvant(dl, maintenant);
    var due = dl ? '<div class="et-due"><b>' + (j == null ? '' : (j > 0 ? 'J-' + j : (j === 0 ? "Aujourd'hui" : 'Échu'))) + '</b><span>Dépôt le ' + e(M.dateFR(dl)) + (hl ? ' à ' + e(hl) : ', heure non renseignée') + '</span></div>' : '<div class="et-due"><span>Date de dépôt non renseignée</span></div>';
    var tabs = [['etude', 'Étude'], ['bordereau', 'Bordereau'], ['dossier', 'Dossier de réponse'], ['dce', 'Fichiers du DCE'], ['dialogue', 'Dialogue avec l\'IA']];
    return '<div class="et-ao"><div class="et-top"><div><div class="et-ref">AO n° ' + e(ref) + (v.type_procedure ? ' · ' + e(v.type_procedure) : '') + '</div>' +
      '<div class="et-h1">' + e(objet) + '</div><div class="et-moa">Maître d\'ouvrage : ' + e(moa) + ' · Estimation : ' + (est != null && est !== '' ? e(M.montantFR(M.nombre(est))) + ' DH' : 'non renseignée') + '</div></div>' + due + '</div>' +
      '<nav class="et-tabs" aria-label="Fiche AO">' + tabs.map(function (t) { return '<button data-onglet="' + t[0] + '"' + (onglet === t[0] ? ' aria-current="page"' : '') + '>' + t[1] + '</button>'; }).join('') +
      (f.id ? '<button data-action="fiche">Fiche AO</button>' : '') + '</nav></div>';
  }

  function nbPagesDe(et, classe) {
    var fs = (et && et.dce && et.dce.fichiers) || [], n = 0, ok = false;
    for (var i = 0; i < fs.length; i++) if (fs[i].classe === classe && fs[i].pages_total) { n += fs[i].pages_total; ok = true; }
    return ok ? n : null;
  }
  function lignesDossier(d, maintenant) {
    var et = d.courante, r = (et && et.resultat) || {};
    var auj = new Date(maintenant || Date.now()).toISOString().slice(0, 10);
    var dep = (d.fiche && d.fiche.date_limite) || M.dateISO(d.veille && d.veille.date_limite);
    var out = [];
    for (var i = 0; i < (r.pieces || []).length; i++) out.push(M.ligneDossier(r.pieces[i], { coffre: d.coffre, dateDepot: dep, aujourdhui: auj, validations: et.validations, regles: d.regles || {} }));
    var ordre = {}; for (var k = 0; k < M.DOSSIERS.length; k++) ordre[M.DOSSIERS[k].cle] = k;
    out.sort(function (a, b) { return (ordre[a.dossier] == null ? 9 : ordre[a.dossier]) - (ordre[b.dossier] == null ? 9 : ordre[b.dossier]); });
    return out;
  }
  function pointsAVerifier(r) {
    var n = 0, k;
    for (k = 0; k < M.FAITS.length; k++) { var f = (r.faits || {})[M.FAITS[k].cle]; if (!f || !M.aSource(f)) n++; }
    for (k = 0; k < (r.clauses || []).length; k++) if (!M.aSource(r.clauses[k])) n++;
    return n + 1; /* + la date des éclaircissements, toujours calculée */
  }

  function barreEtat(d, maintenant) {
    var et = d.courante;
    var lancer = '<button class="et-btn pri" data-action="lancer"' + (d.cle_configuree === false ? ' disabled title="Clé de l\'étude non configurée côté API"' : '') + '>Lancer l\'étude</button>';
    if (!et) {
      var raison = (d.veille && d.veille.dce_status === 'ready') ? 'Le DCE est téléchargé : l\'étude peut être lancée. Elle prend quelques minutes et reste un brouillon.' : 'DCE non téléchargé : le demander d\'abord depuis la Veille AO (bouton ⬇).';
      if (d.cle_configuree === false) raison += ' La clé de l\'étude n\'est pas encore configurée côté API.';
      return '<div class="et-run" data-etat="aucune"><p>Aucune étude pour cet AO. ' + e(raison) + '</p><div class="et-btns">' + ((d.veille && d.veille.dce_status === 'ready') ? lancer : '') + '</div></div>';
    }
    if (EN_COURS[et.statut]) {
      return '<div class="et-run" data-etat="en_cours"><p><b>Étude en cours (version ' + et.version + ', ' + (et.type === 'pre' ? 'pré-étude' : 'étude complète') + ').</b> ' + e(et.statut_libelle) +
        '. Lancée le ' + e(dateHeure(et.cree_le)) + '. L\'écran se met à jour seul ; vous pouvez fermer la page, l\'étude continue.</p></div>';
    }
    if (et.statut === 'echec' || et.statut === 'refusee') {
      return '<div class="et-run" data-etat="' + et.statut + '"><p><b>' + (et.statut === 'echec' ? 'Étude en échec' : 'Étude non envoyée') + ' (version ' + et.version + ') :</b> ' + e(et.statut_libelle) + '</p><div class="et-btns">' + lancer.replace('Lancer l\'étude', 'Relancer l\'étude') + '</div></div>';
    }
    var r = et.resultat || {}, lignes = lignesDossier(d, maintenant), c = M.compteursDossier(lignes);
    var cps = nbPagesDe(et, 'cps'), rc = nbPagesDe(et, 'rc'), arts = (r.bordereau && r.bordereau.articles) ? r.bordereau.articles.length : 0;
    var desc = [cps ? 'CPS ' + cps + ' pages' : null, rc ? 'RC ' + rc + ' pages' : null, arts ? 'bordereau ' + arts + ' articles' : 'bordereau non relevé'].filter(function (x) { return x; }).join(', ');
    /* Additif (DG 20/12/2026) : le DCE a changé depuis l'étude ; les éléments cités dans un fichier modifié portent « à revoir ». */
    var ad = et.additif && et.additif.change ? '<div class="et-alerte" data-additif="1"><b>Additif : le DCE a changé depuis cette étude</b> (nouveau dossier téléchargé le ' + e(dateHeure(et.additif.telecharge_le)) + ', détecté le ' + e(dateHeure(et.additif.detecte_le)) + ') — ' + e(et.additif.non_compare || M.texteAdditif(et.additif)) +
      (et.additif.elements && et.additif.elements.length ? '<ul style="margin:6px 0 0 18px;padding:0">' + et.additif.elements.map(function (x) { return '<li data-a-revoir-element="1">' + e(x.libelle) + ' (' + e(x.section) + ')</li>'; }).join('') + '</ul>' : '') + '</div>' : '';
    return ad + '<div class="et-run" data-etat="prete"><p>' + (et.type === 'pre' ? 'Pré-étude' : 'Étude') + ' faite le <b>' + e(dateHeure(et.terminee_le || et.maj_le)) + '</b> sur le DCE téléchargé le ' + e(dateHeure(et.dce && et.dce.telecharge_le)) + ' : ' + e(desc) + '. <b>' + pointsAVerifier(r) + ' points à vérifier.</b> ' +
      (et.type === 'pre' ? 'Pré-étude courte : bordereau et dossier de réponse au bouton « Lancer l\'étude complète ».' : c.pretes + ' pièces du dossier sur ' + c.exigees + ' prêtes.') + ' Coût ' + (et.cout_usd != null ? et.cout_usd.toFixed(2) : '0.00') + ' USD, version ' + et.version + '.</p>' +
      '<div class="et-btns">' + (et.type === 'pre' ? '<button class="et-btn pri" data-action="lancer">Lancer l\'étude complète</button>' : '<button class="et-btn" data-action="lancer">Relancer l\'étude</button>') +
      '<button class="et-btn" data-apercu="etude">Ouvrir l\'étude</button><button class="et-btn" data-fichier="etude">Exporter en Word</button>' + (et.type === 'pre' ? '' : '<button class="et-btn pri" data-fichier="bordereau">Ouvrir le bordereau dans Excel</button>') + '</div></div>';
  }
  function dateHeure(iso) {
    if (!iso) return 'date non renseignée';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    try { return d.toLocaleString('fr-FR', { timeZone: 'Africa/Casablanca', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
    catch (x) { return d.toISOString().slice(0, 16).replace('T', ' '); }
  }

  function carteAvis(r, reg) {
    var a = r.avis;
    if (!a) return '<section class="et-card" data-section="avis"><h2>Avis</h2><p class="et-info">L\'analyse n\'a pas rendu d\'avis : ' + e(M.A_VERIFIER) + '.</p></section>';
    var cls = a.decision === 'ON_Y_VA' ? '' : (a.decision === 'ON_N_Y_VA_PAS' ? ' non' : ' dis');
    var sous = r.conditions.length ? 'sous ' + r.conditions.length + ' condition' + (r.conditions.length > 1 ? 's' : '') : '';
    var li = '';
    if (a.resume) li += '<li data-item="avis">' + e(a.resume) + ' ' + reg.btn({ sources: a.sources }, 'Synthèse de l\'avis') + '</li>';
    for (var i = 0; i < r.conditions.length; i++) li += '<li data-item="condition"><b>Condition ' + (i + 1) + '</b> : ' + e(r.conditions[i].valeur) + ' ' + reg.btn(r.conditions[i], 'Condition de l\'avis') + '</li>';
    for (var j = 0; j < r.raisons.length; j++) li += '<li data-item="raison">' + e(r.raisons[j].valeur) + ' ' + reg.btn(r.raisons[j], 'Raison de l\'avis') + '</li>';
    return '<section class="et-card" data-section="avis"><div class="et-verdict"><div class="et-stamp' + cls + '" aria-label="Avis : ' + e(M.AVIS[a.decision]) + '">' + e(M.AVIS[a.decision]) + (sous ? '<small>' + sous + '</small>' : '') + '</div><div><ul>' + li + '</ul></div></div></section>';
  }
  function carteSynthese(r, extras, reg) {
    var cases = '';
    for (var i = 0; i < M.FAITS.length; i++) {
      var F = M.FAITS[i], it = (r.faits || {})[F.cle];
      var val = it && it.valeur ? it.valeur : 'non relevé dans le dossier';
      var extra = '';
      if (F.cle === 'eclaircissements' && extras && extras.eclaircissements) {
        var ec = extras.eclaircissements;
        extra = '<div class="v" data-calcule="1">' + (ec.date ? 'Jusqu\'au ' + e(M.dateFR(ec.date)) : 'date non calculable') + '</div>' +
          '<button class="et-src warn" data-src="' + reg.items.length + '" data-averifier="1">' + e(M.A_VERIFIER) + ' : date calculée</button>';
        reg.items.push({ item: { sources: [] }, etat: { etat: 'a_verifier', libelle: M.A_VERIFIER, motif: ec.motif }, pourquoi: ec.motif, calcul: true });
      }
      cases += '<div class="et-fact" data-fait="' + F.cle + '"' + (it && it.a_revoir ? ' data-a-revoir="1"' : '') + '><div class="k">' + e(F.l) + tagRevoir(it) + '</div><div class="v">' + e(val) + '</div>' + (it ? reg.btn(it, F.l) : '<button class="et-src warn" data-src="' + reg.items.length + '" data-averifier="1">' + e(M.A_VERIFIER) + '</button>') + extra + '</div>';
      if (!it) reg.items.push({ item: { sources: [] }, etat: { etat: 'a_verifier', libelle: M.A_VERIFIER, motif: 'donnée non relevée par l\'analyse' }, pourquoi: F.l });
    }
    var ecarts = '';
    if (extras && extras.ecarts && extras.ecarts.length) {
      ecarts = '<div class="et-tbl" style="margin-top:12px"><table data-ecarts="1"><thead><tr><th>Comparaison avec la fiche AO</th><th>Dossier</th><th>Fiche</th><th>Résultat</th></tr></thead><tbody>' +
        extras.ecarts.map(function (x) {
          return '<tr data-ecart="' + x.champ + '"' + (x.ecart ? ' data-rouge="1"' : '') + '><td>' + e(x.libelle) + '</td><td' + (x.ecart ? ' class="et-ecart"' : '') + '>' + e(x.dossier) + '</td><td' + (x.ecart ? ' class="et-ecart"' : '') + '>' + e(x.fiche) + '</td><td>' +
            (x.ecart ? '<span class="et-tag bad">Écart : à corriger</span>' : (x.incomplet ? '<span class="et-tag neg">Incomplet : ' + e(M.A_VERIFIER) + '</span>' : '<span class="et-tag ok">Identique</span>')) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    return '<section class="et-card" data-section="synthese"><h2>Fiche synthèse</h2><div class="et-facts">' + cases + '</div>' + ecarts + '</section>';
  }
  function tagRevoir(it) { return it && it.a_revoir ? ' <span class="et-tag bad" data-a-revoir="1">À revoir (additif)</span>' : ''; }
  function carteClauses(r, reg) {
    var rows = (r.clauses || []).map(function (c) {
      var v = M.VERDICTS[c.verdict] || M.VERDICTS.A_SURVEILLER;
      return '<tr data-clause="' + e(c.cle) + '"' + (c.a_revoir ? ' data-a-revoir="1"' : '') + '><td>' + e(M.libelleDe(M.CLAUSES, c.cle)) + tagRevoir(c) + '</td><td>' + e(c.absent ? 'Absent du dossier' : c.valeur) + (c.pourquoi ? '<div class="et-note">' + e(c.pourquoi) + '</div>' : '') + '</td><td><span class="et-tag ' + v.c + '">' + v.l + '</span></td><td>' + reg.btn(c, c.pourquoi) + '</td></tr>';
    }).join('');
    return '<section class="et-card" data-section="clauses"><h2>Clauses qui comptent</h2><div class="et-tbl"><table><thead><tr><th>Clause</th><th>Ce que dit le dossier</th><th>Pour nous</th><th>Source</th></tr></thead><tbody>' + rows + '</tbody></table></div></section>';
  }
  function carteBordereau(r, extras, et) {
    if (et.type === 'pre') return '';
    var t = extras && extras.totaux;
    var arts = (r.bordereau && r.bordereau.articles) || [];
    if (!t || !arts.length) return '<section class="et-card" data-section="bordereau"><h2>Bordereau des prix</h2><p class="et-info">Aucun article relevé : ' + e(M.A_VERIFIER) + ' dans le DCE.</p></section>';
    var ecart = t.ecart == null ? 'estimation absente' : (t.ecart > 0 ? '+' : '') + String(t.ecart).replace('.', ',') + ' %';
    return '<section class="et-card" data-section="bordereau"><h2>Bordereau des prix <small>' + arts.length + ' articles, au format du kit AO</small></h2><div class="et-bord">' +
      '<div><div class="k">Estimation du maître d\'ouvrage</div><div class="v">' + (t.estimation != null ? e(M.montantFR(t.estimation)) + ' DH TTC' : 'non renseignée') + '</div></div>' +
      '<div><div class="k">Notre prix, marge ' + Math.round(((arts[0] && arts[0].marge) || 0.3) * 100) + ' %</div><div class="v">' + e(M.montantFR(t.ttc)) + ' DH TTC</div></div>' +
      '<div><div class="k">Écart avec l\'estimation</div><div class="v ' + (t.ecart != null && t.ecart <= 0 ? 'd' : 'r') + '" data-ecart-bordereau="1">' + e(ecart) + '</div></div>' +
      '<div><div class="k">PA à confirmer</div><div class="v">' + t.sans_pa + ' article' + (t.sans_pa > 1 ? 's' : '') + '</div></div></div>' +
      '<p class="et-note">Les PA viennent des conditions d\'achat de l\'ERP (' + ((r.bordereau && r.bordereau.catalogue) || 0) + ' prix connus) et des bons de commande des marchés passés. ' +
      (t.sans_pa ? 'Les ' + t.sans_pa + ' articles sans prix connu sont marqués « à consulter » dans l\'Excel, et le total ne les compte pas.' : 'Tous les articles ont un PA estimé.') + '</p></section>';
  }
  /* Pièce produite par MP (DG 06/12/2026 : « ouvrir et vérifier un document rédigé ») : « Ouvrir » = aperçu dans MP pour un Word (téléchargement depuis
   * l'aperçu), affichage par le navigateur pour un PDF ; un Excel s'ouvre dans Excel, où les formules restent vivantes. */
  function boutonsPiece(type, libelle) {
    if (M.formatPiece(type) === 'xlsx') return '<button class="et-btn sm" data-fichier="' + e(type) + '">' + e(libelle || 'Ouvrir dans Excel') + '</button>';
    return '<button class="et-btn sm" data-apercu="' + e(type) + '">' + e(libelle || 'Ouvrir') + '</button>';
  }
  function tableDossier(d, reg, maintenant) {
    var lignes = lignesDossier(d, maintenant), c = M.compteursDossier(lignes);
    if (!lignes.length) return '<section class="et-card" data-section="dossier"><h2>Dossier de réponse</h2><p class="et-info">Aucune pièce relevée dans le RC : ' + e(M.A_VERIFIER) + '.</p></section>';
    var rows = '', cur = null;
    for (var i = 0; i < lignes.length; i++) {
      var L = lignes[i];
      if (L.dossier !== cur) { cur = L.dossier; rows += '<tr class="et-gr"><td colspan="4">' + e(M.libelleDe(M.DOSSIERS, cur)) + '</td></tr>'; }
      var st = M.ETATS_LIGNE[L.etat] || { l: L.etat, c: 'neg' };
      var act = '';
      if (L.origine === 'redige' || L.type === 'caution_provisoire') act = boutonsPiece(L.type, L.type === 'caution_provisoire' ? 'Lettre à la banque' : null);
      if (L.origine === 'propose') act = '<button class="et-btn sm" data-valider="' + e(L.type) + '">' + (L.type === 'references' ? 'Valider le choix' : 'Choisir les noms') + '</button>' + (L.etat === 'valide' || L.type === 'moyens_humains_techniques' ? ' ' + boutonsPiece(L.type) : '');
      if (L.origine === 'coffre') act = L.action ? '<button class="et-btn sm" data-coffre="' + e(L.type) + '">' + e(L.action) + '</button>' : (L.coffreId ? '<button class="et-btn sm" data-voir-coffre="' + e(L.coffreId) + '">Voir</button>' : '');
      rows += '<tr data-piece="' + e(L.type) + '" data-etat="' + e(L.etat) + '"' + (L.a_revoir ? ' data-a-revoir="1"' : '') + '><td>' + e(L.piece) + tagRevoir(L) + (L.precision ? '<div class="et-note">' + e(L.precision) + '</div>' : '') + '<br>' + reg.btn(L, 'Pièce exigée par le RC') + '</td><td>' + e(L.detail || '') + '</td><td><span class="et-tag ' + st.c + '">' + e(st.l) + '</span></td><td>' + act + '</td></tr>';
    }
    /* DG 20/12/2026 : le dossier n'est « prêt » que sans pièce à vérifier, expirée, à obtenir ni à compléter ; les bloquantes sont nommées. */
    var P = M.dossierPret(lignes);
    var pret = P.pret ? '<div class="et-info" data-dossier-pret="1"><b>Dossier prêt</b> : aucune pièce à vérifier, expirée, à obtenir ni à compléter.</div>'
      : '<div class="et-alerte" data-dossier-pret="0"><b>Dossier non prêt : ' + P.bloquantes.length + ' pièce' + (P.bloquantes.length > 1 ? 's' : '') + ' bloquante' + (P.bloquantes.length > 1 ? 's' : '') + '</b> — ' + P.bloquantes.map(function (b) { return e(b.piece) + ' (' + e(b.libelle) + ')'; }).join(' · ') + '</div>';
    return '<section class="et-card" data-section="dossier"><h2>Dossier de réponse <small>toutes les pièces exigées par le RC</small></h2>' + pret + '<div class="et-cov" data-compteurs="1">' +
      '<div><b data-c="exigees">' + c.exigees + '</b><span>pièces exigées par le RC</span></div><div class="g"><b data-c="pretes">' + c.pretes + '</b><span>prêtes (rédigées ou jointes)</span></div>' +
      '<div class="a"><b data-c="a_completer">' + c.a_completer + '</b><span>à compléter, signer ou envoyer</span></div><div class="a"><b data-c="a_verifier">' + c.a_verifier + '</b><span>à vérifier (validité, lecture IA, rapprochement)</span></div><div class="r"><b data-c="manquantes">' + c.manquantes + '</b><span>manquantes ou expirées</span></div></div>' +
      '<div class="et-tbl"><table><thead><tr><th>Pièce exigée</th><th>Ce que MP prépare</th><th>État</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      (c.sans_objet ? '<p class="et-note" data-sans-objet="' + c.sans_objet + '">' + c.sans_objet + ' ligne(s) hors compteurs : cas particuliers sans objet pour Neurones (groupement, concurrent étranger…) ou pièce que le RC n\'exige pas. Elles restent affichées.</p>' : '') +
      '<p class="et-note">Trois origines : MP rédige (modèles, mémoire, planning, financier), MP joint depuis le coffre des documents de la société en vérifiant la validité à la date de dépôt, ou MP signale ce que seul quelqu\'un peut produire (qualification, signatures, banque). Rien n\'est déposé sans relecture.</p>' +
      '<div class="et-btns" style="margin-top:10px"><button class="et-btn pri" data-fichier="dossier">Télécharger le dossier complet (zip)</button><button class="et-btn" data-fichier="moyens_humains_techniques">Moyens humains et techniques (Word)</button></div></section>';
  }
  /* Kit AO (DG 04/12/2026, méthode Kénitra) : jalons CPS, notation et seuil, éviction, marques imposées, exigences de l'offre, hypothèses, risques. */
  function carteKit(r, reg) {
    function tbl(attr, entetes, items, ligne) {
      if (!items || !items.length) return '<p class="et-note" data-' + attr + '-vide="1">Rien de relevé dans le dossier sur ce point : ' + e(M.A_VERIFIER) + '.</p>';
      return '<div class="et-tbl"><table><thead><tr>' + entetes.map(function (h) { return '<th>' + e(h) + '</th>'; }).join('') + '<th>Source</th></tr></thead><tbody>' +
        items.map(function (it) { return '<tr data-' + attr + '="1"' + (it.a_revoir ? ' data-a-revoir="1"' : '') + '>' + ligne(it).map(function (c, ci) { return '<td>' + e(c) + (ci === 0 ? tagRevoir(it) : '') + '</td>'; }).join('') + '<td>' + reg.btn(it, entetes[0]) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    }
    var tot = M.totalNotation(r.notation);
    var h = '<section class="et-card" data-section="kit"><h2>Ce que le dossier impose <small>jalons, notation, éviction, marques, contenu de l\'offre</small></h2>';
    h += '<h3>Jalons contractuels du CPS</h3>' + tbl('jalon', ['Jalon', 'Échéance', 'Sanction', 'Article'], r.jalons, function (j) { return [j.libelle, j.echeance, j.sanction || 'aucune mentionnée', j.article || M.A_VERIFIER]; });
    h += '<h3>Notation de l\'offre technique' + (tot != null ? ' <small>' + tot + ' points</small>' : '') + '</h3>' + tbl('notation', ['Critère', 'Points', 'Barème', 'Article'], r.notation, function (n) { return [n.critere, n.points != null ? String(n.points) : (n.points_texte || 'non chiffré'), n.bareme, n.article || M.A_VERIFIER]; });
    h += '<p data-seuil="' + (r.seuil ? '1' : '0') + '"><b>Seuil éliminatoire :</b> ' + (r.seuil ? e(r.seuil.valeur) + ' ' + reg.btn(r.seuil, 'Seuil éliminatoire') : 'aucun seuil relevé : ' + e(M.A_VERIFIER)) + '</p>';
    h += '<h3>Critères d\'éviction</h3>' + tbl('eviction', ['Critère', 'Exigence du dossier', 'Article'], r.eviction, function (x) { return [x.critere, x.exigence, x.article || M.A_VERIFIER]; });
    h += '<h3>Marques, normes et certifications imposées</h3>' + tbl('marque', ['Équipement', 'Imposé', 'Équivalence', 'Article'], r.marques, function (m) { return [m.equipement, m.imposee, M.libelleEquivalent(m), m.article || M.A_VERIFIER]; });
    h += '<h3>Contenu exigé de l\'offre technique et forme du pli</h3>' + tbl('exigence', ['Exigence', 'Détail', 'Article'], r.exigences, function (x) { return [x.document, x.detail, x.article || M.A_VERIFIER]; });
    h += '<h3>Hypothèses à confirmer avant de chiffrer</h3>' + tbl('assomption', ['Hypothèse', 'Pourquoi le dossier ne tranche pas', 'Article'], r.assomptions, function (a) { return [a.hypothese, a.motif, a.article || M.A_VERIFIER]; });
    h += '<h3>Risques et parades</h3>' + tbl('risque', ['Type', 'Risque', 'Parade', 'Article'], r.risques, function (x) { return [M.RISQUE_TYPES[x.type] || x.type, x.risque, x.parade, x.article || M.A_VERIFIER]; });
    return h + '</section>';
  }
  function carteQuestions(r, extras, reg) {
    var qs = r.questions || [];
    var avant = extras && extras.eclaircissements && extras.eclaircissements.date ? ' <small>avant le ' + e(M.dateFR(extras.eclaircissements.date)) + ' (' + e(M.A_VERIFIER) + ')</small>' : '';
    if (!qs.length) return '<section class="et-card" data-section="questions"><h2>Questions à poser au maître d\'ouvrage' + avant + '</h2><p class="et-note">Aucune question relevée.</p></section>';
    return '<section class="et-card" data-section="questions"><h2>Questions à poser au maître d\'ouvrage' + avant + '</h2>' + qs.map(function (q) {
      return '<div class="et-q" data-question="1">' + e(q.question) + '<div class="why">' + e(q.motif) + ' ' + reg.btn(q, q.motif) + '</div></div>';
    }).join('') + '<button class="et-btn" data-action="copier-questions">Copier les questions</button></section>';
  }
  /* Pièce du DCE (DG 06/12/2026) : PDF, image ou texte s'ouvrent dans le navigateur (à la page citée) ; les autres formats se téléchargent. */
  var FORMATS_AFFICHABLES = ['pdf', 'jpg', 'jpeg', 'png', 'gif', 'txt'];
  function boutonDce(fichier, page, libelle) {
    var voir = FORMATS_AFFICHABLES.indexOf(String(fichier).toLowerCase().split('.').pop()) >= 0;
    return '<button class="et-btn sm" data-dce-fichier="' + e(fichier) + '"' + (voir && page ? ' data-dce-page="' + (+page) + '"' : '') + '>' + e(libelle || (voir ? (page ? 'Ouvrir à la page ' + page : 'Ouvrir') : 'Télécharger')) + '</button>';
  }
  function panneauSource(d, reg, sel) {
    var et = d.courante, fichiers = (et && et.dce && et.dce.fichiers) || [];
    var liste = fichiers.map(function (f) {
      var l = f.lecture === 'texte' ? (f.pages_total ? f.pages_total + ' pages, texte lu' : 'texte lu') : (f.lecture === 'ocr' ? (f.pages_total ? f.pages_total + ' pages, ' : '') + 'lu par OCR' : (f.lecture === 'tableur' ? 'tableur lu' : 'non étudié : ' + (f.motif_lecture || 'motif non renseigné')));
      return '<li><span>' + e(M.LIBELLES_CLASSES[f.classe] || f.classe) + ' — ' + e(String(f.fichier).split('/').pop()) + '</span><span>' + e(l) + '</span></li>';
    }).join('');
    var corps = '<div class="et-docline" data-source-doc="1">Cliquez sur une référence pour afficher l\'extrait exact du dossier.</div>';
    var titre = '';
    var x = sel != null ? reg.items[sel] : null;
    if (x) {
      var s = x.item && x.item.sources && x.item.sources[0];
      if (s) {
        titre = x.etat.libelle;
        corps = '<div class="et-docline" data-source-doc="1">' + e(M.LIBELLES_CLASSES[s.classe] || s.classe) + ' · ' + e(String(s.fichier).split('/').pop()) + (s.page ? ' · page ' + s.page : '') + (s.feuille ? ' · feuille ' + e(s.feuille) + ', ligne ' + s.ligne : '') + ' ' + boutonDce(s.fichier, s.feuille ? null : s.page) + '</div>' +
          '<div class="et-excerpt" data-extrait="1">' + (s.avant ? e(s.avant) : '') + '<mark>' + e(s.extrait) + '</mark>' + (s.apres ? e(s.apres) : '') + '</div>' +
          (x.item.sources.length > 1 ? '<div class="et-why">' + (x.item.sources.length - 1) + ' autre(s) extrait(s) cité(s) : ' + x.item.sources.slice(1).map(function (o) { return '« ' + e(o.extrait) + ' »' + (o.page ? ' (p. ' + o.page + ')' : ''); }).join(' ; ') + '</div>' : '');
      } else {
        titre = M.A_VERIFIER;
        corps = '<div class="et-docline" data-source-doc="1">Aucun extrait cité</div><div class="et-excerpt" data-extrait="1">' + e(x.etat.motif || 'aucune citation exacte') + '</div>';
      }
      if (x.pourquoi) corps += '<div class="et-why"><b>Pourquoi c\'est signalé :</b> ' + e(x.pourquoi) + '</div>';
    }
    return '<aside class="et-card et-aside" aria-live="polite" data-panneau-source="1"><h2>Source <small>' + e(titre) + '</small></h2>' + corps + '<ul class="et-files">' + liste + '</ul></aside>';
  }

  function ongletBordereau(d, reg) {
    var r = (d.courante && d.courante.resultat) || {}, b = r.bordereau || {}, arts = b.articles || [], t = d.extras && d.extras.totaux;
    if (!arts.length) return '<section class="et-card"><h2>Bordereau</h2><p class="et-info">Aucun article relevé.</p></section>';
    var rows = '', sec = null;
    for (var i = 0; i < arts.length; i++) {
      var a = arts[i];
      if (a.section && a.section !== sec) { sec = a.section; rows += '<tr class="et-gr"><td colspan="10">' + e(sec) + '</td></tr>'; }
      var pu = M.prixVente(a.pa, a.marge, a.coef_pa);
      rows += '<tr data-article="' + e(a.num) + '"><td>' + e(a.num) + '</td><td>' + e(a.designation) + '</td><td data-produit="' + (a.marque && a.reference ? '1' : '0') + '">' + (a.marque || a.reference ? e([a.marque, a.reference].filter(Boolean).join(' — ')) : '<span class="et-tag neg">à compléter</span>') + '</td><td>' + e(a.unite || 'non renseignée') + '</td><td class="n">' + e(String(a.quantite).replace('.', ',')) + '</td>' +
        '<td class="n' + (a.pa_source === 'ia' ? ' et-pa-ia" data-pa-ia="1' : '') + '">' + (a.pa != null ? e(M.montantFR(a.pa)) : '<span class="et-tag neg">à consulter</span>') + '</td><td>' + e(a.pa_origine || 'aucun PA connu') + '</td><td class="n">' + Math.round((a.marge == null ? 0.3 : a.marge) * 100) + ' %</td>' +
        '<td class="n">' + (pu != null ? e(M.montantFR(pu)) : 'non chiffré') + '</td><td>' + reg.btn(a, 'Article du bordereau') + '</td></tr>';
    }
    var tot = t ? '<tr><td colspan="8" class="n"><b>Total HT</b></td><td class="n"><b>' + e(M.montantFR(t.ht)) + '</b></td><td></td></tr><tr><td colspan="8" class="n">TVA 20 %</td><td class="n">' + e(M.montantFR(t.tva)) + '</td><td></td></tr>' +
      '<tr data-ttc="1"><td colspan="8" class="n"><b>Total TTC</b></td><td class="n"><b>' + e(M.montantFR(t.ttc)) + '</b></td><td data-ecart-ttc="1"><b>Écart avec l\'estimation : ' + (t.ecart == null ? 'estimation absente' : (t.ecart > 0 ? '+' : '') + String(t.ecart).replace('.', ',') + ' %') + '</b></td></tr>' : '';
    /* Kit AO (DG 05/12/2026) : étude prête sans marques ni références (antérieure au kit, ou second lot refusé) → complément à la demande. */
    var c0 = d.courante || {}, confc = c0.conformite || {}, nbSans = arts.filter(function (x) { return !x.marque && !x.reference; }).length;
    var sansProduits = c0.statut === 'prete' && c0.type !== 'pre' && nbSans > 0;
    var coupes = (c0.coupures || []).length ? ' Réponse(s) de l\'IA coupée(s) par la limite de sortie : ' + e(c0.coupures.join(', ')) + '.' : '';
    var compl = sansProduits ? '<p class="et-info" data-completer="1" data-sans-produit="' + nbSans + '">' + nbSans + ' article(s) sur ' + arts.length + ' sans marque, référence ni prix d\'achat' + (confc.refus ? ' — non demandés : ' + e(confc.refus) : '') + '.' + coupes + ' <button class="et-btn" data-action="completer">Compléter par l\'IA (ces articles seulement)</button></p>' : '';
    var excl = (b.exclues || []).length ? '<p class="et-note">Feuilles non retenues : ' + b.exclues.map(function (x) { return e(x.feuille) + ' (' + e(x.motif) + ')'; }).join(' ; ') + '.</p>' : '';
    return '<section class="et-card" data-section="bordereau-detail"><h2>Bordereau des prix <small>' + arts.length + ' articles · ' + (b.origine === 'tableur' ? 'lu dans le tableur du DCE' : 'relevé par l\'analyse') + '</small></h2>' + compl + excl +
      '<div class="et-tbl"><table><thead><tr><th>N°</th><th>Désignation</th><th>Unité</th><th>Quantité</th><th>PA HT</th><th>Origine du PA</th><th>Marge</th><th>PU vente HT</th><th>Source</th></tr></thead><tbody>' + rows + tot + '</tbody></table></div>' +
      '<p class="et-note">La marge se modifie article par article dans l\'Excel, où les formules restent vivantes.</p><div class="et-btns"><button class="et-btn pri" data-fichier="bordereau">Ouvrir le bordereau dans Excel</button></div></section>';
  }
  /* Dialogue avec l'IA (DG 05/12/2026) : fil des échanges, propositions à cocher, zone de saisie. Rien ne s'écrit sans « Appliquer ». */
  function ongletDialogue(d, etat) {
    var et = d.courante;
    if (!et || et.statut !== 'prete') return '<section class="et-card" data-section="dialogue"><h2>Dialogue avec l\'IA</h2><p class="et-note">Le dialogue s\'ouvre quand l\'étude est prête.</p></section>';
    var D = etat.dialogue, msgs = (D && D.messages) || [], fil = '';
    if (!D && !etat.dialogueErreur) fil = '<p class="et-note">Chargement du fil…</p>';
    if (etat.dialogueErreur) fil = '<p class="et-info">Fil non chargé : ' + e(etat.dialogueErreur) + '</p>';
    if (D && !msgs.length) fil = '<p class="et-note">Aucun échange pour l\'instant. Exemples : « Montre-moi l\'avis d\'appel d\'offres », « Où est le CPS ? », « Remplace la marque de l\'article 1.1.5.1 par Schneider et justifie », « Ajoute un paragraphe sur la maintenance au chapitre 8 », « Quels articles n\'ont pas de prix d\'achat ? », « Que dit le décret des marchés publics sur la caution provisoire ? ».</p>';
    for (var i = 0; i < msgs.length; i++) {
      var m = msgs[i];
      if (m.role === 'utilisateur') { fil += '<div class="et-dlg et-dlg-u" data-dlg="utilisateur"><div class="et-dlg-meta">' + e(m.par || 'vous') + ' · ' + e(M.dateFR(String(m.le || '').slice(0, 10))) + ' ' + e(String(m.le || '').slice(11, 16)) + '</div><div>' + e(m.texte).replace(/\n/g, '<br>') + '</div></div>'; continue; }
      if (m.etat === 'echec') { fil += '<div class="et-dlg et-dlg-ia" data-dlg="echec"><div class="et-dlg-meta">IA · échec</div><div class="et-info">' + e(m.motif || 'échec sans motif') + '</div></div>'; continue; }
      var props = m.propositions || [], dejaAppl = (m.appliquees || []).length, lp = '';
      for (var p = 0; p < props.length; p++) lp += '<label class="et-dlg-prop"><input type="checkbox" class="et-dlg-ck" data-i="' + p + '"' + (dejaAppl ? ' disabled' : ' checked') + '> ' + e(M.libelleModification(props[p])) + '</label>';
      var docs = m.documents || [], ld = '';
      for (var dd = 0; dd < docs.length; dd++) ld += docs[dd].type === 'dce' ? boutonDce(docs[dd].fichier, docs[dd].page, docs[dd].libelle || String(docs[dd].fichier).split('/').pop()) : boutonsPiece(docs[dd].piece, docs[dd].libelle || docs[dd].nom || docs[dd].piece);
      var ecDocs = (m.documents_ecartes || []).length ? '<p class="et-note">Non ouvrable : ' + m.documents_ecartes.map(function (x) { return e(x.motif); }).join(' ; ') + '.</p>' : '';
      var bilan = dejaAppl ? '<p class="et-note">' + dejaAppl + ' modification(s) appliquée(s)' + ((m.ecartees || []).length ? ' ; écartées : ' + m.ecartees.map(function (x) { return e(x.motif); }).join(' ; ') : '') + '.</p>' : (props.length ? '<div class="et-btns"><button class="et-btn pri" data-appliquer="' + i + '">Appliquer les modifications cochées</button></div>' : '');
      fil += '<div class="et-dlg et-dlg-ia" data-dlg="ia"><div class="et-dlg-meta">IA · ' + e(m.modele || '') + ' · ' + (m.cout_usd != null ? e(String(m.cout_usd.toFixed ? m.cout_usd.toFixed(3) : m.cout_usd)) + ' USD' : 'coût non relevé') + (m.coupe ? ' · <b>réponse coupée par la limite de sortie</b>' : '') + ((m.lectures || []).length ? ' · a lu : ' + m.lectures.map(function (l) { return e(String(l.fichier || '?').split('/').pop()) + (l.pages ? ' p. ' + e(l.pages) : '') + (l.recherche ? ' (« ' + e(l.recherche) + ' »)' : '') + (l.motif ? ' — ' + e(l.motif) : ''); }).join(', ') : '') + '</div><div>' + e(m.texte || '').replace(/\n/g, '<br>') + '</div>' + (props.length ? '<div class="et-dlg-props" data-props="' + props.length + '">' + lp + '</div>' : '') + bilan + (docs.length ? '<div class="et-dlg-docs" data-dlg-docs="' + docs.length + '">' + ld + '</div>' : '') + ecDocs + '</div>';
    }
    var attente = etat.dialogueEnCours ? '<p class="et-note" data-dlg-attente="1">' + e(etat.dialogueAttente || 'Réponse en cours (jusqu\'à 40 s)…') + '</p>' : '';
    return '<section class="et-card" data-section="dialogue"><h2>Dialogue avec l\'IA <small>sur cette étude : questions, modifications, ajouts</small></h2>' +
      '<p class="et-note">L\'IA répond à toute question : sur cette étude (fiche, faits, clauses, bordereau, mémoire, et le texte des documents du DCE : avis, RC, CPS, bordereau dans la limite fixée dans Paramètres, le reste lu à la demande), sur MP (où sont les fichiers, comment faire), sur le métier. Elle peut ouvrir pour vous un fichier du DCE ou une pièce du dossier : les boutons apparaissent sous sa réponse. Elle propose ; rien ne change dans l\'étude avant « Appliquer ». Chaque modification appliquée est journalisée. Coût du fil : ' + (D ? e(String((D.cout_usd || 0).toFixed ? (D.cout_usd || 0).toFixed(2) : D.cout_usd)) : '0') + ' USD, compté dans le plafond de l\'étude.</p>' +
      '<div class="et-dlg-fil">' + fil + attente + '</div>' +
      '<div class="et-dlg-saisie"><textarea id="et-dlg-texte" rows="3" maxlength="4000" placeholder="Une question, une modification, un fichier à ouvrir…"' + (etat.dialogueEnCours ? ' disabled' : '') + '></textarea><button class="et-btn pri" data-action="dialoguer"' + (etat.dialogueEnCours ? ' disabled' : '') + '>Envoyer</button></div></section>';
  }
  function ongletDce(d) {
    var et = d.courante, fs = (et && et.dce && et.dce.fichiers) || [], ex = (et && et.dce && et.dce.ecartes) || [];
    if (!et || !et.dce) return '<section class="et-card"><h2>Fichiers du DCE</h2><p class="et-note">Le DCE n\'a pas encore été déplié par une étude.</p></section>';
    var rows = fs.map(function (f) {
      var l = f.lecture === 'texte' ? 'Texte lu' : (f.lecture === 'ocr' ? 'Lu par OCR' : (f.lecture === 'tableur' ? 'Tableur lu' : 'Non lu'));
      return '<tr><td>' + e(M.nomFichierLisible(f.fichier)) + '</td><td>' + e(M.LIBELLES_CLASSES[f.classe] || f.classe) + '<div class="et-note">' + e(f.motif_classe || '') + '</div></td><td>' + e(l) + (f.motif_lecture ? '<div class="et-note">' + e(f.motif_lecture) + '</div>' : '') + '</td><td class="n">' + (f.pages_total || 'sans pagination') + '</td><td>' + boutonDce(f.fichier) + '</td></tr>';
    }).join('');
    var exr = ex.map(function (x) { return '<tr><td>' + e(M.nomFichierLisible(x.chemin)) + '</td><td colspan="4">Écarté : ' + e(x.motif) + '</td></tr>'; }).join('');
    return '<section class="et-card" data-section="dce"><h2>Fichiers du DCE <small>' + fs.length + ' lus · ' + ex.length + ' écartés</small></h2><div class="et-tbl"><table><thead><tr><th>Fichier</th><th>Classement</th><th>Lecture</th><th>Pages</th><th>Pièce</th></tr></thead><tbody>' + rows + exr + '</tbody></table></div><p class="et-note">Copie privée des pièces faite au lancement de l\x27étude : elle reste disponible après l\x27effacement du DCE de la veille (30 jours). Les PDF s\x27ouvrent dans le navigateur, à la page citée depuis l\x27étude.</p></section>';
  }

  /* Écran complet. d = réponse de /api/etudes ; etat = { onglet, sel } ; renvoie { html, reg }. */
  function htmlEtude(d, etat, maintenant) {
    etat = etat || {};
    var reg = new Reg(), onglet = etat.onglet || 'etude', et = d.courante;
    var corps = '';
    var pret = et && et.statut === 'prete';
    if (onglet === 'etude') {
      if (pret) {
        var r = et.resultat || {};
        corps = carteAvis(r, reg) + carteSynthese(r, d.extras, reg) + carteClauses(r, reg) + (et.type === 'pre' ? '' : carteKit(r, reg)) + carteBordereau(r, d.extras, et) + (et.type === 'pre' ? '' : tableDossier(d, reg, maintenant)) + carteQuestions(r, d.extras, reg);
      }
    } else if (onglet === 'bordereau') corps = pret ? ongletBordereau(d, reg) : '';
    else if (onglet === 'dossier') corps = pret && et.type !== 'pre' ? tableDossier(d, reg, maintenant) : (pret ? '<section class="et-card"><p class="et-note">Pré-étude : le dossier de réponse se prépare avec l\'étude complète.</p></section>' : '');
    else if (onglet === 'dce') corps = ongletDce(d);
    else if (onglet === 'dialogue') corps = ongletDialogue(d, etat);
    var html = cssTag() + '<div class="et-wrap" data-ecran="etude">' + enTete(d, onglet, maintenant) + barreEtat(d, maintenant) +
      (corps ? '<div class="et-grid"><div class="et-col">' + corps + '</div>' + panneauSource(d, reg, etat.sel) + '</div>' : '') + '</div>';
    return { html: html, reg: reg };
  }

  /* ---------- Documents de la société ---------- */
  /* ---------- Documents de la société (coffre) : demande d'Imane 03/12/2026 — nom du fichier, Modifier / Annuler, lecture IA des dates ---------- */
  function ligneVersion(d, x) {
    var s = 'v' + x.v + ' déposée le ' + e(M.dateFR((x.depose_le || '').slice(0, 10))) + ' — ' + e(M.nomFichierVersion(x)) + (x.date_validite ? ', valide jusqu\'au ' + e(M.dateFR(x.date_validite)) : '');
    var voir = ' <button class="et-btn sm" data-voir-coffre="' + e(d.id) + '" data-v="' + x.v + '">Voir</button>';
    if (x.annulee) return '<span data-version-annulee="' + x.v + '"><s>' + s + '</s> <span class="et-tag bad">Annulée le ' + e(M.dateFR((x.annulee.le || '').slice(0, 10))) + '</span> ' + e(x.annulee.motif || 'motif non enregistré') + voir + '</span>';
    return s + voir + ' <button class="et-btn sm" data-annuler-version="' + e(d.id) + '" data-v="' + x.v + '">Annuler cette version</button>';
  }
  function blocIa(d, v, opts) {
    if (!v) return '';
    var a = v.analyse, b = function (lib, attrs) { return ' <button class="et-btn sm" ' + attrs + '>' + lib + '</button>'; };
    var relire = b('Lire les dates par l\'IA', 'data-lire-ia="' + e(d.id) + '" data-v="' + v.v + '"');
    if (!a) return opts.analyse_ia && M.LISIBLE_IA[v.ext] ? '<div class="et-note" data-ia="aucune">Dates non relues par l\'IA.' + relire + '</div>' : '';
    if (a.etat === 'en_attente') return '<div class="et-note" data-ia="en_attente">Lecture des dates par l\'IA en attente…' + relire + '</div>';
    if (a.etat !== 'lue') return '<div class="et-note" data-ia="' + e(a.etat) + '">Lecture IA : ' + e(a.motif || a.etat) + (a.etat === 'echec' || a.etat === 'refusee' ? relire : '') + '</div>';
    var ec = M.ecartsLectureCoffre(v), conf = a.confiance ? ' (confiance ' + e(a.confiance) + ')' : '', out = '';
    out += ec.map(function (x) {
      return '<div class="et-note" data-ia="ecart" data-champ="' + x.champ + '">Écart sur la ' + e(M.libelleChampCoffre(x.champ)) + ' : saisie ' + e(M.dateFR(x.saisie)) + ', l\'IA a lu ' + e(M.dateFR(x.lue)) + conf + '.' +
        b('Appliquer la date lue', 'data-confirmer-ia="' + e(d.id) + '" data-v="' + v.v + '" data-champ="' + x.champ + '"') + b('Garder la date saisie', 'data-garder-saisie="' + e(d.id) + '" data-v="' + v.v + '"') + '</div>';
    }).join('');
    /* DG 20/12/2026 : ce que l'IA a lu est une PROPOSITION ; rien n'entre sur la fiche sans « Confirmer ». */
    out += M.propositionsIa(v).map(function (p) {
      return '<div class="et-note" data-ia="proposition" data-champ="' + p.champ + '">L\'IA propose la ' + e(M.libelleChampCoffre(p.champ)) + ' : <b>' + e(M.valeurProposee(p)) + '</b>' + conf + ' — à confirmer, rien n\'est acquis sans votre accord.' +
        b('Confirmer', 'data-confirmer-ia="' + e(d.id) + '" data-v="' + v.v + '" data-champ="' + p.champ + '"') + b('Saisir autrement', 'data-modifier-coffre="' + e(d.id) + '"') + '</div>';
    }).join('');
    if (out) return out;
    if (!a.date_validite) return '<div class="et-note" data-ia="sans_date">L\'IA n\'a pas trouvé de date de fin de validité sur ce document' + conf + (a.resume ? ' : ' + e(a.resume) : '') + '.</div>';
    return '<div class="et-note" data-ia="lue">Lu par l\'IA' + conf + ' : ' + e(a.type_detecte || 'document') + (a.emetteur ? ', ' + e(a.emetteur) : '') + ', fin de validité ' + e(M.dateFR(a.date_validite)) + ' (confirmée).</div>';
  }
  function htmlCoffre(docs, maintenant, filtre, opts) {
    opts = opts || {};
    var jours = opts.rappel_jours == null ? M.COFFRE_RAPPEL_JOURS : opts.rappel_jours;
    var auj = new Date(maintenant || Date.now()).toISOString().slice(0, 10);
    var actifs = (docs || []).filter(function (d) { return !d.archive; }), annules = (docs || []).filter(function (d) { return !!d.archive; });
    var al = M.alertesCoffre(actifs, auj, jours, opts.regles);
    var alertes = al.length ? '<div class="et-alerte" data-a-traiter="' + al.length + '"><b>À traiter : ' + al.length + ' document' + (al.length > 1 ? 's' : '') + ' expiré' + (al.length > 1 ? 's' : '') + ', expirant sous ' + jours + ' jours, ou à validité à renseigner.</b><ul style="margin:6px 0 0 18px;padding:0">' +
      al.map(function (a) { return '<li data-genre="' + e(a.genre || '') + '">' + e(a.libelle) + ' — ' + e(a.texte) + '</li>'; }).join('') + '</ul></div>' : '<div class="et-info" data-a-traiter="0">Aucun document n\'expire dans les ' + jours + ' jours ; toutes les validités sont renseignées.</div>';
    var parType = {};
    for (var i = 0; i < actifs.length; i++) { var t = actifs[i].type || 'autre'; (parType[t] = parType[t] || []).push(actifs[i]); }
    var rows = '';
    for (var k = 0; k < M.COFFRE_TYPES.length; k++) {
      var T = M.COFFRE_TYPES[k];
      if (filtre && filtre !== T.cle) continue;
      if (T.cle === 'attestation_reference') continue; /* section compacte dédiée, plus bas */
      var ds = parType[T.cle] || [];
      if (!ds.length) { rows += '<tr data-type="' + T.cle + '"><td>' + e(T.l) + '</td><td colspan="3"><span class="et-tag bad">Absent du coffre</span></td><td><button class="et-btn sm" data-deposer="' + T.cle + '">Déposer</button></td></tr>'; continue; }
      for (var j = 0; j < ds.length; j++) {
        var d = ds[j], v = M.versionCourante(d), st = M.etatPieceCoffre(d, null, auj, opts.regles);
        var dv = st.validite && st.validite.date, bientot = dv && M.ajouterJours(auj, jours) >= dv && !st.rouge;
        var tag = st.rouge ? 'bad' : (bientot || st.verifier ? 'neg' : 'ok');
        var hist = (d.versions || []).slice().reverse().map(function (x) { return ligneVersion(d, x); }).join('<br>');
        var fichier = v ? '<div class="et-note" data-fichier-nom="1">Fichier : ' + e(M.nomFichierVersion(v)) + '</div>' : '<div class="et-note">Toutes les versions sont annulées : déposer une nouvelle version.</div>';
        rows += '<tr data-type="' + T.cle + '" data-coffre-etat="' + st.etat + '" data-coffre-id="' + e(d.id) + '"><td>' + e(T.l) + '</td><td><b>' + e(d.libelle || T.l) + '</b>' + (d.marche_ref ? '<div class="et-note">Marché ' + e(d.marche_ref) + '</div>' : '') + fichier + '</td>' +
          '<td>' + (v && v.date_emission && v.date_emission_source !== 'ia' ? 'Émis le ' + e(M.dateFR(v.date_emission)) : 'Date d\'émission non renseignée') + (v && v.emetteur && v.emetteur_source !== 'ia' ? ' par ' + e(v.emetteur) : '') + '<br><span class="et-tag ' + tag + '">' + e(st.libelle) + '</span>' + blocIa(d, v, opts) + '</td>' +
          '<td style="font-size:13px">' + hist + '</td><td style="min-width:170px"><div class="et-btns" style="flex-direction:column;align-items:stretch;white-space:nowrap"><button class="et-btn sm" data-modifier-coffre="' + e(d.id) + '">Modifier</button><button class="et-btn sm" data-nouvelle-version="' + e(d.id) + '">Nouvelle version</button><button class="et-btn sm" data-annuler-coffre="' + e(d.id) + '">Annuler le document</button></div></td></tr>';
      }
    }
    /* Attestations de bonne exécution (DG 04/12/2026 : 42 références scannées) : une ligne compacte par attestation, de la plus récente à la plus ancienne,
     * sans notion de validité (une attestation n'expire pas) ; gérées depuis « Références clients ». */
    var atts = (parType.attestation_reference || []).slice().sort(function (a, b) { var va = M.versionCourante(a), vb = M.versionCourante(b); var da = va && va.date_emission || '', db = vb && vb.date_emission || ''; if (da !== db) return da < db ? 1 : -1; return String(a.libelle || '').localeCompare(String(b.libelle || '')); });
    var sAtt = '<section class="et-card" data-attestations="' + atts.length + '"><h2>Attestations de bonne exécution <small>' + (atts.length ? atts.length + ' au coffre, une par référence, de la plus récente à la plus ancienne' : 'aucune au coffre') + ' — déposées et confirmées depuis « Références clients »</small></h2>' +
      (atts.length ? '<div class="et-tbl"><table><thead><tr><th>Émise le</th><th>Client</th><th>Marché n°</th><th>Fichier</th><th></th></tr></thead><tbody>' +
        atts.map(function (d) { var v = M.versionCourante(d); var client = String(d.libelle || '').replace(/^Attestation de bonne exécution\s*[—-]\s*/, '').replace(/\s*\(marché [^)]*\)\s*$/, ''); return '<tr data-type="attestation_reference" data-coffre-id="' + e(d.id) + '"><td style="white-space:nowrap">' + e(v && v.date_emission ? M.dateFR(v.date_emission) : 'non renseignée') + '</td><td>' + e(client || 'client à confirmer') + '</td><td>' + e(d.marche_ref || 'non renseigné') + '</td><td class="et-note" data-fichier-nom="1">' + e(v ? M.nomFichierVersion(v) : 'aucune version active') + '</td><td style="white-space:nowrap">' + (v ? '<button class="et-btn sm" data-voir-coffre="' + e(d.id) + '" data-v="' + v.v + '">Voir</button> ' : '') + '<button class="et-btn sm" data-modifier-coffre="' + e(d.id) + '">Modifier</button> <button class="et-btn sm" data-annuler-coffre="' + e(d.id) + '">Annuler</button></td></tr>'; }).join('') +
        '</tbody></table></div>' : '<p class="et-note">Scanner les attestations depuis « Références clients » : chacune entre ici et crée sa fiche de référence.</p>') + '</section>';
    var tAnn = '<div class="et-tbl"><table><thead><tr><th>Type</th><th>Document</th><th>Annulé le</th><th>Par</th><th>Motif</th><th></th></tr></thead><tbody>' +
      annules.map(function (d) { var an = d.annulation || {}; return '<tr data-annule="' + e(d.id) + '"><td>' + e(M.libelleDe(M.COFFRE_TYPES, d.type)) + '</td><td>' + e(d.libelle || M.libelleDe(M.COFFRE_TYPES, d.type)) + '</td><td>' + e(an.le ? M.dateFR(an.le.slice(0, 10)) : 'date non enregistrée') + '</td><td>' + e(an.par || 'non enregistré') + '</td><td>' + e(an.motif || 'motif non enregistré') + '</td><td><button class="et-btn sm" data-retablir-coffre="' + e(d.id) + '">Rétablir</button></td></tr>'; }).join('') +
      '</tbody></table></div>';
    var sa = annules.length ? '<section class="et-card" data-annules="' + annules.length + '"><h2>Documents annulés <small>gardés pour l\'historique, jamais joints à un dossier</small></h2>' + (annules.length > 10 ? '<details><summary style="cursor:pointer;font-size:14px">' + annules.length + ' documents annulés : afficher la liste</summary>' + tAnn + '</details>' : tAnn) + '</section>' : '<p class="et-note" data-annules="0">Aucun document annulé.</p>';
    return cssTag() + '<div class="et-wrap" data-ecran="coffre">' + alertes + '<section class="et-card"><h2>Documents de la société <small>coffre privé : liens de lecture valables 10 minutes, rien n\'est public</small></h2>' +
      '<div class="et-btns" style="margin-bottom:10px"><button class="et-btn pri" data-deposer="">Déposer un document</button>' + (filtre ? '<button class="et-btn" data-filtre-coffre="">Voir tous les types</button>' : '') + '</div>' +
      '<div class="et-tbl"><table><thead><tr><th>Type</th><th>Document</th><th>Validité</th><th>Versions</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="et-note">Ces pièces sont jointes au dossier de réponse, jamais envoyées avec l\'étude du DCE. ' + (opts.analyse_ia ? 'Au dépôt, l\'IA lit une fois le document (PDF, JPEG ou PNG, un appel séparé) et PROPOSE les dates et l\'organisme émetteur : rien n\'est acquis sans votre confirmation. ' : 'La lecture des dates par l\'IA est désactivée (Paramètres). ') + 'La validité de chaque type suit sa règle (Paramètres) : sans règle ni date confirmée, la pièce est « validité à renseigner » et le dossier d\'AO la marque « à vérifier ». ' +
      'Rappel de renouvellement ' + jours + ' jours avant la fin de validité, ici et sur le tableau de bord. Une pièce expirée ou qui expire avant la date de dépôt sort en rouge dans le dossier de l\'AO.</p></section>' + sAtt + sa + '</div>';
  }

  /* ---------- Référentiels de réponse (demande du DG 03/12/2026) : références clients, certifications des salariés ---------- */
  function montantOuVide(n) { return n == null ? 'non renseigné' : e(M.montantFR(n)) + ' DH'; }
  function boutonsImport(cle, opts) {
    opts = opts || {};
    return '<div class="et-btns" style="margin-bottom:10px"><button class="et-btn pri" data-' + cle + '-ajouter="1">' + (cle === 'ref' ? 'Ajouter une référence' : 'Ajouter une certification') + '</button>' +
      (cle === 'cert' ? '<button class="et-btn pri" data-ci="ouvrir">Importer des certificats</button>' : '') +
      (cle === 'ref' && opts.analyse_ia ? '<button class="et-btn pri" data-ref-scanner="1">Scanner des attestations (lecture par l\'IA)</button>' : '') +
      (cle === 'ref' ? '<button class="et-btn" data-telecharger-url="/api/references-tableau">Tableau des références (Word)</button>' : '') +
      '<button class="et-btn" data-' + cle + '-importer="1">Importer un tableau (Excel ou CSV)</button>' + (cle === 'cert' ? '<button class="et-btn" data-telecharger-url="/api/moyens-techniques">Moyens humains et techniques (Word)</button>' : '') +
      '<input class="fc" type="search" data-filtre-lignes="1" placeholder="Filtrer les lignes affichées" aria-label="Filtrer" style="max-width:320px;font-size:14px"></div>';
  }
  function sectionAnnulees(fiches, cle, libelleDe) {
    var an = (fiches || []).filter(function (f) { return !!f.archive; });
    if (!an.length) return '<p class="et-note" data-annules="0">Aucune fiche annulée.</p>';
    return '<section class="et-card" data-annules="' + an.length + '"><h2>Fiches annulées <small>gardées pour l\'historique, jamais proposées</small></h2><div class="et-tbl"><table><thead><tr><th>Fiche</th><th>Annulée le</th><th>Par</th><th>Motif</th><th></th></tr></thead><tbody>' +
      an.map(function (f) { var a = f.annulation || {}; return '<tr data-annule="1"><td>' + e(libelleDe(f)) + '</td><td>' + e(a.le ? M.dateFR(a.le.slice(0, 10)) : 'date non enregistrée') + '</td><td>' + e(a.par || 'non enregistré') + '</td><td>' + e(a.motif || 'motif non enregistré') + '</td><td><button class="et-btn sm" data-' + cle + '-retablir="' + e(f.id) + '">Rétablir</button></td></tr>'; }).join('') +
      '</tbody></table></div></section>';
  }
  /* Références clients : toutes les fiches actives, attestation de bonne exécution cherchée dans le coffre par référence du marché. */
  function htmlReferences(refs, coffre, maintenant, opts) {
    opts = opts || {};
    var actives = (refs || []).filter(function (r) { return !r.archive; });
    actives = M.trierReferencesRecentes(actives); /* de la plus récente à la plus ancienne (DG 03/12/2026) */
    var nbAtt = 0, aConfirmer = actives.filter(function (r) { return r.a_confirmer; }).length;
    var rows = actives.map(function (r) {
      var a = M.attestationDe(coffre, r.marche_ref, r.attestation_coffre_id || null); if (a.coffreId) nbAtt++;
      var att = a.coffreId ? '<span class="et-tag ' + (a.rouge ? 'bad' : 'ok') + '">' + (a.rouge ? 'Dans le coffre, expirée' : 'Dans le coffre') + '</span> <button class="et-btn sm" data-voir-coffre="' + e(a.coffreId) + '">Voir</button>'
        : (r.marche_ref ? '<span class="et-tag neg">Absente du coffre</span> <button class="et-btn sm" data-deposer-attestation="' + e(r.marche_ref) + '" data-client="' + e(r.client) + '">Déposer l\'attestation</button>' : '<span class="et-tag neg">Absente</span><div class="et-note">Saisir la référence du marché pour la rattacher à une attestation du coffre</div>');
      var periode = r.date_debut || r.date_fin ? '<div class="et-note">' + (r.date_debut ? 'Du ' + e(M.dateFR(r.date_debut)) : '') + (r.date_fin ? ' au ' + e(M.dateFR(r.date_fin)) : '') + '</div>' : '';
      var conf = r.a_confirmer ? '<div data-a-confirmer="1"><span class="et-tag neg">À confirmer : lue par l\'IA' + (r.lecture && r.lecture.confiance ? ', confiance ' + e(r.lecture.confiance) : '') + '</span>' + (r.lecture && r.lecture.etat && r.lecture.etat !== 'lue' ? '<div class="et-note">' + e(r.lecture.motif || r.lecture.etat) + '</div>' : '') + (r.lecture && r.lecture.resume ? '<div class="et-note">' + e(r.lecture.resume) + '</div>' : '') + ' <button class="et-btn sm" data-ref-confirmer="' + e(r.id) + '">Confirmer</button></div>' : (r.confirmation && r.confirmation.mode === 'automatique' ? '<div class="et-note" data-confirmation-auto="1">Confirmée automatiquement : lecture par l\'IA en confiance haute' + (r.confirmation.le ? ', le ' + e(M.dateFR(String(r.confirmation.le).slice(0, 10))) : '') + '</div>' : '');
      return '<tr data-reference="1"' + (r.a_confirmer ? ' data-reference-a-confirmer="1"' : '') + ' data-recherche="' + e(M.sansAccents([r.client, r.objet, r.marche_ref, r.annee, r.lieu, r.domaine].join(' '))) + '"><td><b>' + e(r.client) + '</b>' + (r.lieu ? '<div class="et-note">' + e(r.lieu) + '</div>' : '') + conf + '</td>' +
        '<td>' + e(r.objet) + (r.domaine ? '<div class="et-note">' + e(r.domaine) + '</div>' : '') + (r.remarque ? '<div class="et-note">' + e(r.remarque) + '</div>' : '') + '</td><td>' + e(r.marche_ref || 'non renseignée') + '</td>' +
        '<td class="n">' + (r.annee ? e(r.annee) : 'non renseignée') + periode + '</td><td class="n">' + montantOuVide(r.montant) + '</td><td>' + att + '</td>' +
        '<td style="min-width:120px"><div class="et-btns" style="flex-direction:column;align-items:stretch;white-space:nowrap"><button class="et-btn sm" data-ref-modifier="' + e(r.id) + '">Modifier</button><button class="et-btn sm" data-ref-annuler="' + e(r.id) + '">Annuler</button></div></td></tr>';
    }).join('');
    var corps = actives.length ? '<div class="et-tbl"><table><thead><tr><th>Client</th><th>Objet</th><th>Référence du marché</th><th>Année</th><th>Montant TTC</th><th>Attestation de bonne exécution</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      : '<div class="et-info" data-vide="1">Aucune référence enregistrée. Ajoutez-les une à une, ou importez le tableau des références de la société (Excel ou CSV : colonnes Client et Objet au moins, puis référence du marché, année, montant, lieu, domaine).</div>';
    return cssTag() + '<div class="et-wrap" data-ecran="references"><section class="et-card"><h2>Références clients <small>' + actives.length + ' référence' + (actives.length > 1 ? 's' : '') + ', ' + nbAtt + ' avec attestation dans le coffre</small></h2>' + boutonsImport('ref', opts) + corps +
      (aConfirmer ? '<div class="et-info" data-nb-a-confirmer="' + aConfirmer + '">' + aConfirmer + ' fiche' + (aConfirmer > 1 ? 's' : '') + ' lue' + (aConfirmer > 1 ? 's' : '') + ' par l\'IA à relire : vérifier client, objet, n° de marché et montant sur l\'attestation (bouton Voir), corriger si besoin (Modifier), puis Confirmer. Une fiche à confirmer est proposée dans les AO avec cette mention.</div>' : '') +
      '<p class="et-note">À chaque AO, l\'onglet Dossier propose toutes ces références (et les marchés suivis dans MP) triées par proximité avec l\'objet : vous cochez celles à présenter. L\'attestation de bonne exécution se dépose dans « Documents de la société » avec la référence du marché ; elle est jointe au dossier de réponse avec la pièce Références.</p></section>' +
      sectionAnnulees(refs, 'ref', function (f) { return (f.client || 'client non renseigné') + ' — ' + (f.objet || 'objet non renseigné'); }) + '</div>';
  }
  /* Certifications des salariés : regroupées par personne, état à aujourd'hui, alerte de renouvellement. */
  function htmlCertifications(certs, personnel, maintenant, opts) {
    opts = opts || {};
    var jours = opts.rappel_jours == null ? M.COFFRE_RAPPEL_JOURS : opts.rappel_jours;
    var auj = new Date(maintenant || Date.now()).toISOString().slice(0, 10);
    var al = M.alertesCertifications(certs, auj, jours);
    var alertes = al.length ? '<div class="et-alerte" data-a-renouveler="' + al.length + '"><b>À renouveler : ' + al.length + ' certification' + (al.length > 1 ? 's' : '') + ' expirée' + (al.length > 1 ? 's' : '') + ' ou expirant sous ' + jours + ' jours.</b><ul style="margin:6px 0 0 18px;padding:0">' +
      al.map(function (a) { return '<li>' + e(a.libelle) + ' — ' + e(a.texte) + '</li>'; }).join('') + '</ul></div>' : '<div class="et-info" data-a-renouveler="0">Aucune certification n\'expire dans les ' + jours + ' jours.</div>';
    var groupes = M.grouperCertifications(certs), total = 0, rows = '';
    var rh = {}; (personnel || []).forEach(function (p) { rh[p.id] = p; });
    for (var g = 0; g < groupes.length; g++) {
      var G = groupes[g], p = G.personne_id ? rh[G.personne_id] : null;
      rows += '<tr class="et-gr" data-salarie="1"><td colspan="7">' + e(G.nom) + (G.poste || (p && p.poste) ? ' — ' + e(G.poste || p.poste) : '') + ' · ' + G.certifications.length + ' certification' + (G.certifications.length > 1 ? 's' : '') + (!G.personne_id ? ' <span class="et-tag neg">nom saisi hors de la liste RH</span>' : '') + '</td></tr>';
      for (var i = 0; i < G.certifications.length; i++) {
        var c = G.certifications[i], st = M.etatCertification(c, null, auj); total++;
        var bientot = c.date_validite && M.ajouterJours(auj, jours) >= c.date_validite && !st.rouge;
        var fichier = c.scan ? '<div data-scan="1">' + e(c.scan.nom_fichier || ('certificat.' + c.scan.ext)) + ' <button class="et-btn sm" data-cert-voir="' + e(c.id) + '">Voir</button></div>' : '<span class="et-tag neg">Aucun fichier</span>';
        rows += '<tr data-certification="1" data-cert-etat="' + st.etat + '" data-recherche="' + e(M.sansAccents([G.nom, c.intitule, c.organisme, c.niveau, c.numero].join(' '))) + '"><td><b>' + e(c.intitule) + '</b>' + (c.niveau ? ' ' + e(c.niveau) : '') + (c.remarque ? '<div class="et-note">' + e(c.remarque) + '</div>' : '') + '</td><td>' + e(c.organisme || 'non renseigné') + '</td><td>' + e(c.numero || 'non renseigné') + '</td>' +
          '<td>' + (c.date_obtention ? e(M.dateFR(c.date_obtention)) : 'non renseignée') + '</td><td><span class="et-tag ' + (st.rouge ? 'bad' : (bientot ? 'neg' : 'ok')) + '">' + e(st.libelle) + '</span></td><td>' + fichier + '</td>' +
          '<td style="min-width:120px"><div class="et-btns" style="flex-direction:column;align-items:stretch;white-space:nowrap"><button class="et-btn sm" data-cert-modifier="' + e(c.id) + '">Modifier</button><button class="et-btn sm" data-cert-annuler="' + e(c.id) + '">Annuler</button></div></td></tr>';
      }
    }
    var corps = total ? '<div class="et-tbl"><table><thead><tr><th>Certification</th><th>Organisme</th><th>Numéro</th><th>Obtenue le</th><th>Validité</th><th>Fichier</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      : '<div class="et-info" data-vide="1">Aucune certification enregistrée. Ajoutez-les une à une (salarié choisi dans la liste RH), ou importez un tableau (Excel ou CSV : colonnes Nom et Certification au moins, puis organisme, numéro, date d\'obtention, fin de validité).</div>';
    return cssTag() + '<div class="et-wrap" data-ecran="certifications">' + alertes + '<section class="et-card"><h2>Certifications techniques des salariés <small>' + total + ' certification' + (total > 1 ? 's' : '') + ' pour ' + groupes.length + ' salarié' + (groupes.length > 1 ? 's' : '') + '</small></h2>' +
      (opts.annuaire_illisible ? '<div class="et-alerte" data-annuaire-illisible="1" style="margin-bottom:10px">Annuaire illisible : ' + e(opts.annuaire_illisible) + '. Le nom du salarié se saisit à la main.</div>' : '') +
      boutonsImport('cert') + corps +
      '<p class="et-note">Le personnel vient de RH (lecture seule : nom et fonction). Dans le dossier de réponse d\'un AO, « Moyens humains » liste les certifications des personnes choisies ; les certificats scannés encore valides sont joints au dossier complet. Une certification expirée reste affichée et nommée, jamais jointe.</p></section>' +
      sectionAnnulees(certs, 'cert', function (f) { return (f.personne_nom || 'salarié non renseigné') + ' — ' + M.libelleCertification(f); }) + '</div>';
  }
  /* Choix des références pour un AO : toutes, triées par proximité, les proposées cochées (ou le choix déjà validé). */
  function htmlChoixReferences(toutes, choixValide) {
    var deja = {}; (choixValide || []).forEach(function (c) { if (c.id) deja[c.id] = 1; if (c.marche_ref || c.ref) deja['ref:' + M.sansAccents(c.marche_ref || c.ref)] = 1; });
    var aDeja = (choixValide || []).length > 0;
    if (!(toutes || []).length) return '<div class="et-info">Aucune référence connue : saisissez-les dans « Références clients » (menu de gauche) ou suivez des marchés dans MP.</div>';
    return '<div style="font-size:13px;margin-bottom:8px">' + toutes.length + ' référence' + (toutes.length > 1 ? 's' : '') + ' de la société, les plus proches de l\'objet de l\'AO en tête. Cochez celles à présenter.</div>' +
      '<input class="fc" type="search" data-filtre-lignes="1" placeholder="Filtrer (client, objet, référence, année)" style="margin-bottom:8px;font-size:14px">' +
      '<div style="max-height:55vh;overflow:auto">' + toutes.map(function (m, i) {
        var coche = aDeja ? !!(deja[m.id] || (m.marche_ref && deja['ref:' + M.sansAccents(m.marche_ref)])) : !!m.propose;
        return '<label data-recherche="' + e(M.sansAccents([m.client, m.objet, m.marche_ref, m.annee].join(' '))) + '" style="display:flex;gap:8px;margin:6px 0;font-size:14px;align-items:flex-start"><input type="checkbox" class="et-ref-ck" data-i="' + i + '"' + (coche ? ' checked' : '') + '><span><b>' + e(m.client) + '</b> — ' + e(m.objet) +
          '<div class="et-note">' + (m.marche_ref ? 'Marché ' + e(m.marche_ref) : 'sans référence de marché') + (m.annee ? ' · ' + e(m.annee) : '') + (m.montant != null ? ' · ' + e(M.montantFR(m.montant)) + ' DH' : '') + ' · ' + (m.source === 'marche_mp' ? 'marché suivi dans MP' : 'référentiel') +
          ' · proximité ' + Math.round((m.score || 0) * 100) + ' % · attestation ' + e(m.attestation || 'absente du coffre') + (m.a_confirmer ? ' · <b>fiche à confirmer (lue par l\'IA)</b>' : '') + (m.propose ? ' · <b>proposée</b>' : '') + '</div></span></label>';
      }).join('') + '</div>';
  }
  /* Choix des noms pour « Moyens humains » : personnel RH avec ses certifications (état à la date de dépôt). */
  /* Choix de l'équipe (« Moyens humains ») sur le référentiel LOCAL des certifications (source unique, boîte MP message 015, 22/12/2026) :
   * état de chaque certification jugé à la date de dépôt de l'offre (sinon au jour, et c'est dit), « expire bientôt » sur le rappel du coffre,
   * attestation absente dite, et une expirée ne part dans le dossier que par une confirmation écrite (« Joindre quand même… »).
   * opts = { base: 'depot' | 'jour', date_reference, confirmations: { <id de certification>: texte déjà confirmé } }. */
  function htmlChoixPersonnel(pers, dejaIds, opts) {
    opts = opts || {};
    var deja = {}; (dejaIds || []).forEach(function (x) { deja[x] = 1; });
    var confs = opts.confirmations || {};
    if (!(pers || []).length) return '<div class="et-info">Aucun salarié actif lu dans RH.</div>';
    var jugement = opts.base === 'depot' ? 'États des certifications jugés à la date de dépôt de l\'offre, le ' + e(M.dateFR(opts.date_reference)) + '.'
      : (opts.base === 'jour' ? '<b data-mh-sans-depot="1">Date de dépôt non renseignée sur l\'étude</b> : les états des certifications sont jugés à ce jour (' + e(M.dateFR(opts.date_reference)) + ').' : '');
    return CRH_CSS + '<div class="crh" data-vue="choix-personnel"' + (opts.base ? ' data-base="' + e(opts.base) + '"' : '') + '><div style="font-size:13px;margin-bottom:8px">Personnel actif (RH, lecture seule : nom et fonction) et ses certifications techniques (référentiel de MP). Cochez l\'équipe affectée. ' + jugement + '</div>' +
      '<input class="fc" type="search" data-filtre-lignes="1" placeholder="Filtrer (nom, fonction, certification)" style="margin-bottom:8px;font-size:14px"><div style="max-height:55vh;overflow:auto">' + pers.map(function (x, i) {
        var certs = (x.certifications || []).map(function (c) {
          var st = c.etat || M.etatCertification(c, null, null), exp = st.etat === 'expire' || st.etat === 'expire_avant_depot', deb = confs[c.id] || '';
          var ligne = '<div data-certif="' + e(c.intitule || '') + '" data-etat="' + e(st.etat) + '" style="margin-top:4px"><b>' + e(M.libelleCertification(c)) + '</b> <span class="crh-statut ' + (CRH_TON[st.etat] || '') + '">' + e(st.libelle) + '</span>' +
            (c.scan ? '' : ' <span class="crh-muet" data-mh-sans-scan="1">attestation absente : rien à joindre</span>') +
            (exp && c.scan ? ' <button type="button" class="crh-btn sm" data-mh-quand-meme="' + e(c.id) + '">Joindre quand même…</button>' : '') + '</div>';
          if (exp && c.scan) ligne += '<div class="crh-etat alerte" data-mh-mention="1">Une certification expirée n\'est pas jointe au dossier. « Joindre quand même » demande une confirmation écrite : l\'attestation part alors dans le dossier avec la mention « expirée le ' + e(M.dateFR(M.dateISO(c.date_validite))) + ' ».</div>' +
            '<div class="crh-conf" data-cert="' + e(c.id) + '"' + (deb ? '' : ' hidden') + ' style="margin-left:0"><label for="mh_conf_' + i + '_' + e(c.id) + '">Confirmation écrite (' + M.CONFIRMATION_EXPIREE_MIN + ' caractères au moins) — tracée avec votre nom et l\'heure ; elle ne vaut que si la personne est cochée</label><textarea id="mh_conf_' + i + '_' + e(c.id) + '" class="mh-conf-txt" data-i="' + i + '" data-cert="' + e(c.id) + '">' + e(deb) + '</textarea></div>';
          return ligne;
        }).join('');
        return '<div data-recherche="' + e(M.sansAccents([x.nom, x.poste, (x.certifications || []).map(function (c) { return c.intitule + ' ' + (c.organisme || ''); }).join(' ')].join(' '))) + '" data-personne="' + e(x.nom) + '" style="margin:8px 0;font-size:14px"><label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" class="et-pers-ck" data-i="' + i + '"' + (deja[x.id] ? ' checked' : '') + '><span>' + e(x.nom) + ' — ' + e(x.poste) + '</span></label>' +
          '<div style="margin-left:26px">' + (certs || '<div class="et-note">aucune certification enregistrée</div>') + '</div></div>';
      }).join('') + '</div></div>';
  }
  /* Aperçu d'un import : ce qui serait importé (cochable) et ce qui est écarté, avec son motif (doctrine §7). */
  function htmlApercuImport(a, schema) {
    if (!a) return '';
    if (a.erreur) return '<div class="et-alerte" data-import-erreur="1">' + e(a.erreur) + '</div>';
    var cols = Object.keys(a.colonnes || {}), champs = schema.colonnes.map(function (c) { return c[0]; }).filter(function (k) { return cols.indexOf(k) >= 0; });
    var tete = champs.map(function (k) { return '<th>' + e(M.libelleChampFiche(k)) + '</th>'; }).join('');
    var rows = (a.fiches || []).map(function (f, i) {
      return '<tr data-import-ligne="' + f.ligne + '"><td><input type="checkbox" class="et-imp-ck" data-i="' + i + '" checked></td><td class="n">' + f.ligne + '</td>' + champs.map(function (k) { var v = f[k]; return '<td>' + (v == null ? '' : e(/^date_/.test(k) ? M.dateFR(v) : (k === 'montant' ? M.montantFR(v) : v))) + '</td>'; }).join('') + '</tr>';
    }).join('');
    var ec = (a.ecartees || []).length ? '<div class="et-alerte" data-import-ecartees="' + a.ecartees.length + '" style="margin-top:8px"><b>' + a.ecartees.length + ' ligne' + (a.ecartees.length > 1 ? 's' : '') + ' écartée' + (a.ecartees.length > 1 ? 's' : '') + ' (non importée' + (a.ecartees.length > 1 ? 's' : '') + ') :</b><ul style="margin:6px 0 0 18px;padding:0">' +
      a.ecartees.map(function (x) { return '<li>Ligne ' + x.ligne + ' : ' + e(x.motif) + '</li>'; }).join('') + '</ul></div>' : '';
    return '<div style="font-size:13px;margin-bottom:6px" data-import-apercu="' + (a.fiches || []).length + '">Fichier ' + e(a.fichier || 'sans nom') + ' : en-tête reconnu à la ligne ' + a.entete + ', ' + (a.fiches || []).length + ' fiche' + ((a.fiches || []).length > 1 ? 's' : '') + ' prête' + ((a.fiches || []).length > 1 ? 's' : '') + ' à importer' + (a.vides ? ', ' + a.vides + ' ligne' + (a.vides > 1 ? 's' : '') + ' vide' + (a.vides > 1 ? 's' : '') + ' ignorée' + (a.vides > 1 ? 's' : '') : '') + '. Rien n\'est encore enregistré.</div>' +
      '<div class="et-tbl" style="max-height:50vh;overflow:auto"><table><thead><tr><th></th><th>Ligne</th>' + tete + '</tr></thead><tbody>' + rows + '</tbody></table></div>' + ec;
  }

  /* ---------- Paramètres : étude d'AO ---------- */
  /* DG 20/12/2026 : règle de validité par type de document (aucune durée supposée) et seuils des rappels d'échéance. */
  function reglesTable(pa, estDg) {
    var R = pa.coffre_validite || {}, dis = estDg ? '' : ' disabled';
    var premier = pa.coffre_rappel_jours == null ? M.COFFRE_RAPPEL_JOURS : pa.coffre_rappel_jours;
    var rows = M.COFFRE_TYPES.filter(function (t) { return t.validite !== 'sans_objet'; }).map(function (t) {
      var r = R[t.cle] || {};
      return '<tr data-regle-type="' + t.cle + '"><td>' + e(t.l) + '</td><td><select class="fc" data-regle="' + t.cle + '"' + dis + ' style="font-size:14px"><option value="">Non renseignée (pièce « validité à renseigner »)</option>' +
        M.COFFRE_REGLES.map(function (x) { return '<option value="' + x.cle + '"' + (r.regle === x.cle ? ' selected' : '') + '>' + e(x.l) + '</option>'; }).join('') + '</select></td>' +
        '<td><input class="fc" type="number" min="1" max="3650" data-regle-jours="' + t.cle + '" value="' + (r.jours || '') + '" placeholder="jours"' + dis + ' style="max-width:110px;font-size:14px"></td></tr>';
    }).join('');
    return '<div style="margin-top:14px;font-size:14px"><b>Validité des documents de la société</b> — règle par type ; aucune durée n\'est supposée : sans règle ni date confirmée, la pièce est « validité à renseigner » (rubrique à traiter) et « à vérifier » dans le dossier d\'un AO.</div>' +
      '<div class="et-tbl" data-regles-validite="1"><table><thead><tr><th>Type de document</th><th>Règle</th><th>Durée (jours)</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<label style="display:flex;flex-direction:column;gap:3px;font-size:13px;color:var(--charte-encre2);margin-top:8px">Rappels d\'un document de la société qui expire : jours avant la fin de validité, en plus du premier rappel à ' + e(premier) + ' jours (laisser vide pour garder le premier rappel seul)<input class="fc" id="ep-rappels-exp" value="' + e((pa.coffre_rappels_suivants || M.COFFRE_RAPPELS_SUIVANTS).join(', ')) + '"' + dis + ' style="font-size:14px;max-width:200px"></label>' +
      '<label style="display:flex;flex-direction:column;gap:3px;font-size:13px;color:var(--charte-encre2);margin-top:8px">Rappels d\'échéance d\'un AO en étude : jours avant le dépôt, du plus lointain au plus proche (inventaire des pièces, pièces obligatoires manquantes, revue finale)<input class="fc" id="ep-rappels-ao" value="' + e((pa.rappels_ao_jours || M.RAPPELS_AO_JOURS).join(', ')) + '"' + dis + ' style="font-size:14px;max-width:200px"></label>' +
      '<div class="et-note" data-rappels-regle="1">Ces rappels partent par courriel au directeur seul, une fois par document ou appel d\'offres et par seuil. Un rappel qui tombe un samedi ou un dimanche part le vendredi.</div>';
  }
  function htmlParams(p, estDg) {
    var pa = p.params || {};
    var sc = (p.scores || []).slice().sort(function (a, b) { return a - b; });
    var q = function (x) { return sc.length ? sc[Math.min(sc.length - 1, Math.floor(sc.length * x))] : 'non calculé'; };
    var nb = function (s) { var n = 0; for (var i = 0; i < sc.length; i++) if (sc[i] >= s) n++; return n; };
    var champ = function (id, lib, val, unite) { return '<label style="display:flex;flex-direction:column;gap:3px;font-size:13px;color:#4a5672">' + lib + '<input class="fc" id="' + id + '" type="number" step="any" value="' + e(val) + '"' + (estDg ? '' : ' disabled') + ' style="font-size:14px">' + (unite ? '<span>' + unite + '</span>' : '') + '</label>'; };
    var mil = function (v) { return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); };
    var jet = function (x, k) { return x.usage && x.usage[k] != null ? mil(x.usage[k]) : 'non relevé'; };
    var totE = 0, totS = 0; (p.etudes_mois || []).forEach(function (x) { if (x.usage) { totE += x.usage.input_tokens || 0; totS += x.usage.output_tokens || 0; } });
    var liste = (p.etudes_mois || []).map(function (x) { return '<tr><td>' + e(x.ref || 'AO sans référence') + '</td><td>' + (x.type === 'pre' ? 'pré-étude' : 'étude complète') + ' v' + x.version + '</td><td>' + e(x.statut) + '</td><td class="n">' + jet(x, 'input_tokens') + '</td><td class="n">' + jet(x, 'output_tokens') + '</td><td class="n">' + (x.cout_usd || 0).toFixed(2) + ' USD</td><td class="n">' + (x.duree_s ? Math.round(x.duree_s / 60) + ' min' : 'en cours') + '</td></tr>'; }).join('');
    return '<div class="card" data-param-etude="1" style="margin-top:14px"><div class="sh"><div class="st">Étude d\'AO automatisée</div></div>' +
      '<div style="font-size:13px;color:#4a5672;margin-bottom:8px">Clé de l\'API : ' + (p.cle_configuree ? 'configurée côté serveur' : '<b style="color:#b3261e">non configurée</b>') + ' · modèle ' + e(pa.modele) + ' · traitement par lot (moitié prix).</div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px">' + champ('ep-seuil', 'Seuil de score pour la pré-étude automatique', pa.seuil_pre_etude) + champ('ep-pe', 'Plafond par étude', pa.plafond_etude_usd, 'USD') + champ('ep-pm', 'Plafond par mois', pa.plafond_mois_usd, 'USD') +
      /* Kit AO (DG 04/12/2026) : marges par catégorie et coefficient PA du bordereau v4, en pourcentage à l'écran. */
      champ('ep-ma', 'Marge sur les équipements actifs', Math.round(((pa.marges || M.MARGES_DEFAUT).active) * 100), '%') + champ('ep-mp', 'Marge sur le passif (câblage, baies, prises)', Math.round(((pa.marges || M.MARGES_DEFAUT).passive) * 100), '%') + champ('ep-ms', 'Marge sur les services (pose, études, mise en service)', Math.round(((pa.marges || M.MARGES_DEFAUT).service) * 100), '%') + champ('ep-coef', 'Coefficient sur le prix d\x27achat (1 = tarif, 0,75 = remise négociée)', pa.coef_pa == null ? M.COEF_PA_DEFAUT : pa.coef_pa) + champ('ep-rappel', 'Rappel de renouvellement des documents de la société', pa.coffre_rappel_jours == null ? M.COFFRE_RAPPEL_JOURS : pa.coffre_rappel_jours, 'jours avant la fin de validité') + champ('ep-cockpit', 'Échéances montrées au cockpit du directeur', pa.cockpit_jours == null ? 7 : pa.cockpit_jours, 'jours à venir (1 à 60)') +
      /* Import des certificats (boîte MP 015-016, 22/12/2026) : seuil de lecture sûre et limites d'un lot. */
      champ('ep-cseuil', 'Import des certificats : seuil de lecture sûre', pa.certificats_seuil_lecture_sure == null ? 80 : pa.certificats_seuil_lecture_sure, 'sur 100') + champ('ep-cfich', 'Import des certificats : fichiers par lot', pa.certificats_lot_max_fichiers == null ? 20 : pa.certificats_lot_max_fichiers) + champ('ep-cmo', 'Import des certificats : taille d\'un fichier', pa.certificats_fichier_max_mo == null ? 10 : pa.certificats_fichier_max_mo, 'Mo') +
      '<label style="display:flex;gap:6px;align-items:center;font-size:13px;color:#4a5672"><input type="checkbox" id="ep-actif"' + (pa.pre_etude_active !== false ? ' checked' : '') + (estDg ? '' : ' disabled') + '> Pré-étude automatique active</label>' +
      '<label style="display:flex;gap:6px;align-items:center;font-size:13px;color:var(--charte-encre2)"><input type="checkbox" id="ep-ia"' + (pa.coffre_analyse_ia !== false ? ' checked' : '') + (estDg ? '' : ' disabled') + '> Lecture des dates par l\'IA au dépôt d\'un document de la société (un appel par document, jamais avec l\'étude)</label></div>' +
      reglesTable(pa, estDg) +
      '<div class="et-note">Distribution des scores de la veille (' + sc.length + ' AO) : médiane ' + q(0.5) + ', 3e quartile ' + q(0.75) + '. Au seuil ' + e(pa.seuil_pre_etude) + ', ' + nb(pa.seuil_pre_etude) + ' AO sur ' + sc.length + ' auraient eu leur pré-étude.</div>' +
      (estDg ? '<div style="margin-top:8px"><button class="btn btn-sm btn-prim" onclick="etudeEnregistrerParams()">Enregistrer</button></div>' : '<div class="et-note">Modification réservée au DG.</div>') +
      '<div style="margin-top:12px;font-size:14px"><b>Consommation de MP seule, ' + e(p.mois || 'mois en cours') + ' : ' + (p.conso_mois_usd || 0).toFixed(2) + ' USD</b> sur ' + e(pa.plafond_mois_usd) + ' USD · ' + (p.etudes_mois || []).length + ' étude(s) · ' + mil(totE) + ' jetons en entrée, ' + mil(totS) + ' en sortie</div>' +
      '<div class="et-note">Jetons comptés par MP à chaque étude, sur la réponse de l\'API. La clé est partagée avec l\'ERP : la facture Anthropic mélange les deux, ce chiffre est la part de MP.</div>' +
      (liste ? '<div class="et-tbl"><table><thead><tr><th>AO</th><th>Étude</th><th>État</th><th>Jetons en entrée</th><th>Jetons en sortie</th><th>Coût</th><th>Durée</th></tr></thead><tbody>' + liste + '</tbody></table></div>' : '') + '</div>';
  }

  /* ---------- Page « Études » : toutes les études, une ligne par AO (DG 02/12/2026) ---------- */
  function usd(n) { return (n == null || !isFinite(n) ? '0,00' : (Math.round(n * 100) / 100).toFixed(2).replace('.', ',')) + ' USD'; }
  function htmlEtudes(lignes, opts) {
    opts = opts || {};
    lignes = lignes || [];
    var c = M.compteursEtudes(lignes);
    var kpi = '<div class="et-kpis" data-compteurs="' + c.total + '">' +
      '<div class="et-kpi" data-kpi="en_cours"><b>' + c.en_cours + '</b><span>en cours</span></div>' +
      '<div class="et-kpi" data-kpi="pretes"><b>' + c.pretes + '</b><span>prête' + (c.pretes > 1 ? 's' : '') + '</span></div>' +
      '<div class="et-kpi" data-kpi="non_envoyees"><b>' + c.non_envoyees + '</b><span>non envoyée' + (c.non_envoyees > 1 ? 's' : '') + ' (plafond)</span></div>' +
      '<div class="et-kpi" data-kpi="echecs"><b>' + c.echecs + '</b><span>en échec</span></div>' +
      '<div class="et-kpi" data-kpi="cout"><b>' + e(usd(c.cout_total_usd)) + '</b><span>coût total des études' + (opts.conso_mois_usd != null ? ', ' + e(usd(opts.conso_mois_usd)) + ' ce mois' : '') + '</span></div></div>';
    if (!lignes.length) {
      return cssTag() + '<div class="et-wrap" data-ecran="etudes">' + kpi + '<div class="et-info" data-vide="1">Aucune étude pour l\'instant. Une étude se lance depuis la veille AO, bouton « Étude » d\'un AO dont le DCE est téléchargé ; la pré-étude automatique s\'occupe des AO au-dessus du seuil.</div></div>';
    }
    var rows = lignes.map(function (l) {
      var tag = l.en_cours ? 'neg' : (l.statut === 'prete' ? 'ok' : 'bad');
      return '<tr data-etude="' + e(l.statut) + '" data-veille="' + e(l.veilleId) + '">' +
        '<td class="et-ref">' + e(l.ref) + '</td><td>' + e(l.objet) + '</td><td>' + e(l.moa) + '</td>' +
        '<td>' + (l.type === 'pre' ? 'Pré-étude' : 'Étude complète') + (l.nb_versions > 1 ? '<br><small>version ' + e(l.version) + ' sur ' + l.nb_versions + '</small>' : '') + '</td>' +
        '<td><span class="et-tag ' + tag + '">' + e(l.etat) + '</span>' + (l.statut !== 'prete' && l.statut_libelle ? '<br><small>' + e(l.statut_libelle) + '</small>' : '') + '</td>' +
        '<td>' + e(dateHeure(l.date)) + '</td>' +
        '<td class="et-num">' + e(usd(l.cout_usd)) + (l.nb_versions > 1 && l.cout_total_usd !== l.cout_usd ? '<br><small>' + e(usd(l.cout_total_usd)) + ' toutes versions</small>' : '') + '</td>' +
        '<td><button class="et-btn sm pri" data-ouvrir="' + e(l.veilleId) + '">Ouvrir</button></td></tr>';
    }).join('');
    return cssTag() + '<div class="et-wrap" data-ecran="etudes">' + kpi +
      '<section class="et-card"><h2>Études d\'AO <small>' + lignes.length + ' AO étudié' + (lignes.length > 1 ? 's' : '') + ', dernière version de chacun, les études en cours en tête</small></h2>' +
      '<div class="et-scroll"><table class="et-liste"><thead><tr><th>Référence</th><th>Objet</th><th>Maître d\'ouvrage</th><th>Type</th><th>État</th><th>Faite le</th><th>Coût</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div></section></div>';
  }

  /* Styles des états de certification et de la confirmation écrite (composants validés par la maquette du message 013, jetons de la charte). */
  var CRH_CSS = '<style>' +
    '.crh{font-size:14px;line-height:1.45;color:var(--charte-encre)}' +
    '.crh-fil{font-size:13px;color:var(--charte-encre2);margin-bottom:6px}' +
    '.crh h3{font-size:22px;font-weight:600;margin:0 0 4px}' +
    '.crh-sous{color:var(--charte-encre2);margin:0 0 14px}' +
    '.crh-source{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:13px;background:var(--charte-marque-fond);border:1px solid var(--charte-marque-bord);border-radius:6px;padding:10px 12px;margin-bottom:14px}' +
    '.crh-statut{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:600;border:1px solid var(--charte-bord);white-space:nowrap;color:var(--charte-statut-desactive-texte);background:var(--charte-statut-desactive-fond)}' +
    '.crh-statut.succes{color:var(--charte-statut-succes-texte);background:var(--charte-statut-succes-fond);border-color:var(--charte-statut-succes-bord)}' +
    '.crh-statut.alerte{color:var(--charte-statut-alerte-texte);background:var(--charte-statut-alerte-fond);border-color:var(--charte-statut-alerte-bord)}' +
    '.crh-statut.refus{color:var(--charte-statut-refus-texte);background:var(--charte-statut-refus-fond);border-color:var(--charte-statut-refus-bord)}' +
    '.crh-carte{background:var(--charte-carte);border:1px solid var(--charte-bord);border-radius:8px;padding:14px;margin-bottom:14px}' +
    '.crh-carte h4{font-size:16px;font-weight:600;margin:0 0 10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}' +
    '.crh-muet{font-size:12px;color:var(--charte-encre2);font-weight:400}' +
    '.crh-personne{border-top:1px solid var(--charte-bord);padding:12px 0}' +
    '.crh-personne.premiere{border-top:0}' +
    '.crh-qui{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap;margin-bottom:6px}.crh-qui b{font-size:15px}' +
    '.crh-cert{display:grid;grid-template-columns:28px minmax(0,2.4fr) minmax(0,1.6fr) auto;gap:12px;align-items:center;padding:8px 0 8px 4px}' +
    '.crh-cert input[type=checkbox]{width:18px;height:18px}.crh-cert .t b{display:block}' +
    '.crh-btn{font:inherit;font-size:14px;padding:8px 13px;border-radius:6px;border:1px solid var(--charte-bord);background:var(--charte-carte);color:var(--charte-encre);cursor:pointer}' +
    '.crh-btn.prim{background:var(--charte-marque);border-color:var(--charte-marque);color:var(--nav-texte);font-weight:600}' +
    '.crh-btn.sm{font-size:13px;padding:5px 10px}' +
    '.crh-btn:focus,.crh input:focus,.crh textarea:focus{outline:3px solid var(--charte-marque-bord);outline-offset:1px}' +
    '.crh-lien{color:var(--charte-marque);text-decoration:underline;font-size:13px;background:transparent;border:0;padding:0;cursor:pointer;font-family:inherit}' +
    '.crh-vide{font-size:13px;color:var(--charte-encre2);font-style:italic;padding:4px 0 4px 4px}' +
    '.crh-etat{border-radius:6px;padding:10px 12px;font-size:13px;margin-top:8px}' +
    '.crh-etat.refus{background:var(--charte-statut-refus-fond);border:1px solid var(--charte-statut-refus-bord)}' +
    '.crh-etat.alerte{background:var(--charte-statut-alerte-fond);border:1px solid var(--charte-statut-alerte-bord)}' +
    '.crh-conf{margin:8px 0 4px 44px}.crh-conf label{display:block;font-size:12px;color:var(--charte-encre2);margin-bottom:3px}.crh-conf textarea{width:100%;min-height:58px;font:inherit;font-size:14px;padding:8px;border:1px solid var(--charte-bord);border-radius:6px}' +
    '.crh-barre{display:flex;gap:12px;justify-content:space-between;align-items:center;flex-wrap:wrap;width:100%;font-size:14px}.crh-barre .b{display:flex;gap:8px;flex-wrap:wrap}' +
    '@media (max-width:760px){.crh-cert{grid-template-columns:28px minmax(0,1fr);row-gap:4px}.crh-cert .e,.crh-cert .a{grid-column:2}.crh h3{font-size:20px}.crh-conf{margin-left:0}}' +
    '</style>';
  var CRH_TON = { valide: 'succes', bientot: 'alerte', expire: 'refus', expire_avant_depot: 'refus', sans_validite: '', absente: 'refus' };
  function pluriel(n, un, plusieurs) { return n + ' ' + (n > 1 ? plusieurs : un); }

  /* ---------- « Importer des certificats » (maquette validée, boîte MP message 016, 22/12/2026) ----------
   * Constructeur PUR (exécuté par la gate d'écran). etat = { rev: réponse de GET /api/certifications-import?lot_id (ou null avant le dépôt),
   * limites, lecture_disponible, edition: id de la ligne en correction, progres: texte, erreur: texte }. Jetons de la charte seulement. */
  var CI_CSS = '<style>' +
    '.ci{font-size:14px;line-height:1.45;color:var(--charte-encre);max-width:1180px}' +
    '.ci-fil{font-size:13px;color:var(--charte-encre2);margin-bottom:6px}' +
    '.ci h3{font-size:22px;font-weight:600;margin:0 0 4px}' +
    '.ci-sous{color:var(--charte-encre2);margin:0 0 14px}' +
    '.ci-carte{background:var(--charte-carte);border:1px solid var(--charte-bord);border-radius:8px;padding:14px;margin-bottom:14px}' +
    '.ci-carte h4{font-size:16px;font-weight:600;margin:0 0 10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}' +
    '.ci-muet{font-size:12px;color:var(--charte-encre2);font-weight:400}' +
    '.ci-statut{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:600;border:1px solid var(--charte-bord);white-space:nowrap;color:var(--charte-statut-desactive-texte);background:var(--charte-statut-desactive-fond)}' +
    '.ci-statut.succes{color:var(--charte-statut-succes-texte);background:var(--charte-statut-succes-fond);border-color:var(--charte-statut-succes-bord)}' +
    '.ci-statut.alerte{color:var(--charte-statut-alerte-texte);background:var(--charte-statut-alerte-fond);border-color:var(--charte-statut-alerte-bord)}' +
    '.ci-statut.refus{color:var(--charte-statut-refus-texte);background:var(--charte-statut-refus-fond);border-color:var(--charte-statut-refus-bord)}' +
    '.ci-statut.marque{color:var(--charte-marque);background:var(--charte-marque-fond);border-color:var(--charte-marque-bord)}' +
    '.ci-btn{font:inherit;font-size:14px;padding:8px 13px;border-radius:6px;border:1px solid var(--charte-bord);background:var(--charte-carte);color:var(--charte-encre);cursor:pointer}' +
    '.ci-btn.prim{background:var(--charte-marque);border-color:var(--charte-marque);color:var(--nav-texte);font-weight:600}' +
    '.ci-btn.sm{font-size:13px;padding:5px 10px}.ci-btn[disabled]{opacity:.5;cursor:not-allowed}' +
    '.ci-btn:focus,.ci input:focus,.ci select:focus{outline:3px solid var(--charte-marque-bord);outline-offset:1px}' +
    '.ci-lien{color:var(--charte-marque);text-decoration:underline;font-size:13px;background:transparent;border:0;padding:0;cursor:pointer;font-family:inherit}' +
    '.ci-depot{border:2px dashed var(--charte-marque-bord);background:var(--charte-marque-fond);border-radius:8px;padding:16px;display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap}' +
    '.ci-depot.survol{border-color:var(--charte-marque)}' +
    '.ci-bilan{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin:0 0 12px}' +
    '.ci-bilan div{border:1px solid var(--charte-bord);border-radius:6px;padding:8px 10px;background:var(--charte-fond)}' +
    '.ci-bilan b{display:block;font-size:22px;font-weight:600}.ci-bilan span{font-size:12px;color:var(--charte-encre2)}' +
    '.ci-bilan .ok b{color:var(--charte-statut-succes-texte)}.ci-bilan .rev b{color:var(--charte-statut-alerte-texte)}.ci-bilan .ref b{color:var(--charte-statut-refus-texte)}' +
    '.ci-legende{display:flex;gap:16px;flex-wrap:wrap;font-size:13px;color:var(--charte-encre2);margin:10px 0 0}' +
    '.ci-legende i{display:inline-block;width:34px;height:16px;border-radius:4px;vertical-align:-3px;margin-right:6px;background:var(--charte-carte)}' +
    '.ci .sur{border:2px solid var(--charte-marque)}.ci .douteux{border:2px dashed var(--charte-statut-alerte-texte)}.ci .non_lu{border:2px solid var(--charte-bord)}.ci .main{border:2px solid var(--charte-statut-succes-texte)}' +
    '.ci-ligne{display:grid;grid-template-columns:150px minmax(0,1fr);gap:16px;border:1px solid var(--charte-bord);border-left-width:6px;border-radius:8px;padding:14px;margin-bottom:12px;background:var(--charte-carte)}' +
    '.ci-ligne.prete{border-left-color:var(--charte-marque)}.ci-ligne.a_revoir{border-left-color:var(--charte-statut-alerte-texte)}.ci-ligne.ecartee{border-left-color:var(--charte-bord);background:var(--charte-fond)}.ci-ligne.confirmee{border-left-color:var(--charte-statut-succes-texte);background:var(--charte-fond)}' +
    '.ci-apercu{display:block;width:100%;height:190px;border:1px solid var(--charte-bord);border-radius:4px;background:var(--charte-fond);object-fit:contain}' +
    '.ci-entete{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px}.ci-entete b{font-size:15px}' +
    '.ci-champs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 12px}' +
    '.ci-champ label{display:block;font-size:12px;color:var(--charte-encre2);margin-bottom:3px}' +
    '.ci-champ input[type=text],.ci-champ input[type=date],.ci-champ select{width:100%;font:inherit;font-size:14px;padding:7px 9px;border-radius:6px;background:var(--charte-carte);color:var(--charte-encre)}' +
    '.ci-champ .note{font-size:12px;color:var(--charte-encre2);margin-top:3px}.ci-champ .note.al{color:var(--charte-statut-alerte-texte)}' +
    '.ci-champ.large{grid-column:span 2}' +
    '.ci-coche{display:flex;gap:6px;align-items:center;font-size:13px;margin-top:5px}' +
    '.ci-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;align-items:center}' +
    '.ci-etat{border-radius:6px;padding:10px 12px;font-size:13px;margin-top:8px}' +
    '.ci-etat.refus{background:var(--charte-statut-refus-fond);border:1px solid var(--charte-statut-refus-bord)}.ci-etat.alerte{background:var(--charte-statut-alerte-fond);border:1px solid var(--charte-statut-alerte-bord)}' +
    '.ci-tete{display:flex;gap:12px;justify-content:space-between;align-items:center;flex-wrap:wrap;margin-bottom:12px}' +
    '@media (max-width:760px){.ci-bilan{grid-template-columns:repeat(2,minmax(0,1fr))}.ci-ligne{grid-template-columns:minmax(0,1fr)}.ci-apercu{height:120px}.ci-champs{grid-template-columns:minmax(0,1fr)}.ci-champ.large{grid-column:auto}.ci h3{font-size:20px}}' +
    '</style>';
  var CI_NOTE = { douteux: 'Lecture douteuse : à vérifier sur la page.', non_lu: 'Non lue : à saisir, jamais devinée.', main: 'Saisie ou vérifiée à la main.' };
  function ciPages(l) { var p = l.pages || []; return (l.ext === 'pdf' ? (p.length > 1 ? 'pages ' + p[0] + ' à ' + p[p.length - 1] : 'page ' + p[0]) + ' sur ' + (l.pages_fichier || p.length) : 'image'); }
  function ciLigne(l, rev, edition) {
    var url = '/api/certifications-import?lot_id=' + encodeURIComponent(rev.lot.id) + '&ligne=' + encodeURIComponent(l.id) + '&quoi=page', v = l.valeurs, ed = edition === l.id, A = rev.annuaire || {};
    var titre = e(v.intitule.valeur || 'Intitulé non lu'), plusieurs = l.lignes_fichier > 1 ? '<span class="ci-muet">fichier à ' + l.lignes_fichier + ' certificats : ligne ' + l.rang + ' sur ' + l.lignes_fichier + '</span>' : '';
    var apercu = '<div>' + (l.ext === 'pdf' ? '<iframe class="ci-apercu" title="Aperçu de la page du certificat" src="' + url + '#toolbar=0&navpanes=0"></iframe>' : '<img class="ci-apercu" alt="Aperçu du certificat" src="' + url + '">') +
      '<a class="ci-lien" target="_blank" rel="noopener" href="' + url + '">Ouvrir la page en grand</a><div class="ci-muet">' + e(l.fichier || 'fichier') + ' · ' + ciPages(l) + '</div></div>';
    if (l.etat === 'ecartee') return '<article class="ci-ligne ecartee" data-ligne="' + e(l.id) + '" data-etat="ecartee" aria-label="Certificat écarté"><div class="ci-muet">' + e(l.fichier || 'fichier') + ' · ' + ciPages(l) + '</div><div><div class="ci-entete"><span class="ci-statut">Écartée</span><b>' + titre + '</b><span class="ci-muet">écartée de ce lot : rien n\'est écrit</span></div><div class="ci-actions" style="margin-top:0"><button class="ci-btn sm" data-ci="reprendre" data-id="' + e(l.id) + '">Reprendre la ligne</button></div></div></article>';
    if (l.etat === 'confirmee') return '<article class="ci-ligne confirmee" data-ligne="' + e(l.id) + '" data-etat="confirmee" aria-label="Certificat confirmé"><div class="ci-muet">' + e(l.fichier || 'fichier') + ' · ' + ciPages(l) + '</div><div><div class="ci-entete"><span class="ci-statut succes">Confirmée</span><b>' + titre + '</b><span class="ci-muet">' + e(l.personne ? l.personne.nom : '') + ' · entrée dans le référentiel le ' + e(dateHeure(l.confirme_le)) + ' par ' + e(l.confirme_par || 'utilisateur non renseigné') + '</span></div></div></article>';
    function champ(k, lib, large) {
      var c = v[k], date = k.indexOf('date_') === 0, val = c.valeur == null ? '' : (date && !ed ? M.dateFR(c.valeur) : c.valeur), note = CI_NOTE[c.cadre] ? '<div class="note' + (c.cadre === 'main' ? '' : ' al') + '">' + CI_NOTE[c.cadre] + '</div>' : '';
      var plus = '';
      if (k === 'date_validite') {
        plus = '<label class="ci-coche"><input type="checkbox" data-ci-sans-fin="' + e(l.id) + '"' + (l.sans_fin ? ' checked' : '') + (ed ? '' : ' disabled') + '> Sans date de fin</label>';
        if (l.sans_fin) { val = ''; note = '<div class="note">Sans date de fin, cochée à la main.</div>'; }
        else if (c.cadre === 'non_lu') note = '<div class="note al">Aucune date lue ne veut pas dire « sans date de fin » : à saisir ou à cocher.</div>';
      }
      return '<div class="ci-champ' + (large ? ' large' : '') + '"><label for="ci_' + e(l.id) + '_' + k + '">' + lib + '</label><input id="ci_' + e(l.id) + '_' + k + '" type="' + (date && ed ? 'date' : 'text') + '" class="' + c.cadre + '" data-ci-champ="' + k + '" data-cadre="' + c.cadre + '" data-origine="' + e(c.valeur == null ? '' : c.valeur) + '" value="' + e(val) + '"' +
        (c.cadre === 'non_lu' && !ed ? ' placeholder="non lue"' : '') + (ed ? '' : ' readonly') + '>' + plus + note + '</div>';
    }
    var s = l.salarie, sel, cadreS = l.personne ? (s.etat === 'propose' ? 'sur' : 'main') : 'non_lu';
    if (A.illisible) sel = '<input id="ci_' + e(l.id) + '_nom" type="text" class="' + cadreS + '" data-ci-nom="1" value="' + e(l.personne ? l.personne.nom : '') + '"' + (ed ? '' : ' readonly') + ' placeholder="nom du salarié, saisi à la main">';
    else {
      var opts = '<option value="">' + (l.personne ? '— retirer le rattachement —' : 'À choisir' + (s.candidats && s.candidats.length ? ' — ' + pluriel(s.candidats.length, 'fiche possible', 'fiches possibles') : ' — aucune fiche à ce nom')) + '</option>', vus = {}, i;
      var opt = function (p) { if (vus[p.cle]) return ''; vus[p.cle] = 1; var nom = p.nom || 'nom non renseigné'; return '<option value="' + e(p.cle) + '"' + (l.personne && l.personne.cle === p.cle ? ' selected' : '') + '>' + e(nom) + ' — ' + (p.statut === 'actif' ? e(p.poste || 'fonction non renseignée') : 'sortie de l\'effectif') + '</option>'; };
      var cands = (s.candidats || []).map(function (p) { return { cle: p.cle, nom: [p.prenom, p.nom].filter(function (x) { return x; }).join(' ') || p.nom, poste: p.poste, statut: p.statut }; });
      for (i = 0; i < cands.length; i++) opts += opt(cands[i]);
      if (l.personne && l.personne.cle) opts += opt(l.personne);
      if (ed) for (i = 0; i < (A.personnes || []).length; i++) opts += opt(A.personnes[i]);
      sel = '<select id="ci_' + e(l.id) + '_sal" class="' + cadreS + '" data-ci-salarie="1"' + (ed ? '' : ' disabled') + '>' + opts + '</select>';
    }
    var salarie = '<div class="ci-champ large"><label for="ci_' + e(l.id) + (A.illisible ? '_nom' : '_sal') + '">Salarié rattaché (annuaire RH)</label>' + sel + '<div class="note' + (s.etat === 'propose' ? '' : ' al') + '" data-ci-rattachement="' + e(s.etat) + '">' + e(s.motif || '') + '</div></div>';
    var chips = (l.doublon ? '<span class="ci-statut refus" data-ci-doublon="1">Doublon</span>' : '') + (s.sortie ? '<span class="ci-statut refus" data-ci-sortie="1">Personne sortie</span>' : '');
    var alerte = l.doublon ? '<div class="ci-etat alerte" style="margin:0 0 10px">Le référentiel porte déjà cette certification pour la même personne : même intitulé, même date d\'obtention (' + e(M.dateFR(l.doublon.date_obtention)) + ').</div>' : '';
    var actions, id = ' data-id="' + e(l.id) + '"';
    if (ed) actions = '<button class="ci-btn prim" data-ci="enregistrer"' + id + '>Enregistrer la correction</button><button class="ci-btn" data-ci="annuler-correction"' + id + '>Annuler</button><span class="ci-muet">Une valeur enregistrée ici compte comme vérifiée à la main.</span>';
    else if (l.doublon && l.confirmable) actions = '<button class="ci-btn prim" data-ci="ecarter"' + id + '>Écarter</button><button class="ci-btn" data-ci="confirmer-quand-meme"' + id + '>Confirmer quand même</button><button class="ci-btn" data-ci="corriger"' + id + '>Corriger</button>';
    else actions = '<button class="ci-btn prim" data-ci="confirmer"' + id + (l.confirmable ? '' : ' disabled') + '>Confirmer la ligne</button><button class="ci-btn" data-ci="corriger"' + id + '>Corriger</button><button class="ci-btn" data-ci="ecarter"' + id + '>Écarter</button>' +
      (l.reste && l.reste.length ? '<span class="ci-muet" data-ci-reste="' + l.reste.length + '">Reste à faire : ' + e(l.reste.join(', ')) + '.</span>' : '');
    return '<article class="ci-ligne ' + l.etat + '" data-ligne="' + e(l.id) + '" data-etat="' + l.etat + '" data-sure="' + (l.sure ? 1 : 0) + '" aria-label="' + (l.etat === 'prete' ? 'Certificat prêt' : 'Certificat à revoir') + '">' + apercu + '<div>' +
      '<div class="ci-entete"><span class="ci-statut ' + (l.etat === 'prete' ? 'marque' : 'alerte') + '">' + (l.etat === 'prete' ? 'Prête' : 'À revoir') + '</span><b>' + titre + '</b>' + chips + plusieurs + '</div>' + alerte +
      '<div class="ci-champs">' + champ('titulaire', 'Titulaire lu sur le certificat') + salarie + champ('intitule', 'Intitulé') + champ('organisme', 'Organisme') + champ('date_obtention', 'Date d\'obtention') + champ('date_validite', 'Fin de validité') + '</div>' +
      '<div class="ci-actions">' + actions + '</div></div></article>';
  }
  function htmlImportCertificats(etat) {
    etat = etat || {};
    var rev = etat.rev, lim = (rev && rev.limites) || etat.limites || { max_fichiers: 20, max_mo: 10 }, dispo = rev ? rev.lecture_disponible : etat.lecture_disponible;
    var tete = '<div class="ci-fil">Documents de la société › <button class="ci-lien" data-ci="retour">Certifications des salariés</button> › Importer des certificats</div><h3>Importer des certificats</h3>' +
      '<p class="ci-sous">Déposez plusieurs certificats d\'un coup. Chacun est lu : titulaire, intitulé, organisme, dates. Rien n\'entre dans le référentiel avant « Confirmer ». La saisie à la main reste possible.</p>';
    var depot = '<section class="ci-carte" aria-label="Dépôt des fichiers"><h4>1. Déposer les fichiers</h4><div class="ci-depot" data-ci-depot="1"><div><b>Glisser les fichiers ici, ou les choisir</b><div class="ci-muet">PDF, JPEG ou PNG · ' + lim.max_fichiers + ' fichiers au plus par lot · ' + lim.max_mo + ' Mo au plus par fichier · un fichier peut contenir plusieurs certificats</div></div>' +
      '<button class="ci-btn prim" data-ci="choisir"' + (etat.en_cours ? ' disabled' : '') + '>Choisir les fichiers</button><input type="file" id="ci_fichiers" multiple accept="application/pdf,image/jpeg,image/png" style="display:none" onchange="window.certificatsDeposer(this.files)"></div>' +
      '<p class="ci-muet" style="margin:10px 0 0">Seul le document part vers le service de lecture. L\'annuaire (prénom, nom, poste, statut) est lu chez RH au moment du rapprochement.</p>' +
      (etat.progres ? '<div class="ci-etat alerte" data-ci-progres="1" role="status">' + e(etat.progres) + '</div>' : '') +
      (dispo === false ? '<div class="ci-etat alerte" data-ci-etat="lecture-indisponible"><span class="ci-statut alerte">Lecture indisponible</span> Le service de lecture ne répond pas. Rien n\'est lu, rien n\'est écrit. La saisie à la main reste possible : <button class="ci-lien" data-ci="main">ajouter une certification</button>.</div>' : '') +
      (etat.erreur ? '<div class="ci-etat refus" data-ci-erreur="1" role="alert">' + e(etat.erreur) + '</div>' : '') + '</section>';
    if (!rev) return CI_CSS + '<div class="ci" data-vue="import-certificats" data-lot="0">' + tete + depot + '</div>';
    var b = rev.bilan, F = rev.lot.fichiers || [], i;
    var revue = '<section class="ci-carte" aria-label="Revue du lot"><div class="ci-tete"><h4 style="margin:0">2. Revue du lot <span class="ci-muet">— déposé le ' + e(dateHeure(rev.lot.cree_le).replace(/,? (\d{2}:\d{2})$/, ' à $1')) + '</span></h4>' +
      '<button class="ci-btn prim" data-ci="confirmer-sures"' + (b.surs && !etat.en_cours ? '' : ' disabled') + '>Confirmer toutes les lignes sûres (' + b.surs + ')</button></div>' +
      '<div class="ci-bilan" data-ci-bilan="1"><div><b data-b="fichiers">' + b.fichiers_deposes + '</b><span>' + (b.fichiers_deposes > 1 ? 'fichiers déposés' : 'fichier déposé') + '</span></div><div><b data-b="lus">' + b.certificats_lus + '</b><span>' + (b.certificats_lus > 1 ? 'certificats lus' : 'certificat lu') + '</span></div>' +
      '<div class="ok"><b data-b="prets">' + b.prets + '</b><span>' + (b.prets > 1 ? 'prêts' : 'prêt') + '</span></div><div class="rev"><b data-b="a_revoir">' + b.a_revoir + '</b><span>à revoir · ' + pluriel(b.ecartes, 'écarté', 'écartés') + '</span></div>' +
      '<div class="ref"><b data-b="refuses">' + b.fichiers_refuses + '</b><span>' + (b.fichiers_refuses > 1 ? 'fichiers refusés' : 'fichier refusé') + '</span></div></div>' +
      '<p class="ci-muet" style="margin:0 0 4px">« Confirmer toutes les lignes sûres » ne prend que les lignes dont le salarié est rattaché sans doute et dont toutes les valeurs sont de lecture sûre. Une case cochée à la main n\'est pas une lecture sûre.</p>' +
      '<p class="ci-muet" data-ci-compte="1" style="margin:0 0 4px">' + pluriel(b.confirmes, 'certificat confirmé, entré dans le référentiel', 'certificats confirmés, entrés dans le référentiel') + ' · ' + pluriel(b.pages_sans_certificat, 'page sans certificat', 'pages sans certificat') + ' · ' + pluriel(b.pages_en_echec, 'page non lue', 'pages non lues') + (b.pages_a_lire ? ' · ' + pluriel(b.pages_a_lire, 'page reste à lire', 'pages restent à lire') : '') + '.</p>' +
      '<div class="ci-legende"><span><i class="sur"></i>trait plein : lecture sûre</span><span><i class="douteux"></i>pointillé : lecture douteuse, à vérifier sur la page</span><span><i class="non_lu"></i>cadre vide « non lue » : à saisir, jamais devinée</span></div></section>';
    var lignes = '', ordre = { prete: 0, a_revoir: 1, ecartee: 2, confirmee: 3 }, L = (rev.lignes || []).slice().sort(function (x, y) { return (ordre[x.etat] - ordre[y.etat]) || (x.id < y.id ? -1 : 1); });
    for (i = 0; i < L.length; i++) lignes += ciLigne(L[i], rev, etat.edition);
    var etats = '';
    for (i = 0; i < F.length; i++) {
      if (F[i].refuse) etats += '<div class="ci-etat refus" data-ci-refuse="1"><span class="ci-statut refus">Fichier refusé</span> <b>' + e(F[i].nom) + '</b> — ' + e(F[i].refuse) + '. Les autres fichiers du lot continuent.</div>';
      else {
        if ((F[i].sans_certificat || []).length) etats += '<div class="ci-etat alerte" data-ci-sans-certificat="1"><span class="ci-statut alerte">Sans certificat</span> <b>' + e(F[i].nom) + '</b> — ' + (F[i].sans_certificat.length > 1 ? 'pages ' : 'page ') + F[i].sans_certificat.join(', ') + ' : aucun certificat reconnu, rien n\'est proposé pour ' + (F[i].sans_certificat.length > 1 ? 'ces pages' : 'cette page') + '.</div>';
        if ((F[i].echecs || []).length) etats += '<div class="ci-etat refus" data-ci-echec="1"><span class="ci-statut refus">Page non lue</span> <b>' + e(F[i].nom) + '</b> — ' + F[i].echecs.map(function (x) { return 'page ' + x.n + ' : ' + e(x.motif); }).join(' ; ') + '. La saisie à la main reste possible.</div>';
      }
    }
    if (rev.annuaire && rev.annuaire.illisible) etats += '<div class="ci-etat alerte" data-ci-etat="annuaire-illisible"><span class="ci-statut alerte">Annuaire illisible</span> L\'annuaire n\'a pas pu être lu chez RH (' + e(rev.annuaire.illisible) + '). Les certificats sont lus, le rattachement au salarié se fait à la main, par le nom.</div>';
    return CI_CSS + '<div class="ci" data-vue="import-certificats" data-lot="1">' + tete + depot + revue + lignes +
      (etats ? '<section class="ci-carte" aria-label="Fichiers refusés et états"><h4>Fichiers refusés et lecture impossible</h4>' + etats + '</section>' : '') + '</div>';
  }

  return { htmlImportCertificats: htmlImportCertificats, CSS: CSS, htmlEtude: htmlEtude, htmlEtudes: htmlEtudes, htmlCoffre: htmlCoffre, htmlParams: htmlParams, lignesDossier: lignesDossier, EN_COURS: EN_COURS, dateHeure: dateHeure, usd: usd,
    htmlReferences: htmlReferences, htmlCertifications: htmlCertifications, htmlChoixReferences: htmlChoixReferences, htmlChoixPersonnel: htmlChoixPersonnel, htmlApercuImport: htmlApercuImport };
}));

/* =========================================================================
 * Branchement navigateur
 * ========================================================================= */
if (typeof window !== 'undefined' && typeof document !== 'undefined') (function () {
  'use strict';
  var M = window.MPEtude, U = window.MPEtudeUI;
  var E = { veilleId: null, data: null, onglet: 'etude', sel: null, reg: null, timer: null, charge: false, erreur: null };
  window.S = window.S || {};

  function pb() { return document.getElementById('pb'); }
  function api(url, opts) { return window.apiFetch ? window.apiFetch(url, opts) : fetch(url, opts).then(function (r) { if (!r.ok) return r.text().then(function (t) { throw new Error('HTTP ' + r.status + ': ' + t); }); return r.json(); }); }
  function msg(t, ok) { if (window.toast) window.toast(t, ok); }

  /* Page « Études » : liste de toutes les études (une ligne par AO), rafraîchie tant qu'une étude est en cours. */
  var L = { lignes: null, erreur: null, conso: null, timer: null };
  function chargerEtudes() {
    return api('/api/etudes').then(function (r) { L.lignes = (r && r.etudes) || []; L.conso = r ? r.conso_mois_usd : null; L.erreur = null; if (window.S.page === 'etudes') dessinerEtudes(); })
      .catch(function (x) { L.erreur = x.message; if (window.S.page === 'etudes') dessinerEtudes(); });
  }
  function dessinerEtudes() {
    var el = pb(); if (!el || window.S.page !== 'etudes') return;
    if (L.erreur) { el.innerHTML = '<div class="info-box info-amber">Liste des études illisible : ' + window.esc(L.erreur) + '</div>'; return; }
    if (!L.lignes) { el.innerHTML = '<div style="padding:20px;font-size:14px">Chargement des études…</div>'; return; }
    el.innerHTML = U.htmlEtudes(L.lignes, { conso_mois_usd: L.conso });
    clearTimeout(L.timer);
    if (L.lignes.some(function (l) { return l.en_cours; })) L.timer = setTimeout(function () { if (window.S.page !== 'etudes') return; api('/api/etudes-tick').catch(function () { return null; }).then(chargerEtudes); }, 20000);
  }
  window.etudesOuvrir = function () { L.lignes = null; L.erreur = null; window.nav('etudes'); };

  window.etudeOuvrir = function (veilleId, onglet) {
    E.veilleId = veilleId; E.data = null; E.onglet = onglet || 'etude'; E.sel = null; E.erreur = null;
    window.nav('etude');
  };
  window.etudeBoutonVeille = function (r) {
    if (!r || r.dce_status !== 'ready') return '';
    return '<button class="act" title="Étude du DCE" onclick="etudeOuvrir(\'' + String(r.id).replace(/'/g, '') + '\')" style="color:#1d3a6e;font-weight:600">Étude</button>';
  };
  window.etudeBoutonAO = function (a) {
    if (!a || !a.veille_id) return '';
    return '<button class="act" title="Étude du DCE" onclick="etudeOuvrir(\'' + String(a.veille_id).replace(/'/g, '') + '\')" style="color:#1d3a6e;font-weight:600">Étude</button>';
  };

  function charger() {
    if (!E.veilleId) return;
    api('/api/etudes?veilleId=' + encodeURIComponent(E.veilleId)).then(function (d) {
      E.data = d; E.erreur = null; dessiner(); relancerSiEnCours();
    }).catch(function (x) { E.erreur = x.message; dessiner(); });
  }
  /* Relève tant que l'étude est en cours : AUCUN délai d'attente côté écran, le lot peut durer. */
  function relancerSiEnCours() {
    if (E.timer) { clearTimeout(E.timer); E.timer = null; }
    var c = E.data && E.data.courante;
    if (!c || !U.EN_COURS[c.statut] || window.S.page !== 'etude') return;
    E.timer = setTimeout(function () {
      api('/api/etudes-tick').catch(function () { return null; }).then(function () { if (window.S.page === 'etude') charger(); });
    }, 15000);
  }
  function dessiner() {
    var el = pb(); if (!el || window.S.page !== 'etude') return;
    if (E.erreur) { el.innerHTML = '<div class="info-box info-amber">Étude illisible : ' + window.esc(E.erreur) + '</div>'; return; }
    if (!E.data) { el.innerHTML = '<div style="padding:20px;font-size:14px">Chargement de l\'étude…</div>'; return; }
    try {
      var out = U.htmlEtude(E.data, { onglet: E.onglet, sel: E.sel, dialogue: E.dialogue, dialogueErreur: E.dialogueErreur, dialogueEnCours: E.dialogueEnCours, dialogueAttente: E.dialogueAttente });
      E.reg = out.reg; el.innerHTML = out.html;
    } catch (x) {
      el.innerHTML = '<div class="info-box info-amber">Écran Étude : affichage impossible (' + window.esc(x.message) + ').</div>';
    }
  }
  /* Aperçu d'une pièce produite par MP (DG 06/12/2026) : Word converti en page lisible dans une grande fenêtre (téléchargement du Word depuis
   * l'aperçu, écarts nommés) ; PDF affiché par le navigateur ; Excel téléchargé. */
  function apercu(type) {
    var c = E.data && E.data.courante; if (!c) return;
    var base = '/api/etude-fichier?id=' + encodeURIComponent(c.id) + '&veilleId=' + encodeURIComponent(c.veilleId) + '&quoi=' + encodeURIComponent(type);
    var f = M.formatPiece(type);
    if (f === 'pdf') { var w = window.open(base + '&inline=1', '_blank'); if (!w) msg('Le navigateur a bloqué l\'ouverture : autoriser les fenêtres pour MP.'); return; }
    if (f !== 'docx') { telecharger(type); return; }
    msg('Préparation de l\'aperçu…', true);
    api(base + '&format=html').then(function (r) {
      var av = (r.avertissements || []).map(function (a) { return '<li>' + window.esc(a) + '</li>'; }).join('');
      var st = r.stats || {};
      window.openMod(window.esc(r.nom || type), '<div class="et-apercu" data-apercu-doc="' + window.esc(type) + '">' + r.html + '</div>' +
        '<div class="et-ap-pied"><button class="et-btn pri" data-apercu-telecharger="' + window.esc(type) + '" onclick="window.etudeTelecharger(this.getAttribute(\'data-apercu-telecharger\'))">Télécharger le Word</button>' +
        '<div class="et-note">' + (st.titres || 0) + ' titre(s), ' + (st.paragraphes || 0) + ' paragraphe(s), ' + (st.tableaux || 0) + ' tableau(x)' + (av ? '<ul>' + av + '</ul>' : '') + '</div></div>', null);
      document.getElementById('mbox').classList.add('large');
    }).catch(function (x) { msg('Aperçu impossible : ' + x.message); });
  }
  window.etudeTelecharger = function (type) { telecharger(type); };
  /* Pièce du DCE (DG 06/12/2026) : PDF, image ou texte dans un nouvel onglet (à la page citée), autres formats téléchargés. */
  function ouvrirDce(fichier, page) {
    var c = E.data && E.data.courante; if (!c) return;
    var url = '/api/etude-fichier?id=' + encodeURIComponent(c.id) + '&veilleId=' + encodeURIComponent(c.veilleId) + '&quoi=dce&fichier=' + encodeURIComponent(fichier);
    if (['pdf', 'jpg', 'jpeg', 'png', 'gif', 'txt'].indexOf(String(fichier).toLowerCase().split('.').pop()) >= 0) {
      var w = window.open(url + (page ? '#page=' + page : ''), '_blank');
      if (!w) msg('Le navigateur a bloqué l\'ouverture : autoriser les fenêtres pour MP, ou télécharger la pièce depuis l\'onglet « Fichiers du DCE ».');
      return;
    }
    telecharger(null, url);
  }
  function telecharger(quoi, url) {
    var c = E.data && E.data.courante; if (!c && !url) return;
    msg('Préparation du fichier…');
    fetch(url || ('/api/etude-fichier?id=' + encodeURIComponent(c.id) + '&veilleId=' + encodeURIComponent(c.veilleId) + '&quoi=' + encodeURIComponent(quoi))).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error(t); });
      var cd = r.headers.get('Content-Disposition') || '', m = cd.match(/filename\*=UTF-8''([^;]+)/);
      var nom = m ? decodeURIComponent(m[1]) : quoi;
      return r.blob().then(function (b) { var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = nom; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000); });
    }).catch(function (x) { msg('Téléchargement impossible : ' + x.message); });
  }
  function lancer() {
    var c = E.data && E.data.courante;
    var type = (c && c.type === 'pre' && c.statut === 'prete') ? 'complete' : 'complete';
    api('/api/etude-lancer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ veilleId: E.veilleId, type: type }) })
      .then(function () { msg('Étude lancée : quelques minutes.', true); charger(); })
      .catch(function (x) { msg('Lancement impossible : ' + x.message); charger(); });
  }
  function urlDialogue() { var c = E.data && E.data.courante; return '/api/etude-dialogue?etudeId=' + encodeURIComponent(c.id) + '&veilleId=' + encodeURIComponent(E.veilleId); }
  function chargerDialogue() {
    var c = E.data && E.data.courante; if (!c || c.statut !== 'prete') return;
    api(urlDialogue()).then(function (r) { E.dialogue = r.dialogue; E.dialogueErreur = null; dessiner(); }).catch(function (x) { E.dialogueErreur = x.message; dessiner(); });
  }
  function dialoguer() {
    var c = E.data && E.data.courante, ta = document.getElementById('et-dlg-texte'); if (!c || !ta) return;
    var texte = ta.value.replace(/^\s+|\s+$/g, ''); if (!texte) { msg('Écrire un message'); return; }
    E.dialogueEnCours = true; E.dialogueAttente = null; dessiner();
    api(urlDialogue(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ etudeId: c.id, veilleId: E.veilleId, message: texte }) })
      .then(function (r) { E.dialogue = r.dialogue; E.dialogueEnCours = false; dessiner(); })
      .catch(function (x) { attendreReponse(((E.dialogue && E.dialogue.messages) || []).length, 0, x.message); });
  }
  /* L'API MP coupe à 45 s mais la fonction va au bout et enregistre la réponse : on relit le fil toutes les 5 s, 90 s au plus. */
  function attendreReponse(nAvant, essai, erreur) {
    api(urlDialogue()).then(function (r) {
      var n = (r.dialogue.messages || []).length;
      if (n >= nAvant + 2) { E.dialogue = r.dialogue; E.dialogueEnCours = false; dessiner(); return; }
      if (essai >= 18) { E.dialogue = r.dialogue; E.dialogueEnCours = false; dessiner(); msg('Pas de réponse enregistrée après 90 s (' + erreur + ') : réessayer avec une demande plus courte'); return; }
      E.dialogueAttente = 'Réponse longue : la coupure de 45 s est passée, relecture du fil (' + (essai + 1) + ')…'; dessiner();
      setTimeout(function () { attendreReponse(nAvant, essai + 1, erreur); }, 5000);
    }).catch(function () { setTimeout(function () { attendreReponse(nAvant, essai + 1, erreur); }, 5000); });
  }
  function appliquerDialogue(index) {
    var c = E.data && E.data.courante; if (!c) return;
    var choix = []; document.querySelectorAll('.et-dlg-ck').forEach(function (k) { if (k.checked && k.closest('.et-dlg') && k.closest('.et-dlg').querySelector('[data-appliquer="' + index + '"]')) choix.push(+k.getAttribute('data-i')); });
    if (!choix.length) { msg('Cocher au moins une modification'); return; }
    api(urlDialogue(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ etudeId: c.id, veilleId: E.veilleId, action: 'appliquer', index: index, choix: choix }) })
      .then(function (r) { E.dialogue = r.dialogue; msg(r.appliquees.length + ' modification(s) appliquée(s)' + (r.ecartees.length ? ', ' + r.ecartees.length + ' écartée(s)' : ''), true); charger(); })
      .catch(function (x) { msg('Application impossible : ' + x.message); chargerDialogue(); });
  }
  function completer() {
    var c = E.data && E.data.courante; if (!c) return;
    api('/api/etude-completer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ etudeId: c.id, veilleId: E.veilleId }) })
      .then(function () { msg('Marques, références et PA demandés : quelques minutes.', true); charger(); })
      .catch(function (x) { msg('Complément impossible : ' + x.message); charger(); });
  }
  function valider(quoi) {
    var c = E.data && E.data.courante; if (!c) return;
    if (quoi === 'references') {
      var refs = (E.data.extras && (E.data.extras.references_toutes || E.data.extras.references)) || [];
      var dejaRef = (c.validations && c.validations.references && c.validations.references.choix) || [];
      window.openMod('Références à présenter', U.htmlChoixReferences(refs, dejaRef) + '<div class="et-note">Pour compléter la liste : menu « Références clients ».</div>', function () {
        var ch = []; document.querySelectorAll('.et-ref-ck').forEach(function (k) { if (k.checked) { var m = refs[+k.getAttribute('data-i')]; ch.push({ id: m.id, source: m.source, client: m.client, objet: m.objet, marche_ref: m.marche_ref, annee: m.annee, montant: m.montant }); } });
        if (!ch.length) { msg('Cochez au moins une référence'); return; }
        envoyerValidation('references', ch);
      });
      return;
    }
    api('/api/etude-fichier?id=' + encodeURIComponent(c.id) + '&veilleId=' + encodeURIComponent(c.veilleId) + '&quoi=personnel').then(function (r) {
      var pers = (r && r.personnel) || [];
      var dejaIds = ((c.validations && c.validations.moyens_humains && c.validations.moyens_humains.choix) || []).map(function (x) { return x.id; });
      var dejaConf = {}; ((c.validations && c.validations.moyens_humains && c.validations.moyens_humains.choix) || []).forEach(function (x) { (x.confirmations || []).forEach(function (k) { dejaConf[k.cert_id] = k.texte; }); });
      var h = U.htmlChoixPersonnel(pers, dejaIds, { base: r.base, date_reference: r.date_reference, confirmations: dejaConf }) + '<div class="et-note">Pour compléter les certifications : menu « Certifications des salariés ».</div>';
      window.openMod('Moyens humains : choisir les noms', h, function () {
        var ch = []; document.querySelectorAll('.et-pers-ck').forEach(function (k) { if (k.checked) { var x = pers[+k.getAttribute('data-i')], cf = []; document.querySelectorAll('.mh-conf-txt[data-i="' + k.getAttribute('data-i') + '"]').forEach(function (ta) { if (ta.value.replace(/\s+/g, '')) cf.push({ cert_id: ta.getAttribute('data-cert'), texte: ta.value }); }); var o = { id: x.id, nom: x.nom, poste: x.poste }; if (cf.length) o.confirmations = cf; ch.push(o); } });
        envoyerValidation('moyens_humains', ch); /* un seul choix de noms, partagé par « Moyens humains » et « Moyens humains et techniques » */
      });
    }).catch(function (x) { msg('Personnel illisible : ' + x.message); });
  }
  function envoyerValidation(quoi, choix) {
    var c = E.data.courante;
    api('/api/etude-valider', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ etudeId: c.id, veilleId: c.veilleId, quoi: quoi, choix: choix }) })
      .then(function () { window.closeMod(); msg('Choix enregistré', true); charger(); })
      .catch(function (x) { msg('Enregistrement impossible : ' + x.message); });
  }
  function copierQuestions() {
    var qs = ((E.data.courante.resultat || {}).questions || []).map(function (q, i) { return (i + 1) + '. ' + q.question; }).join('\n');
    if (navigator.clipboard) navigator.clipboard.writeText(qs).then(function () { msg('Questions copiées', true); }, function () { msg('Copie refusée par le navigateur'); });
  }

  /* ---------- Coffre ---------- */
  var K = { docs: null, filtre: null, rappel: null, ia: false, regles: {} };
  function chargerCoffre() {
    return api('/api/coffre').then(function (r) { K.docs = (r && r.documents) || []; K.rappel = r && r.rappel_jours != null ? r.rappel_jours : null; K.ia = !!(r && r.analyse_ia); K.regles = (r && r.regles) || {}; window.S.coffreDocs = K.docs; window.S.coffreRappel = K.rappel; window.S.coffreRegles = K.regles; if (window.S.page === 'coffre') dessinerCoffre(); return K.docs; })
      .catch(function (x) { if (window.S.page === 'coffre') pb().innerHTML = '<div class="info-box info-amber">Coffre illisible : ' + window.esc(x.message) + '</div>'; });
  }
  function dessinerCoffre() {
    var el = pb(); if (!el) return;
    if (!K.docs) { el.innerHTML = '<div style="padding:20px;font-size:14px">Chargement du coffre…</div>'; return; }
    try { el.innerHTML = U.htmlCoffre(K.docs, Date.now(), K.filtre, { rappel_jours: K.rappel, analyse_ia: K.ia, regles: K.regles || {} }); } catch (x) { el.innerHTML = '<div class="info-box info-amber">Documents de la société : affichage impossible (' + window.esc(x.message) + ').</div>'; }
  }
  function voirCoffre(id, v) {
    api('/api/coffre-lien?id=' + encodeURIComponent(id) + (v ? '&v=' + encodeURIComponent(v) : '')).then(function (r) { window.open(r.url, '_blank', 'noopener'); }).catch(function (x) { msg('Lien impossible : ' + x.message); });
  }
  function formDepot(type, docId, prefill) {
    prefill = prefill || {};
    var doc = docId ? (K.docs || []).filter(function (d) { return d.id === docId; })[0] : null;
    var types = M.COFFRE_TYPES.map(function (t) { return '<option value="' + t.cle + '"' + (((doc && doc.type) || type) === t.cle ? ' selected' : '') + '>' + t.l + '</option>'; }).join('');
    var h = (doc ? '<div style="font-size:14px;margin-bottom:8px">Nouvelle version de : <b>' + window.esc(doc.libelle || M.libelleDe(M.COFFRE_TYPES, doc.type)) + '</b> (les versions précédentes restent dans l\'historique)</div>' :
      '<div class="fg"><label>Type</label><select class="fc" id="cf-type">' + types + '</select></div><div class="fg"><label>Libellé</label><input class="fc" id="cf-lib" placeholder="ex. Attestation fiscale 2026 ; pour un RIB : la banque (un RIB par banque)" value="' + window.esc(prefill.libelle || '') + '"></div><div class="fg"><label>Marché (pour une attestation de bonne exécution)</label><input class="fc" id="cf-marche" placeholder="référence du marché" value="' + window.esc(prefill.marche_ref || '') + '"></div>') +
      '<div class="fr2"><div class="fg"><label>Date d\'émission</label><input class="fc" id="cf-em" type="date"></div><div class="fg"><label>Date de fin de validité' + (K.ia ? ' (vide : l\'IA la relève sur le PDF ou l\'image)' : '') + '</label><input class="fc" id="cf-val" type="date"></div></div>' +
      '<div class="fg"><label>Organisme émetteur (facultatif : l\'IA le propose à la lecture)</label><input class="fc" id="cf-org" value="' + window.esc(prefill.emetteur || '') + '"></div>' +
      '<div class="fg"><label>Fichier (PDF, JPEG, PNG ou Word, 15 Mo au plus)</label><input class="fc" id="cf-fic" type="file" accept=".pdf,.jpg,.jpeg,.png,.docx"></div>';
    window.openMod(doc ? 'Nouvelle version' : 'Déposer un document de la société', h, function () {
      var f = document.getElementById('cf-fic').files[0];
      if (!f) { alert('Choisir un fichier'); return; }
      var rd = new FileReader();
      rd.onload = function () {
        var b64 = String(rd.result).split(',')[1];
        var body = { id: doc ? doc.id : null, type: doc ? doc.type : document.getElementById('cf-type').value, libelle: doc ? null : document.getElementById('cf-lib').value, marche_ref: doc ? null : (document.getElementById('cf-marche').value || null),
          date_emission: document.getElementById('cf-em').value || null, date_validite: document.getElementById('cf-val').value || null, emetteur: document.getElementById('cf-org').value || null, nom_fichier: f.name, mime: f.type, contenu: b64 };
        api('/api/coffre', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
          .then(function (r) {
            window.closeMod(); chargerCoffre().then(function () { if (prefill.apres) prefill.apres(); });
            var dd = r && r.document, vv = dd && M.versionCourante(dd);
            if (r && r.analyse_ia && dd && vv) { msg('Document enregistré. Lecture des dates par l\'IA en cours…', true); lireIa(dd.id, vv.v); } else msg('Document enregistré', true);
          })
          .catch(function (x) { msg('Dépôt impossible : ' + x.message); });
      };
      rd.readAsDataURL(f);
    });
  }

  function g(id) { var el = document.getElementById(id); return el ? el.value : ''; }
  function docCoffre(id) { return (K.docs || []).filter(function (d) { return d.id === id; })[0] || null; }
  function modifierCoffre(body, ok) {
    return api('/api/coffre-modifier', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function () { window.closeMod(); msg(ok, true); return chargerCoffre(); })
      .catch(function (x) { msg('Modification impossible : ' + x.message); });
  }
  function lireIa(id, v) {
    return api('/api/coffre-analyser', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: id, v: v }) })
      .then(function (r) {
        var a = (r && r.analyse) || {};
        if (a.etat === 'lue') msg('Lecture IA terminée' + (a.date_validite ? ' : fin de validité ' + M.dateFR(a.date_validite) : ' : aucune date de fin de validité trouvée, à saisir'), true);
        else msg('Lecture IA : ' + (a.motif || a.etat || 'sans résultat'));
        return chargerCoffre();
      })
      .catch(function (x) { msg('Lecture IA impossible : ' + x.message); return chargerCoffre(); });
  }
  function formModifier(docId) {
    var doc = docCoffre(docId); if (!doc) return;
    var v = M.versionCourante(doc) || {};
    var types = M.COFFRE_TYPES.map(function (t) { return '<option value="' + t.cle + '"' + (doc.type === t.cle ? ' selected' : '') + '>' + t.l + '</option>'; }).join('');
    var h = '<div class="fg"><label>Type</label><select class="fc" id="cm-type">' + types + '</select></div><div class="fg"><label>Libellé</label><input class="fc" id="cm-lib" value="' + window.esc(doc.libelle || '') + '"></div>' +
      '<div class="fg"><label>Marché (pour une attestation de bonne exécution)</label><input class="fc" id="cm-marche" value="' + window.esc(doc.marche_ref || '') + '"></div>' +
      (v.v ? '<div style="font-size:13px;margin:6px 0">Dates de la version courante v' + v.v + ' — ' + window.esc(M.nomFichierVersion(v)) + '</div><div class="fr2"><div class="fg"><label>Date d\'émission</label><input class="fc" id="cm-em" type="date" value="' + (v.date_emission || '') + '"></div><div class="fg"><label>Date de fin de validité</label><input class="fc" id="cm-val" type="date" value="' + (v.date_validite || '') + '"></div></div><div class="fg"><label>Organisme émetteur</label><input class="fc" id="cm-org" value="' + window.esc(v.emetteur || '') + '"></div>' : '<div class="et-note">Aucune version active : les dates se saisissent au dépôt d\'une nouvelle version.</div>') +
      '<div class="et-note">Pour remplacer le fichier : « Nouvelle version ». Pour retirer un document erroné : « Annuler le document ». Chaque modification est journalisée.</div>';
    window.openMod('Modifier le document', h, function () {
      var body = { id: doc.id, action: 'modifier', type: g('cm-type'), libelle: g('cm-lib'), marche_ref: g('cm-marche') || null };
      if (v.v) { body.v = v.v; body.date_emission = g('cm-em') || null; body.date_validite = g('cm-val') || null; body.emetteur = g('cm-org') || null; }
      modifierCoffre(body, 'Document modifié');
    });
  }
  function formAnnuler(docId, v) {
    var doc = docCoffre(docId); if (!doc) return;
    var lib = window.esc(doc.libelle || M.libelleDe(M.COFFRE_TYPES, doc.type));
    var h = '<div style="font-size:14px;margin-bottom:8px">' + (v ? 'Annuler la version v' + v + ' de <b>' + lib + '</b> : la version précédente redevient la version courante, le fichier reste consultable dans l\'historique.' : 'Annuler le document <b>' + lib + '</b> : il sort du coffre et du dossier de réponse, reste listé sous « Documents annulés » et peut être rétabli.') + '</div>' +
      '<div class="fg"><label>Motif (obligatoire)</label><input class="fc" id="ca-motif" placeholder="ex. mauvais fichier déposé, document d\'une autre société"></div>';
    window.openMod(v ? 'Annuler une version' : 'Annuler le document', h, function () {
      var m = g('ca-motif'); if (!m) { msg('Le motif est obligatoire'); return; }
      modifierCoffre(v ? { id: doc.id, action: 'annuler_version', v: v, motif: m } : { id: doc.id, action: 'annuler', motif: m }, v ? 'Version annulée' : 'Document annulé');
    });
  }

  /* ---------- Référentiels : références clients, certifications des salariés (demande du DG 03/12/2026) ---------- */
  var RF = { refs: null, erreur: null, ia: false }, CT = { certs: null, personnel: null, rappel: null, erreur: null };
  function chargerReferences() {
    return api('/api/references').then(function (r) { RF.refs = (r && r.references) || []; RF.ia = !!(r && r.analyse_ia); RF.erreur = null; if (window.S.page === 'references') dessinerReferences(); })
      .catch(function (x) { RF.erreur = x.message; if (window.S.page === 'references') dessinerReferences(); });
  }
  function dessinerReferences() {
    var el = pb(); if (!el || window.S.page !== 'references') return;
    if (RF.erreur) { el.innerHTML = '<div class="info-box info-amber">Références illisibles : ' + window.esc(RF.erreur) + '</div>'; return; }
    if (!RF.refs) { el.innerHTML = '<div style="padding:20px;font-size:14px">Chargement des références…</div>'; return; }
    try { el.innerHTML = U.htmlReferences(RF.refs, K.docs || window.S.coffreDocs || [], Date.now(), { analyse_ia: RF.ia }); } catch (x) { el.innerHTML = '<div class="info-box info-amber">Références clients : affichage impossible (' + window.esc(x.message) + ').</div>'; }
  }
  function chargerCertifications() {
    return api('/api/certifications').then(function (r) { CT.certs = (r && r.certifications) || []; CT.personnel = (r && r.personnel) || []; CT.rappel = r && r.rappel_jours != null ? r.rappel_jours : null; CT.annuaireIllisible = (r && r.annuaire_illisible) || null; CT.erreur = null; if (window.S.page === 'certifications') dessinerCertifications(); })
      .catch(function (x) { CT.erreur = x.message; if (window.S.page === 'certifications') dessinerCertifications(); });
  }
  function dessinerCertifications() {
    var el = pb(); if (!el || window.S.page !== 'certifications') return;
    if (CT.erreur) { el.innerHTML = '<div class="info-box info-amber">Certifications illisibles : ' + window.esc(CT.erreur) + '</div>'; return; }
    if (CI.ouvert) { ciDessiner(); return; }
    if (!CT.certs) { el.innerHTML = '<div style="padding:20px;font-size:14px">Chargement des certifications…</div>'; return; }
    try { el.innerHTML = U.htmlCertifications(CT.certs, CT.personnel, Date.now(), { rappel_jours: CT.rappel, annuaire_illisible: CT.annuaireIllisible }); } catch (x) { el.innerHTML = '<div class="info-box info-amber">Certifications : affichage impossible (' + window.esc(x.message) + ').</div>'; }
  }
  function ficheDe(liste, id) { return (liste || []).filter(function (f) { return f.id === id; })[0] || null; }
  function envoyerFiche(route, body, ok, apres) {
    return api(route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { window.closeMod(); msg(ok, true); return apres().then(function () { return r; }); })
      .catch(function (x) { msg('Enregistrement impossible : ' + x.message); });
  }
  function champTexte(id, lib, val, type, aide) { return '<div class="fg"><label>' + lib + '</label><input class="fc" id="' + id + '" type="' + (type || 'text') + '" value="' + window.esc(val == null ? '' : val) + '"' + (aide ? ' placeholder="' + window.esc(aide) + '"' : '') + '></div>'; }
  function formReference(id) {
    var r = id ? ficheDe(RF.refs, id) : null, v = r || {};
    var h = champTexte('rf-client', 'Client (maître d\'ouvrage)', v.client, 'text', 'ex. ONEE, CHU, société privée') + champTexte('rf-objet', 'Objet des travaux ou prestations', v.objet) +
      '<div class="fr2">' + champTexte('rf-marche', 'Référence du marché (rattache l\'attestation du coffre)', v.marche_ref) + champTexte('rf-annee', 'Année', v.annee, 'number') + '</div>' +
      '<div class="fr2">' + champTexte('rf-debut', 'Début', v.date_debut, 'date') + champTexte('rf-fin', 'Fin (réception)', v.date_fin, 'date') + '</div>' +
      '<div class="fr2">' + champTexte('rf-montant', 'Montant (DH TTC)', v.montant == null ? '' : v.montant, 'text') + champTexte('rf-lieu', 'Lieu', v.lieu) + '</div>' +
      '<div class="fr2">' + champTexte('rf-domaine', 'Domaine (mots-clés : câblage, réseau, WiFi, sécurité…)', v.domaine) + champTexte('rf-contact', 'Contact chez le client', v.contact) + '</div>' + champTexte('rf-remarque', 'Remarque', v.remarque) +
      (r && r.a_confirmer ? '<label style="display:flex;gap:6px;align-items:center;font-size:14px;margin:6px 0"><input type="checkbox" id="rf-confirmer" checked> Fiche relue sur l\'attestation : la confirmer en enregistrant</label>' : '') +
      (r ? '<div class="et-note">Chaque modification est journalisée. Pour retirer la fiche : « Annuler ».</div>' : '');
    window.openMod(r ? 'Modifier la référence' : 'Ajouter une référence client', h, function () {
      var body = { action: r ? 'modifier' : 'creer', id: r ? r.id : undefined, confirmer: !!(document.getElementById('rf-confirmer') && document.getElementById('rf-confirmer').checked), client: g('rf-client'), objet: g('rf-objet'), marche_ref: g('rf-marche'), annee: g('rf-annee'), date_debut: g('rf-debut'), date_fin: g('rf-fin'), montant: g('rf-montant'), lieu: g('rf-lieu'), domaine: g('rf-domaine'), contact: g('rf-contact'), remarque: g('rf-remarque') };
      envoyerFiche('/api/references', body, r ? 'Référence modifiée' : 'Référence ajoutée', chargerReferences);
    });
  }
  function formCertification(id) {
    var c = id ? ficheDe(CT.certs, id) : null, v = c || {};
    var opts = '<option value="">— nom saisi à la main (hors liste RH) —</option>' + (CT.personnel || []).map(function (p) { return '<option value="' + window.esc(p.id) + '" data-nom="' + window.esc(p.nom) + '" data-poste="' + window.esc(p.poste) + '"' + (v.personne_id === p.id ? ' selected' : '') + '>' + window.esc(p.nom) + ' — ' + window.esc(p.poste) + '</option>'; }).join('');
    var h = '<div class="fg"><label>Salarié (liste RH, lecture seule)</label><select class="fc" id="ct-pers">' + opts + '</select></div>' +
      '<div class="fr2">' + champTexte('ct-nom', 'Nom affiché dans le dossier', v.personne_nom) + champTexte('ct-poste', 'Fonction', v.poste) + '</div>' +
      '<div class="fr2">' + champTexte('ct-intitule', 'Certification (ex. CCNA, NSE 4, Azure Administrator)', v.intitule) + champTexte('ct-organisme', 'Organisme (Cisco, Fortinet, Microsoft…)', v.organisme) + '</div>' +
      '<div class="fr2">' + champTexte('ct-niveau', 'Niveau', v.niveau) + champTexte('ct-numero', 'Numéro du certificat', v.numero) + '</div>' +
      '<div class="fr2">' + champTexte('ct-obt', 'Obtenue le', v.date_obtention, 'date') + champTexte('ct-val', 'Fin de validité (vide : permanente)', v.date_validite, 'date') + '</div>' + champTexte('ct-remarque', 'Remarque', v.remarque) +
      '<div class="fg"><label>' + (v.scan ? 'Remplacer le fichier du certificat (l\'ancien reste dans l\'historique)' : 'Fichier du certificat (PDF, JPEG, PNG ou Word, 15 Mo au plus)') + '</label><input class="fc" id="ct-fic" type="file" accept=".pdf,.jpg,.jpeg,.png,.docx"></div>';
    window.openMod(c ? 'Modifier la certification' : 'Ajouter une certification', h, function () {
      var sel = document.getElementById('ct-pers'), o = sel.options[sel.selectedIndex];
      var body = { action: c ? 'modifier' : 'creer', id: c ? c.id : undefined, personne_id: sel.value || null, personne_nom: g('ct-nom') || (o && o.getAttribute('data-nom')) || '', poste: g('ct-poste') || (o && o.getAttribute('data-poste')) || '',
        intitule: g('ct-intitule'), organisme: g('ct-organisme'), niveau: g('ct-niveau'), numero: g('ct-numero'), date_obtention: g('ct-obt'), date_validite: g('ct-val'), remarque: g('ct-remarque') };
      var f = document.getElementById('ct-fic').files[0];
      var envoyer = function () { envoyerFiche('/api/certifications', body, c ? 'Certification modifiée' : 'Certification ajoutée', chargerCertifications); };
      if (!f) { envoyer(); return; }
      var rd = new FileReader();
      rd.onload = function () { body.fichier = { mime: f.type, nom_fichier: f.name, contenu: String(rd.result).split(',')[1] }; envoyer(); };
      rd.readAsDataURL(f);
    });
    var sel = document.getElementById('ct-pers');
    if (sel) sel.addEventListener('change', function () { var o = sel.options[sel.selectedIndex]; if (sel.value) { document.getElementById('ct-nom').value = o.getAttribute('data-nom') || ''; document.getElementById('ct-poste').value = o.getAttribute('data-poste') || ''; } });
  }
  function formAnnulerFiche(route, liste, id, libelle, apres) {
    var f = ficheDe(liste, id); if (!f) return;
    var h = '<div style="font-size:14px;margin-bottom:8px">Annuler <b>' + window.esc(libelle(f)) + '</b> : la fiche sort des propositions, reste listée sous « Fiches annulées » et peut être rétablie.</div><div class="fg"><label>Motif (obligatoire)</label><input class="fc" id="fa-motif" placeholder="ex. doublon, référence d\'une autre société, erreur de saisie"></div>';
    window.openMod('Annuler la fiche', h, function () { var m = g('fa-motif'); if (!m) { msg('Le motif est obligatoire'); return; } envoyerFiche(route, { id: f.id, action: 'annuler', motif: m }, 'Fiche annulée', apres); });
  }
  /* Import en deux temps : aperçu (lecture seule) puis import des lignes cochées. */
  function formImport(route, schema, apres) {
    var h = '<div style="font-size:14px;margin-bottom:8px">Classeur Excel (.xlsx) ou fichier CSV, première feuille, avec une ligne d\'en-tête. Colonnes reconnues : ' + schema.colonnes.map(function (c) { return window.esc(M.libelleChampFiche(c[0])); }).join(', ') + ' (obligatoires : ' + schema.obligatoires.map(function (k) { return window.esc(M.libelleChampFiche(k)); }).join(' et ') + '). Un aperçu s\'affiche avant tout enregistrement.</div>' +
      '<div class="fg"><label>Fichier</label><input class="fc" id="imp-fic" type="file" accept=".xlsx,.csv,.txt"></div>';
    window.openMod('Importer un tableau', h, function () {
      var f = document.getElementById('imp-fic').files[0]; if (!f) { msg('Choisir un fichier'); return; }
      var rd = new FileReader();
      rd.onload = function () {
        msg('Lecture du tableau…', true);
        api(route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'apercu', nom_fichier: f.name, mime: f.type, contenu: String(rd.result).split(',')[1] }) })
          .then(function (a) {
            var fiches = (a && a.fiches) || [];
            window.openMod('Aperçu de l\'import', U.htmlApercuImport(a, schema), fiches.length ? function () {
              var ch = []; document.querySelectorAll('.et-imp-ck').forEach(function (k) { if (k.checked) ch.push(fiches[+k.getAttribute('data-i')]); });
              if (!ch.length) { msg('Cochez au moins une ligne'); return; }
              api(route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'importer', nom_fichier: f.name, fiches: ch }) })
                .then(function (r) { window.closeMod(); var n = (r.importees || []).length, ec = (r.ecartees || []).length; msg(n + ' fiche' + (n > 1 ? 's' : '') + ' importée' + (n > 1 ? 's' : '') + (ec ? ', ' + ec + ' écartée' + (ec > 1 ? 's' : '') : ''), true); return apres(); })
                .catch(function (x) { msg('Import impossible : ' + x.message); });
            } : null);
          }).catch(function (x) { msg('Lecture impossible : ' + x.message); });
      };
      rd.readAsDataURL(f);
    });
  }
  /* Scan d'attestations : plusieurs fichiers, envoyés UN PAR UN (chaque lecture prend quelques secondes), bilan à la fin.
   * Case « lot » (DG 04/12/2026) : le PDF sort du chargeur de l'imprimante avec toutes les attestations à la suite ; MP lit chaque page,
   * repère où une attestation commence et finit, puis crée un PDF et une fiche par attestation (appels courts : ouvrir, une page, assembler). */
  function formScanRefs() {
    var h = '<div style="font-size:14px;margin-bottom:8px">Déposez les attestations de bonne exécution (PDF, JPEG ou PNG, 15 Mo au plus par fichier, plusieurs fichiers à la fois). Pour chacune, l\'IA lit le client, l\'objet, le n° de marché, les dates et le montant ; l\'attestation entre dans le coffre et une fiche de référence « à confirmer » est créée. Rien n\'est inventé : ce qui n\'est pas lisible reste à saisir. Une attestation lue en confiance haute est <b>confirmée automatiquement</b> ; une attestation dont le marché est déjà au référentiel ne fait pas de seconde fiche : le fichier se rattache à la fiche existante.</div>' +
      '<div class="fg"><label>Fichiers</label><input class="fc" id="scan-fic" type="file" multiple accept=".pdf,.jpg,.jpeg,.png"></div>' +
      '<div class="fg"><label style="display:flex;gap:8px;align-items:flex-start;cursor:pointer;text-transform:none;font-weight:400;font-size:14px;letter-spacing:0;color:inherit"><input type="checkbox" id="scan-lot" data-scan-lot="1" style="margin-top:4px;flex:none"><span>Ces PDF sont des <b>lots</b> : plusieurs attestations à la suite dans le même fichier (toutes les attestations passées d\'un coup dans le chargeur de l\'imprimante). MP lit chaque page, repère le début de chaque attestation et crée un PDF et une fiche par attestation. Une page vierge est écartée et nommée dans le bilan ; une page illisible fait une fiche à part, à saisir.</span></label></div>';
    window.openMod('Scanner des attestations de référence', h, function () {
      var fics = Array.prototype.slice.call(document.getElementById('scan-fic').files || []);
      if (!fics.length) { msg('Choisir au moins un fichier'); return; }
      window.closeMod();
      var lot = !!(document.getElementById('scan-lot') && document.getElementById('scan-lot').checked);
      var bilan = [], i = 0;
      var suivant = function () {
        if (i >= fics.length) { chargerReferences().then(function () { afficherBilanScan(bilan); }); return; }
        var f = fics[i++]; msg('Lecture ' + i + ' sur ' + fics.length + ' : ' + f.name, true);
        var rd = new FileReader();
        rd.onload = function () {
          var contenu = String(rd.result).split(',')[1];
          if (lot && f.type === 'application/pdf') { scannerLot(f.name, contenu, bilan, suivant); return; }
          api('/api/references', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'scanner', nom_fichier: f.name, mime: f.type, contenu: contenu }) })
            .then(function (r) { bilan.push({ fichier: f.name, ok: true, fiche: r.fiche, analyse: r.analyse, doublon: !!r.doublon, motif: r.motif || null }); suivant(); })
            .catch(function (x) { bilan.push({ fichier: f.name, ok: false, motif: x.message }); suivant(); });
        };
        rd.onerror = function () { bilan.push({ fichier: f.name, ok: false, motif: 'fichier illisible par le navigateur' }); suivant(); };
        rd.readAsDataURL(f);
      };
      suivant();
    });
  }
  /* Lot : ouvrir (dépôt, nombre de pages) → une page à la fois → assembler par paquets jusqu'à « terminé ». Chaque appel reste court. */
  function scannerLot(nom, contenu, bilan, fin) {
    var post = function (corps) { return api('/api/references', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }); };
    post({ action: 'lot_ouvrir', nom_fichier: nom, mime: 'application/pdf', contenu: contenu }).then(function (o) {
      var page = 0;
      var lirePage = function () {
        page++;
        if (page > o.pages) { assembler(); return; }
        return post({ action: 'lot_page', lot_id: o.lot_id, page: page }).then(function (p) {
          msg('Lot « ' + nom + ' » : page ' + p.lues + ' sur ' + p.pages + ' lue, ' + p.attestations_detectees + ' attestation' + (p.attestations_detectees > 1 ? 's' : '') + ' repérée' + (p.attestations_detectees > 1 ? 's' : ''), true);
          lirePage();
        });
      };
      var assembler = function () {
        msg('Lot « ' + nom + ' » : création des fiches…', true);
        return post({ action: 'lot_assembler', lot_id: o.lot_id }).then(function (a) {
          if (!a.termine) { msg('Lot « ' + nom + ' » : ' + a.fait + ' attestation' + (a.fait > 1 ? 's' : '') + ' sur ' + a.total + ' créée' + (a.fait > 1 ? 's' : ''), true); return assembler(); }
          bilan.push({ fichier: nom, ok: true, lot: a });
          fin();
        });
      };
      return lirePage();
    }).catch(function (x) { bilan.push({ fichier: nom, ok: false, motif: x.message }); fin(); });
  }
  function afficherBilanScan(bilan) {
    var ok = bilan.filter(function (b) { return b.ok; }), ko = bilan.filter(function (b) { return !b.ok; }), lignes = [], nb = 0, vierges = 0, doublons = 0;
    ok.forEach(function (b) {
      var etatDe = function (etat, confiance, confirmee, doublon, motif) { if (doublon) return 'Doublon : ' + (motif || 'déjà au référentiel'); return (etat === 'lue' ? 'lue, confiance ' + (confiance || 'basse') : (motif || etat || '')) + (confirmee ? ' — confirmée automatiquement' : ' — à confirmer'); };
      if (!b.lot) { var f = b.fiche || {}, a = b.analyse || {}; if (b.doublon) doublons++; else nb++; lignes.push({ fichier: b.fichier, pages: '', client: f.client || '', objet: f.objet || '', marche: f.marche_ref || 'non lu', lecture: etatDe(a.etat, a.confiance, !f.a_confirmer, b.doublon, b.motif), ecartee: b.doublon }); return; }
      (b.lot.resultats || []).forEach(function (r) { if (r.doublon) doublons++; else nb++; lignes.push({ fichier: b.fichier, pages: M.libellePages(r.pages), client: r.client || '', objet: r.objet || '', marche: r.marche_ref || 'non lu', lecture: etatDe(r.etat, r.confiance, r.confirmee, r.doublon, r.motif), ecartee: r.doublon }); });
      (b.lot.vierges || []).forEach(function (v) { vierges++; lignes.push({ fichier: b.fichier, pages: 'page ' + v.n, client: '', objet: '', marche: '', lecture: v.motif, ecartee: true }); });
    });
    var lots = ok.filter(function (b) { return b.lot; });
    var h = '<div style="font-size:14px;margin-bottom:8px">' + nb + ' attestation' + (nb > 1 ? 's' : '') + ' déposée' + (nb > 1 ? 's' : '') + (lots.length ? ' (' + lots.length + ' lot' + (lots.length > 1 ? 's' : '') + ' découpé' + (lots.length > 1 ? 's' : '') + ', ' + lots.reduce(function (s, b) { return s + (b.lot.pages || 0); }, 0) + ' pages lues' + (vierges ? ', ' + vierges + ' page' + (vierges > 1 ? 's' : '') + ' vierge' + (vierges > 1 ? 's' : '') + ' écartée' + (vierges > 1 ? 's' : '') : '') + ')' : '') + (doublons ? ', ' + doublons + ' doublon' + (doublons > 1 ? 's' : '') + ' rattaché' + (doublons > 1 ? 's' : '') + ' à une fiche existante' : '') + (ko.length ? ', ' + ko.length + ' fichier' + (ko.length > 1 ? 's' : '') + ' refusé' + (ko.length > 1 ? 's' : '') : '') + '. Les lectures en confiance haute sont confirmées ; les autres sont à relire puis à confirmer dans la liste' + (lots.length ? ' ; l\'original de chaque lot est conservé' : '') + '.</div><div class="et-tbl" style="max-height:55vh;overflow:auto"><table><thead><tr><th>Fichier</th><th>Pages</th><th>Client lu</th><th>Objet lu</th><th>Marché</th><th>Lecture</th></tr></thead><tbody>' +
      lignes.map(function (l) { return '<tr' + (l.ecartee ? ' style="opacity:.7"' : '') + '><td>' + window.esc(l.fichier) + '</td><td>' + window.esc(l.pages) + '</td><td>' + window.esc(l.client) + '</td><td>' + window.esc(l.objet) + '</td><td>' + window.esc(l.marche) + '</td><td>' + window.esc(l.lecture) + '</td></tr>'; }).join('') +
      ko.map(function (b) { return '<tr><td>' + window.esc(b.fichier) + '</td><td colspan="5">Refusé : ' + window.esc(b.motif) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    window.openMod('Bilan du scan', h, null);
  }
  function voirCertificat(id) {
    api('/api/certifications-lien?id=' + encodeURIComponent(id)).then(function (r) { window.open(r.url, '_blank', 'noopener'); }).catch(function (x) { msg('Lien impossible : ' + x.message); });
  }
  /* Filtre des lignes affichées (écrans et modales) : masque les lignes dont le texte de recherche ne contient pas les mots saisis. */
  document.addEventListener('input', function (ev) {
    var t = ev.target; if (!t || !t.hasAttribute || !t.hasAttribute('data-filtre-lignes')) return;
    var mots = M.sansAccents(t.value).split(/\s+/).filter(function (m) { return m; });
    var racine = t.closest('.et-wrap') || t.closest('.mb2') || document;
    racine.querySelectorAll('[data-recherche]').forEach(function (el) {
      var txt = el.getAttribute('data-recherche') || '', ok = true;
      for (var i = 0; i < mots.length; i++) if (txt.indexOf(mots[i]) < 0) ok = false;
      el.style.display = ok ? '' : 'none';
    });
  });

  /* ---------- Paramètres ---------- */
  window.etudeEnregistrerParams = function () {
    var pct = function (id) { var v = Number(String(document.getElementById(id).value).replace(',', '.')); return isFinite(v) ? v / 100 : null; };
    var body = { marges: { active: pct('ep-ma'), passive: pct('ep-mp'), service: pct('ep-ms') }, coef_pa: Number(String(document.getElementById('ep-coef').value).replace(',', '.')), seuil_pre_etude: document.getElementById('ep-seuil').value, plafond_etude_usd: document.getElementById('ep-pe').value, plafond_mois_usd: document.getElementById('ep-pm').value, pre_etude_active: document.getElementById('ep-actif').checked,
      coffre_rappel_jours: document.getElementById('ep-rappel') ? document.getElementById('ep-rappel').value : null, cockpit_jours: document.getElementById('ep-cockpit') ? document.getElementById('ep-cockpit').value : null, coffre_analyse_ia: document.getElementById('ep-ia') ? document.getElementById('ep-ia').checked : null,
      certificats_seuil_lecture_sure: document.getElementById('ep-cseuil') ? document.getElementById('ep-cseuil').value : null, certificats_lot_max_fichiers: document.getElementById('ep-cfich') ? document.getElementById('ep-cfich').value : null, certificats_fichier_max_mo: document.getElementById('ep-cmo') ? document.getElementById('ep-cmo').value : null };
    var reg = {}, sels = document.querySelectorAll('[data-regle]');
    for (var i = 0; i < sels.length; i++) { var tc = sels[i].getAttribute('data-regle'), jr = document.querySelector('[data-regle-jours="' + tc + '"]'); if (sels[i].value) reg[tc] = { regle: sels[i].value, jours: jr && jr.value ? Number(jr.value) : null }; }
    if (sels.length) body.coffre_validite = reg;
    var rx = document.getElementById('ep-rappels-exp'); if (rx) body.coffre_rappels_suivants = rx.value.split(/[ ,;]+/).filter(function (x) { return x !== ''; }).map(Number);
    var ra = document.getElementById('ep-rappels-ao'); if (ra) body.rappels_ao_jours = ra.value.split(/[ ,;]+/).filter(function (x) { return x !== ''; }).map(Number);
    api('/api/etude-params', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function () { msg('Paramètres de l\'étude enregistrés', true); chargerParams(); }).catch(function (x) { msg('Enregistrement impossible : ' + x.message); });
  };
  function chargerParams() {
    var slot = document.getElementById('param-etude'); if (!slot) return;
    api('/api/etude-params').then(function (p) { slot.innerHTML = U.htmlParams(p, !!window.S._isDg); }).catch(function (x) { slot.innerHTML = '<div class="info-box info-amber">Paramètres de l\'étude illisibles : ' + window.esc(x.message) + '</div>'; });
  }

  /* ---------- Délégation des clics ---------- */
  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-src],[data-onglet],[data-action],[data-fichier],[data-valider],[data-coffre],[data-voir-coffre],[data-deposer],[data-nouvelle-version],[data-filtre-coffre],[data-modifier-coffre],[data-annuler-coffre],[data-annuler-version],[data-retablir-coffre],[data-lire-ia],[data-appliquer-ia],[data-confirmer-ia],[data-garder-saisie],[data-ouvrir],[data-ref-ajouter],[data-ref-importer],[data-ref-modifier],[data-ref-annuler],[data-ref-retablir],[data-deposer-attestation],[data-cert-ajouter],[data-cert-importer],[data-cert-modifier],[data-cert-annuler],[data-cert-retablir],[data-cert-voir],[data-telecharger-url],[data-ref-scanner],[data-ref-confirmer],[data-dce-fichier],[data-apercu],tr[data-veille]') : null;
    if (!t || !pb() || !pb().contains(t)) return;
    if (t.hasAttribute('data-ouvrir')) { window.etudeOuvrir(t.getAttribute('data-ouvrir')); return; }
    if (t.hasAttribute('data-veille')) { window.etudeOuvrir(t.getAttribute('data-veille')); return; }
    if (t.hasAttribute('data-src')) { E.sel = +t.getAttribute('data-src'); dessiner(); var a = document.querySelector('[data-panneau-source]'); if (a && a.scrollIntoView && window.innerWidth < 980) a.scrollIntoView({ behavior: 'smooth' }); return; }
    if (t.hasAttribute('data-onglet')) { E.onglet = t.getAttribute('data-onglet'); E.sel = null; dessiner(); if (E.onglet === 'dialogue' && !E.dialogue) chargerDialogue(); return; }
    if (t.hasAttribute('data-appliquer')) { appliquerDialogue(+t.getAttribute('data-appliquer')); return; }
    if (t.hasAttribute('data-apercu')) { apercu(t.getAttribute('data-apercu')); return; }
    if (t.hasAttribute('data-dce-fichier')) { ouvrirDce(t.getAttribute('data-dce-fichier'), t.getAttribute('data-dce-page')); return; }
    if (t.hasAttribute('data-fichier')) { telecharger(t.getAttribute('data-fichier')); return; }
    if (t.hasAttribute('data-valider')) { valider(t.getAttribute('data-valider')); return; }
    if (t.hasAttribute('data-coffre')) { K.filtre = t.getAttribute('data-coffre'); window.nav('coffre'); msg('Déposer la nouvelle pièce ici : elle remplacera l\'ancienne dans le dossier.'); return; }
    if (t.hasAttribute('data-voir-coffre')) { voirCoffre(t.getAttribute('data-voir-coffre'), t.getAttribute('data-v')); return; }
    if (t.hasAttribute('data-deposer')) { formDepot(t.getAttribute('data-deposer')); return; }
    if (t.hasAttribute('data-nouvelle-version')) { formDepot(null, t.getAttribute('data-nouvelle-version')); return; }
    if (t.hasAttribute('data-filtre-coffre')) { K.filtre = null; dessinerCoffre(); return; }
    if (t.hasAttribute('data-modifier-coffre')) { formModifier(t.getAttribute('data-modifier-coffre')); return; }
    if (t.hasAttribute('data-annuler-coffre')) { formAnnuler(t.getAttribute('data-annuler-coffre'), null); return; }
    if (t.hasAttribute('data-annuler-version')) { formAnnuler(t.getAttribute('data-annuler-version'), +t.getAttribute('data-v')); return; }
    if (t.hasAttribute('data-retablir-coffre')) { modifierCoffre({ id: t.getAttribute('data-retablir-coffre'), action: 'retablir' }, 'Document rétabli'); return; }
    if (t.hasAttribute('data-lire-ia')) { msg('Lecture des dates par l\'IA en cours…', true); lireIa(t.getAttribute('data-lire-ia'), +t.getAttribute('data-v')); return; }
    if (t.hasAttribute('data-appliquer-ia')) { var bd = { id: t.getAttribute('data-appliquer-ia'), action: 'modifier', v: +t.getAttribute('data-v') }; bd[t.getAttribute('data-champ')] = t.getAttribute('data-val'); modifierCoffre(bd, 'Date lue par l\'IA appliquée'); return; }
    if (t.hasAttribute('data-ref-ajouter')) { formReference(null); return; }
    if (t.hasAttribute('data-ref-scanner')) { formScanRefs(); return; }
    if (t.hasAttribute('data-ref-confirmer')) { envoyerFiche('/api/references', { id: t.getAttribute('data-ref-confirmer'), action: 'confirmer' }, 'Référence confirmée', chargerReferences); return; }
    if (t.hasAttribute('data-ref-importer')) { formImport('/api/references', M.SCHEMA_REFERENCES, chargerReferences); return; }
    if (t.hasAttribute('data-ref-modifier')) { formReference(t.getAttribute('data-ref-modifier')); return; }
    if (t.hasAttribute('data-ref-annuler')) { formAnnulerFiche('/api/references', RF.refs, t.getAttribute('data-ref-annuler'), function (f) { return f.client + ' — ' + f.objet; }, chargerReferences); return; }
    if (t.hasAttribute('data-ref-retablir')) { envoyerFiche('/api/references', { id: t.getAttribute('data-ref-retablir'), action: 'retablir' }, 'Référence rétablie', chargerReferences); return; }
    if (t.hasAttribute('data-deposer-attestation')) { formDepot('attestation_reference', null, { marche_ref: t.getAttribute('data-deposer-attestation'), libelle: 'Attestation de bonne exécution — ' + (t.getAttribute('data-client') || '') + ' (marché ' + t.getAttribute('data-deposer-attestation') + ')', apres: chargerReferences }); return; }
    if (t.hasAttribute('data-cert-ajouter')) { formCertification(null); return; }
    if (t.hasAttribute('data-cert-importer')) { formImport('/api/certifications', M.SCHEMA_CERTIFICATIONS, chargerCertifications); return; }
    if (t.hasAttribute('data-cert-modifier')) { formCertification(t.getAttribute('data-cert-modifier')); return; }
    if (t.hasAttribute('data-cert-annuler')) { formAnnulerFiche('/api/certifications', CT.certs, t.getAttribute('data-cert-annuler'), function (f) { return f.personne_nom + ' — ' + M.libelleCertification(f); }, chargerCertifications); return; }
    if (t.hasAttribute('data-cert-retablir')) { envoyerFiche('/api/certifications', { id: t.getAttribute('data-cert-retablir'), action: 'retablir' }, 'Certification rétablie', chargerCertifications); return; }
    if (t.hasAttribute('data-cert-voir')) { voirCertificat(t.getAttribute('data-cert-voir')); return; }
    if (t.hasAttribute('data-telecharger-url')) { telecharger(null, t.getAttribute('data-telecharger-url')); return; }
    if (t.hasAttribute('data-garder-saisie')) { modifierCoffre({ id: t.getAttribute('data-garder-saisie'), action: 'garder_saisie', v: +t.getAttribute('data-v') }, 'Date saisie conservée'); return; }
    if (t.hasAttribute('data-confirmer-ia')) { modifierCoffre({ id: t.getAttribute('data-confirmer-ia'), action: 'confirmer_ia', v: +t.getAttribute('data-v'), champs: [t.getAttribute('data-champ')] }, 'Donnée lue par l\'IA confirmée'); return; }
    var act = t.getAttribute('data-action');
    if (act === 'lancer') lancer();
    else if (act === 'completer') completer();
    else if (act === 'dialoguer') dialoguer();
    else if (act === 'copier-questions') copierQuestions();
    else if (act === 'fiche') { var f = E.data && E.data.fiche; if (f && window.editAO) { var ok = (window.S.aos || []).some(function (x) { return x.id === f.id; }); if (ok) window.editAO(f.id); else msg('Fiche AO non chargée : rafraîchir'); } }
  });

  /* ---------- Pages ---------- */
  if (typeof window.TITLES !== 'undefined') { window.TITLES.etude = 'Étude d\'AO'; window.TITLES.coffre = 'Documents de la société'; window.TITLES.etudes = 'Études d\'AO'; window.TITLES.references = 'Références clients'; window.TITLES.certifications = 'Certifications des salariés'; }
  var renderAvant = window.render;
  window.render = function () {
    if (window.S.page === 'etude') { if (!E.data && !E.erreur) charger(); dessiner(); return; }
    if (window.S.page === 'etudes') { if (!L.lignes && !L.erreur) chargerEtudes(); dessinerEtudes(); return; }
    if (window.S.page === 'coffre') { if (!K.docs) chargerCoffre(); dessinerCoffre(); return; }
    if (window.S.page === 'references') { if (!RF.refs && !RF.erreur) chargerReferences(); dessinerReferences(); return; }
    if (window.S.page === 'certifications') { if (!CT.certs && !CT.erreur) chargerCertifications(); dessinerCertifications(); return; }
    renderAvant();
    if (window.S.page === 'parametres') { var el = pb(); if (el && !document.getElementById('param-etude')) { var d = document.createElement('div'); d.id = 'param-etude'; el.appendChild(d); } chargerParams(); }
  };
  /* Tableau de bord : rubrique « à traiter » des documents qui expirent. */
  var dashAvant = window.pgDash;
  /* DG 20/12/2026 : coffre (expirations, validité à renseigner), pièces expirant avant un dépôt, échéances J-x des AO en étude, additifs — même source que le courrier au DG (/api/etudes?quoi=a_traiter). */
  if (dashAvant) window.pgDash = function () {
    var h = dashAvant(), at = window.S.aTraiter, boxes = '';
    var jours = window.S.coffreRappel == null ? M.COFFRE_RAPPEL_JOURS : window.S.coffreRappel;
    var al = at && at.coffre ? at.coffre : M.alertesCoffre(window.S.coffreDocs || [], new Date().toISOString().slice(0, 10), jours, window.S.coffreRegles || {});
    function box(attr, n, titre, sous, onclick) { return '<div class="ai-box ai-r" ' + attr + '="' + n + '" style="cursor:pointer" onclick="' + onclick + '"><div class="ai-t">' + titre + '</div><div class="ai-s">' + sous + '</div></div>'; }
    function ouvrir(id) { return "etudeOuvrir('" + window.esc(id) + "')"; }
    if (at) {
      (at.avant_depot || []).forEach(function (x) { boxes += box('data-a-traiter-avant-depot', 1, 'À traiter : ' + window.esc(x.libelle) + ' expire avant le dépôt de l\'AO ' + window.esc(x.ref), window.esc(x.texte), ouvrir(x.veilleId)); });
      (at.echeances || []).forEach(function (x) { boxes += box('data-a-traiter-echeance', x.jours, 'À traiter : ' + window.esc(x.titre), window.esc(x.textes[0] || '') + ' · dépôt le ' + window.esc(M.dateFR(x.date_limite)) + (x.heure_limite ? ' à ' + window.esc(x.heure_limite) : ''), ouvrir(x.veilleId)); });
      (at.additifs || []).forEach(function (x) { boxes += box('data-a-traiter-additif', 1, 'À traiter : additif au DCE de l\'AO ' + window.esc(x.ref), window.esc(x.texte), ouvrir(x.veilleId)); });
    }
    if (al.length) boxes += box('data-a-traiter-coffre', al.length, 'À traiter : ' + al.length + ' document(s) de la société expiré(s), expirant sous ' + jours + ' jours, ou à validité à renseigner', al.map(function (a) { return window.esc(a.libelle) + ' — ' + window.esc(a.texte); }).join(' · '), "nav('coffre')");
    return boxes + h;
  };
  /* Choix « Moyens humains » (boîte MP 015) : une certification expirée ne se joint que par une confirmation écrite ; la zone s'ouvre sur « Joindre quand même… ». */
  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-mh-quand-meme]') : null; if (!t) return;
    var z = document.querySelector('#mbox .crh-conf[data-cert="' + t.getAttribute('data-mh-quand-meme') + '"]'); if (z) { z.hidden = false; var ta = z.querySelector('textarea'); if (ta) ta.focus(); }
  });

  /* « Importer des certificats » (boîte MP messages 015-016, 22/12/2026) : sous-vue de la page « Certifications des salariés ».
   * Le navigateur pilote des appels COURTS (un fichier, puis une page à la fois) : la fonction serveur est limitée à 45 s. */
  var CI = { ouvert: false, rev: null, limites: null, lecture_disponible: null, edition: null, progres: null, erreur: null, en_cours: false };
  function ciMessage(x) { var t = String((x && x.message) || x || ''), m = t.match(/"error"\s*:\s*"((?:[^"\\]|\\.)*)"/); if (m) { try { return JSON.parse('"' + m[1] + '"'); } catch (z) { return m[1]; } } return t; }
  function ciDessiner() {
    var el = pb(); if (!el || window.S.page !== 'certifications' || !CI.ouvert) return;
    try { el.innerHTML = U.htmlImportCertificats(CI); } catch (x) { el.innerHTML = '<div class="info-box info-amber">Import des certificats : affichage impossible (' + window.esc(x.message) + ').</div>'; }
  }
  function ciPost(corps) { return api('/api/certifications-import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }); }
  function ciRelire() { return api('/api/certifications-import?lot_id=' + encodeURIComponent(CI.rev.lot.id)).then(function (r) { CI.rev = r; ciDessiner(); }); }
  function ciOuvrir() {
    CI.ouvert = true; CI.rev = null; CI.edition = null; CI.progres = null; CI.erreur = null; CI.en_cours = false; ciDessiner();
    api('/api/certifications-import').then(function (r) { CI.limites = r.limites; CI.lecture_disponible = r.lecture_disponible; ciDessiner(); }).catch(function (x) { CI.erreur = ciMessage(x); ciDessiner(); });
  }
  window.certificatsImporter = ciOuvrir;
  window.certificatsDeposer = function (fichiers) { ciDeposer(fichiers); };
  function ciFermer() { CI.ouvert = false; CT.certs = null; dessinerCertifications(); chargerCertifications(); }
  function ciLireFichier(f) {
    return new Promise(function (ok, ko) { var r = new FileReader(); r.onload = function () { ok(String(r.result).replace(/^data:[^,]*,/, '')); }; r.onerror = function () { ko(new Error('fichier illisible par le navigateur')); }; r.readAsDataURL(f); });
  }
  /* Dépôt : chaque fichier est envoyé seul ; un fichier trop lourd ou d'un autre type est déclaré au serveur SANS son contenu, pour être
   * refusé et compté dans le bilan du lot ; les autres continuent. Puis chaque page est lue, une par appel. */
  function ciDeposer(fichiers) {
    var L = Array.prototype.slice.call(fichiers || []); if (!L.length || CI.en_cours) return;
    CI.en_cours = true; CI.erreur = null; CI.edition = null; CI.progres = 'Dépôt de ' + L.length + (L.length > 1 ? ' fichiers…' : ' fichier…'); ciDessiner();
    var lim = (CI.rev && CI.rev.limites) || CI.limites || { max_mo: 10 }, chaine = CI.rev ? Promise.resolve() : ciPost({ action: 'ouvrir' }).then(function (r) { CI.rev = r; });
    var arret = false;
    L.forEach(function (f, i) {
      chaine = chaine.then(function () {
        if (arret) return null;
        CI.progres = 'Fichier ' + (i + 1) + ' sur ' + L.length + ' : dépôt de « ' + f.name + ' »…'; ciDessiner();
        var lot = CI.rev.lot.id, mime = f.type || '', refusLocal = !M.LISIBLE_IA || ['application/pdf', 'image/jpeg', 'image/png'].indexOf(mime) < 0 || f.size > lim.max_mo * 1024 * 1024;
        var envoi = refusLocal ? ciPost({ action: 'fichier', lot_id: lot, nom_fichier: f.name, mime: mime, taille_declaree: f.size, contenu: '' })
          : ciLireFichier(f).then(function (c) { return ciPost({ action: 'fichier', lot_id: lot, nom_fichier: f.name, mime: mime, contenu: c }); });
        return envoi.then(function (d) {
          if (!d || d.refuse || !d.pages) return null;
          var lire = Promise.resolve();
          for (var p = 1; p <= d.pages; p++) (function (page) {
            lire = lire.then(function () {
              if (arret) return null;
              CI.progres = 'Fichier ' + (i + 1) + ' sur ' + L.length + ' : lecture de la page ' + page + ' sur ' + d.pages + ' de « ' + f.name + ' »…'; ciDessiner();
              return ciPost({ action: 'page', lot_id: lot, fichier: d.fichier, page: page }).then(function (r) { if (r && r.lecture_indisponible) { arret = true; CI.lecture_disponible = false; } });
            });
          })(p);
          return lire;
        });
      });
    });
    chaine.then(function () { return CI.rev ? ciRelire() : null; })
      .then(function () { CI.en_cours = false; CI.progres = null; if (arret) CI.erreur = 'Lecture indisponible : les pages restantes ne sont pas lues. Rien n\'est écrit dans le référentiel.'; ciDessiner(); })
      .catch(function (x) { CI.en_cours = false; CI.progres = null; CI.erreur = 'Dépôt interrompu : ' + ciMessage(x) + '. Ce qui est déjà lu reste dans la revue ; rien n\'est écrit dans le référentiel.'; if (CI.rev && CI.rev.lot) ciRelire().catch(function () { ciDessiner(); }); else ciDessiner(); });
  }
  function ciAction(corps, apres) {
    corps.lot_id = CI.rev.lot.id; CI.erreur = null;
    return ciPost(corps).then(function (r) { CI.rev = r; if (apres) apres(r); ciDessiner(); return r; }).catch(function (x) { CI.erreur = ciMessage(x); ciDessiner(); });
  }
  function ciBilanConfirmation(r) {
    var c = r.confirmation || {}, refus = (c.refusees || []).length;
    if (refus) CI.erreur = (c.faites ? c.faites + ' confirmée' + (c.faites > 1 ? 's' : '') + ' ; ' : '') + refus + ' ligne' + (refus > 1 ? 's' : '') + ' non confirmée' + (refus > 1 ? 's' : '') + ' : ' + c.refusees.map(function (x) { return x.motif; }).join(' · ');
    else if (c.faites) msg(c.faites + (c.faites > 1 ? ' certificats entrés' : ' certificat entré') + ' dans le référentiel', true);
  }
  /* « Confirmer toutes les lignes sûres » : par paquets, jusqu'à ce qu'il n'en reste plus. */
  function ciConfirmerSures(total) {
    return ciAction({ action: 'confirmer_sures' }, function (r) { total += (r.confirmation || {}).faites || 0; }).then(function (r) {
      if (r && r.confirmation && r.confirmation.faites && r.bilan.surs > 0) return ciConfirmerSures(total);
      if (r) { if (r.confirmation && (r.confirmation.refusees || []).length) ciBilanConfirmation(r); else msg(total + (total > 1 ? ' certificats entrés' : ' certificat entré') + ' dans le référentiel', true); ciDessiner(); }
    });
  }
  function ciEnregistrer(id) {
    var art = document.querySelector('[data-ligne="' + id + '"]'); if (!art) return;
    var saisie = {}, corps = { action: 'corriger', ligne: id };
    art.querySelectorAll('[data-ci-champ]').forEach(function (inp) {
      var k = inp.getAttribute('data-ci-champ'), v = inp.value.replace(/\s+/g, ' ').replace(/^ | $/g, '');
      /* Une valeur sûre laissée telle quelle reste une lecture ; tout le reste est enregistré comme vérifié ou saisi à la main. */
      if (inp.getAttribute('data-cadre') === 'sur' && v === inp.getAttribute('data-origine')) return;
      if (inp.getAttribute('data-cadre') === 'non_lu' && !v) return;
      saisie[k] = v;
    });
    var sf = art.querySelector('[data-ci-sans-fin]'); corps.sans_fin = !!(sf && sf.checked);
    if (corps.sans_fin) delete saisie.date_validite;
    var sel = art.querySelector('[data-ci-salarie]'), nom = art.querySelector('[data-ci-nom]');
    if (sel) corps.personne = sel.value ? { cle: sel.value } : null;
    else if (nom) corps.personne = nom.value.replace(/\s+/g, ' ').replace(/^ | $/g, '') ? { nom: nom.value } : null;
    corps.saisie = saisie;
    ciAction(corps, function () { CI.edition = null; });
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-ci]') : null; if (!t) return;
    var a = t.getAttribute('data-ci'), id = t.getAttribute('data-id');
    if (a === 'ouvrir') { ciOuvrir(); return; }
    if (a === 'retour') { ciFermer(); return; }
    if (a === 'main') { ciFermer(); return; }
    if (a === 'choisir') { var inp = document.getElementById('ci_fichiers'); if (inp) inp.click(); return; }
    if (!CI.rev || CI.en_cours) return;
    if (a === 'corriger') { CI.edition = id; CI.erreur = null; ciDessiner(); return; }
    if (a === 'annuler-correction') { CI.edition = null; ciDessiner(); return; }
    if (a === 'enregistrer') { ciEnregistrer(id); return; }
    if (a === 'ecarter' || a === 'reprendre') { ciAction({ action: a, ligne: id }); return; }
    if (a === 'confirmer') { ciAction({ action: 'confirmer', lignes: [id] }, ciBilanConfirmation); return; }
    if (a === 'confirmer-quand-meme') { ciAction({ action: 'confirmer', lignes: [id], doublons_acceptes: [id] }, ciBilanConfirmation); return; }
    if (a === 'confirmer-sures') { ciConfirmerSures(0); return; }
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target; if (!t) return;
    /* « Sans date de fin » cochée : la date n'a plus lieu d'être saisie. */
    if (t.hasAttribute && t.hasAttribute('data-ci-sans-fin')) { var art = t.closest('[data-ligne]'), d = art && art.querySelector('[data-ci-champ="date_validite"]'); if (d) { d.disabled = t.checked; if (t.checked) d.value = ''; } }
  });
  document.addEventListener('dragover', function (ev) { var z = ev.target && ev.target.closest ? ev.target.closest('[data-ci-depot]') : null; if (z) { ev.preventDefault(); z.classList.add('survol'); } });
  document.addEventListener('dragleave', function (ev) { var z = ev.target && ev.target.closest ? ev.target.closest('[data-ci-depot]') : null; if (z) z.classList.remove('survol'); });
  document.addEventListener('drop', function (ev) { var z = ev.target && ev.target.closest ? ev.target.closest('[data-ci-depot]') : null; if (z) { ev.preventDefault(); z.classList.remove('survol'); ciDeposer(ev.dataTransfer && ev.dataTransfer.files); } });

  function chargerATraiter() {
    return api('/api/etudes?quoi=a_traiter').then(function (r) { window.S.aTraiter = r || null; if (window.S.page === 'dashboard' && window.render) window.render(); }).catch(function () { window.S.aTraiter = null; });
  }
  function lienNav() {
    if (document.querySelector('.ni[data-page="coffre"]')) return;
    var ao = document.querySelector('.ni[data-page="ao"]'); if (!ao) return;
    var n = document.createElement('div'); n.className = 'ni'; n.setAttribute('data-page', 'coffre'); n.style.paddingLeft = '34px'; n.style.fontSize = '12px';
    n.innerHTML = '<span class="ni-ic">&#128274;</span>Documents de la société';
    var apres = document.querySelector('.ni[data-page="veille"]') || ao;
    apres.parentNode.insertBefore(n, apres.nextSibling);
    n.addEventListener('click', function () { K.filtre = null; window.nav('coffre'); });
    // Référentiels de réponse (DG 03/12/2026), sous « Documents de la société ».
    var liens = [['certifications', '🎓', 'Certifications des salariés', function () { CT.certs = null; CT.erreur = null; if (typeof CI !== 'undefined') CI.ouvert = false; window.nav('certifications'); }], ['references', '🏢', 'Références clients', function () { RF.refs = null; RF.erreur = null; window.nav('references'); }]];
    for (var li = 0; li < liens.length; li++) (function (L) {
      var x = document.createElement('div'); x.className = 'ni'; x.setAttribute('data-page', L[0]); x.style.paddingLeft = '34px'; x.style.fontSize = '12px';
      x.innerHTML = '<span class="ni-ic">' + L[1] + '</span>' + L[2];
      n.parentNode.insertBefore(x, n.nextSibling); x.addEventListener('click', L[3]);
    })(liens[li]);
    // « Études d'AO » juste sous la veille (avant « Documents de la société »).
    var m = document.createElement('div'); m.className = 'ni'; m.setAttribute('data-page', 'etudes'); m.style.paddingLeft = '34px'; m.style.fontSize = '12px';
    m.innerHTML = '<span class="ni-ic">&#x1F50D;</span>Études d\'AO';
    apres.parentNode.insertBefore(m, apres.nextSibling);
    m.addEventListener('click', function () { window.etudesOuvrir(); });
  }
  function init() { lienNav(); chargerCoffre(); chargerATraiter(); api('/api/etudes-tick').catch(function () { return null; }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(init, 50); }); else setTimeout(init, 50);
})();
