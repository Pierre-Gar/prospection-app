(function () {
  'use strict';
  const M = Moteur, $ = s => document.querySelector(s), app = $('#app');
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const lien = u => /^https?:\/\//i.test(u || '') ? esc(u) : '#';
  const pad = n => String(n).padStart(2, '0');
  const auj = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const court = d => d ? new Date(d.slice(0, 10) + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(d.slice(0, 4) !== auj().slice(0, 4) ? { year: 'numeric' } : {}) }) : '';
  const garder = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };
  const retrouver = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const VUES = { jour: 'Aujourd\'hui', entreprises: 'Entreprises', suivi: 'Suivi', resultats: 'Résultats', reglages: 'Réglages' };
  const S = { vue: 'jour', sel: null, q: '', practice: '', statut: '', prio: '', max: 60, brouillons: {} };
  let depot, etat, parId = new Map(), dernierChargement = 0;

  // --- Données ---
  function assembler(d) {
    if (d.practices) etat = { practices: d.practices, entreprises: d.entreprises };
    etat.suivi = d.suivi; etat.config = M.configurer(d.config); etat.ajouts = d.ajouts; depot.config = etat.config;
    parId = new Map();
    for (const e of etat.entreprises) {
      e.contacts = e.contacts.filter(c => !c.ajoute); parId.set(e.id, { ent: e });
    }
    for (const [id, a] of Object.entries(etat.ajouts || {})) { const x = parId.get(a.entreprise); if (x && !x.ent.contacts.some(c => c.id === id)) x.ent.contacts.push({ ...a.contact, id, ajoute: true }); }
    for (const e of etat.entreprises) for (const c of e.contacts) parId.set(c.id, { ent: e, c });
    dernierChargement = Date.now();
  }
  const nomPractice = s => (etat.practices.find(p => p.slug === s) || {}).nom || s;
  const suivi = id => etat.suivi[id];
  function sauver(id, doc) { etat.suivi[id] = doc; depot.enregistrer('suivi/' + parId.get(id).ent.practice + '.json', id, doc); }
  function noter(id, evt, texte) {
    const avant = suivi(id), r = M.ajouter(avant, { date: auj(), ...evt }, etat.config);
    if (evt.type === 'envoi') delete S.brouillons[id];
    sauver(id, r.doc);
    toast(texte || 'Enregistré', () => { sauver(id, M.annuler(suivi(id), r.evenement.id, etat.config)); S.sel = id; rendre(); });
  }

  // --- Connexion ---
  function connexion(erreur) {
    $('header').hidden = true;
    app.innerHTML = `<div class="centre"><h1>Prospection</h1><p>Connectez-vous avec un jeton GitHub limité à votre dépôt privé. Il reste dans ce navigateur et n'est envoyé qu'à GitHub.</p>
      ${erreur ? `<p class="alerte">${esc(erreur)}</p>` : ''}
      <form id="connexion"><label>Dépôt privé<input id="depot" value="${esc(retrouver('prospection.depot') || 'Pierre-Gar/prospection-sk')}" autocomplete="off" required></label>
      <label>Jeton GitHub<input id="jeton" type="password" autocomplete="current-password" placeholder="github_pat_…" required></label>
      <p class="rang"><button class="principal">Se connecter</button></p></form>
      <h2>Créer le jeton (une seule fois)</h2>
      <p><a target="_blank" rel="noopener" href="https://github.com/settings/personal-access-tokens/new?name=Prospection&description=Outil+de+prospection&expires_in=366&contents=write">Ouvrir la page de création sur GitHub</a>. Dans « Repository access », choisissez « Only select repositories » puis <b>prospection-sk</b>. Vérifiez que « Contents » est sur « Read and write », puis générez et copiez le jeton.</p></div>`;
  }
  async function ouvrir(jeton, nom) {
    app.innerHTML = '<p class="centre">Ouverture du dépôt…</p>';
    depot = new Depot(jeton, nom); depot.surEtat = etatSync;
    try {
      await depot.verifier();
      const d = await depot.charger((n, t) => { app.innerHTML = `<p class="centre">Lecture des données : ${n} fichiers sur ${t}</p>`; });
      garder('prospection.jeton', jeton); garder('prospection.depot', nom);
      assembler(d); $('header').hidden = false; etatSync('ok');
      if (!etat.config.nom || !etat.config.cabinet) S.vue = 'reglages';
      rendre();
    } catch (e) { if (e.code === 401) garder('prospection.jeton', null); connexion(e.message); }
  }
  function etatSync(s, m) { $('#sync').textContent = { ok: 'Enregistré', attente: 'Modifié…', envoi: 'Enregistrement…', erreur: 'Non enregistré : ' + (m || '') + ' Nouvel essai dans 15 s' }[s]; $('#sync').classList.toggle('rouge', s === 'erreur'); }
  async function recharger() {
    if (depot.enAttente()) await depot.vider();
    if (depot.enAttente()) return;
    try { const d = await depot.chargerSuivi(); if (depot.enAttente()) return; assembler(d); if (!app.contains(document.activeElement) || document.activeElement.tagName === 'BUTTON') rendre(); etatSync('ok'); } catch (e) { etatSync('erreur', e.message); }
  }

  // --- Rendu ---
  let minuteurToast;
  function toast(t, annuler) {
    const el = $('#toast'); el.textContent = t; el.hidden = false;
    if (annuler) { const b = document.createElement('button'); b.className = 'lien'; b.textContent = 'Annuler'; b.onclick = () => { el.hidden = true; annuler(); }; el.append(b); }
    clearTimeout(minuteurToast); minuteurToast = setTimeout(() => el.hidden = true, 8000);
  }
  function rendre() {
    const y = $('.liste') && $('.liste').dataset.vue === S.vue ? $('.liste').scrollTop : 0;
    $('nav').innerHTML = Object.entries(VUES).map(([k, v]) => `<button data-a="vue" data-v="${k}" ${S.vue === k ? 'aria-current="page"' : ''}>${v}</button>`).join('');
    app.innerHTML = { jour: vueJour, entreprises: vueEntreprises, suivi: vueSuivi, resultats: vueResultats, reglages: vueReglages }[S.vue]();
    if ($('.liste')) $('.liste').scrollTop = y;
  }
  const deux = (liste, pan) => `<div class="deux ${S.sel ? 'ouvert' : ''}"><section class="liste" data-vue="${S.vue}">${liste}</section><section class="panneau">${pan}</section></div>`;
  const ligne = (id, a, b, c, d) => `<button class="ligne" data-a="choisir" data-id="${esc(id)}" ${S.sel === id ? 'aria-current="true"' : ''}><b>${esc(a)}</b><span>${esc(b)}</span><span>${esc(c)}</span><span>${esc(d || '')}</span></button>`;
  const panneau = () => { const x = parId.get(S.sel); return !x ? '' : x.c ? panContact(x.ent, x.c) : panEntreprise(x.ent); };

  function vueJour() {
    const p = M.planDuJour(etat, auj()), g = { reponse: 'Réponses à traiter', rdv: 'Rendez-vous', proposition: 'Propositions', relance: 'Relances', nouveau: 'Nouveaux contacts' };
    if ((!S.sel || !parId.has(S.sel)) && p.actions.length && innerWidth > 820) S.sel = p.actions[0].c.id;
    let h = `<h1>${p.actions.length ? p.actions.length + (p.actions.length > 1 ? ' actions' : ' action') + ' aujourd\'hui' : 'Rien à faire aujourd\'hui'}</h1><p class="doux">${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}${p.ouvre ? '' : ', jour non ouvré : pas de nouveau contact'}${p.dejaNouveaux ? `, ${p.dejaNouveaux} premier(s) contact(s) déjà fait(s)` : ''}</p>`;
    h += p.alertes.map(a => `<div class="alerte">${esc(a.texte)} <button class="lien" data-a="choisir" data-id="${esc(a.ent.id)}">Voir</button></div>`).join('');
    if (!p.actions.length && !etat.entreprises.some(e => e.contacts.length)) h += '<p>Aucun contact n\'est encore chargé. Ajoutez-en depuis une fiche entreprise.</p>';
    for (const t in g) { const l = p.actions.filter(a => a.type === t); if (l.length) h += `<h2>${g[t]}</h2>` + l.map(a => ligne(a.c.id, `${a.c.prenom} ${a.c.nom}`, a.retard > 0 ? 'retard ' + a.retard + ' j' : '', `${a.c.poste || ''}, ${a.ent.nom}`, (suivi(a.c.id) || {}).gmail ? 'brouillon Gmail' : (suivi(a.c.id) || {}).brouillon ? 'texte prêt' : '')).join(''); }
    return deux(h, panneau());
  }
  function filtres(statuts) {
    return `<div class="filtres"><input id="q" type="search" placeholder="Nom, poste, secteur…" value="${esc(S.q)}" aria-label="Rechercher"><select data-f="practice" aria-label="Practice"><option value="">Toutes les practices</option>${etat.practices.map(p => `<option value="${esc(p.slug)}" ${S.practice === p.slug ? 'selected' : ''}>${esc(p.nom)}</option>`).join('')}</select>${statuts
      ? `<select data-f="statut" aria-label="Statut"><option value="">Tous les statuts</option>${Object.entries(M.STATUTS).filter(([k]) => k !== 'a_contacter').map(([k, v]) => `<option value="${k}" ${S.statut === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`
      : `<select data-f="prio" aria-label="Priorité"><option value="">Toutes priorités</option>${[1, 2, 3].map(n => `<option ${+S.prio === n ? 'selected' : ''} value="${n}">Priorité ${n}</option>`).join('')}</select>`}</div>`;
  }
  const cherche = (...t) => !S.q || M.slug(t.join(' ')).includes(M.slug(S.q));
  const suite = l => l.length > S.max ? `<p class="rang filtres"><button data-a="plus">Afficher plus (${l.length - S.max})</button></p>` : '';
  function vueEntreprises() {
    const l = etat.entreprises.filter(e => (!S.practice || e.practice === S.practice) && (!S.prio || (e.priorite || 2) === +S.prio) && (cherche(e.nom, e.secteur) || e.contacts.some(c => cherche(c.prenom, c.nom, c.poste)))).sort((a, b) => (a.priorite || 2) - (b.priorite || 2) || a.nom.localeCompare(b.nom, 'fr'));
    return deux(`<h1>${l.length} entreprise${l.length > 1 ? "s" : ""}</h1>${filtres(false)}` + l.slice(0, S.max).map(e => { const n = e.contacts.filter(c => suivi(c.id) && M.actifs(suivi(c.id)).length).length; return ligne(e.id, e.nom, 'P' + (e.priorite || 2), `${nomPractice(e.practice)}${e.secteur ? ', ' + e.secteur : ''}`, `${n}/${e.contacts.length} suivis`); }).join('') + suite(l), panneau() || '<p class="doux">Choisissez une entreprise.</p>');
  }
  function vueSuivi() {
    const l = Object.entries(etat.suivi).filter(([id, d]) => { const x = parId.get(id); return x && x.c && M.actifs(d).length && (!S.practice || x.ent.practice === S.practice) && (!S.statut || d.statut === S.statut) && cherche(x.c.prenom, x.c.nom, x.c.poste, x.ent.nom); }).sort((a, b) => (b[1].maj || 0) - (a[1].maj || 0));
    return deux(`<h1>${l.length} contact${l.length > 1 ? "s suivis" : " suivi"}</h1>${filtres(true)}` + l.slice(0, S.max).map(([id, d]) => { const x = parId.get(id); return ligne(id, `${x.c.prenom} ${x.c.nom}`, M.STATUTS[d.statut], x.ent.nom, d.prochaine ? 'suite ' + court(d.prochaine) : ''); }).join('') + suite(l), panneau() || '<p class="doux">Les contacts apparaissent ici dès le premier message noté.</p>');
  }

  function panEntreprise(e) {
    const enfants = n => e.organigramme.filter(o => (o.rattache_a || null) === n), noms = new Set(e.organigramme.map(o => o.nom)), vus = new Set();
    const arbre = l => l.length ? `<ul class="arbre">${l.filter(o => !vus.has(o.nom) && vus.add(o.nom)).map(o => `<li><b>${esc(o.nom)}</b> <span class="doux">${esc(o.poste)}</span>${arbre(enfants(o.nom))}</li>`).join('')}</ul>` : '';
    const infos = [['Secteur', e.secteur], ['Siège', e.siege], ['Chiffre d\'affaires', e.ca], ['Effectif', e.effectif], ['Standard', e.standard]].filter(x => x[1]);
    return `<button class="retour" data-a="fermer">Retour à la liste</button><h1>${esc(e.nom)}</h1><p><span class="puce">${esc(nomPractice(e.practice))}</span> <span class="puce">Priorité ${e.priorite || 2}</span> ${e.site ? `<a target="_blank" rel="noopener" href="${lien(e.site)}">Site</a>` : ''}</p>
      ${infos.length ? `<p class="doux">${infos.map(x => esc(x[0] + ' : ' + x[1])).join('. ')}</p>` : ''}${e.pourquoi ? `<h2>Pourquoi maintenant</h2><p>${esc(e.pourquoi)}</p>` : ''}
      ${e.signaux.length ? `<h2>Actualité</h2>${e.signaux.map(s => `<p>${esc(s.date || '')} ${esc(s.texte)} ${s.source ? `<a target="_blank" rel="noopener" href="${lien(s.source)}">source</a>` : ''}</p>`).join('')}` : ''}
      <h2>Missions à proposer</h2>${e.missions.map(m => `<div class="bloc"><b>${esc(m.titre)}</b><p>${esc(m.description)}</p>${m.partner ? `<p class="doux">Partner : ${esc(m.partner)}</p>` : ''}</div>`).join('') || '<p class="doux">Aucune pour l\'instant.</p>'}
      <h2>${e.contacts.length} contacts</h2>${e.contacts.map(c => ligne(c.id, `${c.prenom} ${c.nom}`, M.STATUTS[(suivi(c.id) || {}).statut || 'a_contacter'], c.poste || '')).join('')}
      <details><summary>Ajouter un contact</summary><form id="ajout" data-ent="${esc(e.id)}"><div class="grille"><label>Prénom<input name="prenom" required></label><label>Nom<input name="nom" required></label><label>Poste<input name="poste" required></label><label>Email<input name="email" type="email"></label><label>LinkedIn<input name="linkedin" type="url"></label><label>Téléphone<input name="telephone"></label></div><p><button class="principal">Ajouter</button></p></form></details>
      <h2>Organigramme</h2>${arbre(e.organigramme.filter(o => !o.rattache_a || !noms.has(o.rattache_a))) || '<p class="doux">Non trouvé publiquement.</p>'}
      <h2>Format des adresses</h2><p>${e.email_format ? esc(e.email_format) + ' (' + ({ verifie: 'vérifié', estime: 'estimé' }[e.email_format_statut] || 'à vérifier') + ')' : 'Inconnu : les contacts passent par LinkedIn.'}</p>
      ${e.sources.length ? `<h2>Sources</h2>${e.sources.map(s => `<p><a target="_blank" rel="noopener" href="${lien(s)}">${esc(s)}</a></p>`).join('')}` : ''}`;
  }

  function actionDe(id) { return M.planDuJour(etat, auj()).actions.find(a => a.c.id === id); }
  function etapeDe(ent, c) {
    const a = actionDe(c.id); if (a) return a;
    const d = suivi(c.id) || M.vide(), mail = M.email(ent, c, d), s = etat.config.sequence[d.etape];
    if (['repondu', 'rdv', 'proposition'].includes(d.statut)) return { modele: 'reponse', canal: 'email', mail };
    if (['gagne', 'perdu', 'stop'].includes(d.statut) || !s) return { mail };
    const canal = s.canal === 'email' && !mail.adresse ? 'linkedin' : s.canal; return { canal, modele: canal === 'linkedin' ? 'linkedin' : s.modele, mail, attente: d.prochaine };
  }
  function brouillon(ent, c, a) {
    const d = suivi(c.id); if (S.brouillons[c.id]) return S.brouillons[c.id];
    return (d && d.brouillon && d.brouillon.objet != null && (!d.brouillon.canal || d.brouillon.canal === a.canal)) ? { objet: d.brouillon.objet, corps: d.brouillon.corps } : M.message(etat, ent, c, d, a.modele);
  }
  function urlMessagerie(to, m) {
    const e = encodeURIComponent, t = etat.config.messagerie;
    if (t === 'outlook') return `https://outlook.office.com/mail/deeplink/compose?to=${e(to)}&subject=${e(m.objet)}&body=${e(m.corps)}`;
    if (t === 'autre') return `mailto:${e(to)}?subject=${e(m.objet)}&body=${e(m.corps)}`;
    return `https://mail.google.com/mail/?view=cm&fs=1&to=${e(to)}&su=${e(m.objet)}&body=${e(m.corps)}`;
  }
  function promptClaude(ent, c, m, genre) {
    const cfg = etat.config, mission = ent.missions.map(x => `- ${x.titre} : ${x.description}`).join('\n'), sig = ent.signaux.map(s => `- ${s.date || ''} ${s.texte} (${s.source || 'sans source'})`).join('\n');
    const base = `Entreprise : ${ent.nom} (${ent.secteur || ''}). ${ent.pourquoi || ''}\nInterlocuteur : ${c.prenom} ${c.nom}, ${c.poste || ''}\nMissions possibles :\n${mission}\n${sig ? 'Actualité :\n' + sig + '\n' : ''}Je suis ${cfg.nom}, ${cfg.fonction}, ${cfg.cabinet}.\n`;
    if (genre === 'rdv') return `Prépare mon rendez-vous de prospection de conseil, en français, sur une page : ce qu'il faut savoir sur l'entreprise (cherche l'actualité récente et cite tes sources), 3 hypothèses de valeur, 6 questions à poser, objections probables et réponses, prochaine étape à obtenir.\n\n${base}`;
    if (genre === 'appel') return `Écris un script d'appel de 45 secondes en français, puis les réponses aux 4 objections les plus probables. N'invente aucun fait.\n\n${base}`;
    return `Réécris ce mail de prospection en français : moins de 110 mots, une accroche précise liée à l'entreprise ou au poste, une seule question à la fin. N'invente aucun fait ni aucune référence client. Garde la signature et la phrase d'opposition. Donne seulement l'objet puis le corps.\n\n${base}\nMail actuel :\nObjet : ${m.objet}\n${m.corps}`;
  }
  const urlClaude = p => 'https://claude.ai/new?q=' + encodeURIComponent(p);
  function urlAgenda(ent, c, quand) {
    const f = d => d.toISOString().replace(/[-:]|\.\d+/g, ''), a = new Date(quand), b = new Date(+a + 30 * 6e4);
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(`${ent.nom} : échange avec ${c.prenom} ${c.nom}`) + `&dates=${f(a)}/${f(b)}`;
  }
  function panContact(ent, c) {
    const d = suivi(c.id) || M.vide(), a = etapeDe(ent, c), st = d.statut, li = M.linkedin(ent, c), mail = a.mail;
    let h = `<button class="retour" data-a="fermer">Retour à la liste</button>${a.titre ? `<p class="doux">${esc(a.titre)}</p>` : a.attente ? `<p class="doux">Prochaine étape le ${court(a.attente)}</p>` : ''}
      <h1>${esc(c.prenom)} ${esc(c.nom)}</h1><p>${esc(c.poste || '')}, <button class="lien" data-a="fiche" data-id="${esc(ent.id)}">${esc(ent.nom)}</button> <span class="puce">${M.STATUTS[st]}</span></p>
      <p class="rang"><a class="bouton" target="_blank" rel="noopener" href="${esc(li.url)}">${li.profil ? 'Profil LinkedIn' : 'Chercher sur LinkedIn'}</a>${c.telephone || ent.standard ? `<a class="bouton" href="tel:${esc((c.telephone || ent.standard).replace(/[^\d+]/g, ''))}">${esc(c.telephone || ent.standard + ' (standard)')}</a>` : ''}
      <a class="bouton" target="_blank" rel="noopener" href="${esc(urlClaude(promptClaude(ent, c, null, st === 'rdv' ? 'rdv' : 'appel')))}">${st === 'rdv' ? 'Préparer le rendez-vous avec Claude' : 'Script d\'appel avec Claude'}</a></p>`;
    if (d.rdv) h += `<div class="bloc"><b>Rendez-vous le ${esc(new Date(d.rdv).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }))}</b><p><a target="_blank" rel="noopener" href="${esc(urlAgenda(ent, c, d.rdv))}">Ajouter à Google Agenda</a></p></div>`;
    if (a.modele) {
      const m = brouillon(ent, c, a), mq = M.manques(m), li2 = a.canal === 'linkedin';
      h += `<h2>${li2 ? 'Message LinkedIn' : 'Mail'}</h2>${mq.length ? `<div class="alerte">À compléter avant l'envoi : ${esc(mq.join(', '))}</div>` : ''}${d.gmail ? '<p class="puce">Brouillon prêt dans votre boîte Gmail</p>' : ''}
        ${li2 ? '' : `<label>À ${mail.statut === 'estime' ? '(adresse estimée)' : mail.statut === 'verifie' ? '(adresse vérifiée)' : mail.statut === 'invalide' ? '(adresse rejetée, à corriger)' : '(adresse inconnue)'}<input id="adresse" type="email" value="${esc(mail.adresse || '')}" data-id="${esc(c.id)}"></label><label>Objet<input id="objet" value="${esc(m.objet)}" data-id="${esc(c.id)}"></label>`}
        <label>Message<textarea id="corps" data-id="${esc(c.id)}">${esc(m.corps)}</textarea></label>
        <p class="rang">${li2 ? `<button class="principal" data-a="copier">Copier le message</button>` : `<a class="bouton principal" id="ouvrirMail" target="_blank" rel="noopener" href="${esc(mail.adresse ? urlMessagerie(mail.adresse, m) : '#')}">${{ gmail: 'Ouvrir dans Gmail', outlook: 'Ouvrir dans Outlook' }[etat.config.messagerie] || 'Ouvrir ma messagerie'}</a><button data-a="copier">Copier</button>`}
        <button data-a="envoye" data-canal="${a.canal}">Je l'ai envoyé</button>
        <a class="bouton" id="perso" target="_blank" rel="noopener" href="${esc(urlClaude(promptClaude(ent, c, m)))}">Personnaliser avec Claude</a><button class="lien" data-a="modele">Revenir au modèle</button></p>`;
    }
    h += '<h2>Que s\'est-il passé ?</h2>';
    if (['gagne', 'perdu', 'stop'].includes(st)) h += st === 'stop' ? '<p>Cette personne ne souhaite plus être contactée. Elle ne sera plus jamais proposée.</p>' : '<p class="rang"><button data-a="evt" data-t="reprendre">Reprendre le suivi</button></p>';
    else h += `<div class="rang">${Object.entries(M.REPONSES).map(([k, v]) => `<button data-a="reponse" data-c="${k}">${v}</button>`).join('')}</div>
      <div class="rang"><button data-a="demander" data-t="rdv">Rendez-vous pris</button><button data-a="evt" data-t="proposition">Proposition envoyée</button><button data-a="evt" data-t="gagne">Contrat gagné</button><button data-a="evt" data-t="perdu">Sans suite</button><button data-a="evt" data-t="rebond">Adresse rejetée</button><button data-a="demander" data-t="reporter">Reporter</button></div>`;
    h += `<div id="saisie"></div><label>Note ou texte de la réponse reçue<input id="note" placeholder="Entrée pour enregistrer" data-id="${esc(c.id)}"></label>`;
    const ev = M.actifs(d).slice().sort((x, y) => (y.ts || 0) - (x.ts || 0));
    const nomEvt = e => ({ envoi: e.canal === 'linkedin' ? 'Message LinkedIn envoyé' : 'Mail envoyé', reponse: 'Réponse : ' + (M.REPONSES[e.categorie] || ''), rebond: 'Adresse rejetée', email_corrige: 'Adresse corrigée', rdv: 'Rendez-vous fixé au ' + court(e.quand), proposition: 'Proposition envoyée', gagne: 'Contrat gagné', perdu: 'Sans suite', stop: 'Ne plus contacter', reporter: 'Reporté au ' + court(e.jusqu), reprendre: 'Suivi repris', note: 'Note' }[e.type] || e.type);
    if (ev.length) h += `<h2>Historique</h2><ul class="journal">${ev.map(e => `<li><b>${esc(nomEvt(e))}</b> <span class="doux">${court(e.date)}${e.objet ? ', ' + esc(e.objet) : ''}${e.par === 'claude' ? ', noté par Claude' : ''}</span> <button class="lien" data-a="annuler" data-e="${esc(e.id)}">Annuler</button>${e.texte ? `<p>${esc(e.texte)}</p>` : ''}</li>`).join('')}</ul>`;
    if (c.source) h += `<p class="doux">Source : ${/^https?:/.test(c.source) ? `<a target="_blank" rel="noopener" href="${lien(c.source)}">${esc(c.source.slice(0, 70))}</a>` : esc(c.source)}${c.vu_le ? ', vu en ' + esc(c.vu_le) : ''}</p>`;
    return h;
  }

  function vueResultats() {
    const b = M.bilan(etat), pc = (x, y) => y ? Math.round(100 * x / y) + ' %' : '–';
    const tab = (titre, l) => `<div class="scroll"><table><tr><th>${titre}</th><th>Contactés</th><th>Réponses</th><th>Taux</th><th>Positives</th><th>Rendez-vous</th><th>Propositions</th><th>Contrats</th></tr>${l.map(x => `<tr><td>${esc(x.nom)}</td><td>${x.contactes} / ${x.contacts}</td><td>${x.reponses}</td><td>${pc(x.reponses, x.contactes)}</td><td>${x.positives}</td><td>${x.rdv}</td><td>${x.propositions}</td><td>${x.gagnes}</td></tr>`).join('')}</table></div>`;
    const ps = Object.values(b.parPractice), ok = ps.filter(p => p.gagnes).length, et = Object.entries(b.parEtape);
    return `<div class="page"><h1>${ok} practice${ok > 1 ? 's' : ''} sur ${ps.length} avec un contrat</h1><p class="doux">Objectif : un contrat dans chaque practice.</p>
      <div class="objectifs">${ps.map(p => `<div class="${p.gagnes ? 'fait' : ''}"><b>${esc(p.nom)}</b><span class="doux">${p.gagnes ? 'Contrat gagné' : p.propositions ? 'Proposition en cours' : p.rdv ? p.rdv + ' rendez-vous' : p.positives ? p.positives + ' réponse(s) positive(s)' : p.contactes ? p.contactes + ' contacté(s)' : 'Pas commencé'}</span></div>`).join('')}</div>
      <h2>Par practice</h2>${tab('Practice', [...ps, b.total])}<h2>Par fonction</h2>${tab('Fonction', Object.values(b.parFonction).filter(x => x.contactes)) }
      ${et.length ? `<h2>Quel message fait répondre</h2><p>${et.map(([n, v]) => `Après ${n} message${n > 1 ? 's' : ''} : ${v} réponse${v > 1 ? 's' : ''}`).join('. ')}.</p>` : ''}
      <p class="rang"><button data-a="csv">Exporter tous les contacts (CSV)</button></p></div>`;
  }
  function vueReglages() {
    const c = etat.config, ch = (k, l, t = 'text', x = '') => `<label>${l}<input name="${k}" type="${t}" value="${esc(c[k])}" ${x}></label>`;
    return `<div class="page reglages"><h1>Réglages</h1>${!c.nom || !c.cabinet ? '<div class="alerte">Renseignez votre nom et votre cabinet : ils servent de signature dans tous les messages.</div>' : ''}<form id="reglages"><h2>Vous</h2><div class="grille">${ch('nom', 'Prénom et nom', 'text', 'required')}${ch('fonction', 'Fonction')}${ch('cabinet', 'Cabinet', 'text', 'required')}${ch('telephone', 'Téléphone')}${ch('email', 'Email d\'envoi', 'email')}${ch('agenda', 'Lien de prise de rendez-vous', 'url')}</div>
      <h2>Rythme</h2><div class="grille">${ch('nouveaux_par_jour', 'Nouveaux contacts par jour', 'number', 'min="0" max="40" required')}${ch('max_par_entreprise', 'Personnes en parallèle par entreprise', 'number', 'min="1" max="5" required')}<label>Messagerie<select name="messagerie">${[['gmail', 'Gmail'], ['outlook', 'Outlook en ligne'], ['autre', 'Application de l\'ordinateur']].map(([k, v]) => `<option value="${k}" ${c.messagerie === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div>
      <h2>Séquence</h2><p class="doux">Jours ouvrés d'attente après l'étape précédente.</p><div class="grille">${c.sequence.map((s, i) => i ? `<label>${i + 1}. ${{ relance: 'Relance par mail', linkedin: 'Message LinkedIn', dernier: 'Dernier mail' }[s.modele] || s.modele}<input name="delai${i}" type="number" min="1" max="60" value="${s.delai}" required></label>` : '').join('')}</div>
      <h2>Modèles de messages</h2><p class="doux">Le premier mail vient de la fiche entreprise. Jetons : {prenom} {nom} {poste} {entreprise} {mission} {cabinet} {signature} {objet_precedent} {invitation}.</p>${['relance', 'linkedin', 'dernier', 'reponse'].map(k => `<label>${{ relance: 'Relance', linkedin: 'LinkedIn', dernier: 'Dernier mail', reponse: 'Réponse à un intéressé' }[k]}<textarea name="m_${k}">${esc(c.modeles[k].corps)}</textarea></label>`).join('')}
      <label>Phrase d'information et d'opposition (ajoutée au premier mail)<input name="mention" value="${esc(c.mention)}" required></label>
      <p class="rang"><button class="principal">Enregistrer</button><button type="button" data-a="deconnecter">Se déconnecter de cet appareil</button></p></form></div>`;
  }

  // --- Actions ---
  function majLiens(id) {
    const x = parId.get(id), m = S.brouillons[id] || brouillon(x.ent, x.c, etapeDe(x.ent, x.c)), ad = $('#adresse') && $('#adresse').value.trim();
    if ($('#ouvrirMail')) $('#ouvrirMail').href = ad ? urlMessagerie(ad, m) : '#'; if ($('#perso')) $('#perso').href = urlClaude(promptClaude(x.ent, x.c, m));
  }
  let minuteurBrouillon;
  const enAttente = new Map();
  function viderBrouillons() { clearTimeout(minuteurBrouillon); for (const [id, b] of enAttente) sauver(id, { ...(suivi(id) || M.vide()), brouillon: b, maj: Date.now() }); enAttente.clear(); }
  app.addEventListener('input', e => {
    const t = e.target, id = t.dataset.id;
    if (t.id === 'corps' || t.id === 'objet') {
      const x = parId.get(id), a = etapeDe(x.ent, x.c);
      const b = S.brouillons[id] = { objet: $('#objet') ? $('#objet').value : '', corps: $('#corps').value }; majLiens(id);
      enAttente.set(id, { ...b, canal: a.canal }); clearTimeout(minuteurBrouillon); minuteurBrouillon = setTimeout(viderBrouillons, 2500);
    } else if (t.id === 'adresse') majLiens(id);
    else if (t.id === 'q') { S.q = t.value; S.max = 60; const p = t.selectionStart; rendre(); $('#q').focus(); $('#q').setSelectionRange(p, p); }
  });
  app.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.f) { S[t.dataset.f] = t.value; S.max = 60; rendre(); }
    else if (t.id === 'adresse' && t.value.trim() && t.checkValidity()) {
      const id = t.dataset.id, x = parId.get(id), v = t.value.trim(); if (v === M.email(x.ent, x.c, suivi(id)).adresse) return;
      etat.suivi[id] = { ...(suivi(id) || M.vide()), email: v }; noter(id, { type: 'email_corrige', texte: v }, 'Adresse corrigée'); setTimeout(rendre, 200);
    }
  });
  app.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'note' && e.target.value.trim()) { e.preventDefault(); noter(e.target.dataset.id, { type: 'note', texte: e.target.value.trim() }, 'Note enregistrée'); rendre(); } });
  app.addEventListener('submit', e => {
    e.preventDefault(); const f = e.target, v = n => f.elements[n].value.trim();
    if (f.id === 'connexion') ouvrir($('#jeton').value.trim(), $('#depot').value.trim().replace(/^https:\/\/github\.com\/|\.git$|\/$/g, ''));
    else if (f.id === 'saisieDate') { const t = f.dataset.t, q = f.elements.quand.value; if (t === 'rdv') noter(S.sel, { type: 'rdv', quand: q }, 'Rendez-vous enregistré'); else if (t === 'reporter') noter(S.sel, { type: 'reporter', jusqu: q }, 'Reporté'); else noter(S.sel, { type: 'reponse', categorie: t, retour: q || null, ...texteNote() }, 'Réponse enregistrée'); rendre(); }
    else if (f.id === 'ajout') {
      const ent = parId.get(f.dataset.ent).ent, c = { prenom: v('prenom'), nom: v('nom'), poste: v('poste'), email: v('email') || null, email_statut: v('email') ? 'verifie' : 'inconnu', linkedin: v('linkedin') || null, telephone: v('telephone') || null, source: 'Ajout manuel', vu_le: auj().slice(0, 7), priorite: 1 }, id = M.idContact(ent.id, c);
      if (parId.has(id)) return toast('Ce contact existe déjà');
      etat.ajouts[id] = { entreprise: ent.id, contact: c }; depot.enregistrer('suivi/ajouts.json', id, etat.ajouts[id]);
      ent.contacts.push({ ...c, id, ajoute: true }); parId.set(id, { ent, c: ent.contacts.at(-1) }); S.sel = id; rendre(); toast('Contact ajouté');
    } else if (f.id === 'reglages') {
      const c = etat.config, n = { ...c };
      for (const k of ['nom', 'fonction', 'cabinet', 'telephone', 'email', 'agenda', 'messagerie', 'mention']) n[k] = v(k);
      n.nouveaux_par_jour = +v('nouveaux_par_jour'); n.max_par_entreprise = +v('max_par_entreprise');
      n.sequence = c.sequence.map((s, i) => i ? { ...s, delai: +v('delai' + i) } : s);
      n.modeles = { ...c.modeles }; for (const k of ['relance', 'linkedin', 'dernier', 'reponse']) n.modeles[k] = { ...c.modeles[k], corps: v('m_' + k) };
      etat.config = depot.config = n; for (const k in n) depot.enregistrer('suivi/config.json', k, n[k]); toast('Réglages enregistrés'); rendre();
    }
  });
  const texteNote = () => { const t = $('#note') && $('#note').value.trim(); return t ? { texte: t } : {}; };
  function suivant(id) { // après un envoi, passer à l'action suivante de la journée
    if (S.vue !== 'jour') return rendre();
    const l = ordreAvant.filter(x => x !== id), i = ordreAvant.indexOf(id), reste = new Set(M.planDuJour(etat, auj()).actions.map(a => a.c.id));
    S.sel = innerWidth > 820 ? l.slice(Math.max(0, i)).concat(l).find(x => reste.has(x)) || null : null; rendre(); if ($('.panneau')) $('.panneau').scrollTop = 0;
  }
  let ordreAvant = [];
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-a]'); if (!b) { if (e.target.id === 'ouvrirMail' && e.target.getAttribute('href') === '#') { e.preventDefault(); toast('Indiquez d\'abord une adresse'); } return; }
    const a = b.dataset.a, id = S.sel; viderBrouillons();
    if (a === 'vue') { S.vue = b.dataset.v; S.sel = null; S.max = 60; rendre(); scrollTo(0, 0); }
    else if (a === 'choisir' || a === 'fiche') { S.sel = b.dataset.id; const x = parId.get(S.sel); if (!x.c && S.vue === 'jour') S.vue = 'entreprises'; rendre(); $('.panneau').scrollTop = 0; if (innerWidth <= 820) scrollTo(0, 0); }
    else if (a === 'fermer') { S.sel = null; rendre(); }
    else if (a === 'plus') { S.max += 200; rendre(); }
    else if (a === 'recharger') recharger();
    else if (a === 'copier') { try { await navigator.clipboard.writeText($('#corps').value); toast('Message copié'); } catch (x) { $('#corps').select(); toast('Sélectionné : copiez avec Ctrl ou Cmd + C'); } }
    else if (a === 'envoye') {
      const m = { objet: $('#objet') ? $('#objet').value : '', corps: $('#corps').value }, mq = M.manques(m); if (mq.length) return toast('À compléter : ' + mq.join(', '));
      ordreAvant = M.planDuJour(etat, auj()).actions.map(x => x.c.id);
      noter(id, { type: 'envoi', canal: b.dataset.canal, objet: m.objet, texte: m.corps }, 'Envoi noté'); const d = { ...suivi(id) }; delete d.gmail; sauver(id, d); suivant(id);
    } else if (a === 'modele') { delete S.brouillons[id]; const d = { ...(suivi(id) || M.vide()), maj: Date.now() }; delete d.brouillon; sauver(id, d); rendre(); }
    else if (a === 'reponse') { const c = b.dataset.c; if (c === 'absent' || c === 'plus_tard') saisir(c, 'Recontacter le', 'date'); else { noter(id, { type: 'reponse', categorie: c, ...texteNote() }, 'Réponse enregistrée'); rendre(); } }
    else if (a === 'demander') saisir(b.dataset.t, b.dataset.t === 'rdv' ? 'Date et heure' : 'Reporter au', b.dataset.t === 'rdv' ? 'datetime-local' : 'date');
    else if (a === 'evt') { noter(id, { type: b.dataset.t, ...texteNote() }); rendre(); }
    else if (a === 'annuler') { sauver(id, M.annuler(suivi(id), b.dataset.e, etat.config)); rendre(); }
    else if (a === 'deconnecter') { await depot.vider(); if (depot.enAttente()) return toast('Des modifications ne sont pas enregistrées'); garder('prospection.jeton', null); try { await caches.delete('prospection'); } catch (x) {} connexion(); }
    else if (a === 'csv') exporter();
  });
  function saisir(t, l, type) { $('#saisie').innerHTML = `<form id="saisieDate" class="bloc" data-t="${t}"><label>${l}<input name="quand" type="${type}" ${type === 'date' ? `min="${M.plus(auj(), 1)}"` : ''} required></label><p><button class="principal">Enregistrer</button></p></form>`; $('#saisie input').focus(); }
  function exporter() {
    // Un tableur exécute une cellule qui commence par = + - @ : on la neutralise.
    const q = v => { v = String(v == null ? '' : v); if (/^[=+\-@\t]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    const l = [['Practice', 'Entreprise', 'Prénom', 'Nom', 'Poste', 'Email', 'Email statut', 'Téléphone', 'LinkedIn', 'Statut', 'Prochaine action', 'Source']];
    for (const e of etat.entreprises) for (const c of e.contacts) { const d = suivi(c.id) || M.vide(), m = M.email(e, c, d); l.push([nomPractice(e.practice), e.nom, c.prenom, c.nom, c.poste, m.adresse, m.statut, c.telephone, M.linkedin(e, c).url, M.STATUTS[d.statut], d.prochaine, c.source]); }
    const u = URL.createObjectURL(new Blob(['\ufeff' + l.map(x => x.map(q).join(';')).join('\r\n')], { type: 'text/csv' })), a = document.createElement('a'); a.href = u; a.download = 'prospection-' + auj() + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  }
  document.addEventListener('visibilitychange', () => { if (!depot || !etat) return; if (document.hidden) { viderBrouillons(); if (depot.enAttente()) depot.vider(); } else if (Date.now() - dernierChargement > 6e4) recharger(); });
  addEventListener('beforeunload', e => { if (depot && (depot.enAttente() || enAttente.size)) e.preventDefault(); });
  const j = retrouver('prospection.jeton'); j ? ouvrir(j, retrouver('prospection.depot')) : connexion();
})();
