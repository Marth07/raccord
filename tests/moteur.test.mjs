import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/moteur.js';
import '../data/catalogue.js';

const M = globalThis.Moteur;

// A —x— B —y— C, A —z— C' et un film isolé avec w :
const mini = {
  // Chaque film finit par son générique : [personne, rôles, …], du premier rôle au dernier
  films: [
    ['A', 'Alpha', 1990, 0, [2, 1, 0, 1]],
    ['B', 'Bêta', 2005, 0, [0, 1, 1, 3]],
    ['C', 'Gamma', 1995, 0, [1, 1, 3, 1]],
    ['D', 'Delta', 1980, 0, [3, 1, 2, 2]],
    ['E', 'Seul', 1999, 0, []],
  ],
  personnes: [['x', 'Xavier', 0], ['y', 'Yara', 0], ['z', 'Zoé', 0], ['v', 'Vic', 0]],
};
const g = M.creerGraphe(mini);
const [A, B, C, D, E] = [0, 1, 2, 3, 4];
const n = (id) => g.parId.get(`p${id}`);

test('BFS : distances, nombre de routes et nœud isolé', () => {
  const { dist, routes } = M.explorer(g, A);
  assert.equal(dist[B], 2);
  assert.equal(dist[C], 4);
  assert.equal(routes[C], 2); // par B ou par D
  assert.equal(dist[E], -1);
});

test('les contraintes ferment les bons passages', () => {
  const vers = (c) => M.explorer(g, A, c);
  assert.equal(vers({ type: 'sans', noeuds: [n('x')] }).routes[C], 1);
  assert.equal(vers({ type: 'sans', noeuds: [n('x'), n('z')] }).dist[C], -1);
  assert.equal(vers({ type: 'sans', noeuds: [B] }).routes[C], 1);
  assert.equal(vers({ type: 'annees', de: null, a: 1999 }).dist[B], -1);
  assert.equal(vers({ type: 'annees', de: 1990, a: null }).dist[D], -1);
  const nineties = vers({ type: 'annees', de: 1990, a: 1999 });
  assert.deepEqual([nineties.dist[B], nineties.dist[D]], [-1, -1]);
});

test('une contrainte de métier juge le lien, pas la personne', () => {
  // Zoé joue dans Alpha (1) mais met en scène Delta (2) : elle ne relie les deux par aucun des deux métiers.
  const jeu = M.explorer(g, A, { type: 'metier', metier: 'jeu' });
  assert.deepEqual([jeu.dist[n('z')], jeu.dist[D]], [1, 6]);
  assert.equal(jeu.routes[C], 1);
  assert.equal(M.explorer(g, B, { type: 'metier', metier: 'coulisses' }).dist[n('y')], 1);
  assert.equal(M.explorer(g, C, { type: 'metier', metier: 'coulisses' }).dist[n('y')], -1);
  const p = M.creerPartie(g, { depart: D, cible: A, contrainte: { type: 'metier', metier: 'jeu' } });
  assert.deepEqual([p.minimum, p.choix()], [6, [n('v')]]);
  assert.equal(p.avancer(n('z')), false);
  for (const pas of p.solution().slice(1)) assert.ok(p.avancer(pas));
  assert.deepEqual([p.etat, p.coups], ['gagnée', 6]);
});

test('une contrainte survit au passage par le lien de partage', () => {
  for (const c of [null, { type: 'sans', noeuds: [n('x')] }, { type: 'sans', noeuds: [n('x'), n('y')] }, { type: 'sans', noeuds: [B, D] },
    { type: 'annees', de: null, a: 1999 }, { type: 'annees', de: 2000, a: null }, { type: 'annees', de: 1985, a: 1994 },
    { type: 'metier', metier: 'jeu' }, { type: 'metier', metier: 'coulisses' }]) {
    assert.deepEqual(M.lireContrainte(g, M.coderContrainte(g, c)), c);
  }
  // Liens partagés avant l'arrivée des nouvelles contraintes
  assert.deepEqual(M.lireContrainte(g, 'avant-2000'), { type: 'annees', de: null, a: 1999 });
  assert.deepEqual(M.lireContrainte(g, 'sans-x'), { type: 'sans', noeuds: [n('x')] });
  for (const faux of ['sans-inconnu', 'sans-x-inconnu', 'sans-', 'depuis-abc', 'entre-1990', 'entre-2000-1990', 'metier-toString', 'constructor-1', 'n’importe quoi', '', null]) {
    assert.equal(M.lireContrainte(g, faux), null, String(faux));
  }
});

