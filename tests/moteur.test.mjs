import test from 'node:test'; import assert from 'node:assert/strict'; import '../moteur.js'; import '../methodes.js';
const M = globalThis.Moteur, cfg = M.configurer({ nom: 'Test', cabinet: 'Cab', nouveaux_par_jour: 4, feu_vert: false, preuve: false });
const ent = (practice, nom, n, x = {}) => M.preparer({ nom, email_format: '{prenom}.{nom}@' + M.slug(nom) + '.fr', missions: [{ titre: 'Prix' }], ...x,
  contacts: Array.from({ length: n }, (_, i) => ({ prenom: 'Jean-Noël', nom: `D'Été ${'abcdefghij'[i]}`, niveau: 'comex', source: 'https://x.fr' })) }, practice, nom).ent;
const etat = (...e) => ({ config: cfg, practices: [], entreprises: e, suivi: {} });
const faire = (s, c, evt) => s.suivi[c.id] = M.ajouter(s.suivi[c.id], evt, cfg).doc;
const envoi = date => ({ type: 'envoi', canal: 'email', date, objet: 'Sujet' });

test('emails calculés, formats incomplets refusés', () => {
  assert.equal(M.calculerEmail('{prenom}.{nom}@a.fr', { prenom: 'Jean-Noël', nom: "D'Été" }), 'jean-noel.dete@a.fr');
  assert.equal(M.calculerEmail('{p}{nom}@a.fr', { prenom: 'Élodie', nom: 'de La Tour' }), 'edelatour@a.fr');
  assert.equal(M.calculerEmail('{prenom}.{nom}', { prenom: 'A', nom: 'B' }), null);
  assert.equal(M.calculerEmail('{initiale}@a.fr', { prenom: 'A', nom: 'B' }), null);
});
test('jours ouvrés français', () => {
  assert.ok(M.feries(2027).has('2027-03-29')); assert.ok(M.feries(2027).has('2027-05-06')); assert.ok(M.feries(2027).has('2027-05-17'));
  assert.equal(M.plusOuvres('2026-12-31', 1), '2027-01-04'); assert.equal(M.plusOuvres('2026-12-24', 1), '2026-12-28');
});
test('contact sans source et doublon écartés', () => {
  const r = M.preparer({ nom: 'X', contacts: [{ prenom: 'A', nom: 'B' }, { prenom: 'C', nom: 'D', source: 's' }, { prenom: 'C', nom: 'D', source: 's' }] }, 'p', 'x');
  assert.equal(r.ent.contacts.length, 1); assert.equal(r.erreurs.length, 2); assert.equal(r.ent.contacts[0].id, 'p--x--c-d');
});
test('plan : quota, alternance des practices, un seul par entreprise', () => {
  const p = M.planDuJour(etat(ent('a', 'A1', 5), ent('a', 'A2', 5), ent('a', 'A3', 5), ent('b', 'B1', 5), ent('b', 'B2', 5)), '2027-01-05').actions;
  assert.equal(p.length, 4); assert.equal(p.filter(x => x.ent.practice === 'b').length, 2); assert.equal(new Set(p.map(x => x.ent.id)).size, 4);
});
test('pas de nouveau contact un week-end ni un jour férié', () => {
  for (const j of ['2027-01-01', '2027-01-02']) assert.equal(M.planDuJour(etat(ent('a', 'A1', 2)), j).actions.length, 0);
});
test('séquence complète puis fin', () => {
  const e = ent('a', 'A1', 1), s = etat(e), c = e.contacts[0];
  let j = '2027-01-05'; const canaux = [];
  for (let i = 0; i < 4; i++) { const a = M.planDuJour(s, j).actions; assert.equal(a.length, 1, 'étape ' + i); canaux.push(a[0].canal); faire(s, c, { ...envoi(j), canal: a[0].canal }); assert.equal(M.planDuJour(s, j).actions.length, 0); j = s.suivi[c.id].prochaine || j; }
  assert.deepEqual(canaux, ['email', 'email', 'linkedin', 'email']); assert.equal(s.suivi[c.id].prochaine, null);
  assert.equal(M.planDuJour(s, '2027-06-01').actions.length, 0);
});
test('format estimé : un seul envoi tant que non confirmé, puis deux', () => {
  const e = ent('a', 'A1', 5), s = etat(e); faire(s, e.contacts[0], envoi('2027-01-05'));
  assert.equal(M.planDuJour(s, '2027-01-06').actions.length, 0);
  assert.equal(M.planDuJour(s, '2027-01-07').actions.filter(a => a.type === 'nouveau').length, 1);
});
test('deux rejets bloquent l\'entreprise et alertent ; le contact rejeté passe sur LinkedIn', () => {
  const e = ent('a', 'A1', 5), s = etat(e);
  for (const i of [0, 1]) { faire(s, e.contacts[i], envoi('2027-01-05')); faire(s, e.contacts[i], { type: 'rebond', date: '2027-01-05' }); }
  const p = M.planDuJour(s, '2027-01-06'); assert.equal(p.alertes.length, 1); assert.ok(p.actions.every(a => a.type === 'relance' && a.canal === 'linkedin'));
});
test('une réponse suspend les collègues', () => {
  const e = ent('a', 'A1', 4), s = etat(e); faire(s, e.contacts[0], envoi('2027-01-05')); faire(s, e.contacts[1], envoi('2027-01-05'));
  faire(s, e.contacts[0], { type: 'reponse', categorie: 'interesse', date: '2027-01-06' });
  const a = M.planDuJour(s, '2027-02-01').actions; assert.equal(a.length, 1); assert.equal(a[0].type, 'reponse');
});
test('stop est définitif dans le plan', () => {
  const e = ent('a', 'A1', 1), s = etat(e); faire(s, e.contacts[0], envoi('2027-01-05')); faire(s, e.contacts[0], { type: 'reponse', categorie: 'stop', date: '2027-01-06' });
  assert.equal(M.planDuJour(s, '2027-12-01').actions.length, 0);
});
test('absence : reprise à la date de retour, sans perdre l\'étape', () => {
  const e = ent('a', 'A1', 1), s = etat(e), c = e.contacts[0]; faire(s, c, envoi('2027-01-05')); faire(s, c, { type: 'reponse', categorie: 'absent', retour: '2027-01-18', date: '2027-01-05' });
  assert.equal(s.suivi[c.id].prochaine, '2027-01-18'); assert.equal(s.suivi[c.id].etape, 1);
});
test('annuler revient en arrière ; la fusion garde tout et respecte l\'annulation', () => {
  const e = ent('a', 'A1', 1), c = e.contacts[0], base = M.ajouter(null, envoi('2027-01-05'), cfg).doc;
  const x = M.ajouter(base, { type: 'note', texte: 'x', date: '2027-01-06' }, cfg).doc, y = M.ajouter(base, { type: 'reponse', categorie: 'interesse', date: '2027-01-06' }, cfg).doc;
  const f = M.fusionner(x, y, cfg); assert.equal(f.evenements.length, 3); assert.equal(f.statut, 'repondu');
  const u = M.annuler(base, base.evenements[0].id, cfg); assert.equal(u.statut, 'a_contacter'); assert.equal(M.fusionner(u, base, cfg).statut, 'a_contacter');
});
test('practice gagnée : plus de nouveaux contacts', () => {
  const a = ent('a', 'A1', 1), b = ent('a', 'A2', 1), s = etat(a, b); faire(s, a.contacts[0], { type: 'gagne', date: '2027-01-05' });
  assert.equal(M.planDuJour(s, '2027-01-06').actions.length, 0);
});
test('messages : jetons remplis, mention d\'opposition sur le premier mail', () => {
  const e = ent('a', 'A1', 1, {}), s = etat(e);
  const m = M.message(s, e, e.contacts[0], null, 'premier'); assert.ok(m.corps.includes('stop')); assert.ok(M.manques(m).includes('[constat chiffré]'));
  faire(s, e.contacts[0], envoi('2027-01-05')); assert.equal(M.message(s, e, e.contacts[0], s.suivi[e.contacts[0].id], 'relance').objet, 'Re: Sujet');
});
test('bilan', () => {
  const e = ent('a', 'A1', 2), s = etat(e); faire(s, e.contacts[0], envoi('2027-01-05')); faire(s, e.contacts[0], { type: 'reponse', categorie: 'interesse', date: '2027-01-06' });
  const b = M.bilan(s); assert.equal(b.total.contactes, 1); assert.equal(b.parPractice.a.positives, 1); assert.equal(b.parEtape[1], 1);
});
test('un mail envoyé avant le rendez-vous ne déplace pas sa date', () => {
  let d = M.ajouter(null, { type: 'rdv', quand: '2027-03-02T10:30', date: '2027-01-05' }, cfg).doc; d = M.ajouter(d, envoi('2027-01-06'), cfg).doc;
  assert.equal(d.prochaine, '2027-03-02'); assert.equal(d.statut, 'rdv');
});

