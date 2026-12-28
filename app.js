(function () {
  'use strict';
  const M = Moteur, K = Methodes, $ = s => document.querySelector(s), app = $('#app');
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const lien = u => /^https?:\/\//i.test(u || '') ? esc(u) : '#';
  const pad = n => String(n).padStart(2, '0');
  const auj = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const court = d => d ? new Date(d.slice(0, 10) + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(d.slice(0, 4) !== auj().slice(0, 4) ? { year: 'numeric' } : {}) }) : '';
  const garder = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };
  const retrouver = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const VUES = { jour: 'À faire', entreprises: 'Entreprises', suivi: 'En cours', methodes: 'Méthodes', resultats: 'Résultats', reglages: 'Réglages' };
  const S = { vue: 'jour', quand: 'maintenant', ouvert: null, sel: null, q: '', practice: '', statut: '', prio: '', max: 60, brouillons: {} };
  let depot, etat, parId = new Map(), dernierChargement = 0;

  // --- Données ---
  function assembler(d) {
    if (d.practices) etat = { practices: d.practices, entreprises: d.entreprises };
    etat.suivi = d.suivi; etat.analyses = d.analyses; etat.config = M.configurer(d.config); etat.ajouts = d.ajouts; etat.sources = d.sources; etat.comptes = d.comptes; etat.veille = d.veille; etat.etatVeille = d.etatVeille; etat.pistes = d.pistes; etat.evenements = d.reperes.evenements || []; etat.liens = d.reperes.liens || []; depot.config = etat.config;
    parId = new Map();
    for (const e of etat.entreprises) {
      e.contacts = e.contacts.filter(c => !c.ajoute); parId.set(e.id, { ent: e });
    }
    for (const [id, a] of Object.entries(etat.ajouts || {})) { const x = parId.get(a.entreprise); if (x && !x.ent.contacts.some(c => c.id === id)) x.ent.contacts.push({ ...a.contact, id, ajoute: true }); }
    for (const e of etat.entreprises) for (const c of e.contacts) parId.set(c.id, { ent: e, c });
    dernierChargement = Date.now();
  }
  const nomPractice = s => (etat.practices.find(p => p.slug === s) || {}).nom || s;
  const suivi = id => etat.suivi[id], dossier = id => M.dossier(etat, id);
  function sauver(id, doc) { etat.suivi[id] = doc; depot.enregistrer('suivi/' + parId.get(id).ent.practice + '.json', id, doc); }
  function changerCompte(ids, e) {
    const avant = ids.map(i => [i, (etat.comptes || {})[i]]), ecrire = (i, v) => { etat.comptes[i] = v; depot.enregistrer('suivi/comptes.json', i, v); };
    ids.forEach(i => ecrire(i, { ...(etat.comptes[i] || {}), etat: e, le: auj() })); rendre();
    toast(ids.length > 1 ? ids.length + ' entreprises : ' + M.COMPTES[e].toLowerCase() : M.COMPTES[e], () => { avant.forEach(([i, v]) => ecrire(i, v || { etat: 'a_demander', le: auj() })); rendre(); });
  }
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
      S.vue = 'jour'; if (!etat.config.nom || !etat.config.cabinet) S.vue = 'reglages';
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
    const y = $('.liste') && $('.liste').dataset.vue === S.vue + S.quand ? $('.liste').scrollTop : 0;
    $('nav').innerHTML = Object.entries(VUES).map(([k, v]) => `<button data-a="vue" data-v="${k}" ${S.vue === k ? 'aria-current="page"' : ''}>${v}</button>`).join('');
    app.innerHTML = { jour: vueJour, entreprises: vueEntreprises, suivi: vueSuivi, methodes: vueMethodes, resultats: vueResultats, reglages: vueReglages }[S.vue]();
    if ($('.liste')) $('.liste').scrollTop = y; ajuster();
  }
  const ajuster = () => { document.querySelectorAll('[data-l]').forEach(e => e.style.width = e.dataset.l + '%'); const t = $('#corps'); if (t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 4 + 'px'; } };
  const deux = (tete, liste, pan) => `<div class="deux ${S.sel ? 'ouvert' : ''}"><section class="liste" data-vue="${S.vue + S.quand}"><div class="tete">${tete}</div>${liste}</section><section class="panneau">${pan}</section></div>`;
  const NIV = { maintenant: 'Maintenant', semaine: 'Cette semaine', plus_tard: 'Plus tard' };
  const type = s => (M.TYPES[s && s.type] || {}).nom;
  function carte(id, titre, sous, raison, etiq, classe) {
    return `<button class="carte" data-a="choisir" data-id="${esc(id)}" ${S.sel === id ? 'aria-current="true"' : ''}><span class="haut"><b>${esc(titre)}</b>${etiq ? `<i class="puce ${classe || ''}">${esc(etiq)}</i>` : ''}</span><span class="sous">${esc(sous)}</span>${raison ? `<span class="raison">${esc(raison)}</span>` : ''}</button>`;
  }
  const panneau = () => { const x = parId.get(S.sel); if (S.sel === 'feux') return panFeux(); if (/^piste:/.test(S.sel || '')) return panPiste(S.sel.slice(6)); if (/^methode:/.test(S.sel || '')) return panMethode(S.sel.slice(8)); return !x ? '' : x.c ? panContact(x.ent, x.c) : panEntreprise(x.ent); };
  const heure = iso => iso ? new Date(iso).toLocaleString('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' }) : '';

  function vueJour() {
    const p = M.planDuJour(etat, auj()), n = p.actions.length, v = etat.etatVeille || {}, l = { maintenant: p.actions, semaine: p.semaine, plus_tard: p.plusTard }[S.quand];
    const faits = Object.values(etat.suivi).filter(d => M.actifs(d).some(e => e.date === auj() && ['envoi', 'reponse', 'rdv', 'proposition'].includes(e.type) && e.par !== 'claude')).length;
    const feux = K.demandesFeuVert(etat, auj()), prep = K.pistes(etat, auj()).aPreparer, special = S.sel === 'feux' && feux.length || /^piste:/.test(S.sel || '') && prep.some(x => 'piste:' + x.id === S.sel);
    if (!special && (!S.sel || !l.some(a => a.c.id === S.sel)) && !S.garder) S.sel = innerWidth > 900 && l[0] ? l[0].c.id : S.sel && innerWidth <= 900 && parId.has(S.sel) ? S.sel : null;
    const tete = `<h1>${S.quand === 'maintenant' ? n ? `${n} ${n > 1 ? 'contacts à traiter' : 'contact à traiter'}` : 'Tout est à jour' : NIV[S.quand]}</h1>
      <div class="jauge" role="img" aria-label="${faits} fait(s) sur ${faits + n}"><i data-l="${faits + n ? Math.round(100 * faits / (faits + n)) : 100}"></i></div><p class="doux">${faits} fait${faits > 1 ? 's' : ''} aujourd'hui${p.ouvre ? '' : '. Jour non ouvré : seules les urgences sont proposées'}</p>
      <div class="onglets" role="tablist">${Object.entries(NIV).map(([k, t]) => `<button role="tab" data-a="quand" data-q="${k}" aria-selected="${S.quand === k}">${t} <b>${{ maintenant: n, semaine: p.semaine.length, plus_tard: p.plusTard.length }[k]}</b></button>`).join('')}</div>`;
    let h = p.alertes.length && S.quand === 'maintenant' ? p.alertes.map(a => `<div class="alerte">${esc(a.texte)} <button class="lien" data-a="choisir" data-id="${esc(a.ent.id)}">Corriger</button></div>`).join('') : '';
    const c = a => { const d = dossier(a.c.id), u = a.u || {}; return carte(a.c.id, `${a.c.prenom} ${a.c.nom}`, `${a.c.poste || ''}, ${a.ent.nom}`, ['reponse', 'rdv', 'proposition'].includes(a.type) ? a.titre : u.raison, { reponse: 'Réponse', rdv: 'Rendez-vous', proposition: 'Proposition', opportunite: !d.etape && M.analyseAFaire(d) ? 'Analyse à faire' : !d.etape && M.analyseAVerifier(d) ? 'À vérifier' : 'Opportunité' }[a.type] || (a.type === 'relance' ? 'Relance' : type(u.signal)), { reponse: 'vif', rdv: 'vif', opportunite: 'vif', proposition: 'vif' }[a.type] || (a.type === 'relance' ? '' : u.niveau === 'semaine' ? 'tiede' : '')); };
    const rep = p.actions.filter(a => ['reponse', 'rdv', 'proposition'].includes(a.type)); if (S.quand === 'maintenant' && rep.length) h += '<h2>Réponses et rendez-vous</h2>' + rep.map(c).join('');
    if (S.quand === 'maintenant' && feux.length) { const nf = feux.reduce((a, g) => a + g.l.length, 0); h += carte('feux', `Demander ${nf} feu${nf > 1 ? 'x' : ''} vert${nf > 1 ? 's' : ''}`, `${feux.length} message${feux.length > 1 ? 's' : ''} interne${feux.length > 1 ? 's' : ''}, un par practice`, 'Rien ne part vers une entreprise sans l\'accord d\'un partner.', 'En premier', 'vif'); }
    const dormants = Object.entries(etat.suivi).filter(([i, d]) => d.gmail && !d.etape && parId.has(i) && M.compte(etat, parId.get(i).ent) === 'a_demander').length;
    if (S.quand === 'maintenant' && dormants) h += `<p class="vide">${dormants} brouillon${dormants > 1 ? 's' : ''} de premier contact dans Gmail attend${dormants > 1 ? 'ent' : ''} aussi un accord : rien à envoyer avant.</p>`;
    if (S.quand === 'maintenant' && prep.length) h += '<h2>Dates à préparer</h2>' + prep.slice(0, 4).map(cartePiste).join('');
    if (S.quand === 'maintenant') { for (const [t, x] of [['À saisir maintenant', p.actions.filter(a => a.type === 'opportunite')], ['Relances du jour', p.actions.filter(a => a.type === 'relance')], ['Nouveaux contacts du jour', p.actions.filter(a => a.type === 'nouveau')]]) if (x.length) h += `<h2>${t}</h2>` + x.map(c).join(''); if (!n) h += '<p class="vide">Regardez l\'onglet « Cette semaine » si vous voulez prendre de l\'avance.</p>'; }
    else h += `<p class="vide">${S.quand === 'semaine' ? 'Une actualité a été repérée, mais il manque encore une raison vérifiée d\'écrire. Claude vérifie les plus fortes chaque matin.' : 'Rien d\'urgent à leur dire pour l\'instant. Ils remontent dès qu\'une actualité le justifie.'}</p>` + l.slice(0, S.max).map(c).join('') + suite(l);
    h += `<div class="pied">${v.le ? `Presse lue ${esc(heure(v.le))} : ${Number(v.articles || 0).toLocaleString('fr-FR')} articles, ${v.entreprises} entreprises et ${v.contacts} contacts recherchés.` : 'La presse n\'a pas encore été lue.'} <button class="lien" data-a="actualiser">Actualiser</button></div>`;
    return deux(tete, h, panneau() || '<p class="vide">Rien de sélectionné.</p>');
  }
  function filtres() {
    return `<div class="filtres"><input id="q" type="search" placeholder="Nom, poste, secteur…" value="${esc(S.q)}" aria-label="Rechercher"><select data-f="practice" aria-label="Practice"><option value="">Toutes les practices</option>${etat.practices.map(p => `<option value="${esc(p.slug)}" ${S.practice === p.slug ? 'selected' : ''}>${esc(p.nom)}</option>`).join('')}</select></div>`;
  }
  const cherche = (...t) => !S.q || M.slug(t.join(' ')).includes(M.slug(S.q));
  const suite = l => l.length > S.max ? `<p class="vide"><button data-a="plus">Afficher la suite (${l.length - S.max})</button></p>` : '';
  const listeEnt = () => { const rang = e => (e.contacts.length ? 0 : 10) + (e.priorite || 2);
    const an = e => { const n = e.contacts.filter(c => M.analyseDe(etat, c.id).statut !== 'sans').length; return !S.analyse || (S.analyse === 'avec' ? n > 0 : e.contacts.length > n); };
    return etat.entreprises.filter(e => (!S.practice || e.practice === S.practice) && an(e) && (cherche(e.nom, e.secteur) || e.contacts.some(c => cherche(c.prenom, c.nom, c.poste)))).sort((a, b) => rang(a) - rang(b) || a.nom.localeCompare(b.nom, 'fr')); };
  function vueEntreprises() {
    const l = listeEnt();
    return deux(`<h1>${l.length} entreprise${l.length > 1 ? 's' : ''}</h1>${progres(S.practice ? etat.entreprises.filter(e => e.practice === S.practice) : null)}${filtres()}<select class="seul" data-f="analyse" aria-label="Analyses">${[['', 'Avec ou sans analyse'], ['avec', 'Entreprises analysées'], ['sans', 'Contacts sans analyse']].map(([k, t]) => `<option value="${k}" ${(S.analyse || '') === k ? 'selected' : ''}>${t}</option>`).join('')}</select><details><summary>Demander et donner les feux verts</summary><p class="doux">${l.filter(e => M.compte(etat, e) === 'a_demander').length} entreprises de cette liste attendent un feu vert.</p><div class="rang"><button data-a="listeFeu">Copier la liste à faire valider</button><button data-a="toutLibre">Tout marquer libre</button></div></details>`, l.slice(0, S.max).map(e => { const s = M.actualites(etat, e)[0]; return carte(e.id, e.nom, `${nomPractice(e.practice)}, ${e.contacts.length ? (n => n ? `${n} contact${n > 1 ? 's' : ''} étudié${n > 1 ? 's' : ''} sur ${e.contacts.length}` : `${e.contacts.length} contacts, sans analyse`)(e.contacts.filter(c => M.analyseDe(etat, c.id).statut !== 'sans').length) : 'contacts à venir'}`, s ? s.titre : '', s ? type(s) : '', ''); }).join('') + suite(l), panneau() || '<p class="vide">Choisissez une entreprise pour voir son actualité, ses contacts et les missions à proposer.</p>');
  }
  function vueSuivi() {
    const l = Object.entries(etat.suivi).filter(([id, d]) => { const x = parId.get(id); return x && x.c && M.actifs(d).length && (!S.practice || x.ent.practice === S.practice) && cherche(x.c.prenom, x.c.nom, x.c.poste, x.ent.nom); }).sort((a, b) => (a[1].prochaine || '9') < (b[1].prochaine || '9') ? -1 : 1);
    const g = ['repondu', 'rdv', 'proposition', 'contacte', 'gagne', 'a_contacter', 'perdu', 'stop'].map(s => [s, l.filter(x => x[1].statut === s)]).filter(x => x[1].length);
    return deux(`<h1>${l.length} contact${l.length > 1 ? 's' : ''} en cours</h1>${filtres()}`, g.map(([s, x]) => `<h2>${M.STATUTS[s]} (${x.length})</h2>` + x.slice(0, S.max).map(([id, d]) => { const k = parId.get(id); return carte(id, `${k.c.prenom} ${k.c.nom}`, `${k.c.poste || ''}, ${k.ent.nom}`, '', d.prochaine ? (d.prochaine <= auj() ? 'à traiter' : court(d.prochaine)) : '', d.prochaine && d.prochaine <= auj() ? 'vif' : ''); }).join('')).join('') || '<p class="vide">Les personnes contactées apparaîtront ici.</p>', panneau() || '<p class="vide">Choisissez un contact.</p>');
  }

  const faitHtml = (t, src, d) => `<li>${esc(t)} <span class="doux">${/^https?:/.test(src || '') ? `<a target="_blank" rel="noopener" href="${lien(src)}">${esc(src.replace(/^https?:\/\/(www\.)?/, '').split('/')[0])}</a>${d ? ', ' : ''}` : ''}${esc(/^\d{4}-\d\d$/.test(d || '') ? d.split('-').reverse().join('/') : court(d))}</span></li>`;
  // --- Analyses : d'abord les faits, ensuite l'interprétation, jamais mélangés ---
  const tableau = t => `<table class="releve">${t.titre ? `<caption>${esc(t.titre)}</caption>` : ''}<thead><tr>${t.colonnes.map(x => `<th scope="col">${esc(x)}</th>`).join('')}</tr></thead><tbody>${t.lignes.map(l => `<tr>${l.map((x, i) => `<td data-t="${esc(t.colonnes[i] || '')}">${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  function faitsAnalyse(f) {
    const n = (f.tableaux || []).reduce((s, t) => s + t.lignes.length, 0);
    return `<h3>Ce que montrent les données</h3>${f.constat ? `<p>${esc(f.constat)}</p>` : ''}<p class="doux">Relevé du ${esc(court(f.releve_le))}, données publiques</p>
      ${n ? `<details><summary>Voir les données (${n} ligne${n > 1 ? 's' : ''})</summary>${f.tableaux.map(tableau).join('')}${f.calcul ? `<p><b>Calcul :</b> ${esc(f.calcul)}</p>` : ''}</details>` : ''}
      <details><summary>Sources (${f.sources.length})</summary><ul class="faits">${f.sources.map(s => faitHtml(s.titre, s.url, s.date)).join('')}</ul></details>
      ${(f.limites || []).length ? `<details><summary>Limites (${f.limites.length})</summary><ul class="faits">${f.limites.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}`;
  }
  const mention = f => f.statut === 'fragile' ? '<p class="alerte">Données fragiles : lire les limites et vérifier avant de s\'en servir.</p>' : f.statut === 'insuffisant' ? '<p class="alerte">Données insuffisantes : aucun mail ne s\'appuie dessus.</p>' : '';
  const lecture = f => `<h3>Interprétation de Claude</h3><p>${esc(f.interpretation)}</p>`;
  function blocAnalyse(ent, c) {
    const x = M.analyseDe(etat, c.id), f = x.fiche, autres = M.analysesDe(etat, ent), tete = t => `<section class="analyse"><div class="haut"><h2>Analyse</h2><i class="puce ${{ adapte: 'bleu', a_faire: 'tiede' }[x.statut] || ''}">${M.ETATS_ANALYSE[x.statut]}</i></div>${t}</section>`;
    if (x.statut === 'sans') return tete(`<p>Aucune analyse n'a encore été faite pour cette personne.${autres.length ? ` L'entreprise en a déjà une : <button class="lien" data-a="fiche" data-id="${esc(ent.id)}">${esc(autres[0].titre)}</button>` : ''}</p>`);
    const pour = `<h3>Ce que cela change pour ${esc(c.prenom)} ${esc(c.nom)}</h3><p>${esc(x.angle)}</p>${x.question ? `<p><b>À demander en rendez-vous :</b> ${esc(x.question)}</p>` : ''}${x.prudence ? `<p><b>Attention :</b> ${esc(x.prudence)}</p>` : ''}`;
    if (x.statut !== 'adapte' || !f) return tete(`<h3>${x.statut === 'a_faire' ? 'Analyse à mener pour cette personne' : 'Pourquoi cette personne est peu concernée'}</h3><p>${esc(x.angle)}</p>${f ? `<details><summary>Analyse de l'entreprise : ${esc(f.titre)}</summary>${mention(f)}${faitsAnalyse(f)}${lecture(f)}</details>` : ''}`);
    return tete(`<p class="titreAnalyse">${esc(f.titre)}</p>${mention(f)}${faitsAnalyse(f)}<div class="lecture">${lecture(f)}${pour}</div>${f.a_verifier ? `<p><b>À vérifier par vous :</b> ${esc(f.a_verifier)}</p>` : ''}`);
  }
  const progres = l => { const p = M.avancement(etat, l), t = p.contacts - p.sans; return `<div class="jauge" role="img" aria-label="${t} contacts étudiés sur ${p.contacts}"><i data-l="${p.contacts ? Math.max(t ? 1 : 0, Math.round(100 * t / p.contacts)) : 0}"></i></div><p class="doux">${t.toLocaleString('fr-FR')} contact${t > 1 ? 's' : ''} étudié${t > 1 ? 's' : ''} sur ${p.contacts.toLocaleString('fr-FR')}, dans ${p.analysees} entreprise${p.analysees > 1 ? 's' : ''} sur ${p.entreprises}. ${p.adapte.toLocaleString('fr-FR')} avec une analyse utilisable.</p>`; };

  function panEntreprise(e) {
    const enfants = n => e.organigramme.filter(o => (o.rattache_a || null) === n), noms = new Set(e.organigramme.map(o => o.nom)), vus = new Set();
    const arbre = l => l.length ? `<ul class="arbre">${l.filter(o => !vus.has(o.nom) && vus.add(o.nom)).map(o => `<li><b>${esc(o.nom)}</b> <span class="doux">${esc(o.poste)}</span>${arbre(enfants(o.nom))}</li>`).join('')}</ul>` : '';
    const infos = [['Secteur', e.secteur], ['Siège', e.siege], ['Chiffre d\'affaires', e.ca], ['Effectif', e.effectif], ['Standard', e.standard], ['Format des mails', e.email_format ? e.email_format + ' (' + ({ verifie: 'vérifié', estime: 'estimé' }[e.email_format_statut] || 'à vérifier') + ')' : 'inconnu, les contacts passent par LinkedIn']].filter(x => x[1]);
    const act = M.actualites(etat, e), perso = (etat.sources || {})[e.id] || [];
    return `<button class="retour" data-a="fermer">Retour</button><h1>${esc(e.nom)}</h1><p class="doux">${esc(nomPractice(e.practice))}, priorité ${e.priorite || 2}${e.site ? `, <a target="_blank" rel="noopener" href="${lien(e.site)}">site web</a>` : ''}</p>
      ${e.pourquoi ? `<p class="chapo">${esc(e.pourquoi)}</p>` : ''}
      <label>Feu vert<select data-compte="${esc(e.id)}">${Object.entries(M.COMPTES).map(([k, t]) => `<option value="${k}" ${M.compte(etat, e) === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      ${M.analysesDe(etat, e).map(f => `<section class="analyse"><h2>Analyse : ${esc(f.titre)}</h2>${mention(f)}${faitsAnalyse(f)}<div class="lecture">${lecture(f)}</div></section>`).join('')}
      <h2>Actualité</h2>${act.length ? `<ul class="faits">${act.map(s => faitHtml(`${type(s) && s.type !== 'autre' ? type(s) + ' : ' : ''}${s.titre}`, s.url, s.date)).join('')}</ul>` : '<p class="doux">Rien trouvé dans la presse récente.</p>'}
      <h2>${e.contacts.length} contact${e.contacts.length > 1 ? 's' : ''}</h2><div class="grilleCartes">${e.contacts.map(c => { const d = suivi(c.id) || {}; return carte(c.id, `${c.prenom} ${c.nom}`, c.poste || '', '', d.statut && d.statut !== 'a_contacter' ? M.STATUTS[d.statut] : M.ETATS_ANALYSE[M.analyseDe(etat, c.id).statut], { adapte: 'bleu', a_faire: 'tiede' }[M.analyseDe(etat, c.id).statut] || ''); }).join('')}</div>
      <details><summary>Ajouter un contact</summary><form id="ajout" data-ent="${esc(e.id)}"><div class="grille"><label>Prénom<input name="prenom" required></label><label>Nom<input name="nom" required></label><label>Poste<input name="poste" required></label><label>Email<input name="email" type="email"></label><label>LinkedIn<input name="linkedin" type="url"></label><label>Téléphone<input name="telephone"></label></div><p><button class="principal">Ajouter</button></p></form></details>
      <h2>Missions à proposer</h2>${e.missions.map(m => `<p><b>${esc(m.titre)}.</b> ${esc(m.description)}${m.partner ? ` <span class="doux">Partner : ${esc(m.partner)}</span>` : ''}</p>`).join('') || '<p class="doux">Aucune pour l\'instant.</p>'}
      <h2>Organigramme</h2>${arbre(e.organigramme.filter(o => !o.rattache_a || !noms.has(o.rattache_a))) || '<p class="doux">Non trouvé publiquement.</p>'}
      <h2>Sources à surveiller</h2><p class="doux">En plus de la presse générale, Claude consulte ces sites quand il étudie l'entreprise : ${esc((M.SOURCES[e.practice] || []).join(', '))}.</p>
      ${perso.map((u, i) => `<p>${esc(u)} <button class="lien" data-a="oterSource" data-i="${i}" data-id="${esc(e.id)}">Retirer</button></p>`).join('')}<form id="source" class="enLigne" data-ent="${esc(e.id)}"><input name="url" type="url" placeholder="https://… (espace presse, blog, page LinkedIn publique)" aria-label="Adresse de la source" required><button>Ajouter</button></form>
      <details><summary>Fiche et origine des données</summary>${infos.map(x => `<p><span class="doux">${x[0]} :</span> ${esc(x[1])}</p>`).join('')}${e.sources.map(s => `<p><a target="_blank" rel="noopener" href="${lien(s)}">${esc(s)}</a></p>`).join('')}</details>`;
  }

  function actionDe(id) { return M.planDuJour(etat, auj()).actions.find(a => a.c.id === id); }
  const approcheDe = id => { const b = (suivi(id) || {}).brouillon; return b && K.APPROCHES[b.approche] ? b.approche : 'mail'; };
  function etapeDe(ent, c) {
    const a = etapeBrute(ent, c), k = approcheDe(c.id), d = dossier(c.id);
    if (!a.modele || (d && d.etape) || k === 'mail') return a;
    return { ...a, modele: 'premier', canal: K.APPROCHES[k].canal, approche: k };
  }
  function etapeBrute(ent, c) {
    const a = actionDe(c.id); if (a) return a;
    const d = suivi(c.id) || M.vide(), mail = M.email(ent, c, d), s = etat.config.sequence[d.etape];
    if (['repondu', 'rdv', 'proposition'].includes(d.statut)) return { modele: 'reponse', canal: 'email', mail };
    if (['gagne', 'perdu', 'stop'].includes(d.statut) || !s) return { mail };
    const canal = s.canal === 'email' && !mail.adresse ? 'linkedin' : s.canal; return { canal, modele: canal === 'linkedin' ? 'linkedin' : s.modele, mail, attente: d.prochaine };
  }
  function brouillon(ent, c, a) {
    const d = dossier(c.id); if (S.brouillons[c.id]) return S.brouillons[c.id];
    return (d && d.brouillon && d.brouillon.objet != null && (!d.brouillon.canal || d.brouillon.canal === a.canal)) ? M.remplir(d.brouillon, etat, ent, c, null, a.modele === 'premier' && a.canal === 'email') : M.message(etat, ent, c, d, a.modele);
  }
  function urlMessagerie(to, m) {
    const e = encodeURIComponent, t = etat.config.messagerie;
    if (t === 'outlook') return `https://outlook.office.com/mail/deeplink/compose?to=${e(to)}&subject=${e(m.objet)}&body=${e(m.corps)}`;
    if (t === 'autre') return `mailto:${e(to)}?subject=${e(m.objet)}&body=${e(m.corps)}`;
    return `https://mail.google.com/mail/?view=cm&fs=1&to=${e(to)}&su=${e(m.objet)}&body=${e(m.corps)}`;
  }
  function promptClaude(ent, c, m, genre) {
    const cfg = etat.config, d = dossier(c.id), act = [...((d.angle || {}).faits || []).map(f => `- ${f.date} ${f.texte} (${f.source})`), ...M.actualites(etat, ent).slice(0, 5).map(s => `- ${s.date} ${s.titre} (${s.url || 'sans source'})`)].join('\n');
    const base = `Entreprise : ${ent.nom} (${ent.secteur || ''}). ${ent.pourquoi || ''}\nInterlocuteur : ${c.prenom} ${c.nom}, ${c.poste || ''}\nMissions possibles :\n${ent.missions.map(x => `- ${x.titre} : ${x.description}`).join('\n')}\n${act ? 'Actualité :\n' + act + '\n' : ''}Je suis ${cfg.nom}, consultant junior chez ${cfg.cabinet}, cabinet spécialiste du revenue growth management (prix, offre, promotions, canaux de vente).\n`;
    if (genre === 'rdv') return `Prépare mon rendez-vous de prospection de conseil, en français, sur une page : ce qu'il faut savoir sur l'entreprise (cherche l'actualité récente et cite tes sources), 3 hypothèses de valeur, 6 questions à poser, objections probables et réponses, prochaine étape à obtenir.\n\n${base}`;
    if (genre === 'appel') return `Écris un script d'appel de 45 secondes en français, puis les réponses aux 4 objections les plus probables. N'invente aucun fait.\n\n${base}`;
    return `Réécris ce mail de prospection en français : moins de 110 mots, en gardant sa structure : l'analyse faite et son constat chiffré, ce qu'il suggère, la présentation, puis une rencontre de 20 minutes avant une échéance réelle et sourcée. Le mail apporte quelque chose : il ne demande ni avis, ni aide, ni conseil. Ton : professionnel, sobre et direct ; phrases courtes, vouvoiement, « Bonjour Madame/Monsieur Nom » si la civilité est connue ; je dis une seule fois que je suis junior, sans m'excuser ; ni familiarité, ni point d'exclamation, ni smiley ; aucun jargon de conseil, aucune leçon donnée au lecteur. N'invente aucun fait ni aucune référence client. Garde la signature et la phrase d'opposition.\n\n${base}\nMail actuel :\nObjet : ${m.objet}\n${m.corps}`;
  }
  const urlClaude = p => 'https://claude.ai/new?q=' + encodeURIComponent(p);
  function urlAgenda(ent, c, quand) {
    const f = d => d.toISOString().replace(/[-:]|\.\d+/g, ''), a = new Date(quand), b = new Date(+a + 30 * 6e4);
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(`${ent.nom} : échange avec ${c.prenom} ${c.nom}`) + `&dates=${f(a)}/${f(b)}`;
  }
  function panContact(ent, c) {
    const d = dossier(c.id), a = etapeDe(ent, c), st = d.statut, li = M.linkedin(ent, c), mail = a.mail, u = M.urgence(etat, ent, c, auj()), tel = c.telephone || ent.standard, fini = ['gagne', 'perdu', 'stop'].includes(st);
    let h = `<button class="retour" data-a="fermer">Retour</button><div class="qui"><div><h1>${esc(c.prenom)} ${esc(c.nom)}</h1><p>${esc(c.poste || '')}, <button class="lien fort" data-a="fiche" data-id="${esc(ent.id)}">${esc(ent.nom)}</button></p></div>
      <p class="liens"><a class="bouton" target="_blank" rel="noopener" href="${esc(li.url)}">${li.profil ? 'LinkedIn' : 'Chercher sur LinkedIn'}</a>${tel ? `<a class="bouton" href="tel:${esc(tel.replace(/[^\d+]/g, ''))}">Appeler${c.telephone ? '' : ' le standard'}</a>` : ''}</p></div>`;
    if (st !== 'a_contacter') h += `<p><span class="puce ${st === 'repondu' || st === 'rdv' ? 'vif' : ''}">${M.STATUTS[st]}</span> <span class="doux">${d.prochaine ? (d.prochaine > auj() ? 'Prochaine étape le ' + court(d.prochaine) : 'À traiter aujourd\'hui') : fini ? '' : 'Séquence terminée'}</span></p>`;
    if (d.rdv) h += `<div class="bloc"><b>Rendez-vous le ${esc(new Date(d.rdv).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }))}</b><p class="rang"><a class="bouton" target="_blank" rel="noopener" href="${esc(urlAgenda(ent, c, d.rdv))}">Ajouter à Google Agenda</a><a class="bouton" target="_blank" rel="noopener" href="${esc(urlClaude(promptClaude(ent, c, null, 'rdv')))}">Préparer avec Claude</a></p></div>`;
    if (!fini && st !== 'rdv') h += `<div class="bloc ${u.niveau}"><h2>${{ maintenant: 'Pourquoi maintenant', semaine: 'Pourquoi cette semaine', plus_tard: u.verifie || u.valeur === 0 && u.raison.startsWith('Sujet') ? 'Pourquoi attendre' : 'Ce que l\'on sait' }[u.niveau]}</h2><p>${esc(u.raison)}</p>${u.verifie && d.angle.faits.length ? `<ul class="faits">${d.angle.faits.map(f => faitHtml(f.texte, f.source, f.date)).join('')}</ul>${d.angle.echeance && d.angle.echeance.date ? `<p><b>Échéance :</b> ${esc(d.angle.echeance.texte)} <a target="_blank" rel="noopener" href="${lien(d.angle.echeance.source)}">source</a>${d.angle.echeance.date < auj() ? ' <span class="rouge">Date passée : il faut en trouver une autre.</span>' : ''}</p>` : ''}${d.angle.prudence ? `<p><b>Attention :</b> ${esc(d.angle.prudence)}</p>` : ''}` : u.signal && u.signal.url ? `<p class="doux"><a target="_blank" rel="noopener" href="${lien(u.signal.url)}">Lire l'article</a>, ${court(u.signal.date)}</p>` : ''}<p class="doux">${u.verifie ? `Vérifié par Claude le ${court(d.angle.date)}${u.revoir ? ', à revoir le ' + court(u.revoir) : ''}` : u.signal ? 'Repéré automatiquement dans la presse, pas encore vérifié' : 'Claude étudie de nouveaux profils chaque matin'}</p></div>`;
    const double = st === 'a_contacter' && M.dejaAilleurs(etat, c), autre = double && parId.get(double);
    if (autre) h += `<div class="alerte">Cette personne est déjà suivie dans la fiche ${esc(autre.ent.nom)} : ne pas lui écrire une seconde fois. <button class="lien" data-a="fiche" data-id="${esc(double)}">Ouvrir</button></div>`;
    h += blocAnalyse(ent, c);
    if (a.modele) {
      const m = brouillon(ent, c, a), mq = M.manques(m), li2 = a.canal !== 'email', choix = !d.etape && st === 'a_contacter' ? K.approchesDe(d, ent) : [], oral = a.approche && K.APPROCHES[a.approche].oral, ctl = K.controler(m), pret = !!d.gmail && !S.brouillons[c.id], ouvert = S.ouvert === c.id;
      const origine = a.approche ? 'À partir du fait vérifié par Claude' : S.brouillons[c.id] || (d.brouillon && !d.gmail) ? 'Version modifiée' : a.modele === 'premier' && M.ecritParClaude(d) || d.gmail ? 'Écrit par Claude pour cette personne' : a.modele === 'premier' ? 'Modèle à compléter' : 'Texte des réglages';
      h += `<div class="mail"><div class="origine"><b>${{ premier: 'Premier message', relance: 'Relance', linkedin: 'Message LinkedIn', dernier: 'Dernier message', reponse: 'Réponse' }[a.modele]}</b><span class="doux">${origine}</span></div>
        ${choix.length > 1 ? `<label class="champ"><span>Façon</span><select data-approche="${esc(c.id)}">${choix.map(([k, t]) => `<option value="${k}" ${approcheDe(c.id) === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>` : ''}
        ${a.canal === 'courrier' ? '' : `<label class="champ"><span>Civilité</span><select data-civilite="${esc(c.id)}">${[['aucune', 'Non précisée : ' + c.prenom + ' ' + c.nom], ['Madame', 'Madame'], ['Monsieur', 'Monsieur']].map(([k, t]) => `<option value="${k}" ${(d.civilite === 'aucune' ? 'aucune' : M.civilite(c, d) || 'aucune') === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`}
        ${a.canal !== 'email' ? '' : `<label class="champ"><span>À</span><input id="adresse" type="email" value="${esc(mail.adresse || '')}" data-id="${esc(c.id)}" placeholder="adresse à compléter"><small class="doux">${{ estime: 'estimée', verifie: 'vérifiée', invalide: 'rejetée', inconnu: '' }[mail.statut]}</small></label><label class="champ"><span>Objet</span><input id="objet" value="${esc(m.objet)}" data-id="${esc(c.id)}"></label>`}
        <textarea id="corps" aria-label="Message" data-id="${esc(c.id)}">${esc(m.corps)}</textarea></div>${oral || mq.length ? '' : `<p class="doux" id="controle">${esc(controleTexte(ctl))}</p>`}${a.modele === 'premier' && !M.preuve(d, auj()) ? '<div class="alerte">Pas encore de fait vérifié pour cette personne. Mieux vaut attendre l\'analyse de Claude que d\'envoyer un texte général.</div>' : ''}${mq.length ? `<div class="alerte">À compléter avant l'envoi : ${esc(mq.join(', '))}.${mq.some(x => x[0] === '{') ? ' <button class="lien" data-a="vue" data-v="reglages">Ouvrir les réglages</button>' : ''}</div>` : ''}
        ${d.etape || !d.angle || !d.angle.analyse ? '' : M.analyseAFaire(d) ? `<div class="alerte"><b>Analyse à faire.</b> ${esc(d.angle.analyse.quoi)} Le mail ne peut pas partir avant.</div>` : `<div class="${M.analyseAVerifier(d) ? 'alerte' : 'bloc'}"><b>${M.analyseAVerifier(d) ? 'Chiffres à vérifier.' : 'Chiffres vérifiés le ' + court(d.angle.analyse.valide)}</b> ${M.analyseDe(etat, c.id).fiche ? 'Les données et les points à contrôler sont dans l\'analyse ci-dessus.' : esc(d.angle.analyse.resume || '')} ${M.analyseDe(etat, c.id).fiche ? '' : /^https:/.test(d.angle.analyse.lien || '') ? `<a target="_blank" rel="noopener" href="${lien(d.angle.analyse.lien)}">Voir l'analyse</a>` : d.angle.analyse.fichier ? 'Fichier du projet : ' + esc(d.angle.analyse.fichier) + '.' : ''}${M.analyseAVerifier(d) ? ` Le mail dit que vous avez mené cette analyse : il ne peut pas partir avant votre vérification.<p class="rang"><button data-a="validerAnalyse" data-id="${esc(c.id)}">J'ai vérifié les chiffres</button></p>` : ''}</div>`}
        ${M.compte(etat, ent) === 'a_demander' && a.modele === 'premier' || M.compte(etat, ent) === 'a_demander' && st === 'a_contacter' ? `<div class="barre feu"><p><b>${esc(ent.nom)} est-elle libre ?</b> <span class="doux">En attente de l'accord d'un partner : ne rien envoyer avant.</span></p><button class="principal" data-a="feux">Demander l'accord</button><button data-a="compte" data-e="libre">Accord obtenu</button><button data-a="menu" data-m="plusTard">Plus tard</button><button data-a="menu" data-m="autres">Autres options</button></div>` : `<div class="barre">${ouvert ? `<button class="principal" data-a="envoye" data-canal="${a.canal}">${{ appel: 'Appel passé, suivant', courrier: 'Lettre postée, suivant' }[a.canal] || 'C\'est envoyé, suivant'}</button><button data-a="pasEnvoye">Pas encore</button>`
          : `${li2 ? `${{ appel: tel ? `<a class="bouton principal" data-appel="1" href="tel:${esc(tel.replace(/[^\d+]/g, ''))}">Appeler ${esc(tel)}</a>` : '<button data-a="fiche" data-id="' + esc(ent.id) + '">Trouver le standard</button>', courrier: '<button class="principal" data-a="copier" data-ouvrir="1">Copier la lettre</button>' }[a.canal] || '<button class="principal" data-a="copier" data-puis="1">Copier et ouvrir LinkedIn</button>'}` : pret ? `<a class="bouton principal" data-ouvre="1" target="_blank" rel="noopener" href="https://mail.google.com/mail/#drafts">Ouvrir le brouillon Gmail</a>` : `<a class="bouton principal" id="ouvrirMail" data-ouvre="1" target="_blank" rel="noopener" href="${esc(mail.adresse ? urlMessagerie(mail.adresse, m) : '#')}">${{ gmail: 'Ouvrir dans Gmail', outlook: 'Ouvrir dans Outlook' }[etat.config.messagerie] || 'Ouvrir ma messagerie'}</a>`}
          <button data-a="menu" data-m="plusTard">Plus tard</button><button data-a="menu" data-m="autres">Autres options</button>`}</div>`}
        <div class="menu" id="plusTard" hidden>${[['Demain', 1], ['Dans une semaine', 7], ['Dans un mois', 30], ['Dans trois mois', 90]].map(([t, n]) => `<button data-a="reporter" data-n="${n}">${t}</button>`).join('')}</div>
        <div class="menu" id="autres" hidden>${M.compte(etat, ent) === 'a_demander' ? '<button data-a="compte" data-e="suivi">Déjà suivie par un collègue</button><button data-a="compte" data-e="interdit">Ne pas contacter l\'entreprise</button>' : ''}${ouvert || li2 ? '' : `<button data-a="copier">Copier le texte</button>`}<button data-a="envoye" data-canal="${a.canal}">Déjà envoyé</button><a class="bouton" id="perso" target="_blank" rel="noopener" href="${esc(urlClaude(promptClaude(ent, c, m)))}">Réécrire avec Claude</a><a class="bouton" target="_blank" rel="noopener" href="${esc(urlClaude(promptClaude(ent, c, m, 'appel')))}">Script d'appel</a><button data-a="modele">Revenir au texte d'origine</button><button data-a="fiche" data-id="${esc(ent.id)}">Choisir quelqu'un d'autre</button><button data-a="evt" data-t="perdu">Écarter ce contact</button></div>`;
    }
    if (fini) h += st === 'stop' ? '<p>Cette personne ne souhaite plus être contactée. Elle ne sera plus jamais proposée.</p>' : '<p class="rang"><button data-a="evt" data-t="reprendre">Reprendre le suivi</button></p>';
    else if (st !== 'a_contacter' || S.ouvert === c.id) h += `<h2>Du nouveau ?</h2><div class="rang"><button data-a="menu" data-m="reponses">Réponse reçue</button><button data-a="demander" data-t="rdv">Rendez-vous pris</button>${['rdv', 'repondu'].includes(st) ? '<button data-a="evt" data-t="proposition">Proposition envoyée</button>' : ''}${['rdv', 'proposition'].includes(st) ? '<button data-a="evt" data-t="gagne">Contrat gagné</button>' : ''}<button data-a="menu" data-m="issues">Autre</button></div>
      <div class="menu" id="reponses" hidden><label>Coller la réponse (facultatif)<textarea id="reponseTexte"></textarea></label>${Object.entries(M.REPONSES).map(([k, v]) => `<button data-a="reponse" data-c="${k}">${v}</button>`).join('')}</div>
      <div class="menu" id="issues" hidden><button data-a="evt" data-t="rebond">Mail revenu en erreur</button><button data-a="demander" data-t="reporter">Reporter à une date</button><button data-a="evt" data-t="proposition">Proposition envoyée</button><button data-a="evt" data-t="gagne">Contrat gagné</button><button data-a="evt" data-t="perdu">Sans suite</button><button data-a="evt" data-t="stop">Ne plus jamais contacter</button></div>`;
    h += '<div id="saisie"></div>';
    const mes = K.pistes(etat, auj()).ouvertes.filter(p => p.contact === c.id || (p.entreprise === ent.id && !p.contact) || (p.voisins || []).includes(ent.id) || (p.personnes || []).includes(c.id));
    if (mes.length && !fini) h += `<h2>Autres occasions</h2><div class="grilleCartes">${mes.map(cartePiste).join('')}</div>`;
    const ev = M.actifs(d).slice().sort((x, y) => (y.ts || 0) - (x.ts || 0));
    const nomEvt = e => ({ envoi: ({ linkedin: 'Message LinkedIn envoyé', appel: 'Appel passé', courrier: 'Lettre postée' }[e.canal] || 'Mail envoyé') + (e.methode && e.methode !== 'mail' && K.METHODES[e.methode] ? ' (' + K.nomMethode(e.methode).toLowerCase() + ')' : ''), reponse: 'Réponse : ' + (M.REPONSES[e.categorie] || ''), rebond: 'Mail revenu en erreur', email_corrige: 'Adresse corrigée', rdv: 'Rendez-vous fixé au ' + court(e.quand), proposition: 'Proposition envoyée', gagne: 'Contrat gagné', perdu: 'Sans suite', stop: 'Ne plus contacter', reporter: 'Reporté au ' + court(e.jusqu), reprendre: 'Suivi repris', note: 'Note' }[e.type] || e.type);
    h += `<h2>Notes et historique</h2><input id="note" aria-label="Ajouter une note" placeholder="Ajouter une note, puis Entrée" data-id="${esc(c.id)}"><ul class="journal">${ev.map(e => `<li><b>${esc(nomEvt(e))}</b> <span class="doux">${court(e.date)}${e.par === 'claude' ? ', noté par Claude' : ''}</span> <button class="lien" data-a="annuler" data-e="${esc(e.id)}">Annuler</button>${e.texte ? e.type === 'envoi' ? `<details><summary>${esc(e.objet || 'Voir le message')}</summary><p>${esc(e.texte)}</p></details>` : `<p>${esc(e.texte)}</p>` : ''}</li>`).join('')}</ul>`;
    if (c.source) h += `<p class="doux">Contact trouvé sur ${/^https?:/.test(c.source) ? `<a target="_blank" rel="noopener" href="${lien(c.source)}">${esc(c.source.replace(/^https?:\/\/(www\.)?/, '').split('/')[0])}</a>` : esc(c.source)}</p>`;
    return h;
  }

  // --- Méthodes, pistes et feux verts ---
  const controleTexte = k => k.remarques.length ? 'À revoir : ' + k.remarques.join(' ; ') + '.' : `Relecture : ${k.mots} mots, un rendez-vous proposé, un ton professionnel.`;
  const cartePiste = p => carte('piste:' + p.id, p.titre, K.nomMethode(p.methode), p.pourquoi, p.echeance ? court(p.echeance) : '', p.echeance && p.echeance <= M.plus(auj(), 7) ? 'vif' : '');
  function vueMethodes() {
    const l = K.pistes(etat, auj()), b = K.bilanMethodes(etat), n = k => l.ouvertes.filter(p => p.methode === k).length;
    const g = { auto: 'Repérées par l\'outil', approche: 'À choisir sur la fiche d\'un contact', claude: 'Préparées par Claude', vous: 'À décider avec un partner' };
    if (!S.sel && innerWidth > 900) S.sel = 'methode:effet_voisin';
    return deux(`<h1>${Object.keys(K.METHODES).length} façons d'ouvrir une porte</h1><p class="doux">${l.ouvertes.length} occasion${l.ouvertes.length > 1 ? 's' : ''} prête${l.ouvertes.length > 1 ? 's' : ''}. Chaque envoi est compté par méthode, pour garder ce qui marche.</p>`,
      Object.entries(g).map(([o, t]) => `<h2>${t}</h2>` + Object.entries(K.METHODES).filter(([, m]) => m.origine === o).map(([k, m]) => carte('methode:' + k, m.nom, b[k] ? `${b[k].contacts} contacté(s), ${b[k].reponses} réponse(s), ${b[k].rdv} rendez-vous` : 'Pas encore essayée', m.idee, b[k] && b[k].arreter ? 'À arrêter' : n(k) ? n(k) + (n(k) > 1 ? ' occasions' : ' occasion') : '', b[k] && b[k].arreter ? 'vif' : 'tiede')).join('')).join(''), panneau() || '<p class="vide">Choisissez une méthode.</p>');
  }
  function panMethode(k) {
    const m = K.METHODES[k]; if (!m) return ''; const l = K.pistes(etat, auj()).ouvertes.filter(p => p.methode === k);
    const prets = m.origine === 'approche' || k === 'mail' ? M.planDuJour(etat, auj()).actions.filter(a => M.preuve(suivi(a.c.id), auj()) && !(suivi(a.c.id) || {}).etape && (k === 'mail' || K.approchesDe(suivi(a.c.id), a.ent).some(x => x[0] === k))) : [];
    return `<button class="retour" data-a="fermer">Retour</button><h1>${esc(m.nom)}</h1><p class="chapo">${esc(m.idee)}</p>${m.besoin ? `<div class="bloc semaine">Avant de commencer : ${esc(m.besoin)}.</div>` : ''}
      <h2>Comment faire</h2><ol>${m.etapes.map(e => `<li>${esc(e)}</li>`).join('')}</ol><p class="doux">${esc(K.seuil(k))}</p>
      ${l.length || prets.length ? `<h2>Prêtes à lancer</h2><div class="grilleCartes">${l.map(cartePiste).join('')}${prets.map(a => carte(a.c.id, `${a.c.prenom} ${a.c.nom}`, a.ent.nom, a.u.raison, '', '')).join('')}</div>` : `<p class="doux">Aucune occasion prête pour l'instant.${m.origine === 'claude' ? ' Claude en prépare chaque matin quand une source publique le permet.' : m.origine === 'approche' ? ' Il faut d\'abord un fait vérifié sur un contact.' : ''}</p>`}`;
  }
  const texteLibre = t => esc(t).split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
  function panPiste(id) {
    const p = K.pistes(etat, auj()), x = [...p.ouvertes, ...p.closes].find(y => y.id === id); if (!x) return '';
    const e = parId.get(x.entreprise), c = parId.get(x.contact), gens = c ? [c] : (x.personnes || []).map(i => parId.get(i)).filter(Boolean), v = (x.voisins || []).map(i => parId.get(i)).filter(Boolean), cible = e && !v.length ? e.ent.contacts.slice().sort((a, b) => (a.priorite || 2) - (b.priorite || 2)).slice(0, 4) : [];
    const m = x.corps ? c || e ? M.remplir({ objet: x.objet || '', corps: x.corps }, etat, (c || e).ent, c ? c.c : { prenom: '[prénom]', nom: '' }, null, !!c) : { objet: x.objet || '', corps: x.corps } : null;
    return `<button class="retour" data-a="fermer">Retour</button><p class="doux"><button class="lien" data-a="choisir" data-id="methode:${x.methode}">${esc(K.nomMethode(x.methode))}</button>${x.echeance ? ', échéance le ' + court(x.echeance) : ''}</p><h1>${esc(x.titre)}</h1><p class="chapo">${esc(x.pourquoi || '')}</p>
      ${(x.faits || []).length ? `<ul class="faits">${x.faits.map(f => faitHtml(f.texte, f.source, f.date)).join('')}</ul>` : ''}
      ${v.length ? `<h2>Entreprises concernées</h2><p class="doux">Demandez à chacune ce que ce mouvement change pour elle.</p><div class="grilleCartes">${v.map(y => carte(y.ent.id, y.ent.nom, y.ent.contacts.length + ' contacts', '', '', '')).join('')}</div>` : ''}
      ${x.livrable ? `<h2>Page à relire avant envoi</h2><div class="bloc" id="livrable">${texteLibre(x.livrable)}</div>` : ''}
      ${m ? `<h2>Message proposé</h2>${m.objet ? `<p><b>${esc(m.objet)}</b></p>` : ''}<div class="bloc">${texteLibre(m.corps)}</div>` : ''}
      ${gens.length || cible.length ? `<h2>${gens.length ? 'À qui écrire' : 'Contacts possibles'}</h2><div class="grilleCartes">${gens.map(y => carte(y.c.id, `${y.c.prenom} ${y.c.nom}`, `${y.c.poste || ''}, ${y.ent.nom}`, '', '', '')).join('')}${cible.map(y => carte(y.id, `${y.prenom} ${y.nom}`, y.poste || '', '', '', '')).join('')}</div>` : ''}
      ${K.METHODES[x.methode].besoin ? `<p class="doux">Avant tout envoi : ${esc(K.METHODES[x.methode].besoin)}.</p>` : ''}
      <div class="barre">${x.livrable || m ? `<button class="principal" data-a="copierPiste" data-id="${esc(id)}">Copier le texte</button>` : ''}${x.etat && x.etat !== 'prete' ? `<button data-a="etatPiste" data-id="${esc(id)}" data-e="prete">Rouvrir</button>` : `<button data-a="etatPiste" data-id="${esc(id)}" data-e="faite">C'est fait</button><button data-a="etatPiste" data-id="${esc(id)}" data-e="ecartee">Écarter</button>`}</div>`;
  }
  function panFeux() {
    const l = K.demandesFeuVert(etat, auj());
    return `<button class="retour" data-a="fermer">Retour</button><h1>Demander les feux verts</h1><p class="chapo">Un message interne par practice, avec le fait qui justifie chaque entreprise. Notez ensuite la réponse ici.</p>
      ${l.map(g => `<h2>${esc(g.p.nom)}${g.partners.length ? ' : ' + esc(g.partners.join(' ou ')) : ''}</h2><p><button class="principal" data-a="copierFeu" data-p="${esc(g.p.slug)}">Copier le message${g.partners[0] ? ' pour ' + esc(g.partners[0]) : ''}</button></p>
        ${g.l.map(x => `<div class="ligneFeu"><div><b>${esc(x.e.nom)}</b>${x.demande ? ` <span class="puce">demandé le ${court(x.demande)}</span>` : ''}<p class="doux">${esc(x.a.texte)}</p></div><select data-compte="${esc(x.e.id)}" aria-label="Feu vert pour ${esc(x.e.nom)}">${Object.entries(M.COMPTES).map(([k, t]) => `<option value="${k}" ${M.compte(etat, x.e) === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`).join('')}`).join('') || '<p>Aucun feu vert en attente.</p>'}`;
  }

  function vueResultats() {
    const b = M.bilan(etat), bm = K.bilanMethodes(etat), ps = Object.values(b.parPractice), ok = ps.filter(p => p.gagnes).length, t = b.total, et = Object.entries(b.parEtape), pc = (x, y) => y ? Math.round(100 * x / y) + ' %' : '–';
    const etapes = [['Contactés', t.contactes], ['Réponses', t.reponses], ['Réponses positives', t.positives], ['Rendez-vous', t.rdv], ['Propositions', t.propositions], ['Contrats', t.gagnes]], max = Math.max(1, t.contactes);
    return `<div class="page"><h1>${ok} contrat${ok > 1 ? 's' : ''} sur ${ps.length} practices</h1><p class="doux">Objectif : un contrat dans chaque practice.</p>
      <div class="objectifs">${ps.map(p => `<div class="${p.gagnes ? 'fait' : ''}"><b>${esc(p.nom)}</b><span>${p.gagnes ? 'Contrat gagné' : p.propositions ? 'Proposition en cours' : p.rdv ? p.rdv + ' rendez-vous' : p.positives ? p.positives + ' réponse(s) positive(s)' : p.contactes ? p.contactes + ' contacté(s)' : 'Pas commencé'}</span></div>`).join('')}</div>
      <h2>Du premier message au contrat</h2><div class="entonnoir">${etapes.map(([n, v]) => `<span>${n}</span><i data-l="${Math.round(100 * v / max)}"></i><b>${v}</b>`).join('')}</div>
      <h2>Par practice</h2><div class="scroll"><table><tr><th>Practice</th><th>Contactés</th><th>Réponses</th><th>Taux</th><th>Rendez-vous</th><th>Contrats</th></tr>${ps.map(x => `<tr><td>${esc(x.nom)}</td><td>${x.contactes} / ${x.contacts}</td><td>${x.reponses}</td><td>${pc(x.reponses, x.contactes)}</td><td>${x.rdv}</td><td>${x.gagnes}</td></tr>`).join('')}</table></div>
      ${et.length ? `<h2>Quel message fait répondre</h2><p>${et.map(([n, v]) => `Après ${n} message${n > 1 ? 's' : ''} : ${v} réponse${v > 1 ? 's' : ''}`).join('. ')}.</p>` : ''}
      ${Object.keys(bm).length ? `<h2>Par méthode</h2><div class="scroll"><table><tr><th>Méthode</th><th>Contactés</th><th>Réponses</th><th>Taux</th><th>Rendez-vous</th><th>Contrats</th></tr>${Object.entries(bm).sort((x, y) => y[1].contacts - x[1].contacts).map(([k, x]) => `<tr><td>${esc(K.nomMethode(k))}${x.arreter ? ' <span class="puce vif">À arrêter</span>' : ''}</td><td>${x.contacts}</td><td>${x.reponses}</td><td>${pc(x.reponses, x.contacts)}</td><td>${x.rdv}</td><td>${x.gagnes}</td></tr>`).join('')}</table></div>` : ''}
      <p class="rang"><button data-a="csv">Exporter tous les contacts (CSV)</button></p></div>`;
  }
  function vueReglages() {
    const c = etat.config, v = etat.etatVeille || {}, ch = (k, l, t = 'text', x = '') => `<label>${l}<input name="${k}" type="${t}" value="${esc(c[k])}" ${x}></label>`;
    return `<div class="page reglages"><h1>Réglages</h1>${!c.nom || !c.cabinet ? '<div class="alerte">Renseignez votre nom et votre cabinet : ils signent tous vos messages.</div>' : ''}<form id="reglages">
      <section><h2>Vous</h2><div class="grille">${ch('nom', 'Prénom et nom', 'text', 'required')}${ch('fonction', 'Fonction')}${ch('presentation', 'Comment vous vous présentez dans les mails')}${ch('cabinet', 'Cabinet', 'text', 'required')}${ch('telephone', 'Téléphone')}${ch('agenda', 'Lien de prise de rendez-vous', 'url', 'placeholder="https://calendly.com/…"')}<label>Accord interne avant d'écrire<select name="feu_vert"><option value="1" ${c.feu_vert ? 'selected' : ''}>Demandé pour chaque entreprise</option><option value="" ${c.feu_vert ? '' : 'selected'}>Pas nécessaire</option></select></label><label>Messagerie<select name="messagerie">${[['gmail', 'Gmail'], ['outlook', 'Outlook en ligne'], ['autre', 'Application de l\'ordinateur']].map(([k, t]) => `<option value="${k}" ${c.messagerie === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div></section>
      <section><h2>Veille</h2><div class="grille"><label>Lecture de la presse<select name="frequence_veille">${Object.entries(M.FREQUENCES).map(([k, t]) => `<option value="${k}" ${c.frequence_veille === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div><p class="doux">${v.le ? `Dernière lecture ${esc(heure(v.le))} : ${Number(v.articles).toLocaleString('fr-FR')} articles lus, ${v.nouveaux} retenus.` : 'Pas encore lancée.'} <button type="button" class="lien" data-a="actualiser">Lancer maintenant</button></p><p class="doux">L'analyse des profils par Claude a lieu une fois par jour, le matin.</p></section>
      <section><h2>Rythme</h2><div class="grille">${ch('nouveaux_par_jour', 'Nouveaux contacts par jour', 'number', 'min="0" max="40" required')}${ch('max_par_entreprise', 'Personnes en parallèle par entreprise', 'number', 'min="1" max="5" required')}${c.sequence.map((s, i) => i ? `<label>${{ relance: 'Relance', linkedin: 'Message LinkedIn', dernier: 'Dernier mail' }[s.modele] || s.modele}, jours ouvrés après<input name="delai${i}" type="number" min="1" max="60" value="${s.delai}" required></label>` : '').join('')}</div></section>
      <section><details><summary>Textes des relances et réponses</summary><p class="doux">Le premier message est propre à chaque contact. Mots remplacés : {appel} (Madame, Monsieur ou prénom, puis nom) {prenom} {nom} {entreprise} {mission} {cabinet} {presentation} {signature} {objet_precedent} {invitation}.</p>${['relance', 'linkedin', 'dernier', 'reponse'].map(k => `<label>${{ relance: 'Relance', linkedin: 'LinkedIn', dernier: 'Dernier mail', reponse: 'Réponse à une personne intéressée' }[k]}<textarea name="m_${k}">${esc(c.modeles[k].corps)}</textarea></label>`).join('')}<label>Phrase d'information et d'opposition, ajoutée au premier mail<textarea name="mention" required>${esc(c.mention)}</textarea></label></details></section>
      <p class="barre"><button class="principal">Enregistrer</button><button type="button" data-a="deconnecter">Se déconnecter</button></p></form></div>`;
  }

  // --- Actions ---
  function majLiens(id) {
    const x = parId.get(id), m = S.brouillons[id] || brouillon(x.ent, x.c, etapeDe(x.ent, x.c)), ad = $('#adresse') && $('#adresse').value.trim();
    if ($('#ouvrirMail')) $('#ouvrirMail').href = ad ? urlMessagerie(ad, m) : '#'; if ($('#perso')) $('#perso').href = urlClaude(promptClaude(x.ent, x.c, m));
  }
  let minuteurBrouillon;
  const enAttente = new Map();
  // Le premier message annonce une analyse : elle doit être faite et vérifiée, et son échéance encore à venir.
  const bloquePar = id => { const d = dossier(id); return !d.etape && M.dejaAilleurs(etat, parId.get(id).c) ? 'Cette personne est déjà suivie dans une autre fiche' : d.etape || !d.angle || !d.angle.analyse ? '' : M.analyseAFaire(d) ? 'Analyse à faire avant l\'envoi' : M.analyseAVerifier(d) ? 'Vérifiez d\'abord les chiffres de l\'analyse' : d.angle.echeance && d.angle.echeance.date < auj() ? 'L\'échéance citée est passée' : ''; };
  function viderBrouillons() { clearTimeout(minuteurBrouillon); for (const [id, b] of enAttente) sauver(id, { ...(suivi(id) || M.vide()), brouillon: b, maj: Date.now() }); enAttente.clear(); }
  app.addEventListener('input', e => {
    const t = e.target, id = t.dataset.id;
    if (t.id === 'corps' || t.id === 'objet') {
      const x = parId.get(id), a = etapeDe(x.ent, x.c);
      const k = $('#controle'); const b = S.brouillons[id] = { objet: $('#objet') ? $('#objet').value : '', corps: $('#corps').value }; majLiens(id); if (k) k.textContent = controleTexte(K.controler(b));
      enAttente.set(id, { ...b, canal: a.canal, ...(a.approche ? { approche: a.approche } : {}) }); clearTimeout(minuteurBrouillon); minuteurBrouillon = setTimeout(viderBrouillons, 2500);
    } else if (t.id === 'adresse') majLiens(id);
    if (t.id === 'corps') ajuster();
    if (t.id === 'corps' || t.id === 'objet' || t.id === 'adresse') return;
    if (t.id === 'q') { S.q = t.value; S.max = 60; const p = t.selectionStart; rendre(); $('#q').focus(); $('#q').setSelectionRange(p, p); }
  });
  app.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.civilite) {
      const id = t.dataset.civilite, { c } = parId.get(id), d0 = suivi(id) || M.vide(), d = { ...d0, civilite: t.value, maj: Date.now() }, sal = x => x && { ...x, corps: x.corps.replace('Bonjour ' + M.appel(c, d0), 'Bonjour ' + M.appel(c, d)) };
      viderBrouillons(); if (S.brouillons[id]) S.brouillons[id] = sal(S.brouillons[id]); const b = (suivi(id) || {}).brouillon; if (b) d.brouillon = sal(b);
      sauver(id, d); return rendre();
    }
    if (t.dataset.approche) {
      const id = t.dataset.approche, x = parId.get(id), k = t.value, d = { ...(suivi(id) || M.vide()), maj: Date.now() }; viderBrouillons(); delete S.brouillons[id]; delete d.brouillon;
      if (k !== 'mail') d.brouillon = { ...K.texteApproche(k, etat, x.ent, x.c, d), canal: K.APPROCHES[k].canal, approche: k };
      S.ouvert = null; sauver(id, d); rendre();
    } else if (t.dataset.compte) changerCompte([t.dataset.compte], t.value);
    else if (t.dataset.f) { S[t.dataset.f] = t.value; S.max = 60; rendre(); }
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
    else if (f.id === 'source') { const id = f.dataset.ent, l = etat.sources[id] = [...new Set([...(etat.sources[id] || []), v('url')])]; depot.enregistrer('suivi/sources.json', id, l); rendre(); toast('Source ajoutée'); }
    else if (f.id === 'ajout') {
      const ent = parId.get(f.dataset.ent).ent, c = { prenom: v('prenom'), nom: v('nom'), poste: v('poste'), email: v('email') || null, email_statut: v('email') ? 'verifie' : 'inconnu', linkedin: v('linkedin') || null, telephone: v('telephone') || null, source: 'Ajout manuel', vu_le: auj().slice(0, 7), priorite: 1 }, id = M.idContact(ent.id, c);
      if (parId.has(id)) return toast('Ce contact existe déjà');
      etat.ajouts[id] = { entreprise: ent.id, contact: c }; depot.enregistrer('suivi/ajouts.json', id, etat.ajouts[id]);
      ent.contacts.push({ ...c, id, ajoute: true }); parId.set(id, { ent, c: ent.contacts.at(-1) }); S.sel = id; rendre(); toast('Contact ajouté');
    } else if (f.id === 'reglages') {
      const c = etat.config, n = { ...c };
      for (const k of ['nom', 'fonction', 'cabinet', 'telephone', 'agenda', 'messagerie', 'mention', 'presentation', 'frequence_veille']) n[k] = v(k);
      n.feu_vert = !!v('feu_vert'); n.nouveaux_par_jour = +v('nouveaux_par_jour'); n.max_par_entreprise = +v('max_par_entreprise');
      n.sequence = c.sequence.map((s, i) => i ? { ...s, delai: +v('delai' + i) } : s);
      n.modeles = { ...c.modeles }; for (const k of ['relance', 'linkedin', 'dernier', 'reponse']) n.modeles[k] = { ...c.modeles[k], corps: v('m_' + k) };
      etat.config = depot.config = n; for (const k in n) depot.enregistrer('suivi/config.json', k, n[k]); toast('Réglages enregistrés'); rendre();
    }
  });
  const texteNote = () => { const t = ($('#reponseTexte') && $('#reponseTexte').value.trim()) || ($('#note') && $('#note').value.trim()); return t ? { texte: t } : {}; };
  function suivant(id) { // après un envoi, passer à l'action suivante de la journée
    if (S.vue !== 'jour') return rendre();
    const l = ordreAvant.filter(x => x !== id), i = ordreAvant.indexOf(id), reste = new Set(ordre());
    S.sel = innerWidth > 900 ? l.slice(Math.max(0, i)).concat(l).find(x => reste.has(x)) || null : null; rendre(); if ($('.panneau')) $('.panneau').scrollTop = 0;
  }
  let ordreAvant = [];
  const listeJour = () => { const p = M.planDuJour(etat, auj()); return { maintenant: p.actions, semaine: p.semaine, plus_tard: p.plusTard }[S.quand]; }, ordre = () => listeJour().map(x => x.c.id);
  document.addEventListener('click', async e => {
    if (e.target.closest('[data-appel]')) { S.ouvert = S.sel; setTimeout(rendre, 300); return; }
    const o = e.target.closest('[data-ouvre]');
    if (o) { if (o.getAttribute('href') === '#') { e.preventDefault(); $('#adresse').focus(); return toast('Indiquez d\'abord une adresse'); } if (M.manques({ objet: $('#objet').value, corps: $('#corps').value }).length) { e.preventDefault(); return toast('Il reste des éléments à compléter'); } if (bloquePar($('#corps').dataset.id)) { e.preventDefault(); return toast(bloquePar($('#corps').dataset.id)); } viderBrouillons(); S.ouvert = S.sel; setTimeout(rendre, 50); return; }
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a, id = S.sel; viderBrouillons();
    if (a === 'vue') { S.vue = b.dataset.v; S.sel = null; S.garder = false; S.ouvert = null; S.q = ''; S.max = 60; rendre(); scrollTo(0, 0); }
    else if (a === 'choisir' || a === 'fiche') { S.sel = b.dataset.id; const x = parId.get(S.sel); S.ouvert = null; if (x && !x.c && S.vue !== 'entreprises') { S.vue = 'entreprises'; } rendre(); $('.panneau').scrollTop = 0; if (innerWidth <= 900) scrollTo(0, 0); }
    else if (a === 'quand') { S.quand = b.dataset.q; S.sel = null; S.max = 60; rendre(); }
    else if (a === 'compte') { ordreAvant = ordre(); changerCompte([parId.get(id).ent.id], b.dataset.e); if (b.dataset.e !== 'libre' && S.vue === 'jour') suivant(id); }
    else if (a === 'toutLibre') changerCompte(listeEnt().filter(e => M.compte(etat, e) === 'a_demander').map(e => e.id), 'libre');
    else if (a === 'listeFeu') { const l = listeEnt().filter(e => M.compte(etat, e) === 'a_demander'); try { await navigator.clipboard.writeText('Bonjour,\n\nJe souhaite prospecter les entreprises suivantes. Y en a-t-il que vous suivez déjà, ou qu\'il ne faut pas contacter ?\n\n' + l.slice(0, 100).map(e => `- ${e.nom} (${nomPractice(e.practice)})`).join('\n')); toast(Math.min(100, l.length) + ' entreprises copiées'); } catch (x) { toast('Copie refusée par le navigateur'); } }
    else if (a === 'menu') { const m = $('#' + b.dataset.m), v = m.hidden; document.querySelectorAll('.menu').forEach(x => x.hidden = true); m.hidden = !v; if (v) m.scrollIntoView({ block: 'nearest' }); }
    else if (a === 'pasEnvoye') { S.ouvert = null; rendre(); }
    else if (a === 'reporter') { ordreAvant = ordre(); noter(id, { type: 'reporter', jusqu: M.plus(auj(), +b.dataset.n) }, 'Reporté au ' + court(M.plus(auj(), +b.dataset.n))); suivant(id); }
    else if (a === 'oterSource') { const k = b.dataset.id; etat.sources[k] = etat.sources[k].filter((x, i) => i !== +b.dataset.i); depot.enregistrer('suivi/sources.json', k, etat.sources[k]); rendre(); }
    else if (a === 'validerAnalyse') { const id = b.dataset.id; viderBrouillons(); const d = dossier(id), v = x => sauver(id, { ...(suivi(id) || M.vide()), angle: { ...d.angle, ts: Date.now(), analyse: { ...d.angle.analyse, valide: x } }, maj: Date.now() }); v(auj()); rendre(); toast('Chiffres marqués comme vérifiés', () => { v(null); rendre(); }); }
    else if (a === 'actualiser') { depot.enregistrer('veille/demande.json', 'le', new Date().toISOString()); toast('Lecture de la presse lancée : résultat dans 1 à 2 minutes'); setTimeout(recharger, 90000); }
    else if (a === 'fermer') { S.sel = null; S.ouvert = null; rendre(); }
    else if (a === 'plus') { S.max += 200; rendre(); }
    else if (a === 'recharger') recharger();
    else if (a === 'feux') { S.vue = 'jour'; S.quand = 'maintenant'; S.sel = 'feux'; rendre(); $('.panneau').scrollTop = 0; if (innerWidth <= 900) scrollTo(0, 0); }
    else if (a === 'etatPiste') { const k = b.dataset.id, av = etat.pistes[k], p = K.pistes(etat, auj()), x = [...p.ouvertes, ...p.closes].find(y => y.id === k), ecr = v => { etat.pistes[k] = v; depot.enregistrer('suivi/pistes.json', k, v); }; ecr({ ...x, etat: b.dataset.e, le: auj(), maj: Date.now() }); S.sel = null; rendre(); toast({ faite: 'Marquée comme faite', ecartee: 'Écartée', prete: 'Rouverte' }[b.dataset.e], () => { ecr(av || { ...x, etat: 'prete', maj: Date.now() }); rendre(); }); }
    else if (a === 'copierPiste') { const p = K.pistes(etat, auj()), x = [...p.ouvertes, ...p.closes].find(y => y.id === b.dataset.id), c = parId.get(x.contact || x.entreprise); await copier([x.livrable, x.corps && (c ? M.remplir({ objet: '', corps: x.corps }, etat, c.ent, c.c || { prenom: '[prénom]', nom: '' }, null, !!c.c).corps : x.corps)].filter(Boolean).join('\n\n'), 'Texte copié'); }
    else if (a === 'copierFeu') { const g = K.demandesFeuVert(etat, auj()).find(y => y.p.slug === b.dataset.p); if (await copier(K.messageFeuVert(g, etat.config), 'Message copié : envoyez-le à ' + (g.partners[0] || 'un partner'))) { for (const y of g.l) { const v = { ...(etat.comptes[y.e.id] || {}), etat: 'a_demander', demande: auj(), le: auj() }; etat.comptes[y.e.id] = v; depot.enregistrer('suivi/comptes.json', y.e.id, v); } const h = $('.panneau').scrollTop; rendre(); $('.panneau').scrollTop = h; } }
    else if (a === 'copier') { if (b.dataset.ouvrir) { S.ouvert = id; setTimeout(rendre, 400); } if (b.dataset.puis) { const x = parId.get(id); open(M.linkedin(x.ent, x.c).url, '_blank', 'noopener'); S.ouvert = id; setTimeout(rendre, 400); } try { await navigator.clipboard.writeText($('#corps').value); toast('Message copié'); } catch (x) { $('#corps').select(); toast('Sélectionné : copiez avec Ctrl ou Cmd + C'); } }
    else if (a === 'envoye') {
      const m = { objet: $('#objet') ? $('#objet').value : '', corps: $('#corps').value }, mq = M.manques(m); if (mq.length) return toast('À compléter : ' + mq.join(', ')); const bl = bloquePar($('#corps').dataset.id); if (bl) return toast(bl);
      ordreAvant = ordre(); S.ouvert = null;
      const d0 = suivi(id) || {}, meth = K.METHODES[approcheDe(id)] && !d0.etape ? approcheDe(id) === 'mail' ? (d0.angle || {}).methode || 'mail' : approcheDe(id) : null;
      noter(id, { type: 'envoi', canal: b.dataset.canal, objet: m.objet, texte: m.corps, ...(meth ? { methode: meth } : {}) }, 'Envoi noté'); const d = { ...suivi(id) }; delete d.gmail; sauver(id, d); suivant(id);
    } else if (a === 'modele') { delete S.brouillons[id]; const d = { ...(suivi(id) || M.vide()), maj: Date.now() }; delete d.brouillon; sauver(id, d); rendre(); }
    else if (a === 'reponse') { const c = b.dataset.c; if (c === 'absent' || c === 'plus_tard') saisir(c, 'Recontacter le', 'date'); else { noter(id, { type: 'reponse', categorie: c, ...texteNote() }, 'Réponse enregistrée'); rendre(); } }
    else if (a === 'demander') saisir(b.dataset.t, b.dataset.t === 'rdv' ? 'Date et heure' : 'Reporter au', b.dataset.t === 'rdv' ? 'datetime-local' : 'date');
    else if (a === 'evt') { ordreAvant = ordre(); noter(id, { type: b.dataset.t, ...texteNote() }); if (b.dataset.t === 'perdu' && S.vue === 'jour') suivant(id); else rendre(); }
    else if (a === 'annuler') { sauver(id, M.annuler(suivi(id), b.dataset.e, etat.config)); rendre(); }
    else if (a === 'deconnecter') { await depot.vider(); if (depot.enAttente()) return toast('Des modifications ne sont pas enregistrées'); garder('prospection.jeton', null); try { await caches.delete('prospection'); } catch (x) {} connexion(); }
    else if (a === 'csv') exporter();
  });
  async function copier(t, ok) { try { await navigator.clipboard.writeText(t); toast(ok); return true; } catch (x) { toast('Copie refusée par le navigateur'); return false; } }
  function saisir(t, l, type) { $('#saisie').innerHTML = `<form id="saisieDate" class="bloc" data-t="${t}"><label>${l}<input name="quand" type="${type}" ${type === 'date' ? `min="${M.plus(auj(), 1)}"` : ''} required></label><p><button class="principal">Enregistrer</button></p></form>`; $('#saisie input').focus(); }
  function exporter() {
    // Un tableur exécute une cellule qui commence par = + - @ : on la neutralise.
    const q = v => { v = String(v == null ? '' : v); if (/^[=+\-@\t]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    const l = [['Practice', 'Entreprise', 'Prénom', 'Nom', 'Poste', 'Email', 'Email statut', 'Téléphone', 'LinkedIn', 'Statut', 'Prochaine action', 'Source']];
    for (const e of etat.entreprises) for (const c of e.contacts) { const d = suivi(c.id) || M.vide(), m = M.email(e, c, d); l.push([nomPractice(e.practice), e.nom, c.prenom, c.nom, c.poste, m.adresse, m.statut, c.telephone, M.linkedin(e, c).url, M.STATUTS[d.statut], d.prochaine, c.source]); if (m.statut === 'estime' && d.statut === 'a_contacter') { const x = l[l.length - 1]; x[5] = ''; x[6] = 'calculée au moment d\'écrire'; } }
    const u = URL.createObjectURL(new Blob(['\ufeff' + l.map(x => x.map(q).join(';')).join('\r\n')], { type: 'text/csv' })), a = document.createElement('a'); a.href = u; a.download = 'prospection-' + auj() + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  }
  document.addEventListener('visibilitychange', () => { if (!depot || !etat) return; if (document.hidden) { viderBrouillons(); if (depot.enAttente()) depot.vider(); } else if (Date.now() - dernierChargement > 6e4) recharger(); });
  addEventListener('beforeunload', e => { if (depot && (depot.enAttente() || enAttente.size)) e.preventDefault(); });
  const j = retrouver('prospection.jeton'); j ? ouvrir(j, retrouver('prospection.depot')) : connexion();
})();
