/* Présentation institutionnelle de la société, relevée sur le site public www.neurones.ma le 03/12/2026 (pages index, a-propos,
 * domaines, certifications, realisations, contact). Sert la note « Moyens humains et techniques » (toute offre, AO ou non).
 * Source unique et datée : toute mise à jour se fait ici, en citant la page relue. Rien n'est inventé : chaque donnée vient d'une page. */
"use strict";

module.exports = {
  source: "www.neurones.ma, relu le 03/12/2026",
  nom: "NEURONES TECHNOLOGIES",
  accroche: "Nous bâtissons les infrastructures invisibles qui font fonctionner les grandes organisations marocaines.",
  creation: 1992,
  presentation: [
    "Fondée en 1992 par des ingénieurs issus de l'ENST Paris et de l'École Centrale de Paris, NEURONES TECHNOLOGIES est un intégrateur d'infrastructures techniques au service des grandes organisations marocaines : administrations de l'État, institutions, établissements de santé et grandes entreprises.",
    "Partie des réseaux et télécommunications dans les années 1990, l'entreprise s'est diversifiée vers la sécurité des systèmes d'information, le courant faible et l'audiovisuel dans les années 2000, puis vers l'infrastructure IP dans les années 2010. Elle intervient aujourd'hui comme intégrateur global sur sept expertises métiers, depuis deux sites (Casablanca et Rabat).",
    "Sa mission : accompagner ses clients dans la conception, la réalisation et la maintenance de leurs infrastructures techniques, en partenaire durable plutôt qu'en simple fournisseur. Ses valeurs : écoute, responsabilité, professionnalisme, honnêteté, innovation."
  ],
  citation: "Nous ne voulons pas être que des fournisseurs, mais de réels partenaires.",
  sites: [
    { nom: "Siège social", ville: "Casablanca", adresse: "53, rue Hassan Souktani, quartier Gautier, Casablanca", tel: "+212 522 29 91 48" },
    { nom: "Agence", ville: "Rabat", adresse: "12, avenue de France, Agdal, Rabat", tel: "+212 537 77 98 91 / 35" }
  ],
  locaux_m2: 470,
  email: "info@neurones.ma",
  chiffres: { collaborateurs: 81, annees: 35, domaines: 7, vehicules: 7, sites: 2 },
  /* Structure de l'effectif publiée (81 collaborateurs). */
  effectif_structure: [
    { categorie: "Ingénieurs", n: 6 },
    { categorie: "Techniciens spécialisés", n: 55 },
    { categorie: "Personnel de maintenance", n: 10 },
    { categorie: "Personnel administratif", n: 10 }
  ],
  domaines: [
    { nom: "Télécommunications", accroche: "Voix, données, image — l'épine dorsale de l'entreprise.", prestations: ["Téléphonie, ToIP / VoIP : autocom, IPBX, postes IP, softphones", "Standards automatiques : musique d'attente, accueil personnalisé, SVI", "Liaisons opérateurs : fibre, MPLS, SD-WAN, interconnexion de sites", "Visioconférence : salles équipées, solutions cloud, collaboration", "Maintenance et support : contrats SLA, support N1 / N2 / N3, hotline"] },
    { nom: "Réseaux informatiques", accroche: "LAN, WAN, Wi-Fi, datacenter — performance et résilience.", prestations: ["Architecture LAN / WAN : switching cœur et accès, routage, VLAN, QoS", "Wi-Fi d'entreprise : couverture, contrôleurs, portail captif, 802.1X", "SD-WAN et cloud : interconnexion multi-sites, cloud privé et public", "Datacenter et serveurs : virtualisation, stockage, sauvegarde, PRA", "Supervision et NOC : monitoring 24/7, métrologie, optimisation"] },
    { nom: "Cybersécurité", accroche: "Protéger l'information, l'usage et la conformité.", prestations: ["Pare-feu nouvelle génération : NGFW, IPS / IDS, filtrage applicatif, sandbox", "Contrôle d'accès réseau (NAC) : identification, segmentation dynamique, BYOD", "Sécurité des postes : EDR / XDR, antivirus, gestion des correctifs", "Audit et conformité : audit technique, ISO 27001, RGPD, loi 09-08", "SOC et gestion des incidents : surveillance, SIEM, réponse à incident"] },
    { nom: "Courant faible", accroche: "Tous les systèmes basse tension d'un bâtiment intelligent.", prestations: ["Câblage VDI : cuivre cat. 6 / 6A / 7, fibre OM3 / OM4 / OS2, certification", "Vidéosurveillance (CCTV) : caméras IP, NVR, analyse vidéo, conformité RGPD", "Contrôle d'accès et anti-intrusion : badges, biométrie, alarmes, pointage", "Détection incendie : SSI, détection automatique, désenfumage, NF S 61", "Interphonie et GTC : vidéophonie, gestion technique centralisée"] },
    { nom: "Électricité", accroche: "De la livraison opérateur à la prise terminale.", prestations: ["Distribution BT / HT : tableaux généraux, divisionnaires, jeux de barres", "Onduleurs et énergie de secours : ASI, groupes électrogènes, transferts automatiques", "Éclairage : LED, gestion intelligente, éclairage de sécurité", "Mise à la terre et protection foudre : MALT, parafoudres, équipotentialité", "Audit et mise en conformité : NFC 15-100, vérifications périodiques"] },
    { nom: "Audiovisuel", accroche: "Voir, entendre, partager — au service de la communication.", prestations: ["Salles de conférence et de réunion : écrans, vidéoprojection, captation, régie", "Sonorisation diffusée : réseau sono, zones, évacuation EN 54-16", "Affichage dynamique : digital signage, gestion centralisée", "Régie et studio : auditoriums, salles polyvalentes, traduction", "Maintenance audiovisuelle : préventif, curatif, formation des utilisateurs"] },
    { nom: "Bâtiment intelligent", accroche: "GTB / GTC — superviser, optimiser, économiser.", prestations: ["GTB / GTC : supervision CVC, éclairage, énergie, sûreté", "Comptage et monitoring énergétique : compteurs intelligents, tableaux de bord", "Domotique tertiaire : scénarios, présence, confort, accessibilité", "Intégration multi-protocoles : BACnet, KNX, Modbus, LonWorks, IP", "Optimisation continue : audits, recommissioning, retour sur investissement énergétique"] }
  ],
  partenariats: [
    { marque: "Cisco", statut: "Premier Partner", domaine: "Réseaux et télécommunications" },
    { marque: "Fortinet", statut: "Advanced Partner", domaine: "Cybersécurité" },
    { marque: "HPE Aruba", statut: "Silver Partner", domaine: "Réseaux et Wi-Fi" },
    { marque: "Bosch", statut: "Authorized System Integrator", domaine: "Sûreté et sonorisation" },
    { marque: "Honeywell", statut: "Authorized System Integrator", domaine: "Sûreté et détection" },
    { marque: "Schneider Electric", statut: "EcoXpert Power Services", domaine: "Énergie et distribution" },
    { marque: "Eaton", statut: "Authorized Reseller", domaine: "ASI et énergie de secours" }
  ],
  /* Certifications et habilitations individuelles publiées : n = nombre de collaborateurs certifiés. */
  certifications: [
    { domaine: "Réseaux et télécommunications", intitule: "CCNA Routing & Switching", organisme: "Cisco", n: 2 },
    { domaine: "Réseaux et télécommunications", intitule: "CCNP Enterprise", organisme: "Cisco", n: 2 },
    { domaine: "Réseaux et télécommunications", intitule: "Aruba Certified Switching Professional (ACSP)", organisme: "HPE Aruba", n: 2 },
    { domaine: "Cybersécurité", intitule: "Fortinet NSE 5", organisme: "Fortinet", n: 2 },
    { domaine: "Cybersécurité", intitule: "Fortinet NSE 6", organisme: "Fortinet", n: 2 },
    { domaine: "Cybersécurité", intitule: "Fortinet NSE 7", organisme: "Fortinet", n: 2 },
    { domaine: "Courant faible", intitule: "Bosch BVMS Certified", organisme: "Bosch", n: 1 },
    { domaine: "Courant faible", intitule: "Honeywell Pro-Watch", organisme: "Honeywell", n: 1 },
    { domaine: "Courant faible", intitule: "Habilitations SSI", organisme: "—", n: 1 },
    { domaine: "Électricité", intitule: "Habilitations électriques B1V / B2V / BR", organisme: "—", n: 12 },
    { domaine: "Électricité", intitule: "Schneider EcoXpert", organisme: "Schneider Electric", n: 1 },
    { domaine: "Électricité", intitule: "Travail en hauteur", organisme: "—", n: 3 }
  ],
  laboratoire: ["24 ordinateurs", "3 serveurs", "2 routeurs", "2 PABX IP et numérique", "matériel de mesure : OTDR, testeurs cuivre, certificateurs Fluke"],
  references: [
    { secteur: "Ministères", clients: ["Intérieur", "Affaires Étrangères", "Économie et Finances", "Équipement et Eau", "Éducation Nationale", "Santé", "Industrie et Commerce", "Transport et Logistique"] },
    { secteur: "Offices et établissements publics", clients: ["ONEE — Électricité et Eau", "ONCF — Chemins de fer", "ONDA — Aéroports", "ANP — Ports", "OCP — Phosphates", "OFPPT — Formation professionnelle", "ADM — Autoroutes", "CDG — Caisse de Dépôt et de Gestion"] },
    { secteur: "Santé", clients: ["CHU Ibn Sina — Rabat", "CHU Ibn Rochd — Casablanca", "CHU Hassan II — Fès", "CHU Mohammed VI — Marrakech", "hôpitaux régionaux, cliniques privées, centres de santé, instituts spécialisés"] },
    /* Clients privés : ajoutés par le DG le 03/12/2026 (absents du site public). */
    { secteur: "Secteur privé", clients: ["Concentrix – Webhelp", "Groupe Label'Vie", "Crédit Agricole"], source: "direction, 03/12/2026" }
  ],
  etude_de_cas: { titre: "Refonte complète de l'infrastructure technique d'un siège ministériel (siège central et deux annexes)", chiffres: ["18 mois de chantier", "équipe dédiée de 12 personnes", "1 500 postes de travail", "200 caméras de vidéosurveillance IP"], domaines: "réseau, sécurité, courant faible et énergie" }
};