const angle = (urgence, date, x = {}) => ({ urgence, date, texte: 'raison', ts: 1, objet: 'O', corps: 'Bonjour {prenom}\n{signature}', ...x });
test('typage des titres', () => {
  for (const [t, k] of [['Untel nommé directeur général de X', 'nomination'], ['X rachète Y', 'acquisition'], ['X lève 20 millions', 'financement'], ['X augmente ses prix', 'prix'], ['X victime d\'une cyberattaque', 'sensible'], ['Le bilan de X', 'autre']]) assert.equal(M.typer(t), k, t);
});
test('une opportunité vérifiée passe en tête, même hors quota ; « plus tard » attend', () => {
  const e = [1, 2, 3, 4, 5, 6].map(i => ent('a', 'A' + i, 2)), s = etat(...e);
  s.suivi[e[5].contacts[1].id] = { ...M.vide(), angle: angle('maintenant', '2027-01-04') }; s.suivi[e[0].contacts[0].id] = { ...M.vide(), angle: angle('plus_tard', '2027-01-04', { revoir: '2027-02-01' }) }; s.suivi[e[0].contacts[1].id] = { ...M.vide(), angle: angle('plus_tard', '2027-01-04', { revoir: '2027-02-01' }) };
  const p = M.planDuJour(s, '2027-01-05'); assert.equal(p.actions[0].c.id, e[5].contacts[1].id); assert.equal(p.actions[0].type, 'opportunite'); assert.ok(!p.actions.some(a => a.ent === e[0])); assert.ok(p.plusTard.some(a => a.ent === e[0])); assert.equal(p.actions.length, 4);
  assert.ok(M.message(s, e[5], e[5].contacts[1], s.suivi[e[5].contacts[1].id], 'premier').corps.startsWith('Bonjour Jean-Noël\nTest'));
});
test('actualité non vérifiée : cette semaine, puis s\'efface ; sujet sensible : attendre', () => {
  const e = ent('a', 'A1', 1), s = etat(e), c = e.contacts[0]; s.veille = { [e.id]: [{ date: '2027-01-04', titre: 'A1 rachète B', type: 'acquisition', source: 'x.fr', url: 'https://x.fr' }] };
  assert.equal(M.urgence(s, e, c, '2027-01-05').niveau, 'semaine'); assert.equal(M.urgence(s, e, c, '2027-03-05').niveau, 'plus_tard');
  s.veille[e.id].push({ date: '2027-01-05', titre: 'Accident', type: 'sensible' }); assert.equal(M.urgence(s, e, c, '2027-01-05').niveau, 'plus_tard');
});
test('actualité après un envoi : relance avancée une seule fois', () => {
  const e = ent('a', 'A1', 1), s = etat(e), c = e.contacts[0]; faire(s, c, envoi('2027-01-05')); s.suivi[c.id].angle = angle('maintenant', '2027-01-06');
  assert.equal(M.planDuJour(s, '2027-01-06').actions[0].type, 'opportunite'); faire(s, c, envoi('2027-01-06')); assert.equal(M.planDuJour(s, '2027-01-06').actions.length, 0);
});
test('fusion : une analyse de Claude n\'est pas effacée par un écran resté ouvert', () => {
  const a = { ...M.vide(), maj: 5, angle: angle('maintenant', '2027-01-04') }, b = { ...M.vide(), maj: 9, brouillon: { objet: 'x', corps: 'y' } }; const f = M.fusionner(b, a, cfg); assert.ok(f.angle && f.brouillon);
});

