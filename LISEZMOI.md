# Raccord

Relie deux films en passant par les gens qui y ont travaillé. Parties illimitées.

**Jouer en ligne :** <https://marth07.github.io/raccord/>

**Jouer hors ligne :** ouvre `index.html` dans ton navigateur.

## Ajouter les affiches (TMDB)

1. Crée un compte et demande un jeton : <https://www.themoviedb.org/settings/api> (« jeton d’accès en lecture »).
2. Copie `.env.exemple` vers `.env` et colle le jeton après `TMDB_TOKEN=`.
3. Lance `node outils/import-tmdb.mjs`, puis recharge la page.

Le catalogue TMDB remplace celui de Wikidata. Pour revenir en arrière : `node outils/import-wikidata.mjs`.
Changer de catalogue change aussi les duos du jour. L’usage commercial de TMDB (pub comprise) demande leur accord.
TMDB interdit de garder ses données plus de 6 mois : relance l’import et republie avant.
Avant de publier, augmente le numéro `?v=` des fichiers dans `index.html`.

## Fichiers

- `src/moteur.js` : graphe, BFS, tirage des duos, règles
- `src/app.js`, `src/style.css` : interface
- `outils/` : imports du catalogue vers `data/catalogue.js`
- `tests/` : `node --test tests/`
