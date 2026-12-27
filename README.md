# Prospection

Écran de suivi de prospection. Ce dépôt public ne contient que le code : les données sont lues dans un dépôt privé, avec le jeton GitHub de l'utilisateur, qui reste dans son navigateur. L'outil refuse d'ouvrir un dépôt public.

- `moteur.js` : règles (séquence, priorités, plan du jour, bilan), sans dépendance.
- `stockage.js` : lecture, écriture et fusion via l'API GitHub.
- `app.js`, `index.html`, `style.css` : l'écran.
- Tests : `node --test tests/*.mjs`
