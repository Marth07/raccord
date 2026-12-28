// Moteur du jeu : graphe films ↔ personnes, BFS, tirage des duos, déroulé d'une partie.
// Aucun accès au DOM, pour rester testable avec Node.
(() => {
  'use strict';

  const ROLES = ['jeu', 'réalisation', 'scénario', 'musique', 'voix'];

  /**
   * Nœuds : 0..nbFilms-1 pour les films, puis les personnes, chaque fois du plus connu au moins connu.
   * Les voisins d'un film suivent l'ordre de son générique, ceux d'une personne vont du film le plus connu au moins connu.
   */
  function creerGraphe(catalogue) {
    const { films, personnes } = catalogue;
    const nbFilms = films.length;
    const voisins = Array.from({ length: nbFilms + personnes.length }, () => []);
    const roles = new Map(); // "film:personne" -> masque
    films.forEach(([, , , , generique], f) => {
      for (let k = 0; k < generique.length; k += 2) {
        const p = nbFilms + generique[k];
        voisins[f].push(p);
        voisins[p].push(f);
        roles.set(f * 1e6 + generique[k], generique[k + 1]);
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
      const [id, nom, annee, image, , note, duree, genres] = g.catalogue.films[n];
      return { type: 'film', id, nom, annee, image: image || null, note: note || null, duree: duree || null, genres: (genres ?? []).map((k) => g.catalogue.genres[k]) };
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
  // null, ou l'une de ces formes :
  //   { type: 'sans', noeuds }     films ou personnes à éviter
  //   { type: 'annees', de, a }    années de sortie permises, bornes comprises, null = sans limite
  //   { type: 'metier', metier }   métiers permis pour passer d'un film à une personne

  const METIERS = { jeu: 0b10001, coulisses: 0b01110 }; // masques de ROLES

  /** Vrai si le nœud lui-même est exclu. */
  function interdit(g, c, n) {
    if (c?.type === 'sans') return c.noeuds.includes(n);
    if (c?.type !== 'annees' || !estFilm(g, n)) return false;
    const annee = g.catalogue.films[n][2];
    return (c.de !== null && annee < c.de) || (c.a !== null && annee > c.a);
  }

  /** Vrai si l'on peut aller de `a` à son voisin `b`. */
  function passe(g, c, a, b) {
    if (!c) return true;
    if (c.type !== 'metier') return !interdit(g, c, b);
    const [film, personne] = estFilm(g, a) ? [a, b] : [b, a];
    return (g.roles.get(film * 1e6 + (personne - g.nbFilms)) & METIERS[c.metier]) !== 0;
  }

  function coderContrainte(g, c) {
    if (!c) return '';
    if (c.type === 'metier') return `metier-${c.metier}`;
    if (c.type === 'sans') return [estFilm(g, c.noeuds[0]) ? 'sansfilm' : 'sans', ...c.noeuds.map((n) => infos(g, n).id)].join('-');
    if (c.a === null) return `depuis-${c.de}`;
    return c.de === null ? `avant-${c.a + 1}` : `entre-${c.de}-${c.a}`;
  }

  /** Relit ce que `coderContrainte` a écrit. Renvoie null si le texte n'est pas valable. */
  function lireContrainte(g, texte) {
    const [type, ...valeurs] = (texte ?? '').split('-');
    if (!valeurs.length) return null;
    if (type === 'sans' || type === 'sansfilm') {
      const noeuds = valeurs.map((id) => g.parId.get((type === 'sans' ? 'p' : 'f') + id));
      return noeuds.includes(undefined) ? null : { type: 'sans', noeuds };
    }
    if (type === 'metier') return Object.hasOwn(METIERS, valeurs[0]) ? { type, metier: valeurs[0] } : null;
    if (!valeurs.every((v) => /^\d{4}$/.test(v))) return null;
    const [x, y] = valeurs.map(Number);
    if (type === 'depuis') return { type: 'annees', de: x, a: null };
    if (type === 'avant') return { type: 'annees', de: null, a: x - 1 };
    return type === 'entre' && y >= x ? { type: 'annees', de: x, a: y } : null;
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
        const nouveau = dist[v] === -1;
        if (!nouveau && dist[v] !== dist[n] + 1) continue;
        if (!passe(g, contrainte, n, v)) continue;
        if (nouveau) {
          dist[v] = dist[n] + 1;
          file[queue++] = v;
        }
        routes[v] += routes[n];
      }
    }
    return { dist, routes };
  }

  /** Prochain pas optimal. Les nœuds étant triés par renommée, le plus petit indice est le plus connu. */
  function pasOptimal(g, n, distCible, contrainte) {
    let mieux = -1;
    for (const v of g.voisins[n]) {
      if (distCible[v] === distCible[n] - 1 && distCible[v] >= 0 && (mieux === -1 || v < mieux) && passe(g, contrainte, n, v)) mieux = v;
    }
    return mieux;
  }

  function cheminOptimal(g, depart, distCible, contrainte) {
    if (distCible[depart] < 0) return null;
    const chemin = [depart];
    while (distCible[chemin.at(-1)] > 0) chemin.push(pasOptimal(g, chemin.at(-1), distCible, contrainte));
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

  /**
   * Contraintes possibles, tirées à parts égales. Celles qui portent sur les années dépendent du film
   * de départ : les bornes tombent sur un multiple de 5, à 15 ans de lui au plus.
   */
  const SORTES = ['sans', 'sansfilm', 'depuis', 'avant', 'entre', 'jeu', 'coulisses'];

  function tirerContrainte(sorte, annee, hasard) {
    if (sorte === 'jeu' || sorte === 'coulisses') return { type: 'metier', metier: sorte };
    const palier = annee - (annee % 5);
    const ecart = 5 * Math.floor(hasard() * 3);
    if (sorte === 'depuis') return { type: 'annees', de: palier - ecart, a: null };
    if (sorte === 'avant') return { type: 'annees', de: null, a: palier + ecart + 4 };
    if (sorte === 'entre') return { type: 'annees', de: palier - ecart, a: palier - ecart + 14 };
    return null; // 'sans' et 'sansfilm' se choisissent une fois la cible connue
  }

  /** Écarte les années qui n'interdisent presque rien (« avant 2035 ») ou qui débordent sur le futur. */
  function estUtile(g, c) {
    const { films } = g.catalogue;
    if (c.a !== null && films.every((f) => f[2] <= c.a)) return false;
    return films.filter((_, i) => interdit(g, c, i)).length >= g.nbFilms / 10;
  }

  function tirerDuo(g, niveau, { hasard = Math.random, contrainte: avecContrainte = false } = {}) {
    const regle = NIVEAUX[niveau];
    const vivier = Math.min(regle.vivier, g.nbFilms);
    let sorte = null;
    for (let essai = 0; essai < 150; essai++) {
      // Garder la même sorte quelques essais, sinon les plus faciles à placer sortiraient bien plus souvent.
      if (avecContrainte && essai % 15 === 0) sorte = choisir(SORTES, hasard);
      const depart = Math.floor(hasard() * vivier);
      let contrainte = sorte && tirerContrainte(sorte, g.catalogue.films[depart][2], hasard);
      if (contrainte?.type === 'annees' && !estUtile(g, contrainte)) continue;
      const { dist, routes } = explorer(g, depart, contrainte);
      const candidats = [];
      for (let f = 0; f < vivier; f++) if (convient(regle, dist[f], routes[f])) candidats.push(f);
      if (!candidats.length) continue;
      // Tirer d'abord la distance, sinon les plus rares ne sortiraient presque jamais.
      const longueurs = [...new Set(candidats.map((f) => dist[f]))].sort();
      const longueur = choisir(longueurs, hasard);
      const cible = choisir(candidats.filter((f) => dist[f] === longueur), hasard);
      if (sorte && !contrainte) {
        const cles = noeudsCles(g, depart, cible, sorte === 'sansfilm');
        const nombre = 1 + Math.floor(hasard() * 3);
        contrainte = { type: 'sans', noeuds: cles.slice(0, nombre) };
        if (!regle.liens.includes(explorer(g, depart, contrainte).dist[cible])) continue;
      }
      return { depart, cible, contrainte };
    }
    throw new Error(`Aucun duo « ${niveau} » trouvé dans ce catalogue`);
  }

  /** Les films, ou les personnes, par où passent le plus de chemins optimaux. Les plus empruntés d'abord. */
  function noeudsCles(g, depart, cible, films) {
    const a = explorer(g, depart);
    const b = explorer(g, cible);
    const cles = [];
    for (let n = films ? 0 : g.nbFilms; n < (films ? g.nbFilms : g.voisins.length); n++) {
      if (n === depart || n === cible || a.dist[n] < 0 || a.dist[n] + b.dist[n] !== a.dist[cible]) continue;
      cles.push([n, a.routes[n] * b.routes[n]]);
    }
    return cles.sort((x, y) => y[1] - x[1]).map(([n]) => n);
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
      choix: () => g.voisins[partie.ici].filter((v) => passe(g, contrainte, partie.ici, v)),
      avancer(n) {
        if (partie.etat !== 'en cours' || !g.voisins[partie.ici].includes(n) || !passe(g, contrainte, partie.ici, n)) return false;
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
        return pasOptimal(g, partie.ici, versCible.dist, contrainte);
      },
      abandonner() { if (partie.etat === 'en cours') partie.etat = 'abandonnée'; },
      solution: () => cheminOptimal(g, depart, versCible.dist, contrainte),
    };
    return partie;
  }

  const normaliser = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/œ/g, 'oe').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  globalThis.Moteur = {
    COUT_INDICE, NIVEAUX, creerGraphe, estFilm, infos, rolesEntre, passe, coderContrainte, lireContrainte,
    explorer, cheminOptimal, hasardDepuis, tirerDuo, duoDuJour, creerPartie, normaliser,
  };
})();