test('rôles cumulés entre un film et une personne', () => {
  assert.deepEqual(M.rolesEntre(g, B, n('y')), ['jeu', 'réalisation']);
  assert.deepEqual(M.rolesEntre(g, n('y'), C), ['jeu']);
});

test('les gens d’un film sortent dans l’ordre du générique, pas par célébrité', () => {
  // Xavier est plus connu que Zoé, mais Zoé tient le premier rôle d'Alpha.
  assert.deepEqual(M.creerPartie(g, { depart: A, cible: C }).choix(), [n('z'), n('x')]);
});

test('fiche d’un film : note, durée et genres, ou rien s’ils manquent', () => {
  const { note, duree, genres } = M.infos(g, A);
  assert.deepEqual([note, duree, genres], [null, null, []]);
  const complet = M.creerGraphe({ genres: ['Drame', 'Action'], personnes: [], films: [['F', 'Fin', 2025, 0, [], 7.8, 156, [1, 0]]] });
  const f = M.infos(complet, 0);
  assert.deepEqual([f.note, f.duree, f.genres], [7.8, 156, ['Action', 'Drame']]);
});

test('partie : coups, retour, liens refusés et victoire', () => {
  const p = M.creerPartie(g, { depart: A, cible: C });
  assert.equal(p.minimum, 4);
  assert.equal(p.avancer(n('y')), false, 'Yara n’est pas dans Alpha');
  assert.equal(p.coups, 0);
  assert.ok(p.avancer(n('z')));
  assert.ok(p.avancer(D));
  assert.equal(p.revenir(2), false, 'on y est déjà');
  assert.ok(p.revenir(0));
  assert.deepEqual([p.coups, p.chaine], [3, [A]]);
  for (const pas of [n('x'), B, n('y'), C]) assert.ok(p.avancer(pas));
  assert.deepEqual([p.etat, p.coups], ['gagnée', 7]);
  assert.equal(p.avancer(n('y')), false, 'la partie est finie');
});

test('l’indice rapproche de la cible et se paie', () => {
  const p = M.creerPartie(g, { depart: A, cible: C, contrainte: { type: 'sans', noeuds: [n('x')] } });
  assert.equal(p.indice(), n('z'));
  assert.equal(p.coups, M.COUT_INDICE);
  assert.ok(!p.choix().includes(n('x')));
});

test('duos impossibles refusés', () => {
  assert.throws(() => M.creerPartie(g, { depart: A, cible: E }), /Aucun chemin/);
  assert.throws(() => M.creerPartie(g, { depart: A, cible: A }), /même film/);
  assert.throws(() => M.creerPartie(g, { depart: A, cible: B, contrainte: { type: 'annees', de: null, a: 1999 } }), /contrainte/);
});

test('recherche sans accents ni ponctuation', () => {
  assert.equal(M.normaliser('  Le Fabuleux Destin d’Amélie Poulain'), 'le fabuleux destin d amelie poulain');
  assert.equal(M.normaliser('Cœurs'), 'coeurs');
});

// --- Vrai catalogue ---
const vrai = M.creerGraphe(globalThis.CATALOGUE);
const derniere = Math.max(...vrai.catalogue.films.map((f) => f[2]));

test('catalogue : indices valides, aucune personne en impasse', () => {
  const { films, personnes, genres: noms } = vrai.catalogue;
  for (const [, titre, , , generique, , , genres = []] of films) {
    assert.ok(genres.every((k) => noms[k]), `${titre} : genre inconnu`);
    assert.ok(generique.length >= 2, titre);
    for (let k = 0; k < generique.length; k += 2) assert.ok(personnes[generique[k]] && generique[k + 1] > 0, titre);
    assert.equal(new Set(generique.filter((_, k) => k % 2 === 0)).size, generique.length / 2, `${titre} : personne en double`);
  }
  personnes.forEach(([, nom], j) => assert.ok(vrai.voisins[vrai.nbFilms + j].length >= 2, nom));
});

