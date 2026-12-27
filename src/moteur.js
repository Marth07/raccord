// Moteur du jeu : graphe films ↔ personnes, BFS, tirage des duos, déroulé d'une partie.
// Aucun accès au DOM, pour rester testable avec Node.
(() => {
  'use strict';

  const ROLES = ['jeu', 'réalisation', 'scénario', 'musique', 'voix'];

  /** Nœuds : 0..nbFilms-1 pour les films, puis les personnes. */
  function creerGraphe(catalogue) {
    const { films, personnes } = catalogue;
    const nbFilms = films.length;
    const voisins = Array.from({ length: nbFilms + personnes.length }, () => []);
    const roles = new Map(); // "film:personne" -> masque
    personnes.forEach(([, , , filmo], j) => {
      const p = nbFilms + j;
      for (let k = 0; k < filmo.length; k += 2) {
        voisins[p].push(filmo[k]);
        voisins[filmo[k]].push(p);
        roles.set(filmo[k] * 1e6 + j, filmo[k + 1]);
      }
    });
    const parId = new Map();
    films.forEach((f, i) => parId.set(`f${f[0]}`, i));
    personnes.forEach((p, j) => parId.set(`p${p[0]}`, nbFilms + j));
    return { catalogue, nbFilms, voisins, roles, parId };
  }

  const estFilm = (g, n) => n < g.nbFilms;

  function infos(g, n) {
    if (estFilm(g, n)) {
      const [id, nom, annee, image] = g.catalogue.films[n];
      return { type: 'film', id, nom, annee, image: image || null };
    }
    const [id, nom, image] = g.catalogue.personnes[n - g.nbFilms];
    return { type: 'personne', id, nom, image: image || null };
  }

  function rolesEntre(g, a, b) {
    const [film, personne] = estFilm(g, a) ? [a, b] : [b, a];
    const masque = g.roles.get(film * 1e6 + (personne - g.nbFilms)) ?? 0;
    return ROLES.filter((_, i) => masque & (1 << i));
  }

  // --- Contraintes -------------------------------------------------------
  // { type: 'sans', noeud } | { type: 'depuis' | 'avant', annee } | null

  function interdit(g, contrainte, n) {
    if (!contrainte) return false;
    if (contrainte.type === 'sans') return n === contrainte.noeud;
    if (!estFilm(g, n)) return false;
    const annee = g.catalogue.films[n][2];
    return contrainte.type === 'depuis' ? annee < contrainte.annee : annee >= contrainte.annee;
  }

  function coderContrainte(g, c) {
    if (!c) return '';
    return c.type === 'sans' ? `sans-${infos(g, c.noeud).id}` : `${c.type}-${c.annee}`;
  }

  function lireContrainte(g, texte) {
    const [, type, valeur] = /^(sans|depuis|avant)-(\w+)$/.exec(texte ?? '') ?? [];
    if (type === 'sans') {
      const noeud = g.parId.get(`p${valeur}`);
      return noeud === undefined ? null : { type, noeud };
    }
    return type && /^\d{4}$/.test(valeur) ? { type, annee: Number(valeur) } : null;
  }

  // --- BFS ---------------------------------------------------------------

  /** Distance depuis `origine` et nombre de plus courts chemins, pour chaque nœud (-1 : inaccessible). */
  function explorer(g, origine, contrainte = null) {
    const total = g.voisins.length;
    const dist = new Int16Array(total).fill(-1);
    const routes = new Float64Array(total);
    const file = new Int32Array(total);
    let tete = 0;
    let queue = 0;
    dist[origine] = 0;
    routes[origine] = 1;
    file[queue++] = origine;
    while (tete < queue) {
      const n = file[tete++];
      for (const v of g.voisins[n]) {
        if (dist[v] === -1) {
          if (interdit(g, contrainte, v)) continue;
          dist[v] = dist[n] + 1;
          file[queue++] = v;
        }
        if (dist[v] === dist[n] + 1) routes[v] += routes[n];
      }
    }
    return { dist, routes };
  }

  /** Prochain pas optimal. Les nœuds étant triés par renommée, le plus petit indice est le plus connu. */
  function pasOptimal(g, n, distCible) {
    let mieux = -1;
    for (const v of g.voisins[n]) {
      if (distCible[v] === distCible[n] - 1 && distCible[v] >= 0 && (mieux === -1 || v < mieux)) mieux = v;
    }
    return mieux;
  }

  function cheminOptimal(g, depart, distCible) {
    if (distCible[depart] < 0) return null;
    const chemin = [depart];
    while (distCible[chemin.at(-1)] > 0) chemin.push(pasOptimal(g, chemin.at(-1), distCible));
    return chemin;
  }

  // --- Hasard reproductible ------------------------------------------------

  function hasardDepuis(texte) {
    let h = 2166136261;
    for (const c of texte) h = Math.imul(h ^ c.codePointAt(0), 16777619);
    return () => {
      h = (h + 0x6d2b79f5) | 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // --- Tirage des duos -----------------------------------------------------

  // `vivier` : on ne pioche que parmi les n films les plus connus.
  const NIVEAUX = {
    facile: { vivier: 300, liens: [4], routes: [25, Infinity] },
    moyen: { vivier: 900, liens: [4], routes: [4, 24] },
    difficile: { vivier: 2000, liens: [4, 6], routes: [1, 3], routesLongues: [1, Infinity] },
  };

  function convient(regle, d, r) {
    if (!regle.liens.includes(d)) return false;
    const [min, max] = d > 4 && regle.routesLongues ? regle.routesLongues : regle.routes;
    return r >= min && r <= max;
  }

  function choisir(liste, hasard) {
    return liste[Math.floor(hasard() * liste.length)];
  }

  function tirerDuo(g, niveau, { hasard = Math.random, contrainte: avecContrainte = false } = {}) {
    const regle = NIVEAUX[niveau];
    const vivier = Math.min(regle.vivier, g.nbFilms);
    for (let essai = 0; essai < 150; essai++) {
      const depart = Math.floor(hasard() * vivier);
      let contrainte = null;
      if (avecContrainte && hasard() < 0.5) {
        const annee = g.catalogue.films[depart][2];
        contrainte = annee >= 2000 ? { type: 'depuis', annee: 2000 } : { type: 'avant', annee: 2000 };
      }
      const { dist, routes } = explorer(g, depart, contrainte);
      const candidats = [];
      for (let f = 0; f < vivier; f++) if (convient(regle, dist[f], routes[f])) candidats.push(f);
      if (!candidats.length) continue;
      // Tirer d'abord la distance, sinon les plus rares ne sortiraient presque jamais.
      const longueurs = [...new Set(candidats.map((f) => dist[f]))].sort();
      const longueur = choisir(longueurs, hasard);
      const cible = choisir(candidats.filter((f) => dist[f] === longueur), hasard);
      if (avecContrainte && !contrainte) {
        contrainte = { type: 'sans', noeud: personneCle(g, depart, cible) };
        const d = explorer(g, depart, contrainte).dist[cible];
        if (d < 0 || d > 6) continue;
      }
      return { depart, cible, contrainte };
    }
    throw new Error(`Aucun duo « ${niveau} » trouvé dans ce catalogue`);
  }

  /** La personne par laquelle passe le plus grand nombre de chemins optimaux. */
  function personneCle(g, depart, cible) {
    const a = explorer(g, depart);
    const b = explorer(g, cible);
    let mieux = -1;
    let score = 0;
    for (let n = g.nbFilms; n < g.voisins.length; n++) {
      if (a.dist[n] < 0 || a.dist[n] + b.dist[n] !== a.dist[cible]) continue;
      const passages = a.routes[n] * b.routes[n];
      if (passages > score) [mieux, score] = [n, passages];
    }
    return mieux;
  }

  const duoDuJour = (g, date) => tirerDuo(g, 'moyen', { hasard: hasardDepuis(`raccord ${date}`) });

  // --- Partie --------------------------------------------------------------

  const COUT_INDICE = 2;

  function creerPartie(g, { depart, cible, contrainte = null }) {
    if (depart === cible) throw new Error('Le départ et la cible sont le même film');
    if (interdit(g, contrainte, depart) || interdit(g, contrainte, cible)) throw new Error('La contrainte exclut un des deux films');
    const versCible = explorer(g, cible, contrainte);
    if (versCible.dist[depart] < 0) throw new Error('Aucun chemin ne relie ces deux films');
    const partie = {
      depart,
      cible,
      contrainte,
      chaine: [depart],
      coups: 0,
      indices: 0,
      etat: 'en cours', // puis 'gagnée' ou 'abandonnée'
      minimum: versCible.dist[depart],
      routes: versCible.routes[depart],
      get ici() { return partie.chaine.at(-1); },
      choix: () => g.voisins[partie.ici].filter((v) => !interdit(g, contrainte, v)),
      avancer(n) {
        if (partie.etat !== 'en cours' || !g.voisins[partie.ici].includes(n) || interdit(g, contrainte, n)) return false;
        partie.chaine.push(n);
        partie.coups++;
        if (n === cible) partie.etat = 'gagnée';
        return true;
      },
      /** Revient à une étape de la chaîne. Coûte un coup, quelle que soit la distance. */
      revenir(position) {
        if (partie.etat !== 'en cours' || !(position >= 0 && position < partie.chaine.length - 1)) return false;
        partie.chaine.length = position + 1;
        partie.coups++;
        return true;
      },
      indice() {
        if (partie.etat !== 'en cours') return -1;
        partie.indices++;
        partie.coups += COUT_INDICE;
        return pasOptimal(g, partie.ici, versCible.dist);
      },
      abandonner() { if (partie.etat === 'en cours') partie.etat = 'abandonnée'; },
      solution: () => cheminOptimal(g, depart, versCible.dist),
    };
    return partie;
  }

  const normaliser = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/œ/g, 'oe').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  globalThis.Moteur = {
    COUT_INDICE, NIVEAUX, creerGraphe, estFilm, infos, rolesEntre, interdit, coderContrainte, lireContrainte,
    explorer, cheminOptimal, hasardDepuis, tirerDuo, duoDuJour, creerPartie, normaliser,
  };
})();