test('fréquence de la veille', () => {
  const m = new Date('2027-01-05T04:23:00Z'), hier = '2027-01-04T04:23:00Z'; // mardi, 5 h 23 à Paris
  for (const [f, r] of [['jour', true], ['ouvre', true], ['bihebdo', false], ['hebdo', false], ['pause', false], ['4h', true], ['demi', true]]) assert.equal(M.veilleDue(f, hier, m), r, f);
  assert.equal(M.veilleDue('jour', '2027-01-05T03:00:00Z', m), false); assert.equal(M.veilleDue('demi', '2027-01-05T04:23:00Z', new Date('2027-01-05T11:23:00Z')), true); assert.equal(M.veilleDue('jour', null, m), true);
});

test('feu vert : demandé par défaut ; une entreprise suivie ou interdite sort du plan', () => {
  const e = ent('a', 'A1', 2), s = etat(e); s.config = M.configurer({ nom: 'T', cabinet: 'C', preuve: false }); assert.equal(M.compte(s, e), 'a_demander'); assert.equal(M.planDuJour(s, '2027-01-05').actions.length, 1);
  for (const x of ['suivi', 'interdit']) { s.comptes = { [e.id]: { etat: x } }; assert.equal(M.planDuJour(s, '2027-01-05').actions.length, 0); }
});
test('une adresse estimée n\'est pas conservée, une adresse publiée oui', () => {
  const p = st => M.preparer({ nom: 'X', email_format: '{prenom}.{nom}@x.fr', contacts: [{ prenom: 'A', nom: 'B', email: 'a.b@x.fr', email_statut: st, source: 's' }] }, 'p', 'x').ent.contacts[0].email; assert.equal(p('estime'), null); assert.equal(p('verifie'), 'a.b@x.fr');
});

