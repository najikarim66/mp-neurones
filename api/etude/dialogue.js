/* Étude d'AO — dialogue avec l'IA sur une étude prête (DG 05/12/2026 : « interagir avec Claude comme je le faisais dans le chat
 * pour modifier ou ajouter quelque chose »).
 *
 * Un tour = un appel synchrone à l'API Messages (pas un lot : l'utilisateur attend la réponse), borné à 40 s parce que l'API MP
 * (Static Web Apps) coupe à 45 s. Le modèle reçoit un CONTEXTE texte bâti en code (etude-calc.js, contexteDialogue : fiche, faits,
 * clauses, sections du kit, articles compacts, mémoire) — jamais le DCE entier, trop long pour un tour — et un outil
 * « proposer_modifications » : il PROPOSE des modifications structurées, l'utilisateur les coche, le code les applique
 * (appliquerModifications) avec un journal. Rien ne s'écrit dans l'étude sans ce clic.
 *
 * Doc relue le 05/12/2026 : tool use (input_schema JSON Schema), réponse = blocs text + tool_use ; usage facturé hors lot (plein tarif). */
"use strict";

const MPEtude = require("../etude-calc.js");

/* Modèle par défaut du dialogue : Sonnet 5.5 (réponse en moins de 40 s sur ~50 000 jetons de contexte ; Opus 5.5 dépasse souvent la
 * coupure des 45 s de l'API MP). Modifiable par le paramètre modele_dialogue. */
const MODELE_DIALOGUE_DEFAUT = "claude-sonnet-5-5";
/* 2 500 jetons : une réponse plus longue dépasse la coupure des 45 s (tour réel du 05/12/2026 : tableau de 6 articles rendu après la coupure). */
const SORTIE_DIALOGUE = 2500;
const DELAI_MS = 40000;
const TOURS_HISTORIQUE = 8;
/* Lectures de documents par tour (outil lire_document) : chaque lecture est un aller-retour de plus dans les 40 s. */
const LECTURES_MAX = 2;
const LECTURE_MAX_CARACTERES = 60000;
/* Appels API par tour : le premier, un par lecture, et un dernier pour que le modèle écrive sa réponse après ses outils (tour réel du 06/12/2026 :
 * la réponse s'arrêtait sur afficher_documents sans texte). */
const APPELS_MAX = 2 + LECTURES_MAX;

/* DG 06/12/2026 : « que l'IA puisse répondre à tout et pas uniquement sur l'étude ; me dire où se trouvent les fichiers, afficher l'avis » :
 * la consigne couvre l'étude (sans rien inventer), l'application MP (guide dans le contexte) et le métier en général ; l'outil afficher_documents
 * fait apparaître des boutons d'ouverture sous la réponse. */
const SYSTEME = [
  "Tu assistes le directeur général de Neurones Technologies (Casablanca) dans l'application MP, sur l'étude d'un appel d'offres marocain.",
  "Tu réponds en français, de façon brève et précise, à TOUTE question : sur l'étude, en t'appuyant sur le contexte fourni (ce qui n'y est pas, tu le dis — « non présent dans l'étude » — et tu n'inventes ni prix, ni article du CPS, ni référence) ; sur l'application MP (où sont les fichiers, comment faire : le guide « OÙ SE TROUVENT LES CHOSES » est dans le contexte) ; et sur le métier en général (marchés publics marocains, réglementation, technique, rédaction) avec tes connaissances, en signalant que ce n'est pas tiré de l'étude.",
  "Quand l'utilisateur veut voir, ouvrir, afficher ou retrouver un fichier du DCE (avis, RC, CPS, bordereau, plans…) ou une pièce produite par MP, tu appelles l'outil afficher_documents avec le chemin exact (liste FICHIERS DU DCE) ou le type exact (liste PIÈCES PRODUITES PAR MP), et tu dis en une phrase où il se trouve dans MP. Tu ne lis pas le contenu des fichiers du DCE au-delà de ce que le contexte résume : si on te demande un détail qui n'y est pas, dis-le et ouvre le fichier.",
  "Quand l'utilisateur veut modifier ou ajouter quelque chose dans l'étude (produit, référence, prix d'achat, justification, article du bordereau, chapitre du mémoire, fait), tu appelles l'outil proposer_modifications avec des modifications précises et complètes ; tu expliques en une phrase chacune. Elles ne s'appliquent qu'après son accord dans l'écran.",
  "Un prix d'achat que tu proposes est une estimation (± 25 %) et tu le dis dans le motif ; une référence produit doit exister sur le marché marocain et répondre au descriptif cité.",
  "Le TEXTE des principaux documents du DCE est dans le contexte (section DOCUMENTS DU DCE : avis, RC, CPS, bordereau… ; un document coupé ou non inclus y est nommé) : tu t'en sers pour répondre et tu cites le fichier et la page. Pour un passage absent (document non inclus, pages coupées), appelle l'outil lire_document (plage de pages courte, ou mot-clé) : au plus deux lectures par tour, pour tenir en 40 secondes.",
  "Pour une question sans modification, sans document à montrer ni à lire, réponds simplement, sans appeler d'outil.",
  "Sois bref : l'écran coupe au-delà de 40 secondes. Pas de tableau de plus de six lignes ; une liste longue se résume (compte, exemples) et se détaille sur demande. Les modifications détaillées vont dans l'outil, pas dans le texte."
].join("\n");

