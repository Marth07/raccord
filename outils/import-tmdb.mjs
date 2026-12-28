// Construit le catalogue depuis TMDB (titres français, affiches, photos).
//   node outils/import-tmdb.mjs [nombre de films, 5000 par défaut]
import { fileURLToPath } from 'node:url';
import { ecrireCatalogue, enParallele, pause } from './commun.mjs';

// Le jeton est lu dans le .env du jeu, quel que soit le dossier d'où on lance la commande.
const fichierEnv = fileURLToPath(new URL('../.env', import.meta.url));
try { process.loadEnvFile(fichierEnv); } catch (e) { if (e.code !== 'ENOENT') throw e; }
// Un copier-coller dans un terminal peut glisser des caractères invisibles : on les retire.
const jeton = process.env.TMDB_TOKEN?.replace(/[^\x21-\x7e]/g, '');
if (!jeton) {
  console.error(`Il manque ton jeton TMDB. Colle ton « jeton d’accès en lecture » après TMDB_TOKEN= dans ce fichier :\n  ${fichierEnv}`);
  process.exit(1);
}
const voulu = Math.min(Number(process.argv[2] ?? 5000) || 5000, 10_000);
const TETES_AFFICHE = 25;
const METIERS = { Director: 1, Writer: 2, Screenplay: 2, 'Original Music Composer': 3 };
const DOCUMENTAIRE = 99;

async function tmdb(chemin, parametres = {}) {
  const url = new URL(`https://api.themoviedb.org/3/${chemin}`);
  for (const [cle, valeur] of Object.entries({ language: 'fr-FR', ...parametres })) url.searchParams.set(cle, valeur);
  for (let essai = 1; ; essai++) {
    let souci;
    try {
      const rep = await fetch(url, { headers: { authorization: `Bearer ${jeton}`, accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
      if (rep.ok) return await rep.json();
      if (rep.status === 401) { console.error('TMDB refuse ce jeton : vérifie TMDB_TOKEN dans .env.'); process.exit(1); }
      if (rep.status === 404) return null;
      souci = `HTTP ${rep.status}`;
      if (rep.status === 429) await pause(1000 * Number(rep.headers.get('retry-after') ?? 2));
    } catch (e) { souci = e.cause?.message ?? e.message; }
    if (essai === 5) throw new Error(`TMDB ne répond pas (${souci})`);
    await pause(500 * essai);
  }
}

const pages = Array.from({ length: Math.ceil(voulu / 20) }, (_, i) => i + 1);
const listes = await enParallele(pages, 12, (page) => tmdb('discover/movie', {
  page, sort_by: 'vote_count.desc', without_genres: DOCUMENTAIRE, include_adult: false,
}));
const ids = [...new Set(listes.flatMap((l) => l?.results ?? []).map((f) => f.id))].slice(0, voulu);
console.log(`${ids.length} films repérés, lecture des génériques…`);

const personnes = new Map();
const credits = [];
// Une tête d'affiche d'un seul film garde toute sa filmographie, même les films où son nom arrive loin au
// générique (Chris Pratt dans Avengers : Endgame). Les autres sont des figurants.
const connus = new Set();
const fiches = await enParallele(ids, 12, async (id, i) => {
  if (i && i % 1000 === 0) console.log(`  ${i} / ${ids.length}`);
  const f = await tmdb(`movie/${id}`, { append_to_response: 'credits' });
  if (!f?.release_date) return null;
  const ajouter = (p, role) => {
    personnes.set(p.id, { id: p.id, nom: p.name, image: p.profile_path, renom: p.popularity ?? 0 });
    credits.push({ film: id, personne: p.id, role });
  };
  // Acteurs du premier rôle au dernier, puis réalisation, scénario et musique.
  f.credits.cast.sort((a, b) => a.order - b.order).forEach((a, rang) => {
    if (/\b(self|lui-même|elle-même|archive)\b/i.test(a.character ?? '')) return;
    if (rang < TETES_AFFICHE) connus.add(a.id);
    ajouter(a, /\((voice|voix)\)/i.test(a.character ?? '') ? 4 : 0);
  });
  const equipe = f.credits.crew.filter((m) => Object.hasOwn(METIERS, m.job)).sort((a, b) => METIERS[a.job] - METIERS[b.job]);
  for (const m of equipe) {
    connus.add(m.id);
    ajouter(m, METIERS[m.job]);
  }
  return {
    id, titre: f.title, annee: Number(f.release_date.slice(0, 4)), image: f.poster_path, renom: f.vote_count,
    note: Math.round(f.vote_average * 10) / 10, duree: f.runtime, genres: f.genres.map((x) => x.name),
  };
});

await ecrireCatalogue({ source: 'tmdb', films: fiches.filter(Boolean), personnes: [...personnes.values()], credits: credits.filter((c) => connus.has(c.personne)) });
