/* =========================================================================
 * GATE — Noms de fichiers du DCE lisibles (défaut vu le 06/12/2026, lot décidé par délégation du DG le 21/12/2026).
 *
 * Défaut payé : les zips du portail des marchés portent leurs noms en Windows-1252 sans drapeau UTF-8 ; l'ancien décodage
 * les relisait en OEM 437 → « Déclaration N°40 » affiché « DΘclaration N░40 ». Cette gate EXÉCUTE :
 *  - la règle pure MPEtude.decoderNomZip (UTF-8 valide, sinon 1252 ou 437 selon la plausibilité d'un nom français) ;
 *  - MPEtude.nomFichierLisible (redresse un nom déjà abîmé en base, laisse intact un nom sain) ;
 *  - DCE.deplier sur un VRAI zip construit ici (méthode STORE) : une entrée 1252 sans drapeau, une entrée OEM 437,
 *    une entrée UTF-8 avec drapeau, une entrée ASCII, un dossier.
 * Lancer : node test/dce-noms.test.js   (exit 0 = vert, 1 = rouge ; dépendances de l'API : cd api && npm ci)
 * ========================================================================= */
'use strict';
var M = require('../public/etude-calc.js');
var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function eq(name, a, b) { check(name, a === b, JSON.stringify(a) + ' != ' + JSON.stringify(b)); }
function octets1252(s) { // encode un nom français en Windows-1252 (lettres latin-1 + ° + €)
  var out = []; for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); out.push(c === 0x20AC ? 0x80 : c === 0x0153 ? 0x9C : c === 0x2019 ? 0x92 : c); } return out;
}
var CP437 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';
function octets437(s) { var out = []; for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); if (c < 0x80) out.push(c); else { var k = CP437.indexOf(s.charAt(i)); if (k < 0) throw new Error('hors 437 : ' + s.charAt(i)); out.push(0x80 + k); } } return out; }
function octetsUtf8(s) { return Array.prototype.slice.call(Buffer.from(s, 'utf8')); }

console.log('\n=== 1. decoderNomZip : la page de code se déduit du résultat plausible ===');
eq('1252 : « Déclaration N°40-2026.pdf »', M.decoderNomZip(octets1252('Déclaration N°40-2026.pdf')), 'Déclaration N°40-2026.pdf');
eq('1252 : « Pièce n°3 — Règlement de consultation.pdf »', M.decoderNomZip(octets1252('Pièce n°3 - Règlement de consultation.pdf')), 'Pièce n°3 - Règlement de consultation.pdf');
eq('1252 : œ et € (octets 0x9C, 0x80)', M.decoderNomZip(octets1252('Cœur 10€.pdf')), 'Cœur 10€.pdf');
eq('437 : « Déclaration » (é = 0x82)', M.decoderNomZip(octets437('Déclaration sur l\'honneur.pdf')), 'Déclaration sur l\'honneur.pdf');
eq('437 : « N°40 » (° = 0xF8)', M.decoderNomZip(octets437('Avis N°40.pdf')), 'Avis N°40.pdf');
eq('UTF-8 valide sans drapeau : relu en UTF-8', M.decoderNomZip(octetsUtf8('Décision d\'attribution – lot 2.pdf')), 'Décision d\'attribution – lot 2.pdf');
eq('ASCII pur : inchangé', M.decoderNomZip(octets1252('CPS lot 1.pdf')), 'CPS lot 1.pdf');
eq('octets isolés 0xE9 0xB0 (1252) : jamais « Θ░ »', M.decoderNomZip([0x44, 0xE9, 0x20, 0x4E, 0xB0, 0x34]), 'Dé N°4');

console.log('\n=== 2. nomFichierLisible : redresse l\'ancien défaut, laisse un nom sain ===');
eq('« DΘclaration N░40-2026.pdf » → « Déclaration N°40-2026.pdf »', M.nomFichierLisible('DΘclaration N░40-2026.pdf'), 'Déclaration N°40-2026.pdf');
eq('« RΦglement » (è = 0xE8 lu en Φ) → « Règlement »', M.nomFichierLisible('RΦglement de consultation.pdf'), 'Règlement de consultation.pdf');
eq('« Attestation ╟ » (Ç légitime lu en ╟, 0xC7) → « Attestation Ç » : on remonte aux octets, pas à une devinette', M.nomFichierLisible('Fran╟ais.pdf'), 'FranÇais.pdf');
eq('nom sain accentué : intact', M.nomFichierLisible('Pièce jointe n°2 – Déclaration.pdf'), 'Pièce jointe n°2 – Déclaration.pdf');
eq('nom ASCII : intact', M.nomFichierLisible('AO 40-2026/CPS.pdf'), 'AO 40-2026/CPS.pdf');
eq('chemin avec dossier abîmé : chaque segment redressé', M.nomFichierLisible('AO N░40/DΘclaration.pdf'), 'AO N°40/Déclaration.pdf');
/* Cas réel vu en prod le 21/12 : zip à drapeau UTF-8 relu par l'ancienne table → « É » (0xC9) devenu « ╔ », l'apostrophe typographique
   « ’ » (au-delà de 0xFF, hors table 437) restée juste. Le redressement ne doit toucher que les caractères abîmés. */
