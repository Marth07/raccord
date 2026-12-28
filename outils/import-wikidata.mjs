// Construit le catalogue depuis Wikidata (données CC0, aucune clé nécessaire).
//   node outils/import-wikidata.mjs
import { ecrireCatalogue, enParallele, parLots, pause } from './commun.mjs';

const RENOM_MIN = 22; // nombre d'éditions de Wikipédia qui parlent du film
const RENOM_MIN_FRANCE = 11;
const ROLES = { P161: 0, P57: 1, P58: 2, P86: 3, P725: 4 };

async function sparql(requete) {
  for (let essai = 1; ; essai++) {
    let souci;
    try {
      const rep = await fetch('https://query.wikidata.org/sparql', {
        method: 'POST',
        headers: { accept: 'application/sparql-results+json', 'user-agent': 'raccord-jeu/1.0', 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ query: requete }),
        signal: AbortSignal.timeout(65_000),
      });
      if (rep.ok) return (await rep.json()).results.bindings;
      souci = `HTTP ${rep.status}`;
      if (rep.status === 429) await pause(1000 * Number(rep.headers.get('retry-after') ?? 10));
    } catch (e) { souci = e.message; }
    if (essai === 4) throw new Error(`Wikidata ne répond pas (${souci})`);
    await pause(1500 * essai);
  }
}
const qid = (uri) => uri.slice(uri.lastIndexOf('/') + 1);

const TYPES = 'VALUES ?type { wd:Q11424 wd:Q202866 wd:Q29168811 }';
const bandes = [[22, 24], [25, 28], [29, 34], [35, 44], [45, 999]].map(([a, b]) => `FILTER(?s >= ${a} && ?s <= ${b})`);
bandes.push(`?f wdt:P495 wd:Q142. FILTER(?s >= ${RENOM_MIN_FRANCE} && ?s < ${RENOM_MIN})`);

const listes = await enParallele(bandes, 4, (filtre) => sparql(`
  SELECT ?f (SAMPLE(?s) AS ?renom) (MIN(YEAR(?d)) AS ?annee) WHERE {
    ${TYPES} ?f wdt:P31 ?type; wikibase:sitelinks ?s; wdt:P577 ?d. ${filtre}
    MINUS { ?f wdt:P136 wd:Q93204 }
  } GROUP BY ?f`));
const films = new Map(listes.flat().map((l) => [qid(l.f.value), { renom: +l.renom.value, annee: +l.annee.value }]));
console.log(`${films.size} films repérés`);

const LIBELLES = `SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en,mul,de,es,it". }`;
const [titres, distributions] = await Promise.all([
  enParallele(parLots([...films.keys()], 500), 2, (lot) => sparql(`
    SELECT ?f ?fLabel WHERE { VALUES ?f { ${lot.map((q) => `wd:${q}`).join(' ')} } ${LIBELLES} }`)),
  enParallele(parLots([...films.keys()], 250), 3, (lot) => sparql(`
    SELECT ?f ?r ?p WHERE { VALUES ?f { ${lot.map((q) => `wd:${q}`).join(' ')} }
      VALUES ?r { ${Object.keys(ROLES).map((r) => `wdt:${r}`).join(' ')} } ?f ?r ?p. FILTER(ISIRI(?p)) }`)),
]);
for (const l of titres.flat()) films.get(qid(l.f.value)).titre = l.fLabel.value;
const credits = distributions.flat().map((l) => ({ film: qid(l.f.value), personne: qid(l.p.value), role: ROLES[qid(l.r.value)] }))
  .filter((c) => c.personne.startsWith('Q'));

const vus = new Map();
for (const c of credits) vus.set(c.personne, (vus.get(c.personne) ?? new Set()).add(c.film));
const utiles = [...vus].filter(([, f]) => f.size >= 2).map(([p]) => p);
console.log(`${credits.length} crédits, ${utiles.length} personnes reliant au moins deux films`);

const fiches = await enParallele(parLots(utiles, 500), 5, (lot) => sparql(`
  SELECT ?p ?pLabel ?s WHERE { VALUES ?p { ${lot.map((q) => `wd:${q}`).join(' ')} }
    ?p wdt:P31 wd:Q5; wikibase:sitelinks ?s. ${LIBELLES} }`));

const sansLibelle = (t) => !t || /^Q\d+$/.test(t);
const personnes = fiches.flat().map((l) => ({ id: qid(l.p.value), nom: l.pLabel.value, renom: +l.s.value })).filter((p) => !sansLibelle(p.nom));

// Certains films ont beaucoup de pages Wikipédia sans être connus. On pondère donc
// par la notoriété de leur équipe (moyenne des cinq noms les plus célèbres).
const renomDe = new Map(personnes.map((p) => [p.id, p.renom]));
const equipes = new Map();
for (const [p, sesFilms] of vus) for (const f of sesFilms) equipes.set(f, [...(equipes.get(f) ?? []), renomDe.get(p) ?? 0]);
for (const [id, f] of films) {
  const tetes = (equipes.get(id) ?? []).sort((a, b) => b - a).slice(0, 5);
  const moyenne = tetes.reduce((a, b) => a + b, 0) / 5;
  f.renom *= 0.3 + Math.min(1, moyenne / 70);
}

await ecrireCatalogue({
  source: 'wikidata',
  films: [...films].map(([id, f]) => ({ id, ...f })).filter((f) => !sansLibelle(f.titre)),
  personnes,
  // Wikidata ne donne pas l'ordre du générique : les plus célèbres d'abord.
  credits: credits.sort((a, b) => (renomDe.get(b.personne) ?? 0) - (renomDe.get(a.personne) ?? 0)),
});
