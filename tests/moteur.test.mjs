import test from 'node:test'; import assert from 'node:assert/strict'; import '../moteur.js';
const M = globalThis.Moteur, cfg = M.configurer({ nom: 'Test', cabinet: 'Cab', nouveaux_par_jour: 4 });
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
  const e = ent('a', 'A1', 1, { mail_type: { objet: '{entreprise}', corps: 'Bonjour {prenom},\n{signature}' } }), s = etat(e);
  const m = M.message(s, e, e.contacts[0], null, 'premier'); assert.equal(m.objet, 'A1'); assert.ok(m.corps.includes('stop')); assert.deepEqual(M.manques(m), []);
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
