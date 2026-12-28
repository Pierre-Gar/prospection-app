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
    dg: ['Notre croissance vient surtout des volumes', 'Nous voulons que le prix y contribue davantage', 'Nous distinguons mal les deux'],
    commercial: ['Nos règles de remise sont bien appliquées', 'Elles le sont, sauf avec certains clients', 'Nous n\'avons pas de vue claire'],
    marketing: ['Nos clients distinguent bien nos offres', 'Ils choisissent surtout la moins chère', 'Nous ne l\'avons pas mesuré'],
    pricing: ['Le plus difficile est de fixer le bon prix', 'Le plus difficile est de le faire appliquer', 'Le plus difficile est de le modifier'],
    finance: ['L\'écart entre prix affiché et prix encaissé est stable', 'Il augmente', 'Nous ne le suivons pas précisément'],
    strategie: ['Nos clients prioritaires sont définis', 'Ils le sont, mais les moyens ne suivent pas', 'Ce choix reste à faire'],
    digital: ['Nos services numériques sont payants', 'Ils sont utilisés, mais peu payés', 'Il est trop tôt pour le dire'],
    produit: ['Nous savons ce que les clients paieraient en plus', 'Nous incluons beaucoup dans l\'offre de base', 'Nous ne l\'avons pas testé'],
  };
  const { paragraphes, accroche, question } = M;
  const euros = n => n >= 1000 ? (n / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' milliards d\'euros' : n.toLocaleString('fr-FR', { maximumFractionDigits: n < 10 ? 1 : 0 }) + ' millions d\'euros';
  const APPROCHES = {
    mail: { nom: 'Mail personnel', canal: 'email' },
    question_lettre: { nom: 'La question à une lettre', canal: 'email', texte: (ent, c, d) => ({
      objet: '{entreprise} : une question, une lettre pour répondre', corps: `Bonjour {appel},\n\n${accroche(d)}\n\nJe suis consultant junior chez {cabinet}, cabinet spécialisé dans les prix, et je pose la même question à plusieurs dirigeants. Une lettre suffit pour répondre. Chez {entreprise}, quelle phrase est la plus juste ?\n\n${(CHOIX[c.fonction] || CHOIX.dg).map((t, i) => 'ABC'[i] + '. ' + t).join('\n')}\n\nDès que j'aurai reçu dix réponses, je vous enverrai la répartition, sans aucun nom.\n\nBien cordialement,\n{signature}` }) },
    un_pourcent: { nom: 'Ce que vaut 1 %', canal: 'email', si: d => !!(d.angle.ca && d.angle.ca.meur > 0), texte: (ent, c, d) => { const v = d.angle.ca; return {
      objet: '{entreprise} : ce que représente 1 % de prix', corps: `Bonjour {appel},\n\n${accroche(d)}\n\nJe suis consultant junior chez {cabinet}, cabinet spécialisé dans les prix. À partir de votre chiffre d'affaires publié (${euros(v.meur)} en ${v.annee}), 1 % de prix en plus représenterait environ ${euros(v.meur / 100)} par an, à volumes constants. Ce n'est qu'un ordre de grandeur, et j'aimerais comprendre ce qu'il devient dans la pratique.\n\n${question(d) || 'Auriez-vous 15 minutes à m\'accorder ?'}\n\nBien cordialement,\n{signature}` }; } },
    linkedin: { nom: 'Message LinkedIn', canal: 'linkedin', texte: (ent, c, d) => M.messageCourt(d) },
    vocal: { nom: 'Message vocal LinkedIn, 25 secondes', canal: 'linkedin', oral: true, texte: (ent, c, d) => ({ objet: '', corps: `Bonjour {appel}, {nom_expediteur}, consultant junior chez {cabinet}.\n\n${accroche(d)}\n\n${question(d)}\n\nJe vous remercie, et je vous souhaite une bonne journée.` }) },
    appel: { nom: 'Appel, 40 secondes', canal: 'appel', oral: true, texte: (ent, c, d) => ({ objet: '', corps: `Bonjour {appel}, {nom_expediteur}, consultant junior chez {cabinet}. Avez-vous une minute ?\n\n${accroche(d)}\n\n${question(d)}\n\nSi « envoyez-moi un mail » : bien sûr. Quel point souhaitez-vous que j'y développe ?\nSi « nous avons déjà un cabinet » : je comprends. Puis-je vous recontacter si vous souhaitez un autre avis ?\nSi « pas maintenant » : je comprends. À quel moment puis-je vous rappeler ?\nSi « ne m'appelez plus » : c'est noté, je vous prie de m'excuser. Puis cliquer sur « Ne plus me contacter ».` }) },
    courrier: { nom: 'Lettre papier', canal: 'courrier', texte: (ent, c, d) => ({ objet: '', corps: `À l'attention de {prenom} {nom}, {poste}\n{entreprise}${ent.siege ? ', ' + ent.siege : ''}\n\nBonjour {appel},\n\n${paragraphes(d).join('\n\n')}\n\nBien cordialement,\n{signature}\n\nVos coordonnées professionnelles proviennent de sources publiques. Si vous ne souhaitez plus que je vous écrive, un mot à l'adresse ou au numéro ci-dessus suffit.` }) },
  };
  // Une approche s'appuie toujours sur un fait vérifié : sans analyse de Claude, il n'y a que le mail composé.
  // Un fonds parle de ses participations, pas de ses propres prix : deux approches n'ont pas de sens pour lui.
  const approchesDe = (d, ent) => Object.entries(APPROCHES).filter(([k, a]) => k === 'mail' || (M.preuve(d) && (!a.si || a.si(d)) && !(ent && ent.practice === 'private-equity' && ['question_lettre', 'un_pourcent'].includes(k)))).map(([k, a]) => [k, a.nom]);
  function texteApproche(k, etat, ent, c, d) {
    const a = APPROCHES[k]; if (!a || !a.texte) return M.message(etat, ent, c, { ...d, brouillon: null }, 'premier');
    return M.remplir(a.texte(ent, c, d), etat, ent, c, null, a.canal === 'email');
  }

  // --- Contrôle avant envoi : ce que le destinataire remarquerait ---
  // Tournures qui font « texte d'IA » ou « plaquette de cabinet » : l'écran les signale, la routine les refuse.
  const FORMULES = /\b(synergies?|leviers?|enjeux?|arbitrages?|cr[ée]ation de valeur|efficacité commerciale|mon[ée]tisation|probl[ée]matiques?|accompagn\w+|optimis\w+|disrupt\w*|solutions? innovantes?|holistique|win[- ]win|n'h[ée]sitez pas|je me permets|dans ce contexte|force est de constater)\b|une question (en découle|revient|se pose)|mérite(nt)? (un échange|20 minutes|d'être)|se joue (souvent|maintenant|au)|la vraie question|je travaille chez|—/i;
  // Tournures trop familières pour écrire à un client.
  const FAMILIER = /[:;]-?\)|!|(^|[^\wà-ÿ])(trucs?|boîtes?|boulot|génial|j'adore|ça|hello|salut|coucou|sacrée?|du coup|au pire|tout bête|j'avoue|promis|j'ai vraiment envie|bravo|un café)(?![\wà-ÿ])/i;
  function controler(m) {
    const t = m.corps.split(/(?:P\.-S\. : )?j'ai trouvé vos coordonnées|Vos coordonnées professionnelles|Your business contact/i)[0], mots = t.split(/\s+/).filter(Boolean).length, q = (t.match(/\?/g) || []).length, r = [];
    if (mots > 160) r.push(`${mots} mots : visez moins de 130`);
    if (!q) r.push('aucune question : la personne ne saura pas quoi répondre'); else if (q > 3) r.push(`${q} questions : gardez-en une ou deux`);
    const j = t.match(FORMULES); if (j) r.push(`« ${j[0]} » : formule de plaquette, à dire plus simplement`);
    const fam = t.match(FAMILIER); if (fam) r.push(`« ${fam[0].trim()} » : trop familier pour un client`);
    if ((m.objet || '').length > 65) r.push('objet trop long pour un téléphone');
    if ((t.match(/https?:\/\//g) || []).length > 1) r.push('plusieurs liens : risque de courrier indésirable');
    return { mots, remarques: r };
  }

  // --- Pistes : occasions repérées par l'outil, complétées par celles que Claude prépare ---
  function detecter(etat, jour) {
    const l = [], par = new Map(etat.entreprises.map(e => [e.id, e])), ev = etat.evenements || [], fonds = etat.liens || [], libre = e => e && !['suivi', 'interdit'].includes(M.compte(etat, e));
    for (const e of ev) {
      if (e.date < M.plus(jour, -7) || e.date > M.plus(jour, 75)) continue;
      if (!e.fiches.length) l.push({ id: 'auto--date--' + e.date + '--' + M.slug(e.texte).slice(0, 40), methode: 'repetition', titre: e.texte, pourquoi: 'Les équipes commerciales préparent cette échéance maintenant. Après la date, le sujet devient : qu\'est-ce qui a tenu ?', echeance: e.date, prepare: M.plus(e.date, -14), faits: [{ texte: e.texte, source: e.source, date: null }] });
      for (const f of e.fiches) { const x = par.get(f); if (libre(x)) l.push({ id: 'auto--lendemain--' + f + '--' + e.date, methode: 'lendemain', entreprise: f, titre: `${x.nom} : ${e.texte.charAt(0).toLowerCase() + e.texte.slice(1)}`, pourquoi: 'Choisissez trois pairs avant la date. Écrivez le lendemain, seulement si un écart ressort.', echeance: M.plusOuvres(e.date, 1), prepare: M.plus(e.date, -5), faits: [{ texte: e.texte, source: e.source, date: null }],
        corps: 'Bonjour {appel},\n\nJ\'ai lu vos résultats publiés hier : des prix à [x] % et des volumes à [y] %. En les comparant à ceux de [pair 1], [pair 2] et [pair 3], j\'ai relevé un écart : [écart que l\'entreprise n\'a pas commenté].\n\nJe suis consultant junior chez {cabinet}, cabinet spécialisé dans les prix. Je vois deux explications possibles : [lecture A] ou [lecture B]. Laquelle vous paraît la plus juste ? Une réponse d\'une ligne me serait déjà très utile.\n\nBien cordialement,\n{signature}' }); }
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
    return `Bonjour ${pr || '[prénom]'},\n\nJ'ai commencé à chercher des missions pour ${cfg.cabinet || 'le cabinet'} et j'aimerais ton avis avant de contacter qui que ce soit.\n\n${n > 1 ? 'Ces entreprises ont' : 'Cette entreprise a'} une actualité qui justifie un premier échange :\n\n${g1.l.map(x => `- ${x.e.nom} (${x.c.prenom} ${x.c.nom}) : ${x.a.texte}`).join('\n')}\n\nPeux-tu me dire si ${n > 1 ? 'certaines sont déjà suivies' : 'elle est déjà suivie'} ou à éviter ? Si le contact te paraît possible, préfères-tu que le message parte de toi ou de moi ? Je prépare le texte dans les deux cas.\n\nAurais-tu 15 minutes cette semaine ou la prochaine pour en parler ?\n\nMerci d'avance,\n${(cfg.nom || '').split(' ')[0]}`.trim();
  }
  g.Methodes = { METHODES, nomMethode, APPROCHES, approchesDe, texteApproche, controler, detecter, pistes, bilanMethodes, FORMULES, FAMILIER, seuil, demandesFeuVert, messageFeuVert };
})(globalThis);