const K = globalThis.Methodes, analyse = (urgence, x = {}) => angle(urgence, '2027-01-04', { faits: [{ texte: 'Achat de B', source: 'https://x.fr/a', date: '2027-01-03' }], corps: 'Bonjour {prenom},\n\nVous achetez B.\n\nQuels prix garder ?\n\n{signature}', ...x });
test('sans fait daté et sourcé, aucun premier message n\'est proposé', () => {
  const e = ent('a', 'A1', 1), s = etat(e), c = e.contacts[0]; s.config = M.configurer({ nom: 'T', cabinet: 'C' }); const n = () => M.planDuJour(s, '2027-01-05').actions.length;
  assert.equal(n(), 0); s.suivi[c.id] = { ...M.vide(), angle: analyse('semaine') }; assert.equal(n(), 1);
  for (const x of [{ faits: [] }, { corps: '' }, { faits: [{ texte: 'Vieux', source: 'https://x.fr', date: '2026-06-01' }] }]) { s.suivi[c.id].angle = analyse('semaine', x); assert.equal(n(), 0); }
});
test('approches : partent du fait vérifié, calcul du 1 % exact, opposition seulement par mail', () => {
  const e = ent('a', 'A1', 1), s = etat(e), c = e.contacts[0], d = { ...M.vide(), angle: analyse('maintenant', { date: new Date().toISOString().slice(0, 10), faits: [{ texte: 'x', source: 'https://x.fr', date: new Date().toISOString().slice(0, 10) }] }) };
  assert.ok(!K.approchesDe(d).some(x => x[0] === 'un_pourcent')); d.angle.ca = { meur: 2500, annee: 2025 }; assert.ok(K.approchesDe(d).some(x => x[0] === 'un_pourcent'));
  assert.ok(!K.approchesDe(d, { practice: 'private-equity' }).some(x => x[0] === 'un_pourcent'));
  const t = k => K.texteApproche(k, s, e, c, d).corps; assert.match(t('un_pourcent'), /2,5 milliards d'euros en 2025/); assert.match(t('un_pourcent'), /environ 25 millions/);
  for (const k of Object.keys(K.APPROCHES)) { assert.ok(!/undefined|null|\{\w+\}/.test(t(k)), k + t(k)); assert.equal(t(k).includes('répondez simplement « stop »'), K.APPROCHES[k].canal === 'email', k); }
});
test('pistes : résultats, fonds, voisins ; entreprise interdite exclue ; état conservé', () => {
  const a = ent('a', 'A1', 1, { secteur: 'S' }), b = ent('a', 'A2', 1, { secteur: 'S' }), f = ent('pe', 'F', 1), s = etat(a, b, f); s.suivi[a.contacts[0].id] = { ...M.vide(), angle: analyse('maintenant') };
  s.evenements = [{ date: '2027-02-18', fiches: [a.id], texte: 'Résultats', source: 'https://x.fr' }]; s.liens = [{ fonds: f.id, societe: 'Z', practice: 'a', source: 'https://x.fr' }];
  const l = () => K.pistes(s, '2027-01-05').ouvertes.map(p => p.methode).sort(); assert.deepEqual(l(), ['cle_fonds', 'effet_voisin', 'lendemain']); assert.equal(K.pistes(s, '2027-01-05').aPreparer.length, 0); assert.equal(K.pistes(s, '2027-02-15').aPreparer.length, 1);
  s.comptes = { [a.id]: { etat: 'interdit' } }; assert.deepEqual(l(), ['cle_fonds']); s.pistes = { ['auto--fonds--' + f.id]: { etat: 'faite' } }; assert.deepEqual(l(), []);
});
test('bilan par méthode et seuil d\'arrêt', () => {
  const e = ent('a', 'A1', 10), s = etat(e); for (const c of e.contacts) faire(s, c, { ...envoi('2027-01-05'), methode: 'cle_fonds' });
  assert.equal(K.bilanMethodes(s).cle_fonds.arreter, true); faire(s, e.contacts[0], { type: 'rdv', date: '2027-01-06', quand: '2027-01-08T10:00' }); assert.equal(K.bilanMethodes(s).cle_fonds.arreter, false);
});
test('feux verts : un message par practice, seulement les entreprises qui ont une raison', () => {
  const a = ent('a', 'A1', 1), b = ent('a', 'A2', 1), s = etat(a, b); s.config = M.configurer({ nom: 'T', cabinet: 'C' }); s.practices = [{ slug: 'a', nom: 'A', partners: ['Ada Un'] }]; s.suivi[a.contacts[0].id] = { ...M.vide(), angle: analyse('maintenant') };
  const g = K.demandesFeuVert(s, '2027-01-05'); assert.equal(g.length, 1); assert.equal(g[0].l.length, 1); assert.match(K.messageFeuVert(g[0], s.config), /Bonjour Ada,[\s\S]*A1/); s.comptes = { [a.id]: { etat: 'libre' } }; assert.equal(K.demandesFeuVert(s, '2027-01-05').length, 0);
});

test('ton : les textes de l\'outil ne sonnent pas comme une plaquette, et l\'écran signale ceux qui le font', () => {
  const e = ent('a', 'A1', 1), s = etat(e), c = e.contacts[0];
  assert.deepEqual(K.controler(M.remplir(M.composer(s), s, e, c)).remarques, []);
  assert.ok(K.controler({ objet: 'x', corps: 'J\'aimerais mieux comprendre. Votre avis m\'aiderait, 20 minutes ?' }).remarques.length);
  for (const k of ['relance', 'linkedin', 'dernier', 'reponse']) assert.ok(!K.FORMULES.test(M.CONFIG.modeles[k].corps) && !K.FAMILIER.test(M.CONFIG.modeles[k].corps), k);
  assert.ok(K.controler({ objet: 'x', corps: 'Je travaille chez X sur la monétisation. Un sujet pour vous ?' }).remarques.length);
  assert.ok(K.controler({ objet: 'x', corps: 'J\'adore ce truc :) Un café ?' }).remarques.length);
});

test('civilité : connue ou absente, jamais devinée d\'après le prénom', () => {
  assert.equal(M.appel({ prenom: 'Camille', nom: 'Roy', poste: 'Directeur général' }), 'Camille Roy');
  assert.equal(M.appel({ prenom: 'Camille', nom: 'Roy', poste: 'Directrice générale' }), 'Madame Roy');
  assert.equal(M.appel({ prenom: 'Camille', nom: 'Roy' }, { civilite: 'Monsieur' }), 'Monsieur Roy');
  assert.equal(M.appel({ prenom: 'Camille', nom: 'Roy', poste: 'Directrice' }, { civilite: 'aucune' }), 'Camille Roy');
});

test('analyse à faire : visible, et le mail reste incomplet tant que le constat manque', () => {
  const e = ent('a', 'A1', 1), s = etat(e), c = e.contacts[0], d = { ...M.vide(), angle: { ...angle('maintenant', '2027-01-04'), corps: M.CONFIG.modeles.premier.corps } }; s.suivi[c.id] = d;
  assert.ok(M.analyseAFaire(d)); assert.ok(M.manques(M.message(s, e, c, d, 'premier')).includes('[constat chiffré]'));
  d.angle.corps = 'Bonjour {appel},\n\nJ\'ai comparé 5 villes : 12 % d\'écart.\n\n{presentation}\n\nUne rencontre de 20 minutes ?\n\n{signature}'; assert.ok(!M.analyseAFaire(d));
  d.angle.analyse = { quoi: 'x' }; assert.ok(M.analyseAVerifier(d)); d.angle.analyse.valide = '2027-01-05'; assert.ok(!M.analyseAVerifier(d));
  d.angle.faits = []; assert.ok(!M.preuve(d, '2027-01-05')); d.angle.echeance = { date: '2027-02-01', source: 'https://x.fr' }; assert.ok(M.preuve(d, '2027-01-05')); assert.ok(!M.preuve(d, '2027-02-02'));
});

test('analyses : mail tiré de l\'analyse, vérification partagée entre collègues, avancement', () => {
  const e = ent('a', 'A1', 3), s = etat(e), [x, y, z] = e.contacts, mail = { objet: 'Prix', paragraphe: 'À l\'approche du 1er mars, j\'ai comparé 9 prix.', fin: 'Une rencontre de 20 minutes ?', echeance: { date: '2027-03-01', texte: 'Fin', source: 'https://x.fr' } };
  s.analyses = { analyses: { k: { entreprise: e.id, titre: 'T', statut: 'solide', releve_le: '2027-01-04', sources: [{ titre: 'S', url: 'https://x.fr' }], interpretation: 'I' } }, contacts: { [x.id]: { analyse: 'k', statut: 'adapte', angle: 'A', mail }, [y.id]: { analyse: 'k', statut: 'adapte', angle: 'B', mail }, } };
  const d = M.dossier(s, x.id); assert.ok(M.analyseAVerifier(d)); assert.ok(M.preuve(d, '2027-01-05')); assert.match(M.message(s, e, x, d, 'premier').corps, /9 prix/); assert.equal(s.suivi[x.id], undefined);
  s.suivi[x.id] = { ...d, angle: { ...d.angle, analyse: { ...d.angle.analyse, valide: '2027-01-05' } } }; assert.ok(!M.analyseAVerifier(M.dossier(s, y.id)));
  s.analyses.analyses.k.releve_le = '2027-01-08'; assert.ok(M.analyseAVerifier(M.dossier(s, y.id)));
  s.analyses.analyses.k.statut = 'insuffisant'; assert.equal(M.dossier(s, y.id).angle, undefined);
  assert.equal(M.analyseDe(s, z.id).statut, 'sans'); const p = M.avancement(s); assert.deepEqual([p.contacts, p.adapte, p.sans, p.analysees], [3, 2, 1, 1]);
});

test('une même personne présente dans deux entreprises n\'est contactée qu\'une fois', () => {
  const a = ent('a', 'A1', 1), b = ent('b', 'B1', 1), s = etat(a, b); assert.equal(M.planDuJour(s, '2027-01-05').actions.length, 2);
  faire(s, a.contacts[0], envoi('2027-01-05')); assert.equal(M.dejaAilleurs(s, b.contacts[0]), a.contacts[0].id); assert.equal(M.planDuJour(s, '2027-01-06').actions.length, 0);
});

test('plan : une personne peu concernée n\'est pas proposée, celle qui a une analyse passe devant', () => {
  const e = ent('a', 'A1', 3), s = etat(e), [x, y] = e.contacts, qui = () => M.planDuJour(s, '2027-01-05').actions.map(a => a.c.id), premier = qui()[0], autre = [x, y].find(c => c.id !== premier).id;
  s.analyses = { analyses: { k: { entreprise: e.id, statut: 'solide', sources: [] } }, contacts: { [autre]: { analyse: 'k', statut: 'adapte', angle: 'A' } } }; assert.equal(qui()[0], autre);
  for (const c of e.contacts) s.analyses.contacts[c.id] = { analyse: null, statut: 'peu_pertinent', angle: 'X' }; assert.equal(qui().length, 0);
});
