/* Étude d'AO — appels à l'API Claude par LOTS (Message Batches) : l'étude dure plusieurs
 * minutes, l'API MP (Static Web Apps) coupe à 45 s. On soumet, puis on relève au tick.
 *
 * Seuls les documents du DCE partent (origine « dce », contrôlée ici : un document d'une autre
 * origine fait échouer la construction — gate test/etude-coffre-hors-api.test.js). Les pièces
 * du coffre de la société ne sont JAMAIS envoyées avec l'étude ; leur lecture des dates au dépôt
 * (demande d'Imane 03/12/2026) passe par coffre-ia.js, un appel séparé, un document à la fois.
 *
 * Doc relue le 01/11/2026 (platform.claude.com) : citations sur documents texte (char_location),
 * citations incompatibles avec les sorties structurées → une ligne par donnée, analysée en code ;
 * lots : 50 % du prix, la plupart finis en moins d'une heure, 24 h au plus.
 */
"use strict";

const MODELE_DEFAUT = "claude-opus-5-5";
// Clé de l'API Claude déjà posée sur mp-neurones-web (décision du DG, 01/11/2026 : on réutilise
// la clé existante, partagée avec l'OCR des actes). Paramètre d'application de l'API seulement,
// jamais le front, un journal ou un commit.
const NOM_CLE = "ANTHROPIC_API_KEY";

function client() {
  const cle = process.env[NOM_CLE];
  if (!cle) return null;
  const Anthropic = require("@anthropic-ai/sdk");
  return new Anthropic({ apiKey: cle, maxRetries: 2, timeout: 30000 });
}

const ORDRE = { avis: 0, rc: 1, cps: 2, bordereau: 3, modele: 4, autres: 5 };

const SYSTEME = [
  "Tu es l'ingénieur d'études de NEURONES TECHNOLOGIES (Casablanca), entreprise de travaux et d'intégration :",
  "précâblage informatique cuivre et fibre, réseaux, vidéosurveillance, sonorisation, contrôle d'accès, téléphonie,",
  "électricité courants forts et courants faibles. Tu étudies le dossier d'appel d'offres public marocain joint (DCE).",
  "",
  "Règles absolues :",
  "- Tu ne t'appuies QUE sur les documents joints. Chaque donnée que tu donnes s'appuie sur une citation exacte du dossier.",
  "- Tu n'inventes rien : si une information n'est pas dans le dossier, tu écris ABSENT ou « non précisé ».",
  "- Tu réponds en français, UNE ligne par donnée, au format demandé, sans JSON, sans tableau Markdown, sans titre.",
  "- Chaque ligne commence par son étiquette en majuscules suivie de « : », les champs sont séparés par « | ».",
  "- Les articles se notent comme dans le dossier : « RC art. 5 », « CPS art. 24 », « Bordereau prix n° 12 ».",
  "- Ce travail est un brouillon relu par un humain avant tout dépôt."
].join("\n");

const REPERES = [
  "Repères habituels de Neurones pour juger les clauses (ne pas les citer, ils servent au verdict) :",
  "pénalité de retard 1 ‰ par jour plafonnée à 10 % ; retenue de garantie 7 % remplaçable par une caution ;",
  "caution définitive 3 % du montant initial ; délai de paiement 60 jours ; réception définitive 12 mois après la provisoire ;",
  "prix révisables pour un délai long, fermes acceptables pour un délai court."
].join("\n");