test('un acteur connu garde les films où il arrive loin au générique', { skip: vrai.catalogue.source !== 'tmdb' }, () => {
  const [pratt, infinityWar, endgame] = ['p73457', 'f299536', 'f299534'].map((id) => vrai.parId.get(id));
  assert.equal(M.infos(vrai, pratt).nom, 'Chris Pratt');
  assert.ok(vrai.voisins[pratt].includes(infinityWar) && vrai.voisins[pratt].includes(endgame));
});

test('le vrai catalogue commence par les premiers rôles et finit par l’équipe', { skip: vrai.catalogue.source !== 'tmdb' }, () => {
  const noms = (id) => vrai.voisins[vrai.parId.get(id)].map((p) => M.infos(vrai, p).nom);
  assert.deepEqual(noms('f603').slice(0, 3), ['Keanu Reeves', 'Laurence Fishburne', 'Carrie-Anne Moss']); // Matrix
  assert.equal(noms('f597')[0], 'Leonardo DiCaprio'); // Titanic
  assert.equal(noms('f27205').at(-1), 'Hans Zimmer'); // Inception
});

for (const niveau of Object.keys(M.NIVEAUX)) {
  for (const contrainte of [false, true]) {
    test(`tirage ${niveau}${contrainte ? ' avec contrainte' : ''} : 40 duos jouables et optimaux`, () => {
      const hasard = M.hasardDepuis(`test ${niveau} ${contrainte}`);
      for (let i = 0; i < 40; i++) {
        const duo = M.tirerDuo(vrai, niveau, { hasard, contrainte });
        assert.equal(Boolean(duo.contrainte), contrainte);
        const p = M.creerPartie(vrai, duo);
        assert.ok(p.minimum >= 4 && p.minimum <= 6, `minimum ${p.minimum}`);
        for (const pas of p.solution().slice(1)) assert.ok(p.avancer(pas));
        assert.deepEqual([p.etat, p.coups], ['gagnée', p.minimum]);
      }
    });
  }
}

for (const niveau of Object.keys(M.NIVEAUX)) {
  test(`contraintes ${niveau} : toutes les sortes sortent, aucune n’est vide`, () => {
    const hasard = M.hasardDepuis(`variété ${niveau}`);
    const vues = new Map();
    for (let i = 0; i < 150; i++) {
      const { contrainte } = M.tirerDuo(vrai, niveau, { hasard, contrainte: true });
      const sorte = M.coderContrainte(vrai, contrainte).split('-')[0] + (contrainte.metier ?? '');
      vues.set(sorte, (vues.get(sorte) ?? 0) + 1);
      if (contrainte.type === 'annees') {
        const { de, a } = contrainte;
        const exclus = vrai.catalogue.films.filter(([, , annee]) => (de !== null && annee < de) || (a !== null && annee > a)).length;
        assert.ok(exclus >= vrai.nbFilms / 10, `${M.coderContrainte(vrai, contrainte)} n’interdit presque rien`);
        assert.ok(a === null || a < derniere, `${M.coderContrainte(vrai, contrainte)} déborde sur le futur`);
      }
    }
    const sortes = ['sans', 'sansfilm', 'depuis', 'avant', 'entre', 'metierjeu', 'metiercoulisses'];
    for (const s of sortes) assert.ok(vues.get(s) >= 4, `${niveau} : ${s} sort ${vues.get(s) ?? 0} fois sur 150`);
  });
}

test('le duo du jour est stable et change chaque jour', () => {
  assert.deepEqual(M.duoDuJour(vrai, '2026-12-27'), M.duoDuJour(vrai, '2026-12-27'));
  assert.notDeepEqual(M.duoDuJour(vrai, '2026-12-27'), M.duoDuJour(vrai, '2026-12-28'));
});