const OUTIL = {
  name: "proposer_modifications",
  description: "Propose des modifications structurées de l'étude (appliquées seulement après accord de l'utilisateur dans l'écran).",
  input_schema: {
    type: "object",
    properties: {
      resume: { type: "string", description: "Une phrase : ce que ces modifications changent." },
      modifications: {
        type: "array",
        items: {
          type: "object",
          properties: {
            type: { type: "string", enum: ["article", "nouvel_article", "supprimer_article", "memoire", "fait"] },
            num: { type: "string", description: "Numéro du prix (article, supprimer_article, nouvel_article facultatif) ou numéro du chapitre (memoire)." },
            cle: { type: "string", description: "fait : clé du fait (ex. delai_execution, caution_provisoire)." },
            champs: {
              type: "object",
              description: "article : marque, reference, justification, pa (nombre, DH HT), designation, unite, quantite ; nouvel_article : designation, unite, quantite, section, marque, reference, pa, justification ; memoire : titre, texte, mode (remplacer | ajouter) ; fait : valeur, article.",
              additionalProperties: true
            },
            motif: { type: "string", description: "Pourquoi, en une phrase (source dans l'étude, estimation ± 25 %, demande de l'utilisateur)." }
          },
          required: ["type", "motif"]
        }
      }
    },
    required: ["modifications"]
  }
};

const OUTIL_DOCS = {
  name: "afficher_documents",
  description: "Fait apparaître sous ta réponse des boutons pour ouvrir des fichiers du DCE (copie privée de l'étude) ou des pièces produites par MP (aperçu).",
  input_schema: {
    type: "object",
    properties: {
      documents: {
        type: "array",
        items: {
          type: "object",
          properties: {
            type: { type: "string", enum: ["dce", "piece"] },
            fichier: { type: "string", description: "dce : chemin exact tel que listé dans FICHIERS DU DCE." },
            piece: { type: "string", description: "piece : type exact tel que listé dans PIÈCES PRODUITES PAR MP (ex. declaration_honneur, memoire)." },
            page: { type: "integer", description: "dce, PDF seulement : page à ouvrir (facultatif)." },
            libelle: { type: "string", description: "Texte court du bouton (ex. « Avis d'appel d'offres (français) »)." }
          },
          required: ["type"]
        }
      }
    },
    required: ["documents"]
  }
};

const OUTIL_LIRE = {
  name: "lire_document",
  description: "Lit un passage du texte extrait d'un fichier du DCE : une plage de pages (page_debut, page_fin) ou les occurrences d'un mot-clé (recherche). 60 000 caractères au plus par lecture ; la coupure est nommée. Inutile pour un document déjà complet dans DOCUMENTS DU DCE.",
  input_schema: {
    type: "object",
    properties: {
      fichier: { type: "string", description: "Chemin exact tel que listé dans FICHIERS DU DCE." },
      page_debut: { type: "integer", description: "Première page à lire (défaut 1)." },
      page_fin: { type: "integer", description: "Dernière page à lire (défaut : dernière du document ; garder une plage courte)." },
      recherche: { type: "string", description: "Mot-clé : renvoie les passages autour de chaque occurrence (12 au plus) avec leur page." }
    },
    required: ["fichier"]
  }
};

/* Ne garde que des documents qui existent : un chemin du DCE listé dans l'étude (ou son seul nom de fichier, sans tenir compte de la casse), un type
 * de pièce connu. Tout écarté porte son motif (§7). */