eq('nom mixte (’ juste, É abîmé en ╔) → redressé sans toucher à ’', M.nomFichierLisible('PLAN D’╔TUDE DU R╔SEAU MOYENNE TENSION.pdf'), 'PLAN D’ÉTUDE DU RÉSEAU MOYENNE TENSION.pdf');
eq('nom mixte avec tiret demi-cadratin juste et « ╚ » abîmé (È)', M.nomFichierLisible('R╚GLES – lot 2.pdf'), 'RÈGLES – lot 2.pdf');
eq('vide / null : chaîne vide', M.nomFichierLisible(null), '');

console.log('\n=== 3. DCE.deplier sur un vrai zip (STORE) : noms décodés à la source ===');
var DCE = null; try { DCE = require('../api/etude/dce.js'); } catch (e) { check('module dce présent (cd api && npm ci)', false, e.message); }
if (DCE) {
  /* Construction d'un zip STORE minimal : en-têtes locaux + répertoire central + fin de répertoire. */
  var TABLE = (function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t.push(c >>> 0); } return t; })();
  function crc32(buf) { var c = 0xFFFFFFFF; for (var i = 0; i < buf.length; i++) c = TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function u16(n) { return [n & 0xFF, (n >>> 8) & 0xFF]; }
  function u32(n) { return [n & 0xFF, (n >>> 8) & 0xFF, (n >>> 16) & 0xFF, (n >>> 24) & 0xFF]; }
  function zipStore(entrees) { // [{ nom: octets[], utf8: bool, data: Buffer }]
    var locaux = [], central = [], offset = 0;
    entrees.forEach(function (en) {
      var data = en.data || Buffer.alloc(0), crc = crc32(data), flag = en.utf8 ? 0x0800 : 0;
      var loc = [].concat(u32(0x04034b50), u16(20), u16(flag), u16(0), u16(0), u16(0), u32(crc), u32(data.length), u32(data.length), u16(en.nom.length), u16(0), en.nom, Array.prototype.slice.call(data));
      var cen = [].concat(u32(0x02014b50), u16(20), u16(20), u16(flag), u16(0), u16(0), u16(0), u32(crc), u32(data.length), u32(data.length), u16(en.nom.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), en.nom);
      locaux = locaux.concat(loc); central = central.concat(cen); offset += loc.length;
    });
    var eocd = [].concat(u32(0x06054b50), u16(0), u16(0), u16(entrees.length), u16(entrees.length), u32(central.length), u32(offset), u16(0));
    return Buffer.from(locaux.concat(central, eocd));
  }
  var pdf = Buffer.from('%PDF-1.4 test');
  var zip = zipStore([
    { nom: octets1252('AO N°40-2026/'), utf8: false },
    { nom: octets1252('AO N°40-2026/Déclaration sur l\'honneur.pdf'), utf8: false, data: pdf },
    { nom: octets437('AO N°40-2026/Règlement de consultation.pdf'), utf8: false, data: pdf },
    { nom: octetsUtf8('AO N°40-2026/Pièce n°3 – Avis d\'appel d\'offres.pdf'), utf8: true, data: pdf },
    { nom: octets1252('AO N°40-2026/CPS lot 1.pdf'), utf8: false, data: pdf }
  ]);
  var dep = DCE.deplier(zip);
  var chemins = dep.fichiers.map(function (f) { return f.chemin; }).sort();
  eq('4 fichiers dépliés, 0 écarté', dep.fichiers.length + '/' + dep.ecartes.length, '4/0');
  eq('chemins décodés (1252, 437, UTF-8 drapeau, ASCII)', chemins.join(' | '),
    ['AO N°40-2026/CPS lot 1.pdf', 'AO N°40-2026/Déclaration sur l\'honneur.pdf', 'AO N°40-2026/Pièce n°3 – Avis d\'appel d\'offres.pdf', 'AO N°40-2026/Règlement de consultation.pdf'].join(' | '));
  check('aucun caractère de pavé ou grec dans les chemins', !/[─-◿Ͱ-Ͽ]/.test(chemins.join('')), chemins.join(' | '));
  check('contenu intact', dep.fichiers.every(function (f) { return f.octets.equals(pdf); }));
  eq('nomLisible (API) = règle pure', DCE.nomLisible(Buffer.from(octets1252('Déclaration N°40.pdf')).toString('latin1')), 'Déclaration N°40.pdf');
}

console.log('\n---------------------------------------------------------------');
if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' échecs -> ' + fails.join(' | ')); process.exit(1); }
console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0);
