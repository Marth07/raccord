import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/moteur.js';
import '../data/catalogue.js';

const M = globalThis.Moteur;

// A —x— B —y— C, A —z— C' et un film isolé avec w :
const mini = {
  films: [['A', 'Alpha', 1990, 0], ['B', 'Bêta', 2005, 0], ['C', 'Gamma', 1995, 0], ['D', 'Delta', 1980, 0], ['E', 'Seul', 1999, 0]],
  personnes: [
    ['x', 'Xavier', 0, [0, 1, 1, 1]],
    ['y', 'Yara', 0, [1, 3, 2, 1]],
    ['z', 'Zoé', 0, [0, 1, 3, 2]],
    ['v', 'Vic', 0, [3, 1, 2, 1]],
  ],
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
  assert.equal(M.explorer(g, A, { type: 'sans', noeud: n('x') }).routes[C], 1);
  assert.equal(M.explorer(g, A, { type: 'avant', annee: 2000 }).dist[B], -1);
  assert.equal(M.explorer(g, A, { type: 'depuis', annee: 1990 }).dist[D], -1);
});

test('une contrainte survit au passage par le lien de partage', () => {
  for (const c of [null, { type: 'sans', noeud: n('x') }, { type: 'avant', annee: 2000 }]) {
    assert.deepEqual(M.lireContrainte(g, M.coderContrainte(g, c)), c);
  }
  for (const faux of ['sans-inconnu', 'depuis-abc', 'n’importe quoi', null]) assert.equal(M.lireContrainte(g, faux), null);
});

test('rôles cumulés entre un film et une personne', () => {
  assert.deepEqual(M.rolesEntre(g, B, n('y')), ['jeu', 'réalisation']);
  assert.deepEqual(M.rolesEntre(g, n('y'), C), ['jeu']);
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
  const p = M.creerPartie(g, { depart: A, cible: C, contrainte: { type: 'sans', noeud: n('x') } });
  assert.equal(p.indice(), n('z'));
  assert.equal(p.coups, M.COUT_INDICE);
  assert.ok(!p.choix().includes(n('x')));
});

test('duos impossibles refusés', () => {
  assert.throws(() => M.creerPartie(g, { depart: A, cible: E }), /Aucun chemin/);
  assert.throws(() => M.creerPartie(g, { depart: A, cible: A }), /même film/);
  assert.throws(() => M.creerPartie(g, { depart: A, cible: B, contrainte: { type: 'avant', annee: 2000 } }), /contrainte/);
});

test('recherche sans accents ni ponctuation', () => {
  assert.equal(M.normaliser('  Le Fabuleux Destin d’Amélie Poulain'), 'le fabuleux destin d amelie poulain');
  assert.equal(M.normaliser('Cœurs'), 'coeurs');
});

// --- Vrai catalogue ---
const vrai = M.creerGraphe(globalThis.CATALOGUE);

test('catalogue : indices valides, aucune personne en impasse', () => {
  for (const [, nom, , filmo] of vrai.catalogue.personnes) {
    assert.ok(filmo.length >= 4, nom);
    for (let k = 0; k < filmo.length; k += 2) assert.ok(filmo[k] >= 0 && filmo[k] < vrai.nbFilms && filmo[k + 1] > 0, nom);
  }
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

test('le duo du jour est stable et change chaque jour', () => {
  assert.deepEqual(M.duoDuJour(vrai, '2026-12-27'), M.duoDuJour(vrai, '2026-12-27'));
  assert.notDeepEqual(M.duoDuJour(vrai, '2026-12-27'), M.duoDuJour(vrai, '2026-12-28'));
});
