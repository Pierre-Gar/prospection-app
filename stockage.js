// Lecture et écriture dans le dépôt privé, avec le jeton de l'utilisateur. Le jeton reste dans ce navigateur.
(function (g) {
  const API = 'https://api.github.com', M = g.Moteur;
  const b64 = s => { const o = new TextEncoder().encode(s); let r = ''; for (let i = 0; i < o.length; i += 32768) r += String.fromCharCode(...o.subarray(i, i + 32768)); return btoa(r); };
  class Depot {
    constructor(jeton, nom) { this.jeton = jeton; this.nom = nom; this.sales = new Map(); this.surEtat = () => {}; this.file = Promise.resolve(); }
    async appel(chemin, opt = {}) {
      const r = await fetch(API + '/repos/' + this.nom + chemin, { cache: 'no-store', ...opt, headers: { Authorization: 'Bearer ' + this.jeton, Accept: opt.brut ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' } });
      if (!r.ok) { const e = new Error({ 401: 'Jeton refusé ou expiré.', 403: 'GitHub refuse l\'accès (droits du jeton ou limite horaire).', 404: 'Dépôt introuvable avec ce jeton.' }[r.status] || 'Erreur GitHub ' + r.status); e.code = r.status; throw e; }
      return opt.brut ? r.text() : r.json();
    }
    async verifier() {
      const d = await this.appel('');
      if (!d.private) throw new Error('Ce dépôt est public : l\'outil refuse de l\'utiliser, car il contient des coordonnées.');
      if (d.permissions && !d.permissions.push) throw new Error('Ce compte ne peut pas écrire dans le dépôt.');
      // Un jeton en lecture seule passerait le contrôle précédent : on dépose un fragment sans effet pour en être sûr.
      try { await this.appel('/git/blobs', { method: 'POST', body: JSON.stringify({ content: 'test', encoding: 'utf-8' }) }); } catch (e) { if (e.code === 403 || e.code === 404) throw new Error('Ce jeton peut lire mais pas écrire. Dans GitHub, passez « Contents » sur « Read and write ».'); throw e; }
    }
    async dossier(nom) { try { return await this.appel('/contents/' + nom); } catch (e) { if (e.code === 404) return []; throw e; } }
    async blob(sha) {
      const cle = 'https://cache.local/' + this.nom + '/' + sha; let c = null;
      try { c = await caches.open('prospection'); const r = await c.match(cle); if (r) return r.json(); } catch (e) {}
      const t = await this.appel('/git/blobs/' + sha, { brut: true });
      try { if (c) await c.put(cle, new Response(t)); } catch (e) {}
      return JSON.parse(t);
    }
    async lire(chemin) {
      try { const f = await this.appel('/contents/' + chemin); return { sha: f.sha, donnees: JSON.parse(f.content ? new TextDecoder().decode(Uint8Array.from(atob(f.content.replace(/\s/g, '')), x => x.charCodeAt(0))) : await this.appel('/git/blobs/' + f.sha, { brut: true })) }; }
      catch (e) { if (e.code === 404) return { sha: null, donnees: null }; throw e; }
    }
    async charger(progres) {
      const fd = (await this.dossier('donnees')).filter(f => f.name.endsWith('.json')); let n = 0;
      const lus = {}; await Promise.all(fd.map(async f => { lus[f.name] = await this.blob(f.sha); progres && progres(++n, fd.length); }));
      const practices = lus['practices.json'] || []; delete lus['practices.json'];
      return { practices, entreprises: Object.values(lus).flat(), ...await this.chargerSuivi() };
    }
    async chargerSuivi() {
      const [su, ve, an] = await Promise.all(['suivi', 'veille', 'analyses'].map(n => this.dossier(n))), fs = [...su, ...ve].filter(f => f.name.endsWith('.json')), r = { analyses: { analyses: {}, contacts: {} }, suivi: {}, config: {}, ajouts: {}, sources: {}, comptes: {}, veille: {}, etatVeille: {}, pistes: {}, reperes: {} };
      const cle = { 'config.json': 'config', 'ajouts.json': 'ajouts', 'sources.json': 'sources', 'comptes.json': 'comptes', 'signaux.json': 'veille', 'etat.json': 'etatVeille', 'pistes.json': 'pistes', 'reperes.json': 'reperes' };
      await Promise.all(fs.map(async f => { if (f.name === 'demande.json') return; const d = await this.blob(f.sha); if (cle[f.name]) r[cle[f.name]] = d; else Object.assign(r.suivi, d); }));
      await Promise.all(an.filter(f => f.name.endsWith('.json')).map(async f => { const d = await this.blob(f.sha); Object.assign(r.analyses.analyses, d.analyses); Object.assign(r.analyses.contacts, d.contacts); }));
      return r;
    }
    // Chaque modification est mise en file, puis fusionnée avec la dernière version du dépôt.
    enregistrer(chemin, cle, valeur) {
      if (!this.sales.has(chemin)) this.sales.set(chemin, new Map());
      this.sales.get(chemin).set(cle, valeur); this.surEtat('attente');
      clearTimeout(this.minuteur); this.minuteur = setTimeout(() => this.vider(), 900);
    }
    enAttente() { return this.sales.size > 0; }
    vider() { return this.file = this.file.then(() => this.ecrire()); }
    async ecrire() {
      clearTimeout(this.minuteur);
      for (const [chemin, lot] of [...this.sales]) {
        this.sales.delete(chemin); this.surEtat('envoi');
        try { await this.ecrireFichier(chemin, lot); }
        catch (e) {
          const plusRecent = this.sales.get(chemin) || new Map();
          this.sales.set(chemin, new Map([...lot, ...plusRecent])); this.surEtat('erreur', e.message);
          this.minuteur = setTimeout(() => this.vider(), 15000); return;
        }
      }
      if (!this.sales.size) this.surEtat('ok');
    }
    async ecrireFichier(chemin, lot) {
      for (let essai = 0; ; essai++) {
        const { sha, donnees } = await this.lire(chemin), d = donnees || {};
        for (const [k, v] of lot) d[k] = /^suivi\/(config|ajouts|sources|comptes|pistes)\.json$|^veille\//.test(chemin) ? v : M.fusionner(v, d[k], this.config || M.CONFIG);
        try {
          await this.appel('/contents/' + chemin, { method: 'PUT', body: JSON.stringify({ message: 'Suivi : ' + lot.size + ' mise(s) à jour', content: b64(JSON.stringify(d, null, 1)), ...(sha ? { sha } : {}) }) });
          return;
        } catch (e) { if (![409, 422].includes(e.code) || essai > 4) throw e; await new Promise(r => setTimeout(r, 300 * 2 ** essai)); }
      }
    }
  }
  g.Depot = Depot;
})(globalThis);
