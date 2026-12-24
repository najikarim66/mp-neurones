/* Page « Derniers enregistrements » — réservée au directeur, LECTURE SEULE (boîte MP message 031, 23/12/2026).
 * Le registre du jour : qui, quand, quel geste, sur quel écran, réussi / refusé / en erreur, motif d'un refus. Les refus et les erreurs d'abord.
 * Elle ne montre rien de plus que ce que la trace porte : aucune valeur saisie, aucun montant, aucun identifiant technique, aucun nom de route.
 * Rien ne s'y modifie, rien ne s'y supprime : aucun bouton n'écrit. ES5 strict, jetons de la charte seulement.
 * MPEnregistrements.html(etat) est PUR (la maquette et la gate le construisent sans navigateur). */
(function (racine) {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function deux(n) { return (n < 10 ? '0' : '') + n; }
  /* L'heure de CE poste (la trace garde l'heure universelle). */
  function heure(iso) { var d = new Date(iso); if (isNaN(d.getTime())) return 'heure non lue'; return deux(d.getHours()) + ':' + deux(d.getMinutes()) + ':' + deux(d.getSeconds()); }
  function jourFR(j) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(j || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : 'jour non renseigné'; }
  function pluriel(n, un, plusieurs) { return n + ' ' + (n > 1 ? plusieurs : un); }
  var SIGNES = { reussi: '✓', refuse: '!', erreur: '!' };

  var CSS = '.enr{font-family:var(--charte-police,Calibri,"Segoe UI",sans-serif);color:var(--charte-encre);max-width:1180px}' +
    '.enr-tete{display:flex;gap:16px;align-items:flex-end;justify-content:space-between;flex-wrap:wrap;margin-bottom:6px}' +
    '.enr h2{margin:0;font-size:22px;line-height:1.25;font-weight:700}.enr-sous{font-size:14px;color:var(--charte-encre2);margin:4px 0 14px;line-height:1.5}' +
    '.enr-filtres{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end}.enr-filtres label{display:block;font-size:12px;font-weight:700;margin-bottom:3px;color:var(--charte-encre2)}' +
    '.enr-filtres select,.enr-filtres input{font:inherit;font-size:14px;padding:8px 10px;border:1px solid var(--charte-bord);border-radius:6px;background:var(--charte-carte);color:var(--charte-encre);min-width:150px}' +
    '.enr-filtres select:focus-visible,.enr-filtres input:focus-visible{outline:3px solid var(--charte-marque-bord);outline-offset:2px}' +
    '.enr-bilan{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr) minmax(0,1fr);gap:0;border:1px solid var(--charte-bord);border-radius:10px;background:var(--charte-carte);margin-bottom:18px;overflow:hidden}' +
    '.enr-bilan>div{padding:14px 16px;border-left:1px solid var(--charte-bord)}.enr-bilan>div:first-child{border-left:0}' +
    '.enr-nb{font-size:26px;font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums}.enr-nb-l{font-size:14px;margin-top:3px;color:var(--charte-encre2)}' +
    '.enr-bilan .alerte{background:var(--charte-statut-refus-fond);color:var(--charte-statut-refus-texte)}.enr-bilan .alerte .enr-nb-l{color:inherit}' +
    '.enr-bilan .calme{background:var(--charte-statut-succes-fond);color:var(--charte-statut-succes-texte)}.enr-bilan .calme .enr-nb-l{color:inherit}' +
    '.enr-bloc{margin:0 0 20px}.enr-bloc h3{font-size:13px;letter-spacing:.06em;text-transform:uppercase;margin:0 0 8px;color:var(--charte-encre2);font-weight:700}' +
    /* Le registre : l'heure en colonne de repère, un filet vertical le long du jour. */
    '.enr-registre{list-style:none;margin:0;padding:0;border-left:3px solid var(--charte-bord)}' +
    '.enr-bloc.arret .enr-registre{border-left-color:var(--charte-statut-refus-bord)}' +
    '.enr-l{display:grid;grid-template-columns:92px 116px minmax(0,2.1fr) minmax(0,1.5fr);gap:6px 14px;align-items:start;padding:11px 12px 11px 14px;border-bottom:1px solid var(--charte-bord);background:var(--charte-carte)}' +
    '.enr-l:first-child{border-top:1px solid var(--charte-bord)}' +
    '.enr-h{font-size:17px;font-weight:700;font-variant-numeric:tabular-nums;line-height:1.3}' +
    '.enr-etat{display:inline-flex;gap:6px;align-items:center;font-size:13px;font-weight:700;padding:3px 9px;border-radius:999px;border:1px solid var(--charte-bord);white-space:nowrap}' +
    '.enr-etat.reussi{border-color:var(--charte-statut-succes-bord);background:var(--charte-statut-succes-fond);color:var(--charte-statut-succes-texte)}' +
    '.enr-etat.refuse{border-color:var(--charte-statut-alerte-bord);background:var(--charte-statut-alerte-fond);color:var(--charte-statut-alerte-texte)}' +
    '.enr-etat.erreur{border-color:var(--charte-statut-refus-bord);background:var(--charte-statut-refus-fond);color:var(--charte-statut-refus-texte)}' +
    '.enr-geste{font-size:15px;font-weight:700;line-height:1.35;overflow-wrap:anywhere}.enr-ecran{font-size:13px;color:var(--charte-encre2);margin-top:2px}' +
    '.enr-qui{font-size:14px;line-height:1.4;overflow-wrap:anywhere}' +
    '.enr-motif{grid-column:3 / -1;font-size:14px;line-height:1.45;padding:7px 10px;border-radius:6px;background:var(--charte-fond);border:1px solid var(--charte-bord);overflow-wrap:anywhere}' +
    '.enr-motif b{font-weight:700}' +
    '.enr-vide{padding:18px;border:1px dashed var(--charte-bord);border-radius:10px;background:var(--charte-carte);font-size:15px;line-height:1.5}' +
    '.enr-note{font-size:13px;color:var(--charte-encre2);line-height:1.5;margin-top:10px}' +
    '@media (max-width:760px){.enr h2{font-size:19px}.enr-filtres{width:100%}.enr-filtres>div{flex:1 1 140px}.enr-filtres select,.enr-filtres input{width:100%;min-width:0;box-sizing:border-box}' +
    '.enr-bilan{grid-template-columns:1fr}.enr-bilan>div{border-left:0;border-top:1px solid var(--charte-bord)}.enr-bilan>div:first-child{border-top:0}' +
    '.enr-l{grid-template-columns:auto minmax(0,1fr);gap:4px 10px}.enr-geste-z,.enr-qui,.enr-motif{grid-column:1 / -1}.enr-etat{justify-self:start}}';

  function ligne(x) {
    return '<li class="enr-l" data-enr-ligne="' + esc(x.resultat) + '"><div class="enr-h" data-enr-heure="1">' + esc(heure(x.le)) + '</div>' +
      '<div><span class="enr-etat ' + esc(x.resultat) + '" data-enr-etat="' + esc(x.resultat) + '"><span aria-hidden="true">' + (SIGNES[x.resultat] || '?') + '</span>' + esc(x.resultat_dit) + '</span></div>' +
      '<div class="enr-geste-z"><div class="enr-geste" data-enr-geste="1">' + esc(x.geste) + '</div><div class="enr-ecran" data-enr-ecran="1">Écran : ' + esc(x.ecran) + '</div></div>' +
      '<div class="enr-qui" data-enr-qui="1">' + esc(x.par) + '</div>' +
      (x.resultat !== 'reussi' ? '<div class="enr-motif" data-enr-motif="1"><b>Motif : </b>' + (x.motif ? esc(x.motif) : 'non renseigné par le serveur') + '</div>' : '') + '</li>';
  }
  function options(liste, choisi, tous) { var o = '<option value="">' + tous + '</option>'; for (var i = 0; i < liste.length; i++) o += '<option value="' + esc(liste[i][0]) + '"' + (liste[i][0] === choisi ? ' selected' : '') + '>' + esc(liste[i][1]) + '</option>'; return o; }
  /* etat = { chargement, refus, erreur, filtres: { jour, par, resultat }, rep: réponse de GET /api/traces-enregistrements?vue=page } */
  function html(etat) {
    etat = etat || {}; var f = etat.filtres || {}, r = etat.rep || null;
    var tete = '<style>' + CSS + '</style><div class="enr" data-vue="enregistrements"><div class="enr-tete"><h2>Derniers enregistrements</h2>' +
      '<div class="enr-filtres" role="group" aria-label="Filtres">' +
      '<div><label for="enr-jour">Jour</label><input type="date" id="enr-jour" data-enr-filtre="jour" value="' + esc(f.jour || '') + '"></div>' +
      '<div><label for="enr-par">Personne</label><select id="enr-par" data-enr-filtre="par">' + options(((r && r.personnes) || []).map(function (p) { return [p, p]; }), f.par || '', 'Toutes') + '</select></div>' +
      '<div><label for="enr-res">Résultat</label><select id="enr-res" data-enr-filtre="resultat">' + options([['refuse', 'Refusés'], ['erreur', 'En erreur'], ['reussi', 'Réussis']], f.resultat || '', 'Tous') + '</select></div></div></div>';
    var sous = '<div class="enr-sous" data-enr-sous="1">Lecture seule : rien ne se modifie ni ne se supprime ici. La trace garde qui, quand, quel geste et son résultat — jamais ce qui a été saisi.' +
      (r && r.conservation_jours ? ' Chaque ligne est conservée ' + r.conservation_jours + ' jours.' : '') + ' Heures de ce poste.</div>';
    if (etat.refus) return tete + sous + '<div class="enr-vide" data-enr-refus="1" role="alert">Cette page est réservée au directeur.</div></div>';
    if (etat.erreur) return tete + sous + '<div class="enr-vide" data-enr-erreur="1" role="alert">La trace ne se lit pas pour le moment : ' + esc(etat.erreur) + '. Rien n\'est perdu : réessayez dans un instant.</div></div>';
    if (!r) return tete + sous + '<div class="enr-vide" data-enr-chargement="1" role="status">Lecture de la trace…</div></div>';
    var j = r.du_jour, v = r.filtrees, arret = j.refuses + j.en_erreur;
    var bilan = '<div class="enr-bilan" data-enr-bilan="1"><div class="' + (arret ? 'alerte' : 'calme') + '" data-enr-a-regarder="' + arret + '"><div class="enr-nb">' + arret + '</div><div class="enr-nb-l">' +
      (arret ? 'à regarder : ' + pluriel(j.refuses, 'refusé', 'refusés') + ' · ' + j.en_erreur + ' en erreur' : 'refus ou erreur ce jour-là') + '</div></div>' +
      '<div><div class="enr-nb">' + j.reussis + '</div><div class="enr-nb-l">' + (j.reussis > 1 ? 'réussis' : 'réussi') + '</div></div>' +
      '<div><div class="enr-nb">' + j.total + '</div><div class="enr-nb-l">' + (j.total > 1 ? 'enregistrements' : 'enregistrement') + ' le ' + esc(jourFR(r.jour)) + '</div></div></div>';
    if (!j.total) return tete + sous + bilan + '<div class="enr-vide" data-enr-vide="jour">Aucun enregistrement le ' + esc(jourFR(r.jour)) + '. La trace existe depuis le 23/12/2026 : rien n\'est connu avant.</div></div>';
    if (!v.total) return tete + sous + bilan + '<div class="enr-vide" data-enr-vide="filtres">Aucune ligne ne correspond à ces filtres, sur ' + pluriel(j.total, 'enregistrement', 'enregistrements') + ' ce jour-là.</div></div>';
    var L = r.lignes || [], A = [], B = [], i;
    for (i = 0; i < L.length; i++) (L[i].resultat === 'reussi' ? B : A).push(ligne(L[i]));
    var corps = '';
    if (A.length) corps += '<section class="enr-bloc arret" data-enr-bloc="a-regarder" aria-label="Refusés et en erreur"><h3>À regarder d\'abord — refusés et en erreur (' + A.length + ')</h3><ol class="enr-registre">' + A.join('') + '</ol></section>';
    if (B.length) corps += '<section class="enr-bloc" data-enr-bloc="reussis" aria-label="Réussis"><h3>Réussis (' + B.length + ')</h3><ol class="enr-registre">' + B.join('') + '</ol></section>';
    var note = '<div class="enr-note" data-enr-compte="1">' + pluriel(v.total, 'ligne', 'lignes') + ' pour ces filtres, sur ' + j.total + ' ce jour-là' +
      (r.non_montrees ? ' · ' + r.montrees + ' premières lignes montrées, ' + r.non_montrees + ' non montrées : resserrer les filtres pour les voir' : ' · toutes montrées') + '.</div>';
    return tete + sous + bilan + corps + note + '</div>';
  }

  var api = { html: html, CSS: CSS, heure: heure, jourFR: jourFR };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  racine.MPEnregistrements = api;
  var doc = racine.document; if (!doc) return;

  /* ---------- Branchement à la page (lecture seule : seulement des GET) ---------- */
  var E = { filtres: { jour: '', par: '', resultat: '' }, rep: null, refus: false, erreur: null };
  function aujourdhui() { var d = new Date(); return d.getFullYear() + '-' + deux(d.getMonth() + 1) + '-' + deux(d.getDate()); }
  function dessiner() { var z = doc.getElementById('enr-zone'); if (z) z.innerHTML = html(E); }
  function charger() {
    var f = E.filtres, url = '/api/traces-enregistrements?vue=page&jour=' + encodeURIComponent(f.jour) + (f.par ? '&par=' + encodeURIComponent(f.par) : '') + (f.resultat ? '&resultat=' + encodeURIComponent(f.resultat) : '');
    /* Seule la DERNIÈRE demande compte : une réponse arrivée en retard (filtre changé entre-temps) est ignorée. */
    var rang = (E.rang = (E.rang || 0) + 1);
    return racine.apiFetch(url).then(function (r) { if (rang !== E.rang) return; E.rep = r; E.refus = false; E.erreur = null; dessiner(); })
      .catch(function (x) { if (rang !== E.rang) return; var m = String((x && x.message) || x); E.rep = null; if (/^HTTP 40[13]/.test(m)) { E.refus = true; E.erreur = null; } else { E.refus = false; E.erreur = /^HTTP (\d+)/.test(m) ? 'erreur ' + RegExp.$1 + ' du serveur' : 'connexion coupée'; } dessiner(); });
  }
  /* Les filtres répondent dès l'ouverture de la page : une seule écoute, sur le document (le contenu de la page est redessiné à chaque réponse). */
  doc.addEventListener('change', function (e) {
    var t = e.target; if (!t || !t.getAttribute || !t.getAttribute('data-enr-filtre') || !doc.getElementById('enr-zone')) return;
    var k = t.getAttribute('data-enr-filtre'), v = t.value; if (k === 'jour' && !/^\d{4}-\d\d-\d\d$/.test(v)) return;
    E.filtres[k] = v; if (k === 'jour') E.filtres.par = ''; charger();
  });
  racine.pgEnregistrements = function () {
    if (!E.filtres.jour) E.filtres.jour = aujourdhui();
    E.rep = null; E.refus = false; E.erreur = null;
    setTimeout(charger, 0);
    return '<div id="enr-zone">' + html(E) + '</div>';
  };
  /* Paramètres → conservation de la trace (réservé au directeur ; bornes dites à l'écran). */
  racine.chargerParamTrace = function () {
    var el = doc.getElementById('param-trace'); if (!el) return;
    racine.apiFetch('/api/traces-enregistrements?vue=page&jour=' + encodeURIComponent(aujourdhui())).then(function (r) {
      var n = (r && r.conservation_jours) || 90;
      el.innerHTML = '<div style="font-size:13px;margin-bottom:8px" data-param-trace-actuel="1">Conservation actuelle : <b>' + n + ' jours</b></div>' +
        '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label for="param-trace-val" style="font-size:13px">Jours de conservation</label><input class="fc" id="param-trace-val" type="number" min="1" max="3650" value="' + n + '" style="width:100px" aria-describedby="param-trace-bornes">' +
        '<button class="btn btn-sm btn-prim" data-action="enregistrer-conservation" onclick="enregistrerParamTrace()">Enregistrer</button></div>' +
        '<div id="param-trace-bornes" style="font-size:12px;color:var(--ink-muted);margin-top:6px" data-param-trace-bornes="1">Entier de 1 à 3650 jours (90 par défaut). Vaut pour les lignes écrites ensuite ; les lignes déjà écrites gardent leur durée.</div>';
    }).catch(function (x) {
      /* Un refus du serveur (401, 403) : réservé au directeur. Toute autre cause est une panne de lecture, dite comme telle — jamais un faux « réservé ». */
      if (/^HTTP 40[13]/.test(String((x && x.message) || x))) el.innerHTML = '<div style="font-size:13px" data-param-trace-reserve="1">Réglage réservé au directeur.</div>';
      else el.innerHTML = '<div style="font-size:13px" data-param-trace-panne="1" role="alert">La durée de conservation ne se lit pas pour le moment. Rien n\'est changé : rouvrez « Paramètres » dans un instant.</div>';
    });
  };
  racine.enregistrerParamTrace = function () {
    var c = doc.getElementById('param-trace-val'), n = c ? parseInt(c.value, 10) : NaN;
    if (!n || n < 1 || n > 3650 || String(n) !== String(c.value).replace(/^\s+|\s+$/g, '')) { racine.toast('Conservation : entier de 1 à 3650 jours', false); return; }
    racine.apiFetch('/api/parametres-mp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trace_conservation_jours: n }) })
      .then(function () { racine.toast('Conservation de la trace : ' + n + ' jours'); racine.chargerParamTrace(); })
      .catch(function (x) { racine.toast('Refusé : ' + ((x && x.message) || ''), false); });
  };
})(typeof window !== 'undefined' ? window : this);