function consigneAnalyse(complete) {
  const l = [
    "Étudie le dossier et réponds avec les lignes suivantes, dans cet ordre.",
    "",
    "1. L'avis : une ligne",
    "AVIS: ON_Y_VA ou ON_N_Y_VA_PAS ou A_DISCUTER | une phrase de synthèse",
    "puis une ligne par condition et une ligne par raison :",
    "CONDITION: ce qu'il faut réunir ou accepter pour y aller | article",
    "RAISON: raison de l'avis tirée du dossier (métier, délai, exigences, risques) | article",
    "",
    "2. La fiche synthèse : une ligne par clé, avec la valeur telle que le dossier la donne :",
    "FAIT: caution_provisoire | montant | article",
    "FAIT: delai_execution | délai | article",
    "FAIT: visite_lieux | date, heure, caractère obligatoire ou facultatif (ou ABSENT) | article",
    "FAIT: qualification | qualification et classification exigées, secteur, classe (ou ABSENT) | article",
    "FAIT: criteres_attribution | mode d'attribution et critères | article",
    "FAIT: eclaircissements | délai pour demander des éclaircissements (ex. « 7 jours avant la séance d'ouverture ») | article",
    "FAIT: estimation | montant de l'estimation du maître d'ouvrage, en précisant HT ou TTC | article",
    "FAIT: date_limite | date limite de remise des plis (JJ/MM/AAAA) | article",
    "FAIT: heure_limite | heure limite (HH:MM) | article",
    "FAIT: lieu_depot | lieu et mode de dépôt (papier, électronique) | article",
    "FAIT: validite_offres | délai de validité des offres (ex. « 90 jours à compter de l'ouverture des plis ») | article",
    "FAIT: tva | régime de TVA du marché (taux, ou exonération avec son fondement) | article",
    "",
    "3. Les clauses : une ligne pour CHACUNE des clés penalites, retenue_garantie, caution_definitive, revision_prix, delai_paiement, reception, assurances :",
    "CLAUSE: clé | ce que dit le dossier (ou ABSENT) | DEFAVORABLE ou HABITUEL ou A_SURVEILLER ou A_DEMANDER | article | pourquoi ce verdict",
    "Une clause absente du dossier s'écrit ABSENT avec le verdict A_DEMANDER.",
    REPERES
  ];
  if (complete) {
    l.push(
      "",
      "4. La liste COMPLÈTE des pièces exigées par le règlement de consultation, sans en oublier aucune, une ligne par pièce :",
      "PIECE: ADMINISTRATIF ou TECHNIQUE ou ADDITIF ou OFFRE_TECHNIQUE ou FINANCIER | pièce exigée | article | précision (original, copie certifiée, signé, paraphé…)",
      "Parcours tout le RC (dossier administratif, dossier technique, dossier additif, offre technique s'il y en a, offre financière).",
      "",
      "5. Les questions à poser au maître d'ouvrage : incohérences entre le CPS et le bordereau (quantités, désignations, articles",
      "présents d'un côté et pas de l'autre), clauses absentes, ambiguïtés. Une ligne par question :",
      "QUESTION: la question, rédigée pour être envoyée | pourquoi elle est posée | articles concernés",
      "",
      "6. Si le RC demande un sous-détail des prix pour certains articles, une ligne par article demandé :",
      "SOUSDETAIL: numéro du prix | ce que dit le RC",
      "",
      "7. Les JALONS contractuels du CPS : tout ce que le titulaire devra remettre ou faire à une échéance (mémoire technique d'exécution,",
      "programme des travaux, échantillons ou agrément du matériel, plans d'exécution et cycle de visa, plans de récolement, notice",
      "d'entretien, formation, réceptions, garantie). Une ligne par jalon, l'échéance telle que le dossier l'écrit :",
      "JALON: libellé du jalon | échéance (ex. « 7 jours après l'ordre de service », « 15 jours avant la réception provisoire ») | article | sanction ou retenue prévue (ou ABSENT)",
      "",
      "8. La NOTATION de l'offre technique si le RC en prévoit une : une ligne par critère avec son barème exact, puis le seuil éliminatoire :",
      "NOTATION: critère | points maximum (nombre) | barème ou règle d'attribution des points | article",
      "SEUIL: note minimale ou condition éliminatoire (ex. « 75/100 », « critère N1.1 à 0 = éliminé ») | article",
      "",
      "9. Les critères d'ÉVICTION (admissibilité) : qualification et classe exigées, références (nombre, montant minimal, ancienneté), chiffre",
      "d'affaires, effectif, matériel, visite obligatoire. Si deux articles se contredisent, une ligne par article :",
      "EVICTION: critère | exigence chiffrée telle que le dossier l'écrit | article",
      "",
      "10. Les MARQUES, normes et certifications imposées par le CPS, et si la mention « ou équivalent / ou similaire » y figure :",
      "MARQUE: équipement ou prix concerné | marque, norme ou certification imposée | OUI ou NON (mention « ou équivalent ») | article",
      "",
      "11. Le CONTENU exigé de l'offre technique et la forme du pli : mémoire descriptif, fiches techniques et catalogues par prix, plannings,",
      "CV, échantillons, support numérique (CD, USB), nombre d'exemplaires, nombre d'enveloppes et mentions à porter :",
      "EXIGENCE: document ou forme exigée | détail (par prix, format, nombre, support) | article",
      "",
      "12. Les HYPOTHÈSES que Neurones devra confirmer avant de chiffrer : quantités absentes, existant non décrit, interfaces avec d'autres",
      "systèmes, exonération de TVA, révision des prix, devise, délais de transit. Une ligne par hypothèse :",
      "ASSOMPTION: hypothèse prise | pourquoi le dossier ne tranche pas | article",
      "",
      "13. Les RISQUES du dossier, un par ligne, avec la parade :",
      "RISQUE: EVICTION ou TECHNIQUE ou EXECUTION ou FINANCIER | risque | parade proposée | article"
    );
  }
  return l.join("\n");
}

