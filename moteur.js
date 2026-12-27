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
    nom: '', fonction: '', telephone: '', email: '', agenda: '', cabinet: '',
    messagerie: 'gmail', nouveaux_par_jour: 10, max_par_entreprise: 2,
    // delai = jours ouvrés après l'étape précédente
    sequence: [
      { canal: 'email', delai: 0, modele: 'premier' },
      { canal: 'email', delai: 4, modele: 'relance' },
      { canal: 'linkedin', delai: 4, modele: 'linkedin' },
      { canal: 'email', delai: 7, modele: 'dernier' },
    ],
    modeles: {
      premier: { objet: '{entreprise} : {mission}', corps: 'Bonjour {prenom},\n\nJe travaille chez {cabinet} sur les sujets de croissance et de prix. En regardant {entreprise}, un sujet me paraît mériter un échange : {mission}.\n\nSeriez-vous disponible 20 minutes dans les deux prochaines semaines pour en parler ?\n\n{signature}' },
      relance: { objet: 'Re: {objet_precedent}', corps: 'Bonjour {prenom},\n\nJe reviens vers vous au sujet de mon précédent message sur : {mission}.\n\nSi le sujet est d\'actualité chez {entreprise}, je peux vous partager en 20 minutes la façon dont nous l\'abordons. Si une autre personne le porte, un nom me suffit.\n\n{signature}' },
      linkedin: { objet: '', corps: 'Bonjour {prenom}, je vous ai écrit récemment au sujet de : {mission}. Je serais heureux d\'échanger avec vous ici si c\'est plus simple. {nom_expediteur}, {cabinet}' },
      dernier: { objet: 'Re: {objet_precedent}', corps: 'Bonjour {prenom},\n\nJe ne veux pas encombrer votre boîte : ce sera mon dernier message sur ce sujet.\n\nSi {mission} devient une priorité pour {entreprise}, répondez simplement à ce mail et je me rendrai disponible.\n\n{signature}' },
      reponse: { objet: 'Re: {objet_precedent}', corps: 'Bonjour {prenom},\n\nMerci pour votre retour. {invitation}\n\n{signature}' },
    },
    mention: 'Vos coordonnées professionnelles proviennent de sources publiques. Si vous ne souhaitez plus recevoir de message de ma part, répondez « stop » et je ne vous écrirai plus.',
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
    return recalculer(Object.assign({}, recent, { evenements: [...m.values()], annules: [...new Set([...(a.annules || []), ...(b.annules || [])])] }), cfg);
  }

  // --- Messages ---
  function signature(cfg) {
    return [cfg.nom, [cfg.fonction, cfg.cabinet].filter(Boolean).join(', '), cfg.telephone].filter(Boolean).join('\n');
  }
  function message(etat, ent, c, doc, nomModele) {
    const cfg = etat.config, mission = (ent.missions || [])[0];
    let m = cfg.modeles[nomModele] || CONFIG.modeles[nomModele];
    if (nomModele === 'premier' && ent.mail_type && ent.mail_type.corps) m = ent.mail_type;
    const envois = actifs(doc).filter(e => e.type === 'envoi' && e.objet), prec = envois.length ? envois[0].objet.replace(/^(re\s*:\s*)+/i, '') : ent.nom;
    const titre = mission ? mission.titre : 'vos enjeux de prix et de croissance';
    const v = {
      prenom: c.prenom, nom: c.nom, civilite: c.civilite || '', poste: c.poste || '', entreprise: ent.nom, cabinet: cfg.cabinet,
      mission: titre, signature: signature(cfg), nom_expediteur: cfg.nom, objet_precedent: prec,
      invitation: cfg.agenda ? 'Vous pouvez choisir le créneau qui vous convient ici : ' + cfg.agenda : 'Quels créneaux vous conviendraient pour un échange de 20 minutes ?',
    };
    const remplir = t => String(t || '').replace(/\{(\w+)\}/g, (x, k) => k in v && (v[k] || !['cabinet', 'signature', 'nom_expediteur'].includes(k)) ? v[k] : x).replace(/[ \t]+\n/g, '\n').trim();
    let corps = remplir(m.corps);
    if (nomModele === 'premier' && cfg.mention && !corps.includes(cfg.mention)) corps += '\n\n' + cfg.mention;
    return { objet: remplir(m.objet), corps };
  }
  const manques = m => [...new Set((m.objet + ' ' + m.corps).match(/\{\w+\}|\[[^\]\n]{2,40}\]/g) || [])];

  // --- Plan du jour ---
  const POIDS_NIVEAU = { comex: 20, direction: 15, manager: 5 };
  const POIDS_FONCTION = { pricing: 15, commercial: 12, marketing: 10, strategie: 10, dg: 8, digital: 7, produit: 7, finance: 6, achats: 2 };
  function score(ent, c, mail) {
    return (4 - (ent.priorite || 2)) * 30 + (4 - (c.priorite || 2)) * 10 + (POIDS_NIVEAU[c.niveau] || 0) + (POIDS_FONCTION[c.fonction] || 0)
      + ({ verifie: 10, estime: 4 }[mail.statut] || 0) + ((ent.signaux || []).length ? 8 : 0);
  }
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
  function planDuJour(etat, jour) {
    const cfg = etat.config, actions = [], alertes = [], gagnees = new Set(), candidats = {};
    let dejaNouveaux = 0;
    for (const ent of etat.entreprises) for (const c of ent.contacts) {
      const d = etat.suivi[c.id]; if (!d) continue;
      if (d.statut === 'gagne') gagnees.add(ent.practice);
      const premier = actifs(d).find(e => e.type === 'envoi'); if (premier && premier.date === jour) dejaNouveaux++;
    }
    for (const ent of etat.entreprises) {
      const ee = etatEntreprise(etat, ent, jour);
      if (ee.rebonds >= 2 && !ee.formatConfirme) alertes.push({ ent, texte: `${ent.nom} : ${ee.rebonds} adresses rejetées, le format ${ent.email_format || ''} est sans doute faux.` });
      let meilleur = null;
      for (const c of ent.contacts) {
        const d = etat.suivi[c.id], st = d ? d.statut : 'a_contacter', mail = email(ent, c, d);
        if (d && d.prochaine && d.prochaine <= jour && !['gagne', 'perdu', 'stop'].includes(st)) {
          let type, titre, modele = null, canal = null;
          if (st === 'repondu') { type = 'reponse'; titre = 'Répondre et proposer un créneau'; modele = 'reponse'; canal = 'email'; }
          else if (st === 'rdv') { type = 'rdv'; titre = d.prochaine === jour ? 'Rendez-vous aujourd\'hui' : 'Noter la suite du rendez-vous'; }
          else if (st === 'proposition') { type = 'proposition'; titre = 'Relancer la proposition'; modele = 'reponse'; canal = 'email'; }
          else if (ee.engagee) continue; // un collègue a répondu : on ne relance pas les autres en parallèle
          else {
            const s = cfg.sequence[d.etape]; if (!s) continue;
            canal = s.canal === 'email' && !mail.adresse ? 'linkedin' : s.canal;
            modele = canal === 'linkedin' ? 'linkedin' : s.modele; type = 'relance';
            titre = d.email_invalide ? 'Adresse rejetée : passer par LinkedIn' : canal === 'linkedin' ? 'Écrire sur LinkedIn' : d.etape === cfg.sequence.length - 1 ? 'Dernier message' : 'Relancer par mail';
          }
          actions.push({ type, titre, modele, canal, ent, c, mail, retard: ecart(d.prochaine, jour), score: score(ent, c, mail) });
        } else if (st === 'a_contacter' && !(d && d.prochaine > jour) && !ee.engagee && !gagnees.has(ent.practice)
          && ee.enCours < (ee.formatConfirme ? cfg.max_par_entreprise : 1) && ee.dernierNouveau !== jour && !(ee.rebonds >= 2 && !ee.formatConfirme)) {
          const s = score(ent, c, mail);
          if (!meilleur || s > meilleur.score) meilleur = { type: 'nouveau', titre: mail.adresse ? 'Premier mail' : 'Premier contact LinkedIn', modele: mail.adresse ? 'premier' : 'linkedin', canal: mail.adresse ? 'email' : 'linkedin', ent, c, mail, retard: 0, score: s };
        }
      }
      if (meilleur) (candidats[ent.practice] = candidats[ent.practice] || []).push(meilleur);
    }
    // Nouveaux contacts : à tour de rôle entre practices, pour avancer vers un contrat dans chacune.
    let reste = Math.max(0, cfg.nouveaux_par_jour - dejaNouveaux);
    const files = Object.values(candidats); files.forEach(f => f.sort((a, b) => b.score - a.score || (a.c.id < b.c.id ? -1 : 1)));
    // La practice qui commence change chaque jour, sinon un petit quota servirait toujours les mêmes.
    const decal = files.length ? Math.floor(versMs(jour) / J) % files.length : 0;
    const tour = files.slice(decal).concat(files.slice(0, decal));
    if (ouvre(jour)) while (reste > 0 && tour.some(f => f.length)) for (const f of tour) if (f.length && reste > 0) { actions.push(f.shift()); reste--; }
    const ordre = { reponse: 0, rdv: 1, proposition: 2, relance: 3, nouveau: 4 };
    actions.sort((a, b) => ordre[a.type] - ordre[b.type] || (a.type === 'nouveau' ? 0 : b.retard - a.retard || b.score - a.score));
    return { jour, ouvre: ouvre(jour), actions, alertes, dejaNouveaux };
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
    }).map(c => Object.assign({}, c, { id: idContact(ent.id, c) }));
    return { ent, erreurs };
  }
  const configurer = c => Object.assign({}, CONFIG, c || {}, { modeles: Object.assign({}, CONFIG.modeles, c && c.modeles) });

  g.Moteur = { STATUTS, REPONSES, CONFIG, configurer, slug, idContact, calculerEmail, email, linkedin, plus, ecart, ouvre, plusOuvres, feries, vide, actifs, recalculer, ajouter, annuler, fusionner, signature, message, manques, planDuJour, etatEntreprise, bilan, preparer };
})(globalThis);
