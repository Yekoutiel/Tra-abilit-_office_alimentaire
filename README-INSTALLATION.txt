# Traçabilité des offices alimentaires — GHNE

## Fichiers à remplacer / ajouter
- `server.js` à la racine
- `package.json` à la racine
- `public/index.html`
- `public/app.js`
- `public/style.css`

## Fonctionnement
- Connexion par sélection du nom du compte puis mot de passe.
- 8 offices : 2e, 3e, 4e et 5e étage, Est et Ouest.
- Un agent peut choisir un office, enregistrer les entretiens et changer d'office.
- L'administrateur peut gérer les comptes, le planning et supprimer des enregistrements.
- Les opérations sont isolées par office.
- Les anciennes lignes de la base sont conservées et identifiées comme `Anciennes données / Non attribuées`.

## Déploiement
1. Remplacer les fichiers indiqués dans GitHub en respectant les dossiers.
2. Vérifier que Render utilise `npm install` comme commande de build si nécessaire.
3. Commande de démarrage : `npm start` (ou `node server.js`).
4. Dans Render, conserver le disque persistant et le chemin de base de données existants.
5. Déployer puis vérifier `/api/health`.

## Important
Ne supprime pas le disque persistant ni la base SQLite existante. La migration ajoute uniquement la colonne `office_id` avec la valeur `legacy` pour les anciennes lignes.
