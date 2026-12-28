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
 * films     : [{ id, titre, annee, renom, image, note, duree, genres }]   note sur 10, durée en minutes, tous trois facultatifs
 * personnes : [{ id, nom, renom, image }]
 * credits   : [{ film, personne, role }]   role : 0 jeu, 1 réalisation, 2 scénario, 3 musique, 4 voix
 *             Pour un même film, leur ordre est celui dans lequel le jeu montre les gens.
 * Les personnes présentes dans un seul film sont retirées : ce sont des impasses.
 */
export async function ecrireCatalogue({ source, films, personnes, credits }) {
  const idsFilms = new Set(films.map((f) => f.id));
  const idsPersonnes = new Set(personnes.map((p) => p.id));
  const generiques = new Map(films.map((f) => [f.id, new Map()])); // film -> Map(personne -> masque de rôles)
  const nbFilms = new Map(); // personne -> nombre de films
  for (const { film, personne, role } of credits) {
    if (!idsFilms.has(film) || !idsPersonnes.has(personne)) continue;
    const generique = generiques.get(film);
    if (!generique.has(personne)) nbFilms.set(personne, (nbFilms.get(personne) ?? 0) + 1);
    generique.set(personne, (generique.get(personne) ?? 0) | (1 << role));
  }
  const gens = personnes.filter((p) => nbFilms.get(p.id) >= 2).sort((a, b) => b.renom - a.renom);
  const rang = new Map(gens.map((p, i) => [p.id, i]));
  // À plat, dans l'ordre du générique : [personne, rôles, personne, rôles, …]
  const generiqueDe = (f) => [...generiques.get(f.id)].filter(([p]) => rang.has(p)).flatMap(([p, masque]) => [rang.get(p), masque]);
  const oeuvres = films.map((f) => ({ ...f, generique: generiqueDe(f) })).filter((f) => f.generique.length).sort((a, b) => b.renom - a.renom);

  const genres = [...new Set(oeuvres.flatMap((f) => f.genres ?? []))];

  const catalogue = {
    source,
    date: new Date().toISOString().slice(0, 10),
    genres,
    films: oeuvres.map((f) => [f.id, f.titre, f.annee, f.image ?? 0, f.generique, f.note ?? 0, f.duree ?? 0, (f.genres ?? []).map((x) => genres.indexOf(x))]),
    personnes: gens.map((p) => [p.id, p.nom, p.image ?? 0]),
  };
  // Un script plutôt qu'un JSON : le jeu s'ouvre ainsi d'un double-clic, sans serveur.
  const texte = JSON.stringify(catalogue).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
  await mkdir(new URL('../data/', import.meta.url), { recursive: true });
  await writeFile(`${SORTIE}.tmp`, `globalThis.CATALOGUE=${texte};\n`);
  await rename(`${SORTIE}.tmp`, SORTIE);
  console.log(`${oeuvres.length} films, ${gens.length} personnes → data/catalogue.js`);
}
