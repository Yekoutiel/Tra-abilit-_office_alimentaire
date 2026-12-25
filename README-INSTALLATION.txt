SUIVI DE TRACABILITE ALIMENTAIRE — GHNE

CONTENU
- server.js : serveur Express et base SQLite
- package.json : dépendances et version Node.js 22.x
- public/index.html : interface
- public/app.js : fonctionnement des formulaires et tableaux de bord
- public/style.css : présentation

ORGANISATION
Les 19 fiches du classeur Hygiene alimentaire tracabilites-2.xls sont disponibles dans chacun des 8 offices :
2e Est, 2e Ouest, 3e Est, 3e Ouest, 4e Est, 4e Ouest, 5e Est, 5e Ouest.
Chaque office a ses propres relevés et son propre historique. Toutes les fiches sont activées par défaut. L'administrateur peut désactiver dans un office une fiche ou un équipement qui n'existe pas dans cet office.

FICHES NUMERISEES
1. CF+ Fruits et légumes (0 à +4 °C ; alerte +4 à +5 °C deux jours de suite ; au-delà non-conformité)
2. CF+ Fruits et légumes bruts (+8 à +12 °C ; dépassement deux jours de suite)
3. Armoire froide positive jour (0 à +3 °C ; alerte +3 à +4 °C deux jours de suite ; au-delà non-conformité)
4. CF+ BOF (0 à +4 °C ; alerte +4 à +5 °C deux jours de suite ; au-delà non-conformité)
5. CF+ Produits finis (0 à +3 °C ; alerte +3 à +4 °C deux jours de suite ; au-delà non-conformité)
6. CF- (≤ -18 °C ; alerte -18 à -17 °C deux jours de suite ; au-delà non-conformité)
7. PF / local réfrigéré facultatif (+12 à +15 °C)
8. Refroidissement (+63 °C à +10 °C en 2 h maximum ; alerte 2 à 3 h ; non-conformité au-delà de 3 h)
9. Refroidissement et remise en température (champs de refroidissement et de remise en température ; conclusion saisie selon l'affichage obligatoire du site)
10. Distribution des produits chauds (objectif ≥ +63 °C ; alerte +55 à moins de +63 °C ; non-conformité sous +55 °C)
11. Distribution vente à emporter (relevé de vitrine toutes les 6 h ; ≤ +3 °C, tolérance ≤ +6 °C pendant 6 h maximum)
12. Suivi des non-conformités de distribution VAE
13. Contrôle DLC / DDM
14. Entretien machine à café (petit nettoyage et grand nettoyage avec pastille)
15. Entretien lave-vaisselle hebdomadaire
16. Lave-vaisselle quotidien (vidange et rinçage des filtres)
17. Entretien réfrigérateur et vérification des dates
18. Entretien des fours micro-ondes
19. Entretien des offices alimentaires (plan de travail, évier, placards / tiroirs)

DONNEES ET SECURITE
- La base existante est conservée. Le programme ajoute les tables nécessaires et ajoute office_id à l'ancienne table records uniquement si cette colonne n'existe pas.
- Les anciennes lignes restent classées « anciennes données / non attribuées » : elles ne sont pas affectées arbitrairement à un office.
- Les nouveaux relevés sont enregistrés séparément par office, avec le nom de l'agent connecté automatiquement.
- Les suppressions de relevés et la gestion des comptes sont réservées à l'administrateur.
- Ne supprimez jamais le disque persistant Render ni le fichier SQLite existant.

INSTALLATION GITHUB / RENDER
1. Faites une sauvegarde du disque persistant Render avant la mise à jour.
2. Dans GitHub, remplacez server.js et package.json à la racine.
3. Dans le dossier public, remplacez index.html, app.js et style.css.
4. Faites un commit puis laissez Render redéployer.
5. Vérifiez que le service utilise Node.js 22.x (défini dans package.json).
6. Conservez les variables d'environnement existantes, notamment DB_PATH et SESSION_SECRET si elles sont déjà définies.
7. Ne changez pas le chemin de la base de données et ne réinitialisez pas la base.

PREMIERE CONNEXION
Les comptes existants doivent continuer à fonctionner avec leurs mots de passe habituels. Le formulaire de création du premier administrateur ne s'affiche que si aucune table users ne contient de compte.

REMARQUE SUR LES SEUILS
Les seuils sont repris des libellés lisibles du classeur. Pour les fiches dont le classeur renvoie à un affichage obligatoire ou à une consigne locale sans seuil chiffré, l'application conserve un champ de conclusion au lieu d'inventer une limite.
