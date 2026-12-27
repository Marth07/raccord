// Fonctions partagées par les deux imports (Wikidata et TMDB).
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const SORTIE = fileURLToPath(new URL('../data/catalogue.js', import.meta.url));
export const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Exécute `tache` sur chaque élément, avec au plus `limite` appels simultanés. */
export async function enParallele(elements, limite, tache) {
  const resultats = new Array(elements.length);
  let prochain = 0;
  const ouvrier = async () => {
    while (prochain < elements.length) {
      const i = prochain++;
      resultats[i] = await tache(elements[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limite, elements.length) }, ouvrier));
  return resultats;
}

export function parLots(liste, taille) {
  const lots = [];
  for (let i = 0; i < liste.length; i += taille) lots.push(liste.slice(i, i + taille));
  return lots;
}

/**
 * Compacte et écrit le catalogue.
 * films     : [{ id, titre, annee, renom, image }]
 * personnes : [{ id, nom, renom, image }]
 * credits   : [{ film, personne, role }]   role : 0 jeu, 1 réalisation, 2 scénario, 3 musique, 4 voix
 * Les personnes présentes dans un seul film sont retirées : ce sont des impasses.
 */
export async function ecrireCatalogue({ source, films, personnes, credits }) {
  const idsFilms = new Set(films.map((f) => f.id));
  const idsPersonnes = new Set(personnes.map((p) => p.id));
  const roles = new Map(); // personne -> Map(film -> masque de rôles)
  for (const { film, personne, role } of credits) {
    if (!idsFilms.has(film) || !idsPersonnes.has(personne)) continue;
    if (!roles.has(personne)) roles.set(personne, new Map());
    const filmo = roles.get(personne);
    filmo.set(film, (filmo.get(film) ?? 0) | (1 << role));
  }
  const gens = personnes.filter((p) => (roles.get(p.id)?.size ?? 0) >= 2).sort((a, b) => b.renom - a.renom);
  const relies = new Set(gens.flatMap((p) => [...roles.get(p.id).keys()]));
  const oeuvres = films.filter((f) => relies.has(f.id)).sort((a, b) => b.renom - a.renom);
  const rang = new Map(oeuvres.map((f, i) => [f.id, i]));

  const catalogue = {
    source,
    date: new Date().toISOString().slice(0, 10),
    films: oeuvres.map((f) => [f.id, f.titre, f.annee, f.image ?? 0]),
    // Filmographie à plat : [film, rôles, film, rôles, …]
    personnes: gens.map((p) => [p.id, p.nom, p.image ?? 0, [...roles.get(p.id)].flatMap(([f, m]) => [rang.get(f), m])]),
  };
  // Un script plutôt qu'un JSON : le jeu s'ouvre ainsi d'un double-clic, sans serveur.
  const texte = JSON.stringify(catalogue).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
  await mkdir(new URL('../data/', import.meta.url), { recursive: true });
  await writeFile(`${SORTIE}.tmp`, `globalThis.CATALOGUE=${texte};\n`);
  await rename(`${SORTIE}.tmp`, SORTIE);
  console.log(`${oeuvres.length} films, ${gens.length} personnes → data/catalogue.js`);
}