function consigneMemoire(typeAo) {
  const neuf = typeAo !== "fournitures" && typeAo !== "services";
  const chapitres = neuf
    ? ["Présentation de l'entreprise", "Compréhension du projet", "Encadrement et organisation du chantier", "Méthodologie d'exécution",
      "Planning et phasage", "Moyens humains et matériels", "Hygiène, sécurité et environnement", "Plan d'assurance qualité", "Références"]
    : ["Présentation de l'entreprise", "Compréhension du besoin", "Solution proposée et conformité", "Méthodologie et planning",
      "Moyens humains et matériels", "Garantie, maintenance et qualité", "Références"];
  return [
    "Rédige la note méthodologique (mémoire technique) de Neurones pour ce dossier, en " + chapitres.length + " chapitres :",
    chapitres.map((c, i) => (i + 1) + ". " + c).join(" ; "),
    "",
    "Format : pour chaque chapitre une ligne",
    "CHAPITRE: numéro | titre",
    "puis ses paragraphes, une ligne chacun :",
    "PARA: texte du paragraphe",
    "",
    "Adapte chaque chapitre au CPS : périmètre, lots, prescriptions techniques, essais, réceptions, délais, documents à fournir.",
    "Cite le dossier pour chaque exigence reprise. N'invente AUCUN fait sur Neurones (chiffre d'affaires, effectifs, noms,",
    "références, certifications) : écris à la place « [à compléter : …] ». Style sobre, précis, phrases complètes."
  ].join("\n");
}

/* Kit AO (DG 04/12/2026) : comme le bordereau « 100 % conforme » du kit, chaque article reçoit un produit du marché (marque, référence,
 * composition) conforme au descriptif du CPS, un prix d'achat HT estimé pour TOUS les articles et une justification point par point. */
