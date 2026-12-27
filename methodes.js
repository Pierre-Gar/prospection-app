// Méthodes de prise de contact : catalogue, détection automatique des occasions, textes par approche.
// Aucun contenu privé ici : les noms et les faits viennent du dépôt privé.
(function (g) {
  const M = g.Moteur;
  // origine : 'auto' = repérée par l'outil, 'claude' = préparée par la routine du matin, 'vous' = demande une décision.
  // arret : { apres, sans } = arrêter après N contacts sans réponse ou sans rendez-vous.
  const METHODES = {
    mail: { nom: 'Mail personnel', origine: 'claude', idee: 'Un fait daté, une question, rien d\'autre.', etapes: ['Claude vérifie le fait et écrit le mail.', 'Vous relisez, vous envoyez.'], arret: { apres: 40, sans: 'rdv' } },
    effet_voisin: { nom: 'L\'effet voisin', origine: 'auto', idee: 'Quand une entreprise bouge, ses concurrents doivent répondre. On écrit à eux, pas à elle.', etapes: ['L\'outil relie le mouvement vérifié aux entreprises du même secteur.', 'Choisissez un voisin et demandez-lui ce que ce mouvement change pour lui.', 'Ne citez que l\'information publique.'], arret: { apres: 15, sans: 'reponse' } },
    cent_jours: { nom: 'Les 100 premiers jours', origine: 'auto', idee: 'Une personne qui prend un poste choisit ses priorités en trois mois. On lui propose une lecture extérieure avant que tout soit décidé.', etapes: ['L\'outil repère les nominations parmi vos contacts.', 'Proposez trois questions à trancher avant la fin des 100 jours.'], arret: { apres: 15, sans: 'rdv' } },
    lendemain: { nom: 'La lettre du lendemain', origine: 'auto', idee: 'Le lendemain des résultats, une page sur l\'écart que l\'entreprise n\'a pas commenté, comparé à ses pairs.', etapes: ['Cinq jours avant : choisir trois pairs comparables.', 'Le jour même : relever effet prix et volumes.', 'Le lendemain : écrire, seulement si l\'écart est réel et comparable.'], arret: { apres: 12, sans: 'reponse' } },
    cle_fonds: { nom: 'Une clé, plusieurs portes', origine: 'auto', idee: 'Un fonds possède des entreprises dans plusieurs practices. Un seul échange avec lui peut en ouvrir deux ou trois.', etapes: ['Partir d\'une participation récente du fonds.', 'Proposer de regarder le prix comme levier de création de valeur sur cette société.', 'Demander ensuite quelles autres participations ont la même question.'], arret: { apres: 10, sans: 'rdv' } },
    repetition: { nom: 'La répétition générale', origine: 'auto', idee: 'Avant une hausse ou une négociation, une séance où quelqu\'un joue le client difficile.', etapes: ['Repérer une date de hausse ou de négociation.', 'Proposer une séance de deux heures, deux semaines avant.', 'Repartir avec les trois objections qui ont fait céder.'], besoin: 'accord d\'un partner', arret: { apres: 10, sans: 'rdv' } },
    trait_union: { nom: 'Le trait d\'union', origine: 'auto', idee: 'Présenter l\'un à l\'autre deux dirigeants de secteurs différents qui ont le même problème. Vous leur rendez service sans rien vendre, et vous êtes dans la pièce.', etapes: ['Dès que deux contacts répondent sur un sujet proche, l\'outil propose la paire.', 'Demander l\'accord de chacun séparément, sans nommer l\'autre.', 'Organiser 30 minutes à trois.'], arret: { apres: 6, sans: 'rdv' } },
    question_lettre: { nom: 'La question à une lettre', origine: 'approche', idee: 'Le destinataire répond A, B ou C : cinq secondes. En échange, il reçoit la répartition anonyme des réponses de ses pairs.', etapes: ['Choisir cette façon de faire sur la fiche d\'un contact.', 'Noter la lettre reçue avec la réponse.', 'Renvoyer la répartition dès dix réponses. C\'est une promesse : la tenir.'], arret: { apres: 25, sans: 'reponse' } },
    un_pourcent: { nom: 'Ce que vaut 1 %', origine: 'approche', idee: 'Montrer en euros ce que représente un point de prix réellement tenu, à partir du chiffre d\'affaires publié. Le calcul tient en une ligne et se vérifie.', etapes: ['Disponible quand le chiffre d\'affaires est connu avec sa source.', 'Toujours dire que c\'est un ordre de grandeur, à volumes constants.'], arret: { apres: 15, sans: 'reponse' } },
    non_mission: { nom: 'La note de non-mission', origine: 'claude', idee: 'Une page qui dit d\'abord ce que l\'entreprise ne devrait pas nous acheter, puis le seul sujet qui mérite 20 minutes.', etapes: ['Claude prépare la page à partir de sources publiques.', 'Un partner relit.', 'Si la note marche encore avec un autre nom d\'entreprise, elle est trop générale : ne pas l\'envoyer.'], besoin: 'relecture d\'un partner', arret: { apres: 15, sans: 'reponse' } },
    miroir_client: { nom: 'Le miroir client', origine: 'claude', idee: 'Parcourir l\'offre publique comme un client, puis envoyer à la direction les trois moments où l\'on hésite à payer.', etapes: ['Lire la page de prix, les conditions et le parcours public, sans créer de faux compte ni rien commander.', 'Garder trois constats précis, avec leur adresse et leur date.', 'Demander : est-ce voulu ?'], arret: { apres: 15, sans: 'reponse' } },
    pont_recrutement: { nom: 'Le pont de recrutement', origine: 'claude', idee: 'Une offre d\'emploi en pricing ou efficacité commerciale dit que le besoin est reconnu et budgété. Entre l\'annonce et l\'arrivée, il se passe des mois.', etapes: ['Claude cherche les offres encore en ligne.', 'Vérifier le jour même que l\'offre est ouverte.', 'Proposer de préparer le terrain pour la personne qui arrivera.'], arret: { apres: 15, sans: 'reponse' } },
    prediction: { nom: 'La prédiction scellée', origine: 'claude', idee: 'Trois prévisions datées sur les prix du secteur, vérifiées à l\'échéance, erreurs comprises. Cela donne une vraie raison de se reparler dans six mois.', etapes: ['Écrire des prévisions observables, jamais sur le cours ou les résultats d\'une société cotée.', 'Noter l\'état de départ et l\'échéance.', 'L\'outil rappelle l\'échéance : envoyer le résultat, même faux.'], arret: { apres: 20, sans: 'reponse' } },
    reseau_retour: { nom: 'Le réseau retour', origine: 'vous', idee: 'Un ancien client ou un ancien du cabinet qui change d\'entreprise connaît déjà la valeur du travail.', etapes: ['Demander à chaque partner deux ou trois noms.', 'Les ajouter à la fiche de leur nouvelle entreprise.', 'Le premier mot vient du partner.'], besoin: 'noms donnés par les partners', arret: null },
    table_six: { nom: 'La table des six', origine: 'vous', idee: 'Six dirigeants, six secteurs, une question, aucune présentation. Chacun repart avec cinq expériences qu\'il ne pouvait pas acheter.', etapes: ['Accord d\'un partner et budget.', 'Une place par secteur, jamais deux concurrents.', 'Synthèse anonyme de deux pages la semaine suivante.'], besoin: 'accord et budget', arret: null },
    correction: { nom: 'Le droit de correction', origine: 'vous', idee: 'Avant de publier une étude, envoyer à chaque entreprise la ligne qui la concerne et lui demander de la corriger.', etapes: ['Décider d\'abord de vraiment publier l\'étude.', 'Envoyer à chacun sa seule ligne.', 'Remercier et intégrer la correction.'], besoin: 'décision de publier une étude', arret: null },
    marche_public: { nom: 'Le marché public court', origine: 'vous', idee: 'Les établissements publics achètent des études de tarifs par petits marchés, avec un besoin écrit et un budget.', etapes: ['Suivre les avis sur boamp.fr : tarifs, prix, recettes.', 'Demander un échange avant la publication quand c\'est permis.'], besoin: 'accord du cabinet pour répondre', arret: null },
  };
  const nomMethode = k => (METHODES[k] || METHODES.mail).nom;

  // --- Textes par approche, à partir du mail que Claude a écrit pour la personne ---
  const CHOIX = {
    dg: ['Notre croissance vient surtout du volume, et cela nous convient', 'Nous voulons plus de croissance par le prix et l\'offre', 'Nous ne savons pas encore séparer les deux'],
    commercial: ['Nos remises sont tenues', 'Nos remises dérivent sur quelques clients', 'Nous n\'avons pas de vue fiable'],
    marketing: ['Nos clients voient bien la différence entre nos offres', 'Ils choisissent surtout la moins chère', 'Nous ne l\'avons pas mesuré'],
    pricing: ['Le plus dur est de fixer le bon prix', 'Le plus dur est de le faire appliquer', 'Le plus dur est de le faire évoluer'],
    finance: ['L\'écart entre prix affiché et prix encaissé est stable', 'Il se creuse', 'Nous ne le suivons pas'],
    strategie: ['Nos segments prioritaires sont choisis', 'Ils sont choisis mais les moyens ne suivent pas', 'Le choix reste à faire'],
    digital: ['L\'usage se transforme en revenu', 'L\'usage progresse plus vite que le revenu', 'Trop tôt pour le dire'],
    produit: ['Nous savons ce que les clients paieraient en plus', 'Nous mettons beaucoup dans l\'offre de base', 'Nous ne l\'avons pas testé'],
  };
  const { paragraphes, accroche, question } = M;
  const euros = n => n >= 1000 ? (n / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' milliards d\'euros' : n.toLocaleString('fr-FR', { maximumFractionDigits: n < 10 ? 1 : 0 }) + ' millions d\'euros';
  const APPROCHES = {
    mail: { nom: 'Mail personnel', canal: 'email' },
    question_lettre: { nom: 'La question à une lettre', canal: 'email', texte: (ent, c, d) => ({
      objet: '{entreprise} : A, B ou C ?', corps: `Bonjour {prenom},\n\n${accroche(d)}\n\nUne question, à laquelle une seule lettre suffit. Où en est {entreprise} ?\n\n${(CHOIX[c.fonction] || CHOIX.dg).map((t, i) => 'ABC'[i] + '. ' + t).join('\n')}\n\nJe pose la même question à d'autres dirigeants. Dès dix réponses, je vous envoie la répartition, sans aucun nom.\n\n{signature}` }) },
    un_pourcent: { nom: 'Ce que vaut 1 %', canal: 'email', si: d => !!(d.angle.ca && d.angle.ca.meur > 0), texte: (ent, c, d) => { const v = d.angle.ca; return {
      objet: '{entreprise} : ce que vaut 1 %', corps: `Bonjour {prenom},\n\n${accroche(d)}\n\nUn ordre de grandeur, à partir du chiffre d'affaires publié (${euros(v.meur)} en ${v.annee}) : à volumes constants, un point de prix réellement tenu représente environ ${euros(v.meur / 100)} par an. La vraie question est de savoir où ce point tient, et où il ferait partir des clients.\n\n${question(d) || 'Est-ce un sujet pour vous en ce moment ?'}\n\n{signature}` }; } },
    linkedin: { nom: 'Message LinkedIn', canal: 'linkedin', texte: (ent, c, d) => M.messageCourt(d) },
    vocal: { nom: 'Message vocal LinkedIn, 25 secondes', canal: 'linkedin', oral: true, texte: (ent, c, d) => ({ objet: '', corps: `Bonjour {prenom}, {nom_expediteur}, de {cabinet}.\n\n${accroche(d)}\n\nJe voulais juste vous poser une question : ${question(d)}\n\nUn mot en retour suffit, même pour me dire que ce n'est pas le sujet. Merci, bonne journée.` }) },
    appel: { nom: 'Appel, 40 secondes', canal: 'appel', oral: true, texte: (ent, c, d) => ({ objet: '', corps: `Bonjour, {nom_expediteur}, de {cabinet}.\n\n${accroche(d)}\n\nJe vous appelle pour une seule question : ${question(d)}\nEst-ce vous qui suivez ce sujet, ou quelqu'un d'autre ?\n\nSi « envoyez-moi un mail » : d'accord. Pour que ce soit utile, qu'est-ce qui vous intéresse le plus dans ce sujet ?\nSi « nous avons déjà un cabinet » : je comprends. Sur quel point aimeriez-vous un second avis, s'il y en a un ?\nSi « pas maintenant » : à quel moment la question se posera-t-elle ?\nSi « ne m'appelez plus » : je m'excuse, c'est noté. Puis cliquer sur « Ne plus me contacter ».` }) },
    courrier: { nom: 'Lettre papier', canal: 'courrier', texte: (ent, c, d) => ({ objet: '', corps: `À l'attention de {prenom} {nom}, {poste}\n{entreprise}${ent.siege ? ', ' + ent.siege : ''}\n\nBonjour {prenom},\n\n${paragraphes(d).join('\n\n')}\n\n{signature}\n\nVos coordonnées professionnelles proviennent de sources publiques. Pour ne plus recevoir de courrier de ma part, un mot au numéro ou à l'adresse ci-dessus suffit.` }) },
  };
  // Une approche s'appuie toujours sur un fait vérifié : sans analyse de Claude, il n'y a que le mail composé.
  // Un fonds parle de ses participations, pas de ses propres prix : deux approches n'ont pas de sens pour lui.
  const approchesDe = (d, ent) => Object.entries(APPROCHES).filter(([k, a]) => k === 'mail' || (M.preuve(d) && (!a.si || a.si(d)) && !(ent && ent.practice === 'private-equity' && ['question_lettre', 'un_pourcent'].includes(k)))).map(([k, a]) => [k, a.nom]);
  function texteApproche(k, etat, ent, c, d) {
    const a = APPROCHES[k]; if (!a || !a.texte) return M.message(etat, ent, c, { ...d, brouillon: null }, 'premier');
    return M.remplir(a.texte(ent, c, d), etat, ent, c, null, a.canal === 'email');
  }

  // --- Contrôle avant envoi : ce que le destinataire remarquerait ---
  const JARGON = /\b(synergies?|leverag\w*|disrupt\w*|best[- ]in[- ]class|game ?changer|solutions? innovantes?|accompagn\w+ dans votre transformation|n'h[ée]sitez pas|je me permets|optimis\w+ (vos|votre) performance|win[- ]win|holistique)\b/i;
  function controler(m) {
    const t = m.corps.split(/Vos coordonnées professionnelles|Your business contact/)[0], mots = t.split(/\s+/).filter(Boolean).length, q = (t.match(/\?/g) || []).length, r = [];
    if (mots > 160) r.push(`${mots} mots : visez moins de 130`);
    if (!q) r.push('aucune question : la personne ne saura pas quoi répondre'); else if (q > 2) r.push(`${q} questions : gardez-en une`);
    const j = t.match(JARGON); if (j) r.push(`« ${j[0]} » : formule de démarchage`);
    if ((m.objet || '').length > 65) r.push('objet trop long pour un téléphone');
    if (/https?:\/\//.test(t) && (t.match(/https?:\/\//g) || []).length > 1) r.push('plusieurs liens : risque de courrier indésirable');
    return { mots, remarques: r };
  }

  // --- Pistes : occasions repérées par l'outil, complétées par celles que Claude prépare ---
  function detecter(etat, jour) {
    const l = [], par = new Map(etat.entreprises.map(e => [e.id, e])), ev = etat.evenements || [], fonds = etat.liens || [], libre = e => e && !['suivi', 'interdit'].includes(M.compte(etat, e));
    for (const e of ev) {
      if (e.date < M.plus(jour, -7) || e.date > M.plus(jour, 75)) continue;
      if (!e.fiches.length) l.push({ id: 'auto--date--' + e.date + '--' + M.slug(e.texte).slice(0, 40), methode: 'repetition', titre: e.texte, pourquoi: 'Les équipes commerciales préparent cette échéance maintenant. Après la date, le sujet devient : qu\'est-ce qui a tenu ?', echeance: e.date, prepare: M.plus(e.date, -14), faits: [{ texte: e.texte, source: e.source, date: null }] });
      for (const f of e.fiches) { const x = par.get(f); if (libre(x)) l.push({ id: 'auto--lendemain--' + f + '--' + e.date, methode: 'lendemain', entreprise: f, titre: `${x.nom} : ${e.texte.charAt(0).toLowerCase() + e.texte.slice(1)}`, pourquoi: 'Choisissez trois pairs avant la date. Écrivez le lendemain, seulement si un écart ressort.', echeance: M.plusOuvres(e.date, 1), prepare: M.plus(e.date, -5), faits: [{ texte: e.texte, source: e.source, date: null }],
        corps: 'Bonjour {prenom},\n\nVous avez publié hier un effet prix de [x] % et des volumes de [y] %.\n\nMis à côté de [pair 1], [pair 2] et [pair 3], un point ressort : [écart que l\'entreprise n\'a pas commenté].\n\nDeux lectures sont possibles : [lecture A] ou [lecture B]. Laquelle vous paraît la plus juste ?\n\n{signature}' }); }
    }
    const groupes = {}; for (const x of fonds) (groupes[x.fonds] = groupes[x.fonds] || []).push(x);
    for (const [f, xs] of Object.entries(groupes)) { const e = par.get(f); if (libre(e)) l.push({ id: 'auto--fonds--' + f, methode: 'cle_fonds', entreprise: f, titre: `${e.nom} : ${xs.map(x => x.societe).join(', ')}`, pourquoi: `Une discussion avec ce fonds peut ouvrir ${new Set(xs.map(x => x.practice)).size > 1 ? 'plusieurs practices' : 'aussi la practice ' + ((etat.practices.find(p => p.slug === xs[0].practice) || {}).nom || xs[0].practice)}.`, faits: xs.map(x => ({ texte: x.societe, source: x.source, date: null })) }); }
    const engages = [];
    for (const e of etat.entreprises) {
      if (!libre(e)) continue;
      const act = M.actualites(etat, e);
      for (const s of act) if (s.type === 'nomination' && (s.contacts || []).length && M.ecart(s.date, jour) <= 100 && M.ecart(s.date, jour) >= 0) for (const i of s.contacts) {
        const c = e.contacts.find(x => x.id === i); if (c && !l.some(p => p.id === 'auto--100j--' + i)) l.push({ id: 'auto--100j--' + i, methode: 'cent_jours', entreprise: e.id, contact: i, titre: `${c.prenom} ${c.nom}, ${e.nom}`, pourquoi: s.titre, echeance: M.plus(s.date, 45), faits: [{ texte: s.titre, source: s.url, date: s.date }] });
      }
      for (const c of e.contacts) {
        const d = etat.suivi[c.id]; if (!d) continue;
        if (['repondu', 'rdv', 'proposition'].includes(d.statut)) engages.push({ e, c });
        if (d.angle && d.angle.urgence === 'maintenant' && d.angle.methode !== 'cent_jours' && M.ecart(d.angle.date, jour) <= 21 && !l.some(p => p.id === 'auto--voisin--' + e.id)) {
          const v = etat.entreprises.filter(x => x.id !== e.id && x.secteur && x.practice === e.practice && x.secteur === e.secteur && x.contacts.length && libre(x)).sort((a, b) => (a.priorite || 2) - (b.priorite || 2) || a.nom.localeCompare(b.nom, 'fr')).slice(0, 5);
          if (v.length) l.push({ id: 'auto--voisin--' + e.id, methode: 'effet_voisin', entreprise: e.id, titre: `Après ${e.nom}, ses voisins`, pourquoi: d.angle.texte, faits: d.angle.faits, voisins: v.map(x => x.id) });
        }
      }
    }
    for (let i = 0; i < engages.length; i++) for (let j = i + 1; j < engages.length; j++) { const a = engages[i], b = engages[j]; if (a.e.secteur !== b.e.secteur && a.c.fonction && a.c.fonction === b.c.fonction && l.filter(p => p.methode === 'trait_union').length < 5) l.push({ id: 'auto--union--' + a.c.id + '--' + b.c.id, methode: 'trait_union', titre: `${a.c.prenom} ${a.c.nom} et ${b.c.prenom} ${b.c.nom}`, pourquoi: `Même fonction, deux secteurs sans concurrence : ${a.e.nom} et ${b.e.nom}. Demandez l'accord de chacun avant de citer l'autre.`, faits: [], personnes: [a.c.id, b.c.id] }); }
    return l;
  }
  function pistes(etat, jour) {
    const m = new Map(detecter(etat, jour).map(p => [p.id, p]));
    for (const [id, p] of Object.entries(etat.pistes || {})) if (m.has(id) || p.methode) m.set(id, { ...m.get(id), ...p, id });
    const l = [...m.values()].filter(p => METHODES[p.methode] && (!p.entreprise || etat.entreprises.some(e => e.id === p.entreprise && !['suivi', 'interdit'].includes(M.compte(etat, e)))));
    const ouvertes = l.filter(p => !p.etat || p.etat === 'prete').sort((a, b) => (a.echeance || '9') < (b.echeance || '9') ? -1 : (a.echeance || '9') > (b.echeance || '9') ? 1 : 0);
    return { ouvertes, closes: l.filter(p => p.etat && p.etat !== 'prete'), aPreparer: ouvertes.filter(p => p.echeance && (p.prepare || p.echeance) <= jour) };
  }

  // --- Résultats par méthode : la méthode d'un contact est celle de son premier message ---
  function bilanMethodes(etat) {
    const r = {};
    for (const e of etat.entreprises) for (const c of e.contacts) {
      const ev = M.actifs(etat.suivi[c.id]), p = ev.filter(x => x.type === 'envoi').sort((a, b) => a.date < b.date ? -1 : 1)[0]; if (!p) continue;
      const k = METHODES[p.methode] ? p.methode : 'mail', x = r[k] = r[k] || { contacts: 0, reponses: 0, rdv: 0, gagnes: 0 }, a = t => ev.some(y => y.type === t);
      x.contacts++; if (ev.some(y => y.type === 'reponse' && y.categorie !== 'absent')) x.reponses++; if (a('rdv')) x.rdv++; if (a('gagne')) x.gagnes++;
    }
    for (const [k, x] of Object.entries(r)) { const s = METHODES[k].arret; x.arreter = !!(s && x.contacts >= s.apres && !x[s.sans === 'rdv' ? 'rdv' : 'reponses']); }
    return r;
  }
  const seuil = k => { const s = METHODES[k].arret; return s ? `Arrêter après ${s.apres} contacts sans ${s.sans === 'rdv' ? 'rendez-vous' : 'réponse'}.` : 'Pas de seuil : dépend de votre réseau.'; };

  // --- Feux verts : un seul message par practice, avec les entreprises où il y a une raison d'écrire ---
  function demandesFeuVert(etat, jour, max = 6) {
    return etat.practices.map(p => {
      const l = etat.entreprises.filter(e => e.practice === p.slug && e.contacts.length && M.compte(etat, e) === 'a_demander').map(e => {
        const best = e.contacts.map(c => ({ c, a: (etat.suivi[c.id] || {}).angle })).filter(x => x.a && x.a.urgence !== 'plus_tard' && M.ecart(x.a.date, jour) <= 21).sort((x, y) => (x.a.urgence === 'maintenant' ? 0 : 1) - (y.a.urgence === 'maintenant' ? 0 : 1))[0];
        return best && { e, c: best.c, a: best.a, demande: ((etat.comptes || {})[e.id] || {}).demande };
      }).filter(Boolean).sort((x, y) => (x.demande ? 1 : 0) - (y.demande ? 1 : 0) || (x.a.urgence === 'maintenant' ? 0 : 1) - (y.a.urgence === 'maintenant' ? 0 : 1) || (x.e.priorite || 2) - (y.e.priorite || 2)).slice(0, max);
      return { p, partners: p.partners || [], l };
    }).filter(x => x.l.length);
  }
  function messageFeuVert(g1, cfg) {
    const n = g1.l.length, pr = (g1.partners[0] || '').split(' ')[0];
    return `Bonjour ${pr || '[prénom]'},\n\nUn événement récent rend une discussion sur le prix ou la croissance utile chez ${n > 1 ? 'ces ' + n + ' entreprises' : 'cette entreprise'} :\n\n${g1.l.map(x => `- ${x.e.nom} (${x.c.prenom} ${x.c.nom}, ${x.c.poste}) : ${x.a.texte}`).join('\n')}\n\nAvant d'écrire à qui que ce soit, trois questions :\n1. ${n > 1 ? 'Lesquelles sont' : 'Est-elle'} déjà ${n > 1 ? 'suivies' : 'suivie'}, ou à ne pas approcher ?\n2. Laquelle ouvrir en premier, et qui signe le message ?\n3. As-tu un ancien client qui a changé d'entreprise et à qui un mot ferait plaisir ?\n\nLes faits et les sources tiennent sur une page. As-tu 20 minutes cette semaine ou la suivante ?\n\n${cfg.nom || ''}`.trim();
  }
  g.Methodes = { METHODES, nomMethode, APPROCHES, approchesDe, texteApproche, controler, detecter, pistes, bilanMethodes, seuil, demandesFeuVert, messageFeuVert };
})(globalThis);