function validerDocuments(docs, etude, pieces) {
  const fichiers = ((etude && etude.dce && etude.dce.fichiers) || []).map((f) => f.fichier);
  const parNom = {}; fichiers.forEach((f) => { parNom[f.split("/").pop().toLowerCase()] = parNom[f.split("/").pop().toLowerCase()] || f; });
  const types = {}; (pieces || []).forEach((p) => { types[p.type] = p; });
  const out = { documents: [], ecartes: [] };
  (docs || []).forEach((d) => {
    d = d || {};
    if (d.type === "dce") {
      const voulu = String(d.fichier || "");
      const chemin = fichiers.indexOf(voulu) >= 0 ? voulu : parNom[voulu.split("/").pop().toLowerCase()];
      if (!chemin) { out.ecartes.push({ type: "dce", fichier: voulu, motif: "fichier absent du DCE de cette étude : " + (voulu || "(aucun nom)") }); return; }
      const pdf = /\.pdf$/i.test(chemin), page = pdf && d.page != null && +d.page >= 1 ? Math.floor(+d.page) : null;
      out.documents.push({ type: "dce", fichier: chemin, page, libelle: String(d.libelle || chemin.split("/").pop()).slice(0, 120) });
    } else if (d.type === "piece") {
      const p = types[String(d.piece || "")];
      if (!p) { out.ecartes.push({ type: "piece", piece: d.piece || null, motif: "pièce inconnue : " + (d.piece || "(aucun type)") }); return; }
      out.documents.push({ type: "piece", piece: p.type, nom: p.nom, libelle: String(d.libelle || p.nom.replace(/\.[a-z]+$/i, "")).slice(0, 120) });
    } else out.ecartes.push({ type: d.type || null, motif: "type de document inconnu : " + (d.type || "(aucun)") });
  });
  return out;
}

/* Remplaçable par la gate (etude-dialogue.test.js) : aucun réseau dans les tests. */
const DEPS = {
  appeler: async function (client, requete) { return client.messages.create(requete); }
};

function requeteTour(o) {
  const messages = [];
  (o.historique || []).slice(-TOURS_HISTORIQUE * 2).forEach((m) => {
    if (m.role === "utilisateur" && m.texte) messages.push({ role: "user", content: m.texte });
    else if (m.role === "ia" && m.texte && m.etat !== "echec") messages.push({ role: "assistant", content: m.texte });
  });
  // Deux messages consécutifs de même rôle sont refusés par l'API : on fusionne.
  const fusion = [];
  messages.forEach((m) => { const d = fusion[fusion.length - 1]; if (d && d.role === m.role) d.content += "\n\n" + m.content; else fusion.push(Object.assign({}, m)); });
  if (fusion.length && fusion[0].role === "assistant") fusion.shift();
  const dernier = fusion[fusion.length - 1];
  // Le détail des articles cités change à chaque tour : il part avec le message ; le contexte, stable, part en system et se met en cache.
  const texte = (o.details ? o.details + "\n\n" : "") + "Message de l'utilisateur :\n" + o.message;
  if (dernier && dernier.role === "user") dernier.content += "\n\n" + texte; else fusion.push({ role: "user", content: texte });
  /* Cache de prompt (doc relue le 05/12/2026) : le bloc du contexte est le même d'un tour à l'autre tant que l'étude ne change pas ;
   * les tours sont séquentiels, donc relus (contrairement aux lots). Point de cache sur le contexte : system + outils + contexte. */
  const system = [{ type: "text", text: SYSTEME }, { type: "text", text: "<contexte_etude>\n" + o.contexte + "\n</contexte_etude>", cache_control: { type: "ephemeral" } }];
  return { model: o.modele || MODELE_DIALOGUE_DEFAUT, max_tokens: SORTIE_DIALOGUE, system, tools: [OUTIL, OUTIL_DOCS, OUTIL_LIRE], messages: fusion };
}