const CONF_PAR_PAQUET = 40;
function consigneConformite(articles) {
  const liste = articles.map((a) => a.num + " — " + a.designation + (a.unite ? " (" + a.unite + ")" : "")).join("\n");
  return [
    "Pour CHAQUE article du bordereau ci-dessous, une ligne CONF avec DIX champs séparés par « | », dans cet ordre :",
    "CONF: numéro du prix | exigence du CPS résumée fidèlement (caractéristiques, normes, marques imposées) | Conforme | STANDARD ou OPTION | article du CPS | marque proposée | référence précise du produit et composition de la fourniture (modèle, accessoires, logiciels, licences) | prix d'achat HT estimé en dirhams, nombre seul (ex. 12500) | base de l'estimation (tarif distributeur Maroc, prix public moins remise, journées × taux, retour d'expérience) | justification point par point : chaque spécification du CPS suivie de la caractéristique du produit qui y répond, séparées par « ; »",
    "Règles :",
    "- Le produit proposé existe sur le marché, est distribué au Maroc et est conforme à 100 % au descriptif du CPS. Si le CPS impose une marque, tu la proposes ; un équivalent n'est proposé que si le CPS écrit « ou équivalent », et tu le dis.",
    "- Le prix d'achat est celui payé par un intégrateur au Maroc, hors taxes, en dirhams, à la date de l'étude : estimation honnête (précision attendue ± 25 %), donnée pour TOUS les articles, pose, études, mise en service et formation comprises (journées × taux). Jamais de champ vide : si tu ne peux vraiment pas estimer, écris ABSENT et dis pourquoi dans la base.",
    "- La réponse est TOUJOURS « Conforme » (jamais « par équivalence »). STANDARD si la caractéristique est fournie en standard par le produit, OPTION si elle demande une option ou un module à prévoir.",
    "- Si le CPS ne décrit pas l'article, écris « non décrit dans le CPS » comme exigence et « - » comme article, et propose quand même un produit courant du métier avec son prix.",
    "",
    "Articles du bordereau :",
    liste
  ].join("\n");
}

const CONSIGNE_BORDEREAU = [
  "Relève TOUS les articles du bordereau des prix (détail estimatif) du dossier, une ligne par article, sans en sauter :",
  "ARTICLE: numéro du prix | désignation complète | unité | quantité (nombre seul)"
].join("\n");

const CONSIGNE_OCR = [
  "Ce document est une numérisation. Transcris fidèlement TOUT son texte, page par page, sans résumer ni corriger.",
  "Commence chaque page par une ligne « === Page N === » (N = numéro de page dans le fichier). Conserve les numéros",
  "d'articles et les tableaux (cellules séparées par « | »). N'ajoute aucun commentaire."
].join("\n");

/* Document texte avec citations. Le titre est court (limité par l'API), le contexte nomme la classe. */
function blocDocument(d, i, dernier) {
  if (d.origine !== "dce") throw new Error("Document refusé : seul le DCE est envoyé à l'API (origine « " + d.origine + " », " + d.fichier + ").");
  const b = {
    type: "document",
    source: { type: "text", media_type: "text/plain", data: d.texte },
    title: String(d.fichier).split("/").pop().slice(0, 180),
    context: "Pièce du DCE n° " + (i + 1) + " — classe : " + d.classe + (d.lecture === "ocr" ? " — texte lu par OCR" : "") + (d.lecture === "tableur" ? " — tableur, une ligne par ligne de feuille" : ""),
    citations: { enabled: true }
  };
  // Pas de cache : les requêtes d'un lot tournent en parallèle, le cache s'écrit (au double du prix)
  // sans jamais être relu (recette du 01/11/2026 : 703 419 jetons écrits, 0 relu).
  return b;
}

/* Choix et ordre des documents envoyés pour l'étude. Pré-étude : avis, RC, CPS seulement. */
function documentsEtudies(docs, pre) {
  const garde = docs.filter((d) => d.lecture !== "non_lu" && d.texte && d.classe !== "plans" && (!pre || d.classe === "avis" || d.classe === "rc" || d.classe === "cps"));
  garde.sort((a, b) => (ORDRE[a.classe] - ORDRE[b.classe]) || (a.fichier < b.fichier ? -1 : 1));
  return garde;
}

