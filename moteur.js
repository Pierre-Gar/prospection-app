// Moteur de prospection : règles pures, partagées par l'écran (navigateur) et la ligne de commande (Node).
(function (g) {
  const STATUTS = {
    a_contacter: 'À contacter', contacte: 'Contacté', repondu: 'A répondu', rdv: 'Rendez-vous',
    proposition: 'Proposition', gagne: 'Contrat gagné', perdu: 'Sans suite', stop: 'Ne plus contacter',
  };
  const REPONSES = {
    interesse: 'Intéressé', question: 'Question ou renvoi vers un collègue', plus_tard: 'Plus tard',
    absent: 'Absent du bureau', non: 'Non', stop: 'Ne plus me contacter',
  };
  const CONFIG = {
    frequence_veille: 'jour', feu_vert: true, preuve: true, nom: '', fonction: '', telephone: '', email: '', agenda: '', cabinet: '',
    messagerie: 'gmail', nouveaux_par_jour: 10, max_par_entreprise: 2,
    // delai = jours ouvrés après l'étape précédente
    sequence: [
      { canal: 'email', delai: 0, modele: 'premier' },
      { canal: 'email', delai: 4, modele: 'relance' },
      { canal: 'linkedin', delai: 4, modele: 'linkedin' },
      { canal: 'email', delai: 7, modele: 'dernier' },
    ],
    // Le modèle choisi par Pierre : une analyse déjà faite, son constat, ce qu'il suggère, puis un rendez-vous. Jamais de demande d'avis.
    presentation: 'Cette analyse est une initiative personnelle, que j\'ai menée en tant que consultant junior chez {cabinet}. J\'aimerais vous en présenter les résultats, ainsi que notre approche du revenue growth management : prix, offre, promotions et canaux de vente.',
    modeles: {
      premier: { objet: '{entreprise} : [sujet de l\'analyse]', corps: 'Bonjour {appel},\n\nJ\'ai analysé [sujet de l\'analyse]. J\'y observe que [constat chiffré], ce qui suggère [conséquence pour les revenus].\n\n{presentation}\n\nUne rencontre de 20 minutes avant [échéance] vous permettrait de [utilité pour la personne].\n\nBien cordialement,\n{signature}' },
      relance: { objet: 'Re: {objet_precedent}', corps: 'Bonjour {appel},\n\nJe reviens vers vous au sujet de l\'analyse que je vous ai proposée.\n\nJe peux vous en présenter les résultats en 20 minutes, dans vos bureaux ou par téléphone, à la date qui vous convient.\n\nBien cordialement,\n{signature}' },
      linkedin: { objet: '', corps: 'Bonjour {appel}, je vous ai écrit par mail il y a quelques jours au sujet d\'une analyse que j\'ai menée en tant que consultant junior chez {cabinet}. Je peux vous en présenter les résultats en 20 minutes, à la date qui vous convient.\n\nBien cordialement,\n{nom_expediteur}' },
      dernier: { objet: 'Re: {objet_precedent}', corps: 'Bonjour {appel},\n\nSans retour de votre part, je ne vous solliciterai pas davantage au sujet de cette analyse.\n\nLes résultats restent à votre disposition. Il vous suffit de répondre à ce message pour que je vous les présente en 20 minutes.\n\nBien cordialement,\n{signature}' },
      reponse: { objet: 'Re: {objet_precedent}', corps: 'Bonjour {appel},\n\nMerci pour votre réponse.\n\n{invitation}\n\nJe vous présenterai les résultats de l\'analyse, puis ce que nous pourrions apporter à {entreprise}.\n\nBien cordialement,\n{signature}' },
    },
    mention: 'Vos coordonnées professionnelles proviennent de sources publiques. Si vous ne souhaitez plus que je vous écrive, répondez simplement « stop ».',
  };

  const sansAccent = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/gi, 'oe').replace(/æ/gi, 'ae');
  const slug = s => sansAccent(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const idEntreprise = (practice, fichier) => slug(practice) + '--' + slug(fichier);
  const idContact = (idEnt, c) => idEnt + '--' + slug(c.prenom + ' ' + c.nom);

  // --- Adresses ---
  const partMail = s => sansAccent(s).toLowerCase().replace(/[\s'’.]+/g, '').replace(/[^a-z0-9-]/g, '');
  function calculerEmail(format, c) {
    if (!format || !/@[^\s@{}]+\.[a-z]{2,}$/i.test(format) || !c.prenom || !c.nom) return null;
    const p = partMail(c.prenom), n = partMail(c.nom);
    if (!p || !n) return null;
    const r = format.replace(/\{prenom\}/g, p).replace(/\{nom\}/g, n).replace(/\{p\}/g, p[0]).replace(/\{n\}/g, n[0]);
    return /[{}\s]/.test(r) ? null : r;
  }
  function email(ent, c, doc) {
    if (doc && doc.email) return { adresse: doc.email, statut: 'verifie' };
    if (doc && doc.email_invalide) return { adresse: null, statut: 'invalide' };
    if (c.email) return { adresse: c.email, statut: c.email_statut === 'verifie' ? 'verifie' : 'estime' };
    const a = calculerEmail(ent.email_format, c);
    return a ? { adresse: a, statut: 'estime' } : { adresse: null, statut: 'inconnu' };
  }
  function linkedin(ent, c) {
    if (/^https:\/\/([a-z]+\.)?linkedin\.com\//.test(c.linkedin || '')) return { url: c.linkedin, profil: true };
    return { url: 'https://www.linkedin.com/search/results/people/?keywords=' + encodeURIComponent(`${c.prenom} ${c.nom} ${ent.nom}`), profil: false };
  }

  // --- Calendrier (dates « AAAA-MM-JJ ») ---
  const J = 864e5, versMs = d => Date.parse(d + 'T00:00:00Z'), depuisMs = m => new Date(m).toISOString().slice(0, 10);
  const plus = (d, n) => depuisMs(versMs(d) + n * J);
  const ecart = (a, b) => Math.round((versMs(b) - versMs(a)) / J);
  const memoFeries = {};
  function feries(an) {
    if (memoFeries[an]) return memoFeries[an];
    const a = an % 19, b = Math.floor(an / 100), c = an % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
      g1 = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g1 + 15) % 30, i = Math.floor(c / 4), k = c % 4,
      l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
      mois = Math.floor((h + l - 7 * m + 114) / 31), jour = ((h + l - 7 * m + 114) % 31) + 1;
    const p = `${an}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`;
    return memoFeries[an] = new Set(['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25'].map(x => an + '-' + x).concat(plus(p, 1), plus(p, 39), plus(p, 50)));
  }
  function ouvre(d) { const w = new Date(versMs(d)).getUTCDay(); return w > 0 && w < 6 && !feries(+d.slice(0, 4)).has(d); }
  function plusOuvres(d, n) { while (n > 0) { d = plus(d, 1); if (ouvre(d)) n--; } while (!ouvre(d)) d = plus(d, 1); return d; }

  // --- Suivi d'un contact ---
  const vide = () => ({ statut: 'a_contacter', etape: 0, prochaine: null, evenements: [] });
  const nouvelId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const actifs = doc => (doc && doc.evenements || []).filter(e => !(doc.annules || []).includes(e.id));

  // Le statut est toujours recalculé depuis le journal : annuler un événement suffit à revenir en arrière.
  function recalculer(doc, cfg) {
    const seq = cfg.sequence, r = { statut: 'a_contacter', etape: 0, prochaine: null, email_invalide: false, rdv: null };
    let mailApresRebond = false;
    for (const e of actifs(doc).slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.ts || 0) - (b.ts || 0))) {
      if (e.type === 'envoi') {
        if (['repondu', 'rdv', 'proposition'].includes(r.statut)) { if (!(r.rdv && r.rdv.slice(0, 10) >= e.date)) r.prochaine = plusOuvres(e.date, 4); continue; }
        r.statut = 'contacte'; r.etape++;
        const s = seq[r.etape];
        r.prochaine = s ? plusOuvres(e.date, s.delai) : null;
      } else if (e.type === 'rebond') { r.email_invalide = true; if (r.statut === 'contacte') { r.prochaine = e.date; if (r.etape > 0) r.etape--; } }
      else if (e.type === 'email_corrige') { r.email_invalide = false; r.prochaine = r.statut === 'contacte' ? e.date : r.prochaine; }
      else if (e.type === 'reponse') {
        if (e.categorie === 'stop') { r.statut = 'stop'; r.prochaine = null; }
        else if (e.categorie === 'non') { r.statut = 'perdu'; r.prochaine = null; }
        else if (e.categorie === 'absent' || e.categorie === 'plus_tard') {
          if (r.statut === 'a_contacter') r.statut = 'contacte';
          r.prochaine = e.retour && e.retour > e.date ? plusOuvres(plus(e.retour, -1), 1) : plusOuvres(e.date, e.categorie === 'absent' ? 7 : 40);
        } else { if (!['rdv', 'proposition', 'gagne'].includes(r.statut)) r.statut = 'repondu'; r.prochaine = e.date; }
      } else if (e.type === 'rdv') { r.statut = 'rdv'; r.rdv = e.quand; r.prochaine = e.quand.slice(0, 10); }
      else if (e.type === 'proposition') { r.statut = 'proposition'; r.prochaine = plusOuvres(e.date, 5); }
      else if (e.type === 'gagne' || e.type === 'perdu' || e.type === 'stop') { r.statut = e.type; r.prochaine = null; }
      else if (e.type === 'reporter') r.prochaine = e.jusqu;
      else if (e.type === 'reprendre') { r.statut = r.etape ? 'contacte' : 'a_contacter'; r.prochaine = r.etape ? e.date : null; }
    }
    return Object.assign({}, doc, r);
  }
  function ajouter(doc, evt, cfg) {
    doc = doc || vide();
    const e = Object.assign({ id: nouvelId(), ts: Date.now() }, evt);
    const d = Object.assign({}, doc, { evenements: [...(doc.evenements || []), e], maj: Date.now() });
    if (evt.type === 'envoi') delete d.brouillon;
    return { doc: recalculer(d, cfg), evenement: e };
  }
  const annuler = (doc, id, cfg) => recalculer(Object.assign({}, doc, { annules: [...(doc.annules || []), id], maj: Date.now() }), cfg);
  // Deux appareils (ou l'outil et Claude) ont modifié le même contact : aucun événement n'est perdu.
  function fusionner(a, b, cfg) {
    if (!a) return b; if (!b) return a;
    const recent = (a.maj || 0) >= (b.maj || 0) ? a : b, autre = recent === a ? b : a, m = new Map();
    for (const e of [...(autre.evenements || []), ...(recent.evenements || [])]) m.set(e.id, e);
    const angle = [a.angle, b.angle].filter(Boolean).sort((x, y) => (y.ts || 0) - (x.ts || 0))[0];
    return recalculer(Object.assign({}, recent, angle ? { angle } : {}, { evenements: [...m.values()], annules: [...new Set([...(a.annules || []), ...(b.annules || [])])] }), cfg);
  }

  // --- Messages ---
  function signature(cfg) {
    return [cfg.nom, [cfg.fonction, cfg.cabinet].filter(Boolean).join(', '), cfg.telephone].filter(Boolean).join('\n');
  }
  function message(etat, ent, c, doc, nomModele) {
    const cfg = etat.config, mission = (ent.missions || [])[0];
    let m = cfg.modeles[nomModele] || CONFIG.modeles[nomModele];
    if (nomModele === 'premier') m = ecritParClaude(doc) || composer(etat, ent, c);
    if (nomModele === 'linkedin' && ecritParClaude(doc) && !actifs(doc).some(e => e.type === 'envoi')) m = messageCourt(doc);
    else if (nomModele === 'linkedin' && !actifs(doc).some(e => e.type === 'envoi')) m = { objet: '', corps: composer(etat, ent, c).corps.replace('{signature}', '{nom_expediteur}') };
    const envois = actifs(doc).filter(e => e.type === 'envoi' && e.objet), prec = envois.length ? envois[0].objet.replace(/^(re\s*:\s*)+/i, '') : ent.nom;
    return remplir(m, etat, ent, c, prec, nomModele === 'premier');
  }
  // Preuve : un mail écrit, avec une échéance à venir ou un fait de moins de 90 jours, et sa source. Sans elle, pas de premier message proposé.
  const preuve = (doc, jour) => { const a = doc && doc.angle, j = jour || depuisMs(Date.now()); return !!(a && a.corps && ((a.echeance && a.echeance.date >= j && /^https:/.test(a.echeance.source || '')) || (a.faits || []).some(f => /^https:/.test(f.source || '') && f.date && ecart(f.date.length === 7 ? f.date + '-28' : f.date, j) <= 90))); };
  const ecritParClaude = doc => doc && doc.angle && doc.angle.corps ? { objet: doc.angle.objet, corps: doc.angle.corps } : null;
  // Le mail de Claude, sans salutation ni signature : sert de base aux messages courts.
  const paragraphes = d => (d && d.angle && d.angle.corps || '').split(/\n\s*\n/).filter(p => p.trim() && !/^\s*(bonjour|dear|hello)\b[^.?!]*$/i.test(p) && !/\{signature\}/.test(p));
  const accroche = d => paragraphes(d)[0] || '';
  // Un constat chiffré engage Pierre : le premier message reste bloqué jusqu'à ce que les chiffres soient vérifiés dans l'écran.
  const analyseAVerifier = d => !!(d && d.angle && d.angle.analyse && !analyseAFaire(d) && !d.angle.analyse.valide);
  const demande = d => { const p = paragraphes(d); return p.length > 1 ? p[p.length - 1] : ''; };
  // Tant que le constat n'est pas rempli, l'analyse annoncée n'existe pas : le mail ne peut pas partir.
  const analyseAFaire = d => !!(d && d.angle && /\[(constat|conséquence|sujet|échéance|utilité)/.test(d.angle.corps || ''));
  // --- Analyses : les faits et leur interprétation, par entreprise, puis ce qu'elles changent pour chaque contact ---
  const ETATS_ANALYSE = { adapte: 'Analysé', a_faire: 'Autre analyse à faire', peu_pertinent: 'Peu concerné', sans: 'Sans analyse' };
  function analyseDe(etat, id) {
    const b = etat.analyses || {}, x = (b.contacts || {})[id];
    return x ? { ...x, fiche: (b.analyses || {})[x.analyse] || null } : { statut: 'sans', fiche: null };
  }
  const analysesDe = (etat, ent) => Object.entries((etat.analyses || {}).analyses || {}).filter(([, a]) => a.entreprise === ent.id).map(([cle, a]) => ({ cle, ...a }));
  // Une vérification de Pierre vaut pour tous les contacts qui s'appuient sur la même analyse, sauf si elle a été refaite depuis.
  function verifieeLe(etat, cle, releve) {
    let v = null; for (const [i, x] of Object.entries((etat.analyses || {}).contacts || {})) { const a = x.analyse === cle && ((etat.suivi[i] || {}).angle || {}).analyse; if (a && a.valide && a.valide >= (releve || '') && a.valide > (v || '')) v = a.valide; }
    return v;
  }
  // Le suivi d'un contact, complété par le mail tiré de son analyse quand aucun n'a encore été écrit.
  function dossier(etat, id) {
    const d = etat.suivi[id] || vide(), x = analyseDe(etat, id), f = x.fiche, a = d.angle || {};
    if (!f || (a.corps ? !a.analyse || a.analyse.valide : !x.mail)) return d;
    const valide = verifieeLe(etat, x.analyse, f.releve_le);
    if (a.corps) return a.analyse && !a.analyse.valide && valide && !analyseAFaire(d) ? { ...d, angle: { ...a, analyse: { ...a.analyse, valide } } } : d;
    if (!x.mail || x.statut !== 'adapte' || f.statut === 'insuffisant') return d;
    return { ...d, angle: { urgence: 'semaine', texte: x.angle, date: f.releve_le, ...a, faits: [...(a.faits || []), ...f.sources.map(s => ({ texte: s.titre, source: s.url, date: s.date || f.releve_le }))], echeance: x.mail.echeance, ...(x.prudence ? { prudence: x.prudence } : {}), objet: x.mail.objet, corps: `Bonjour {appel},\n\n${x.mail.paragraphe}\n\n{presentation}\n\n${x.mail.fin}\n\nBien cordialement,\n{signature}`, analyse: { quoi: f.titre, le: f.releve_le, resume: f.a_verifier, valide } } };
  }
  function avancement(etat, ents) {
    const r = { contacts: 0, adapte: 0, a_faire: 0, peu_pertinent: 0, sans: 0, entreprises: 0, analysees: 0 };
    for (const e of ents || etat.entreprises) { if (!e.contacts.length) continue; r.entreprises++; if (analysesDe(etat, e).length) r.analysees++; for (const c of e.contacts) { r.contacts++; r[analyseDe(etat, c.id).statut]++; } }
    return r;
  }
  const messageCourt = d => ({ objet: '', corps: `Bonjour {appel},\n\n${accroche(d)}\n\n{presentation}\n\n${demande(d)}\n\nBien cordialement,\n{nom_expediteur}` });
  // Civilité : seulement si elle est connue (choisie dans l'écran, lue dans une source, ou intitulé de poste au féminin). Jamais devinée d'après le prénom.
  const civilite = (c, d) => c.civilite || (d && d.civilite) || (/^(vice-)?(directrice|présidente|(co-?)?fondatrice|administratrice|trésorière|cheffe)(?![a-zéè])/i.test(c.poste || '') ? 'Madame' : '');
  const appel = (c, d) => d && d.civilite === 'aucune' || !civilite(c, d) ? `${c.prenom} ${c.nom}` : `${civilite(c, d)} ${c.nom}`;
  function remplir(m, etat, ent, c, prec, premier) {
    const cfg = etat.config, mission = (ent.missions || [])[0];
    const titre = mission ? mission.titre.charAt(0).toLowerCase() + mission.titre.slice(1) : 'vos enjeux de prix et de croissance';
    const v = {
      prenom: c.prenom, nom: c.nom, civilite: civilite(c, etat.suivi[c.id]), appel: appel(c, etat.suivi[c.id]), poste: c.poste || '', entreprise: ent.nom, cabinet: cfg.cabinet,
      mission: titre, signature: signature(cfg), nom_expediteur: cfg.nom, objet_precedent: prec || ent.nom,
      invitation: cfg.agenda ? 'Vous pouvez prendre le créneau qui vous arrange ici : ' + cfg.agenda : 'Quelles seraient vos disponibilités pour un échange de 20 minutes ? Je m\'adapterai à votre agenda.',
      presentation: String(cfg.presentation || '').replace(/\{cabinet\}/g, cfg.cabinet || '{cabinet}'),
    };
    const f = t => String(t || '').replace(/\{(\w+)\}/g, (x, k) => k in v && (v[k] || !['cabinet', 'signature', 'nom_expediteur', 'presentation'].includes(k)) ? v[k] : x).replace(/[ \t]+\n/g, '\n').trim();
    let corps = f(m.corps);
    const mention = /^(dear|hi)\b|^hello\b(?=[\s\S]*\b(your|would|the)\b)/i.test(corps) ? 'Your business contact details come from public sources. If you would rather not hear from me again, reply "stop" and I will not write to you again.' : cfg.mention;
    if (premier && cfg.mention && !corps.includes(mention)) corps += '\n\n' + mention;
    return { objet: f(m.objet), corps };
  }

  // --- Actualités et urgence ---
  // e : ce que l'événement change pour l'entreprise ; f : fonctions les plus concernées.
  const TYPES = {
    nomination: { nom: 'Nomination', poids: 40, e: 'Une prise de poste est le moment où les priorités commerciales se fixent.', f: ['dg', 'commercial', 'marketing', 'finance'] },
    acquisition: { nom: 'Acquisition ou cession', poids: 38, e: 'Un changement de périmètre oblige à revoir les offres et les prix des deux côtés.', f: ['dg', 'strategie', 'finance'] },
    financement: { nom: 'Financement', poids: 34, e: 'Après un financement, la question du modèle de revenus et de la croissance rentable arrive vite.', f: ['dg', 'finance', 'commercial'] },
    prix: { nom: 'Prix', poids: 33, e: 'Quand les prix bougent, la façon de les construire et de les expliquer aux clients devient décisive.', f: ['pricing', 'commercial', 'marketing'] },
    resultats: { nom: 'Résultats', poids: 28, e: 'Une publication de résultats remet la marge et la croissance au centre des discussions.', f: ['finance', 'dg', 'commercial'] },
    strategie: { nom: 'Stratégie', poids: 27, e: 'Un nouveau plan pose la question des leviers de revenus, pas seulement des coûts.', f: ['strategie', 'dg', 'finance'] },
    offre: { nom: 'Nouvelle offre', poids: 21, e: 'Un lancement est le bon moment pour vérifier le prix, le packaging et la montée en gamme.', f: ['produit', 'marketing', 'digital', 'pricing'] },
    expansion: { nom: 'Développement', poids: 18, e: 'Se développer demande d\'adapter ses prix et son organisation commerciale à chaque marché.', f: ['commercial', 'strategie', 'dg'] },
    parole: { nom: 'Prise de parole', poids: 24, e: '', f: ['dg', 'commercial', 'marketing', 'strategie'] },
    sensible: { nom: 'Sujet sensible', poids: -30, e: '', f: [] },
    autre: { nom: 'Actualité', poids: 6, e: '', f: [] },
  };
  const REGLES = [
    ['sensible', /cyber-?attaque|piratage|accident|incendie|\bmorts?\b|décès|décédé|tué|proc[èe]s|condamn|grève|enquête|perquisition|harcèlement|scandale|plainte|rappel de produit|suicide|garde à vue|tribunal/i],
    ['nomination', /\bnomm[ée]|\bnomination|prend (la tête|la direction|les commandes|les rênes)|succède|nouve(au|lle) (pdg|dg|directeur|directrice|patron|patronne|président|présidente|ceo)|quitte (ses fonctions|la direction|la tête)|à la tête d/i],
    ['acquisition', /acqui(ert|sition|érir)|rach[èea]t|\bc[èé]d(e|er|ée)\b|\bcessions?\b|\bfusion|\bopa\b|\breprise de\b|s'empare|s'offre|entre au capital|prise de participation|\blbo\b/i],
    ['financement', /l[èe]ve(nt)? \d|levée de fonds|tour de table|introduction en bourse|refinance|émission obligataire/i],
    ['prix', /\bprix\b|\btarif|\binflation|pouvoir d'achat|promotions?\b|pricing/i],
    ['resultats', /\bmarges?\b|bénéfice|résultats?\b|chiffre d'affaires|\bpertes?\b|profit|\bventes\b|prévisions|objectifs? annuel/i],
    ['strategie', /plan stratégique|feuille de route|restructur|suppressions? (de|d')|réorganis|transformation|recentr|plan social|\bpse\b/i],
    ['offre', /\blanc(e|ent|ement)\b|nouvelle (offre|gamme|marque|formule)|abonnement|intelligence artificielle|\bIA\b|partenariat|s'allie|dévoile/i],
    ['expansion', /\bouvr(e|ent|ir)\b|ouverture|s'implant|s'étend|international|\busine\b|investit|investissement|recrut/i],
    ['parole', /\b(pdg|dg|ceo|directeur général|directrice générale|présidente?|patronn?e?) d|interview|entretien avec/i],
  ];
  // Sources à consulter en priorité par practice ; chaque entreprise peut avoir les siennes en plus.
  const SOURCES = {
    consumer: ['lsa-conso.fr', 'lineaires.com', 'e-marketing.fr', 'fashionnetwork.com', 'lesechos.fr'],
    tmt: ['frenchweb.fr', 'maddyness.com', 'journaldunet.com', 'usine-digitale.fr', 'lesechos.fr'],
    industrials: ['usinenouvelle.com', 'batiactu.com', 'latribune.fr', 'lesechos.fr'],
    'financial-services': ['agefi.fr', 'argusdelassurance.com', 'latribune.fr', 'lesechos.fr'],
    'healthcare-life-sciences': ['pharmaceutiques.com', 'ticpharma.com', 'usinenouvelle.com', 'lesechos.fr'],
    'private-equity': ['cfnews.net', 'capitalfinance.lesechos.fr', 'agefi.fr', 'fusacq.com'],
  };
  const FREQUENCES = { '4h': 'Toutes les 4 heures', demi: 'Deux fois par jour', jour: 'Tous les jours', ouvre: 'Du lundi au vendredi', bihebdo: 'Lundi et jeudi', hebdo: 'Le lundi', pause: 'En pause' };
  const aParis = d => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value])); return { jour: `${p.year}-${p.month}-${p.day}`, h: +p.hour }; };
  function veilleDue(freq, derniere, maintenant) {
    const n = aParis(maintenant), d = derniere ? aParis(new Date(derniere)) : null, w = new Date(versMs(n.jour)).getUTCDay();
    if (freq === 'pause') return false;
    if (freq === '4h') return !d || maintenant - new Date(derniere) > 3.4 * 36e5;
    if (freq === 'demi') return !d || d.jour !== n.jour || (n.h >= 12 && d.h < 12);
    if (d && d.jour === n.jour) return false;
    return { ouvre: w > 0 && w < 6, bihebdo: w === 1 || w === 4, hebdo: w === 1 }[freq] ?? true;
  }
  const BRUIT = /support des|rachats? (d'|de ses |de leurs )actions|actions à suivre|c[èe]de (du terrain|en (séance|bourse))|en séance|objectif de cours|valeurs? à suivre|oubliez|coup de cœur|à moins de \d+ (euros|€)|s'offre à vous|\bavis conso|calendrier de l'avent/i;
  const typer = t => (REGLES.find(r => r[1].test(t || '')) || ['autre'])[0];
  const jourPlein = d => !d ? null : /^\d{4}-\d\d$/.test(d) ? d + '-15' : /^\d{4}-\d\d-\d\d/.test(d) ? d.slice(0, 10) : null;
  function actualites(etat, ent) {
    const v = ((etat.veille || {})[ent.id] || []).filter(s => s.avis !== 'ecarte');
    return [...v, ...(ent.signaux || []).filter(s => s.texte).map(s => ({ date: jourPlein(s.date), titre: s.texte, url: s.source, type: typer(s.texte), fiche: true }))].filter(s => s.date).sort((a, b) => a.date < b.date ? 1 : -1);
  }
  const valeurSignal = (s, c, jour) => { const t = TYPES[s.type] || TYPES.autre, age = Math.max(0, ecart(s.date, jour)); return (t.poids + ((s.contacts || []).includes(c.id) ? 15 : 0) + (t.f.includes(c.fonction) ? 8 : 0)) * Math.pow(.5, age / 14); };
  function urgence(etat, ent, c, jour) {
    const a = dossier(etat, c.id).angle;
    let meilleur = null, sensible = false;
    for (const s of actualites(etat, ent)) { if (s.date > jour) continue; const v = valeurSignal(s, c, jour); if (s.type === 'sensible' && ecart(s.date, jour) <= 10) sensible = true; if (v > 0 && (!meilleur || v > meilleur.v)) meilleur = { v, s }; }
    if (a) {
      const frais = ecart(a.date, jour) <= (a.urgence === 'plus_tard' ? 60 : 21), attendre = a.revoir && a.revoir > jour;
      if (frais && (a.urgence !== 'plus_tard' || attendre)) return { niveau: a.urgence, valeur: { maintenant: 100, semaine: 45, plus_tard: 5 }[a.urgence] + (meilleur ? meilleur.v / 10 : 0), raison: a.texte, verifie: true, signal: meilleur && meilleur.s, revoir: a.revoir };
    }
    if (sensible) return { niveau: 'plus_tard', valeur: 0, raison: 'Sujet sensible dans l\'actualité récente : mieux vaut attendre.', signal: null };
    if (meilleur && meilleur.v >= 16) return { niveau: 'semaine', valeur: meilleur.v, raison: meilleur.s.titre, signal: meilleur.s };
    return { niveau: 'plus_tard', valeur: meilleur ? meilleur.v : 0, raison: meilleur ? meilleur.s.titre : ent.pourquoi || 'Pas encore d\'actualité exploitable trouvée.', signal: meilleur && meilleur.s };
  }

  // Sans analyse, l'outil ne montre que le modèle, avec ses crochets à remplir.
  const composer = etat => (etat.config.modeles || {}).premier || CONFIG.modeles.premier;
  const manques = m => [...new Set((m.objet + ' ' + m.corps).match(/\{\w+\}|\[[^\]\n]{2,40}\]/g) || [])];

  // --- Plan du jour ---
  const POIDS_NIVEAU = { comex: 20, direction: 15, manager: 5 };
  const POIDS_FONCTION = { pricing: 15, commercial: 12, marketing: 10, strategie: 10, dg: 8, digital: 7, produit: 7, finance: 6, achats: 2 };
  function score(ent, c, mail) {
    return (4 - (ent.priorite || 2)) * 30 + (4 - (c.priorite || 2)) * 10 + (POIDS_NIVEAU[c.niveau] || 0) + (POIDS_FONCTION[c.fonction] || 0)
      + ({ verifie: 10, estime: 4 }[mail.statut] || 0) + ((ent.signaux || []).length ? 8 : 0);
  }
  // Une actualité vérifiée après le dernier message justifie d'avancer la relance.
  const aRelancerTot = (d, jour) => { const e = actifs(d).filter(x => x.type === 'envoi').map(x => x.date).sort().pop(); return !!(d.angle && d.angle.urgence === 'maintenant' && ecart(d.angle.date, jour) <= 14 && e && d.angle.date > e); };
  function etatEntreprise(etat, ent, jour) {
    const r = { enCours: 0, engagee: false, formatConfirme: ent.email_format_statut === 'verifie', rebonds: 0, dernierNouveau: null };
    for (const c of ent.contacts) {
      const d = etat.suivi[c.id]; if (!d) continue;
      if (['repondu', 'rdv', 'proposition', 'gagne'].includes(d.statut)) r.engagee = true;
      if (d.statut === 'contacte' && d.prochaine) r.enCours++;
      const ev = actifs(d), mail = ev.find(e => e.type === 'envoi' && e.canal === 'email'), rebond = ev.some(e => e.type === 'rebond');
      if (rebond) r.rebonds++;
      if (mail) {
        if (!r.dernierNouveau || mail.date > r.dernierNouveau) r.dernierNouveau = mail.date;
        if (!rebond && (ev.some(e => e.type === 'reponse') || plusOuvres(mail.date, 2) <= jour)) r.formatConfirme = true;
      }
    }
    return r;
  }
  // Feu vert : avant d'écrire, savoir si l'entreprise est libre ou déjà suivie par quelqu'un du cabinet.
  const COMPTES = { a_demander: 'Accord à demander', libre: 'Libre', suivi: 'Déjà suivie par un collègue', interdit: 'Ne pas contacter' };
  const compte = (etat, ent) => ((etat.comptes || {})[ent.id] || {}).etat || (etat.config.feu_vert ? 'a_demander' : 'libre');
  // Une même personne peut figurer dans deux entreprises (groupe et filiale) : elle ne doit être contactée qu'une fois, et un « stop » vaut partout.
  function dejaAilleurs(etat, c) {
    const nom = slug(c.prenom + ' ' + c.nom), n = Object.keys(etat.suivi).find(i => i !== c.id && i.endsWith('--' + nom) && etat.suivi[i].statut && etat.suivi[i].statut !== 'a_contacter');
    return n || null;
  }
  function planDuJour(etat, jour) {
    etat.jour = jour;
    const cfg = etat.config, actions = [], alertes = [], gagnees = new Set(), candidats = {};
    let dejaNouveaux = 0;
    for (const ent of etat.entreprises) for (const c of ent.contacts) {
      const d = etat.suivi[c.id]; if (!d) continue;
      if (d.statut === 'gagne') gagnees.add(ent.practice);
      const premier = actifs(d).find(e => e.type === 'envoi'); if (premier && premier.date === jour) dejaNouveaux++;
    }
    for (const ent of etat.entreprises) {
      const ee = etatEntreprise(etat, ent, jour), bloque = ['suivi', 'interdit'].includes(compte(etat, ent));
      if (ee.rebonds >= 2 && !ee.formatConfirme) alertes.push({ ent, texte: `${ent.nom} : ${ee.rebonds} adresses rejetées, le format ${ent.email_format || ''} est sans doute faux.` });
      let meilleur = null;
      for (const c of ent.contacts) {
        const d = etat.suivi[c.id], st = d ? d.statut : 'a_contacter', mail = email(ent, c, d);
        if (d && d.prochaine && d.prochaine <= jour && !['gagne', 'perdu', 'stop'].includes(st)) {
          let type, titre, modele = null, canal = null;
          if (st === 'repondu') { type = 'reponse'; titre = 'Répondre et proposer un créneau'; modele = 'reponse'; canal = 'email'; }
          else if (st === 'rdv') { type = 'rdv'; titre = d.prochaine === jour ? 'Rendez-vous aujourd\'hui' : 'Noter la suite du rendez-vous'; }
          else if (st === 'proposition') { type = 'proposition'; titre = 'Relancer la proposition'; modele = 'reponse'; canal = 'email'; }
          else if (ee.engagee || bloque) continue; // un collègue a répondu : on ne relance pas les autres en parallèle
          else {
            const s = cfg.sequence[d.etape]; if (!s) continue;
            canal = s.canal === 'email' && !mail.adresse ? 'linkedin' : s.canal;
            modele = canal === 'linkedin' ? 'linkedin' : s.modele; type = 'relance';
            titre = d.email_invalide ? 'Adresse rejetée : passer par LinkedIn' : canal === 'linkedin' ? 'Écrire sur LinkedIn' : !d.etape ? 'Premier mail' : d.etape === cfg.sequence.length - 1 ? 'Dernier message' : 'Relancer par mail';
          }
          actions.push({ type, titre, modele, canal, ent, c, mail, retard: ecart(d.prochaine, jour), score: score(ent, c, mail), u: urgence(etat, ent, c, jour) });
        } else if (st === 'contacte' && !ee.engagee && !bloque && d.prochaine && aRelancerTot(d, jour) && cfg.sequence[d.etape]) {
          const canal = mail.adresse ? 'email' : 'linkedin';
          actions.push({ type: 'opportunite', titre: 'Actualité : relancer sans attendre', modele: canal === 'email' ? 'relance' : 'linkedin', canal, ent, c, mail, retard: 0, score: score(ent, c, mail) + 100, u: urgence(etat, ent, c, jour) });
        } else if (st === 'a_contacter' && analyseDe(etat, c.id).statut !== 'peu_pertinent' && !dejaAilleurs(etat, c) && !(d && d.prochaine > jour) && !ee.engagee && !bloque && !gagnees.has(ent.practice)
          && ee.enCours < (ee.formatConfirme ? cfg.max_par_entreprise : 1) && ee.dernierNouveau !== jour && !(ee.rebonds >= 2 && !ee.formatConfirme)) {
          const u = urgence(etat, ent, c, jour), s = score(ent, c, mail) + (u.niveau === 'maintenant' ? 300 : u.niveau === 'semaine' ? 40 + u.valeur * 2 : 0) - (u.verifie && u.niveau === 'plus_tard' ? 200 : 0) + (cfg.preuve && u.niveau !== 'plus_tard' && preuve(dossier(etat, c.id), jour) ? 150 : 0) + (analyseDe(etat, c.id).statut === 'adapte' ? 60 : 0);
          if (!meilleur || s > meilleur.score) meilleur = { type: 'nouveau', titre: mail.adresse ? 'Premier mail' : 'Premier contact LinkedIn', modele: mail.adresse ? 'premier' : 'linkedin', canal: mail.adresse ? 'email' : 'linkedin', ent, c, mail, retard: 0, score: s, u };
        }
      }
      if (meilleur) (candidats[ent.practice] = candidats[ent.practice] || []).push(meilleur);
    }
    // Nouveaux contacts : à tour de rôle entre practices, pour avancer vers un contrat dans chacune.
    let reste = Math.max(0, cfg.nouveaux_par_jour - dejaNouveaux);
    // Les opportunités vérifiées passent d'abord, tous secteurs confondus et hors quota.
    const tous = Object.values(candidats).flat(), attente = [];
    const prouve = x => !cfg.preuve || preuve(etat.suivi[x.c.id], jour);
    for (const x of tous) if (x.u.niveau === 'maintenant' && prouve(x)) { actions.push({ ...x, type: 'opportunite', titre: 'Opportunité : ' + x.titre.toLowerCase() }); reste--; }
    const files = Object.values(candidats).map(f => f.filter(x => prouve(x) && x.u.niveau !== 'maintenant' && !(x.u.verifie && x.u.niveau === 'plus_tard'))); files.forEach(f => f.sort((a, b) => b.score - a.score || (a.c.id < b.c.id ? -1 : 1)));
    // La practice qui commence change chaque jour, sinon un petit quota servirait toujours les mêmes.
    const decal = files.length ? Math.floor(versMs(jour) / J) % files.length : 0;
    const tour = files.slice(decal).concat(files.slice(0, decal));
    if (ouvre(jour)) while (reste > 0 && tour.some(f => f.length)) for (const f of tour) if (f.length && reste > 0) { actions.push(f.shift()); reste--; }
    const pris = new Set(actions.map(a => a.ent.id)); for (const x of tous) if (!pris.has(x.ent.id)) attente.push(x);
    const semaine = attente.filter(x => x.u.niveau !== 'plus_tard').sort((a, b) => b.score - a.score), plusTard = attente.filter(x => x.u.niveau === 'plus_tard').sort((a, b) => b.score - a.score);
    const ordre = { reponse: 0, rdv: 1, opportunite: 2, proposition: 3, relance: 4, nouveau: 5 };
    actions.sort((a, b) => ordre[a.type] - ordre[b.type] || (a.type === 'nouveau' ? 0 : b.retard - a.retard || b.score - a.score));
    return { jour, ouvre: ouvre(jour), actions, alertes, dejaNouveaux, semaine, plusTard };
  }

  // --- Résultats ---
  function bilan(etat) {
    const ligne = nom => ({ nom, entreprises: 0, contacts: 0, contactes: 0, reponses: 0, positives: 0, rdv: 0, propositions: 0, gagnes: 0 });
    const total = ligne('Total'), parPractice = {}, parFonction = {}, parEtape = {};
    for (const p of etat.practices) parPractice[p.slug] = ligne(p.nom);
    for (const ent of etat.entreprises) {
      const lp = parPractice[ent.practice] = parPractice[ent.practice] || ligne(ent.practice); lp.entreprises++; total.entreprises++;
      for (const c of ent.contacts) {
        const f = c.fonction || 'autre', lf = parFonction[f] = parFonction[f] || ligne(f), l = [total, lp, lf], inc = k => l.forEach(x => x[k]++);
        inc('contacts');
        const ev = actifs(etat.suivi[c.id]).slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.ts || 0) - (b.ts || 0)); if (!ev.length) continue;
        const a = t => ev.some(e => e.type === t), rep = ev.filter(e => e.type === 'reponse' && e.categorie !== 'absent');
        if (a('envoi')) inc('contactes');
        if (rep.length) {
          inc('reponses');
          const n = ev.slice(0, ev.indexOf(rep[0])).filter(e => e.type === 'envoi').length; if (n) parEtape[n] = (parEtape[n] || 0) + 1;
        }
        if (rep.some(e => e.categorie === 'interesse' || e.categorie === 'question') || a('rdv')) inc('positives');
        if (a('rdv')) inc('rdv'); if (a('proposition')) inc('propositions'); if (a('gagne')) inc('gagnes');
      }
    }
    return { total, parPractice, parFonction, parEtape };
  }

  // Prépare les fiches brutes (voir SCHEMA.md) : identifiants, contacts sans source écartés, doublons retirés.
  function preparer(brut, practice, fichier) {
    const erreurs = [], ent = Object.assign({ missions: [], signaux: [], organigramme: [], sources: [] }, brut);
    ent.practice = slug(practice || brut.practice); ent.id = idEntreprise(ent.practice, fichier || brut.nom);
    if (!brut.nom) erreurs.push('nom manquant');
    const vus = new Set();
    ent.contacts = (brut.contacts || []).filter(c => {
      if (!c.prenom || !c.nom) { erreurs.push('contact sans nom complet'); return false; }
      if (!c.source) { erreurs.push(`${c.prenom} ${c.nom} : sans source`); return false; }
      const id = idContact(ent.id, c); if (vus.has(id)) { erreurs.push(`${c.prenom} ${c.nom} : doublon`); return false; }
      vus.add(id); return true;
    // Une adresse estimée se recalcule au moment d'écrire : on ne la conserve pas (recommandation CNIL d'octobre 2026).
    }).map(c => Object.assign({}, c, { id: idContact(ent.id, c) }, c.email_statut !== 'verifie' && c.email && calculerEmail(ent.email_format, c) ? { email: null, email_statut: 'inconnu' } : {}));
    return { ent, erreurs };
  }
  const configurer = c => Object.assign({}, CONFIG, c || {}, { modeles: Object.assign({}, CONFIG.modeles, c && c.modeles) });

  g.Moteur = { dejaAilleurs, ETATS_ANALYSE, analyseDe, analysesDe, dossier, avancement, civilite, appel, STATUTS, REPONSES, CONFIG, configurer, slug, idContact, calculerEmail, email, linkedin, plus, ecart, ouvre, plusOuvres, feries, vide, actifs, recalculer, ajouter, annuler, fusionner, signature, message, remplir, composer, ecritParClaude, preuve, paragraphes, accroche, demande, analyseAFaire, analyseAVerifier, messageCourt, TYPES, BRUIT, typer, actualites, urgence, COMPTES, compte, SOURCES, FREQUENCES, veilleDue, manques, planDuJour, etatEntreprise, bilan, preparer };
})(globalThis);