/* Lit la réponse : texte + propositions (une par modification de l'outil), coût hors lot. */
function lireReponse(r, modele) {
  const texte = (r.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
  const propositions = [];
  (r.content || []).filter((b) => b.type === "tool_use" && b.name === OUTIL.name).forEach((b) => {
    const inp = b.input || {};
    (inp.modifications || []).forEach((m) => propositions.push({ type: m.type, num: m.num != null ? String(m.num) : null, cle: m.cle || null, champs: m.champs || {}, motif: m.motif || "", resume: inp.resume || null }));
  });
  const documents = [];
  (r.content || []).filter((b) => b.type === "tool_use" && b.name === OUTIL_DOCS.name).forEach((b) => { ((b.input || {}).documents || []).forEach((d) => documents.push(d)); });
  return { texte: texte || (propositions.length ? "Modifications proposées ci-dessous." : (documents.length ? "Documents à ouvrir ci-dessous." : "(réponse vide)")), propositions, documents, usage: r.usage || {}, cout_usd: MPEtude.coutUsd(r.usage || {}, modele, false) || 0, arret: r.stop_reason || null };
}

const longueur = (c) => (typeof c === "string" ? c.length : JSON.stringify(c || "").length);
/* Un tour = un appel, plus un aller-retour par lecture demandée par le modèle (lire_document, exécutée par o.lireDocument, au plus LECTURES_MAX),
 * le tout sous le même minuteur de 40 s. Chaque tool_use reçoit son tool_result (exigence de l'API) ; propositions et documents à afficher sont
 * seulement enregistrés (l'utilisateur agit à l'écran). Usage et coût cumulés ; lectures journalisées (fichier, pages, mot-clé, coupure). */
async function tourDialogue(client, o) {
  const modele = o.modele || MODELE_DIALOGUE_DEFAUT;
  const requete = requeteTour(Object.assign({}, o, { modele }));
  const caracteres_envoyes = requete.messages.reduce((n, m) => n + longueur(m.content), 0) + requete.system.reduce((n, s) => n + s.text.length, 0);
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const minuteur = ctrl ? setTimeout(() => ctrl.abort(), o.delai_ms || DELAI_MS) : null;
  const total = { textes: [], propositions: [], documents: [], lectures: [], usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, cout_usd: 0, arret: null, appels: 0 };
  const max = o.lectures_max != null ? o.lectures_max : LECTURES_MAX, appelsMax = o.appels_max != null ? o.appels_max : APPELS_MAX;
  let lues = 0;
  try {
    for (let n = 0; n < appelsMax; n++) {
      const r = await DEPS.appeler(client, requete, ctrl ? { signal: ctrl.signal } : undefined);
      total.appels++;
      const lu = lireReponse(r, modele);
      if (lu.texte && !/^(\(réponse vide\)|Modifications proposées ci-dessous\.|Documents à ouvrir ci-dessous\.)$/.test(lu.texte)) total.textes.push(lu.texte);
      total.propositions.push(...lu.propositions); total.documents.push(...lu.documents);
      Object.keys(total.usage).forEach((k) => { total.usage[k] += (lu.usage || {})[k] || 0; });
      total.cout_usd = Math.round((total.cout_usd + (lu.cout_usd || 0)) * 10000) / 10000; total.arret = lu.arret;
      const outils = (r.content || []).filter((b) => b.type === "tool_use");
      // Fin du tour : le modèle a écrit sa réponse (end_turn, max_tokens…) ou plus d'appel disponible (le dernier appel est toujours une réponse).
      if (r.stop_reason !== "tool_use" || !outils.length || n === appelsMax - 1) break;
      const resultats = outils.map((b) => {
        if (b.name !== OUTIL_LIRE.name) return { type: "tool_result", tool_use_id: b.id, content: "Enregistré : présenté à l'utilisateur sous ta réponse. Écris maintenant ta réponse." };
        const inp = b.input || {};
        if (lues >= max || typeof o.lireDocument !== "function") {
          total.lectures.push({ fichier: inp.fichier || null, pages: null, recherche: inp.recherche || null, caracteres: 0, coupe: false, motif: "lecture refusée : " + max + " lecture(s) au plus par tour" });
          return { type: "tool_result", tool_use_id: b.id, content: "Lecture refusée : " + max + " lecture(s) au plus par tour. Réponds avec ce que tu as, en nommant ce qui manque." };
        }
        lues++;
        const ex = o.lireDocument(inp) || { texte: "(lecture impossible)" };
        const texte = String(ex.texte || "").slice(0, LECTURE_MAX_CARACTERES + 200);
        total.lectures.push({ fichier: ex.fichier || inp.fichier || null, pages: ex.pages || null, recherche: inp.recherche || null, caracteres: texte.length, coupe: !!ex.coupe, motif: ex.motif || null });
        return { type: "tool_result", tool_use_id: b.id, content: texte };
      });
      requete.messages.push({ role: "assistant", content: r.content }, { role: "user", content: resultats });
    }
  } finally { if (minuteur) clearTimeout(minuteur); }
  const texte = total.textes.join("\n\n") || (total.propositions.length ? "Modifications proposées ci-dessous." : (total.documents.length ? "Documents à ouvrir ci-dessous." : "(réponse vide)"));
  return { texte, propositions: total.propositions, documents: total.documents, lectures: total.lectures, usage: total.usage, cout_usd: total.cout_usd, arret: total.arret, appels: total.appels, modele, caracteres_envoyes };
}

module.exports = { MODELE_DIALOGUE_DEFAUT, SORTIE_DIALOGUE, DELAI_MS, TOURS_HISTORIQUE, LECTURES_MAX, LECTURE_MAX_CARACTERES, SYSTEME, OUTIL, OUTIL_DOCS, OUTIL_LIRE, DEPS, requeteTour, lireReponse, tourDialogue, validerDocuments };