/* Requêtes du lot. type = 'pre' | 'complete'. ctx = { typeAo, articles (bordereau tableur) }. */
function requetesEtude(docs, type, ctx) {
  ctx = ctx || {};
  const modele = ctx.modele || MODELE_DEFAUT;
  const pre = type === "pre";
  const env = documentsEtudies(docs, pre);
  if (!env.length) throw new Error("Aucun document lisible dans le DCE (avis, RC, CPS).");
  const blocs = env.map((d, i) => blocDocument(d, i, i === env.length - 1));
  const req = (id, consigne, max) => ({
    custom_id: id,
    params: { model: modele, max_tokens: max, system: SYSTEME, messages: [{ role: "user", content: blocs.concat([{ type: "text", text: consigne }]) }] }
  });
  /* Sortie autorisée : étude Kénitra v3 (05/12/2026) coupée à 16 000 jetons avant les sections du kit (jalons, notation, éviction…). */
  const out = [req("analyse", consigneAnalyse(!pre), pre ? 8000 : SORTIE_ANALYSE)];
  if (!pre) {
    out.push(req("memoire", consigneMemoire(ctx.typeAo), 24000));
    const arts = ctx.articles || [];
    if (!arts.length) out.push(req("bordereau", CONSIGNE_BORDEREAU, 32000));
    else paquetsConformite(arts, req).forEach((q) => out.push(q));
  }
  return { requetes: out, documents: env };
}
/* Paquets de 40 articles (custom_id conformite, conformite_2, …). Sortie 32 000 jetons : à 16 000, les 8 paquets de Kénitra v3 ont été coupés
 * en queue (dix champs, justification point par point ≈ 400 jetons par article) et 129 articles sur 304 sont restés sans produit. */
const SORTIE_ANALYSE = 32000, SORTIE_CONFORMITE = 32000;
function paquetsConformite(arts, req) {
  const out = [];
  for (let i = 0; i < arts.length; i += CONF_PAR_PAQUET) { const k = i / CONF_PAR_PAQUET; out.push(req(k ? "conformite_" + (k + 1) : "conformite", consigneConformite(arts.slice(i, i + CONF_PAR_PAQUET)), SORTIE_CONFORMITE)); }
  return out;
}
/* Second lot « conformité » (kit AO, DG 05/12/2026) : quand les articles viennent de l'analyse (pas de tableur), marques, références et PA
 * sont demandés APRÈS, sur le CPS seul (et le bordereau s'il existe) : c'est le descriptif qui fonde le choix du produit, les autres pièces
 * n'y ajoutent rien et coûtent (DCE Kénitra : 1,5 M de caractères, CPS 0,55 M). Sans CPS lisible, tout le dossier part. */
function documentsConformite(docs) {
  const env = documentsEtudies(docs, false), cps = env.filter((d) => d.classe === "cps" || d.classe === "bordereau");
  return cps.length ? cps : env;
}
function requetesConformite(docs, ctx) {
  ctx = ctx || {};
  const modele = ctx.modele || MODELE_DEFAUT, env = documentsConformite(docs);
  if (!env.length) throw new Error("Aucun document lisible (CPS) pour la conformité des articles.");
  const blocs = env.map((d, i) => blocDocument(d, i, i === env.length - 1));
  const req = (id, consigne, max) => ({ custom_id: id, params: { model: modele, max_tokens: max, system: SYSTEME, messages: [{ role: "user", content: blocs.concat([{ type: "text", text: consigne }]) }] } });
  return { requetes: paquetsConformite(ctx.articles || [], req), documents: env };
}

/* Estimation d'un PDF envoyé en document (docs.claude.com, relues le 01/12/2026) : chaque page coûte 1 500 à 3 000 jetons
 * en entrée (texte extrait + image de la page) ; on retient la borne haute. La taille en octets n'est PAS un prix : un scan
 * de 900 Ko par 24 pages fut estimé 6,58 USD (refus) alors que l'étude réelle coûte moins de 1 USD (constat DG du 01/12/2026). */
const JETONS_PAGE_PDF = 3000;
/* Transcription : 4 000 jetons de sortie par page (une page dense ≈ 1 500 jetons, marge ×2,5), entre 8 000 et 64 000. */
function sortieOcrMax(pages) { return pages > 0 ? Math.min(64000, Math.max(8000, pages * 4000)) : 64000; }
/* Pages d'un PDF à défaut de compte : un scan pèse 100 Ko à 500 Ko par page, on retient 100 Ko (borne haute en pages). */
function pagesEstimees(octets) { return Math.max(1, Math.ceil(octets / 100000)); }
/* Change quand la méthode d'estimation change : une étude refusée sur l'ancienne méthode est ré-estimée une fois. */
const VERSION_ESTIMATION = "pages-v2";

/* Transcription d'un PDF numérisé (sans citations : le texte transcrit servira de document cité ensuite).
 * Le champ pages (hors params) sert à l'estimation, requetesPourLot le retire avant l'envoi. */
function requeteOcr(d, i, modele) {
  if (d.origine !== "dce") throw new Error("Document refusé : seul le DCE est envoyé à l'API (" + d.fichier + ").");
  const pages = d.pages_total > 0 ? d.pages_total : pagesEstimees(Buffer.byteLength(d.octets || ""));
  return {
    custom_id: "ocr_" + i,
    pages,
    params: {
      model: modele || MODELE_DEFAUT, max_tokens: sortieOcrMax(pages), system: SYSTEME,
      messages: [{ role: "user", content: [
        { type: "document", source: { type: "base64", media_type: "application/pdf", data: Buffer.from(d.octets).toString("base64") }, title: String(d.fichier).split("/").pop().slice(0, 180) },
        { type: "text", text: CONSIGNE_OCR }
      ] }]
    }
  };
}

function caracteresEnvoyes(requetes) {
  let n = 0;
  for (const r of requetes) for (const m of r.params.messages) for (const c of m.content) {
    if (c.type === "text") n += c.text.length;
    else if (c.source && c.source.type === "text") n += c.source.data.length;
    else if (c.source && c.source.type === "base64") {
      // PDF en document : JETONS_PAGE_PDF jetons par page, rendus en caractères (× 1,7, le diviseur d'estimerCout).
      const pages = r.pages > 0 ? r.pages : pagesEstimees(Math.round(c.source.data.length * 0.75));
      n += Math.round(pages * JETONS_PAGE_PDF * 1.7);
    }
  }
  return n + SYSTEME.length * requetes.length;
}
function sortieMax(requetes) { return requetes.reduce((a, r) => a + r.params.max_tokens, 0); }
/* Ce qui part à l'API : custom_id et params seulement (l'API refuse tout champ en plus). */
function requetesPourLot(requetes) { return requetes.map((r) => ({ custom_id: r.custom_id, params: r.params })); }

async function soumettre(requetes) {
  const c = client();
  if (!c) throw new Error("Clé de l'étude d'AO non configurée côté API (" + NOM_CLE + ").");
  const b = await c.messages.batches.create({ requests: requetesPourLot(requetes) });
  return { id: b.id, statut: b.processing_status, cree: b.created_at };
}
async function etatLot(id) {
  const c = client();
  if (!c) throw new Error("Clé de l'étude d'AO non configurée côté API (" + NOM_CLE + ").");
  const b = await c.messages.batches.retrieve(id);
  return { id: b.id, statut: b.processing_status, compte: b.request_counts, fini: b.ended_at, expire: b.expires_at };
}
async function resultatsLot(id) {
  const c = client();
  const out = {};
  for await (const r of await c.messages.batches.results(id)) out[r.custom_id] = r.result;
  return out;
}

module.exports = {
  MODELE_DEFAUT, NOM_CLE, client, SYSTEME, consigneAnalyse, consigneMemoire, consigneConformite, CONF_PAR_PAQUET, SORTIE_ANALYSE, SORTIE_CONFORMITE, CONSIGNE_BORDEREAU, CONSIGNE_OCR,
  blocDocument, documentsEtudies, documentsConformite, requetesEtude, requetesConformite, paquetsConformite, requeteOcr, caracteresEnvoyes, sortieMax, soumettre, etatLot, resultatsLot,
  JETONS_PAGE_PDF, VERSION_ESTIMATION, sortieOcrMax, pagesEstimees, requetesPourLot
};
