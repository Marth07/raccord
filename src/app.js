// Interface : affichage des vues, navigation par l'ancre de l'URL, sauvegarde locale.
(() => {
  'use strict';
  const M = globalThis.Moteur;
  const vue = document.getElementById('vue');

  // --- Petits outils -------------------------------------------------------

  /** Crée un élément. Les textes passent par des nœuds texte : rien du catalogue n'est lu comme du HTML. */
  function h(balise, attributs = {}, ...enfants) {
    const el = document.createElement(balise);
    for (const [cle, valeur] of Object.entries(attributs)) {
      if (valeur === null || valeur === undefined || valeur === false) continue;
      if (cle.startsWith('on')) el.addEventListener(cle.slice(2), valeur);
      else if (cle === 'style') el.style.cssText = valeur;
      else el.setAttribute(cle, valeur === true ? '' : valeur);
    }
    el.append(...enfants.flat().filter((e) => e !== null && e !== undefined && e !== false));
    return el;
  }

  const memoire = {
    lire(cle, defaut) {
      try { return JSON.parse(localStorage.getItem(`raccord:${cle}`)) ?? defaut; } catch { return defaut; }
    },
    ecrire(cle, valeur) {
      try {
        if (valeur === null) localStorage.removeItem(`raccord:${cle}`);
        else localStorage.setItem(`raccord:${cle}`, JSON.stringify(valeur));
      } catch { /* navigation privée : on joue sans sauvegarde */ }
    },
  };

  const annoncer = (texte) => { document.getElementById('annonce').textContent = texte; };
  const pluriel = (n, mot) => `${n} ${mot}${n > 1 && !mot.endsWith('s') ? 's' : ''}`;
  const duree = (ms) => {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const cleDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dateLisible = (cle, options = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(`${cle}T12:00`).toLocaleDateString('fr-FR', options);

  // --- Thème ---------------------------------------------------------------

  const boutonTheme = document.getElementById('theme');
  const estSombre = () => (document.documentElement.dataset.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'sombre' : 'clair')) === 'sombre';
  function majTheme() { boutonTheme.textContent = estSombre() ? 'Rallumer la salle' : 'Éteindre la salle'; }
  boutonTheme.addEventListener('click', () => {
    const theme = estSombre() ? 'clair' : 'sombre';
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('raccord:theme', theme); } catch { /* sans gravité */ }
    majTheme();
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', majTheme);
  majTheme();

  if (!globalThis.CATALOGUE) {
    vue.replaceChildren(h('div', { class: 'message' },
      h('h1', {}, 'Le catalogue de films manque'),
      h('p', {}, 'Lance cette commande dans le dossier du jeu, puis recharge la page.'),
      h('pre', {}, 'node outils/import-wikidata.mjs')));
    return;
  }
  const g = M.creerGraphe(globalThis.CATALOGUE);
  /** Les espaces avant « : » ou « ! » deviennent insécables : « Avengers : Endgame » ne se coupe plus avant les deux-points. */
  const infos = (n) => { const i = M.infos(g, n); return { ...i, nom: i.nom.replace(/ (?=[:;!?])/g, '\u00a0') }; };

  // --- Affiches et portraits -------------------------------------------------

  const ENCRES = [['#d8352a', '#f5b52e', '#fff4d6'], ['#14746f', '#f2a0a0', '#fff4d6'], ['#f5b52e', '#d8352a', '#2c1838'],
    ['#3b2a6b', '#f5b52e', '#fff4d6'], ['#f2a0a0', '#14746f', '#2c1838'], ['#8fc1b5', '#d8352a', '#2c1838']];
  const MOTIFS = [
    '<circle cx="50" cy="104" r="34"/>',
    '<path d="M0 90h100v10H0zM0 108h100v10H0zM0 126h100v10H0z"/>',
    '<path d="M0 150L100 70v80z"/>',
    '<path d="M50 74l8 22 22-10-10 22 24 8-24 8 10 22-22-10-8 22-8-22-22 10 10-22-24-8 24-8-10-22 22 10z"/>',
    '<path d="M0 150a50 50 0 0 1 100 0zM20 92a30 30 0 0 1 60 0z"/>',
    '<path d="M12 80h16v70H12zM42 96h16v54H42zM72 72h16v78H72z"/>',
  ];
  const empreinte = (t) => [...String(t)].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 7);

  function imageTmdb(chemin, taille, remplacant) {
    const img = h('img', { src: `https://image.tmdb.org/t/p/${taille}${chemin}`, alt: '', loading: 'lazy' });
    img.addEventListener('error', () => img.replaceWith(remplacant()));
    return img;
  }

  /** Affiche TMDB si le catalogue en contient, sinon affiche typographique dessinée à partir du titre. */
  function affiche(n) {
    const { id, nom, annee, image } = infos(n);
    const dessiner = () => {
      const e = empreinte(id);
      const [fond, forme, texte] = ENCRES[e % ENCRES.length];
      const motLong = Math.max(...nom.split(/[\s-]+/).map((m) => m.length));
      const corps = Math.min(29, 84 / (motLong * 0.5), Math.sqrt(12000 / nom.length));
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 100 150');
      svg.setAttribute('fill', forme);
      svg.innerHTML = MOTIFS[(e >>> 5) % MOTIFS.length];
      return h('span', { class: 'dessin', style: `background:${fond};color:${texte}` }, svg,
        h('span', { style: `font-size:${corps.toFixed(1)}cqw` }, nom), h('small', {}, String(annee)));
    };
    return h('span', { class: 'affiche', 'aria-hidden': 'true' }, image ? imageTmdb(image, 'w342', dessiner) : dessiner());
  }

  function portrait(n) {
    const { id, nom, image } = infos(n);
    const dessiner = () => {
      const [fond, , texte] = ENCRES[empreinte(id) % ENCRES.length];
      const mots = nom.split(/[\s-]+/).filter(Boolean);
      const initiales = (mots[0][0] + (mots.length > 1 ? mots.at(-1)[0] : '')).toUpperCase();
      return h('span', { class: 'initiales', style: `background:${fond};color:${texte}` }, initiales);
    };
    return h('span', { class: 'portrait', 'aria-hidden': 'true' }, image ? imageTmdb(image, 'w185', dessiner) : dessiner());
  }

  const vignette = (n) => (M.estFilm(g, n) ? affiche(n) : portrait(n));
  const titreAnnee = (n) => { const i = infos(n); return i.type === 'film' ? `${i.nom} (${i.annee})` : i.nom; };

  // --- La fiche d'un film : infos, puis les gens rangés par métier --------------

  const METIERS = [
    { cle: 'realisation', nom: 'Réalisation', roles: ['réalisation'], famille: 'coulisses' },
    { cle: 'scenario', nom: 'Scénario', roles: ['scénario'], famille: 'coulisses' },
    { cle: 'musique', nom: 'Musique', roles: ['musique'], famille: 'coulisses' },
    { cle: 'acteurs', nom: 'Acteurs', roles: ['jeu', 'voix'], famille: 'jeu' },
  ];

  /** Les gens d'un film par métier, sans ceux que la contrainte écarte. Qui a deux métiers apparaît deux fois. */
  function parMetier(film, contrainte, garder = () => true) {
    const gens = g.voisins[film].filter((n) => M.passe(g, contrainte, film, n) && garder(n));
    return METIERS
      .filter((m) => contrainte?.type !== 'metier' || contrainte.metier === m.famille)
      .map((m) => ({ ...m, gens: gens.filter((n) => M.rolesEntre(g, film, n).some((r) => m.roles.includes(r))) }))
      .filter((m) => m.gens.length);
  }

  /** `etiquette` fabrique l'élément d'une personne : un bouton pendant la partie, un simple texte ailleurs. */
  function listeMetiers(film, metiers, etiquette) {
    const queDesVoix = (gens) => gens.every((n) => !M.rolesEntre(g, film, n).includes('jeu'));
    return metiers.map(({ cle, nom, gens }) => h('section', { class: `metier ${cle}` },
      h('h2', {}, cle === 'acteurs' && queDesVoix(gens) ? 'Voix' : nom),
      h('ul', {}, gens.map((n) => h('li', {}, etiquette(n))))));
  }

  function enteteFilm(film, titre) {
    const { annee, note, duree: minutes, genres } = infos(film);
    const heures = Math.floor(minutes / 60);
    return [affiche(film), h('div', { class: 'identite' },
      titre,
      h('ul', { class: 'details' },
        h('li', {}, String(annee)),
        note && h('li', { class: 'note', title: 'Note des membres de TMDB, sur 10' }, h('span', { 'aria-hidden': 'true' }, '★ '), note.toLocaleString('fr-FR', { minimumFractionDigits: 1 })),
        minutes && h('li', {}, heures ? `${heures} h ${String(minutes % 60).padStart(2, '0')}` : `${minutes} min`),
        genres.slice(0, 3).map((x) => h('li', {}, x))))];
  }

  // --- La pellicule : la chaîne de films et de personnes ----------------------

  function raccord(a, b) {
    return h('span', { class: 'collant' }, M.rolesEntre(g, a, b).join(', '));
  }

  /**
   * options.attente : film cible affiché en fin de bande, pas encore relié
   * options.trou : ce qui occupe la place vide avant la cible, « ? » par défaut
   * options.surRetour : rend les images cliquables pour revenir en arrière
   */
  function pellicule(chaine, { attente = null, trou = null, surRetour = null, etiquette, neuf = false } = {}) {
    const images = chaine.map((n, i) => {
      const contenu = [vignette(n), h('span', { class: 'legende' }, infos(n).nom)];
      const retour = surRetour && i < chaine.length - 1;
      return h('li', { class: `image${neuf && i === chaine.length - 1 ? ' neuve' : ''}` },
        i > 0 && raccord(chaine[i - 1], n),
        retour
          ? h('button', { type: 'button', title: `Revenir à ${infos(n).nom} (1 coup)`, onclick: () => surRetour(i) }, contenu)
          : h('span', { class: 'cadre', 'aria-current': surRetour ? 'step' : null }, contenu));
    });
    if (attente !== null) {
      images.push(h('li', { class: 'image vide', 'aria-hidden': 'true' }, h('span', { class: 'cadre' }, trou ?? h('span', { class: 'trou' }, '?'))));
      images.push(h('li', { class: 'image cible' }, h('span', { class: 'cadre' }, vignette(attente), h('span', { class: 'legende' }, infos(attente).nom))));
    }
    return h('div', { class: 'pellicule' }, h('ol', { 'aria-label': etiquette }, images));
  }

  // --- Adresses et résultats ---------------------------------------------------

  const cleDuo = (duo) => {
    const p = new URLSearchParams({ de: infos(duo.depart).id, vers: infos(duo.cible).id });
    if (duo.contrainte) p.set('regle', M.coderContrainte(g, duo.contrainte));
    return p.toString();
  };
  const adresse = (duo, date) => `#jeu?${cleDuo(duo)}${date ? `&jour=${date}` : ''}`;

  const enumerer = new Intl.ListFormat('fr', { type: 'conjunction' });

  function texteContrainte(c) {
    if (!c) return null;
    if (c.type === 'metier') {
      return c.metier === 'jeu' ? 'Uniquement par les acteurs et actrices' : 'Sans les acteurs : uniquement réalisation, scénario et musique';
    }
    if (c.type === 'sans') {
      const films = M.estFilm(g, c.noeuds[0]);
      return `Interdit de passer par ${enumerer.format(c.noeuds.map((n) => (films ? `«\u00a0${infos(n).nom}\u00a0»` : infos(n).nom)))}`;
    }
    if (c.a === null) return `Uniquement des films sortis à partir de ${c.de}`;
    return c.de === null ? `Uniquement des films sortis avant ${c.a + 1}` : `Uniquement des films sortis entre ${c.de} et ${c.a}`;
  }

  function noterResultat(duo, resultat) {
    const tous = memoire.lire('resultats', {});
    const cle = cleDuo(duo);
    const ancien = tous[cle];
    const record = !ancien || resultat.coups < ancien.coups || (resultat.coups === ancien.coups && resultat.ms < ancien.ms);
    if (record) tous[cle] = resultat;
    memoire.ecrire('resultats', tous);
    const s = memoire.lire('bilan', { parties: 0, parfaites: 0 });
    memoire.ecrire('bilan', { parties: s.parties + 1, parfaites: s.parfaites + (resultat.coups === resultat.minimum ? 1 : 0) });
    return { ancien, record };
  }

  // --- Accueil : partie libre ----------------------------------------------------

  // `auHasard` remplace l'ancien réglage `contrainte`, décoché par défaut : tout le monde repart avec les contraintes.
  const reglages = { niveau: 'facile', auHasard: true, ...memoire.lire('reglages', {}) };
  if (!Object.hasOwn(M.NIVEAUX, reglages.niveau)) reglages.niveau = 'facile';
  let propose = null;

  const nouveauDuo = () => M.tirerDuo(g, reglages.niveau, { contrainte: reglages.auHasard });

  function vueAccueil() {
    const scene = h('div', { class: 'scene' });
    const regle = h('p', { class: 'regle' });
    const montrer = () => {
      scene.replaceChildren(pellicule([propose.depart], { attente: propose.cible, etiquette: 'Duo proposé' }));
      regle.textContent = texteContrainte(propose.contrainte) ?? '';
      regle.hidden = !propose.contrainte;
    };
    const changer = () => {
      propose = nouveauDuo();
      memoire.ecrire('reglages', reglages);
      montrer();
      annoncer([`Nouveau duo : ${titreAnnee(propose.depart)} vers ${titreAnnee(propose.cible)}`, texteContrainte(propose.contrainte)].filter(Boolean).join('. '));
    };
    propose ??= nouveauDuo();
    montrer();

    const niveau = (cle, nom) => h('label', {},
      h('input', { type: 'radio', name: 'niveau', value: cle, checked: reglages.niveau === cle, onchange: () => { reglages.niveau = cle; changer(); } }),
      h('span', {}, nom));
    const bilan = memoire.lire('bilan', null);

    return h('div', { class: 'accueil' },
      h('h1', {}, 'Relie deux films par les gens qui les ont faits'),
      scene,
      regle,
      h('div', { class: 'commandes' },
        h('button', { class: 'bouton principal', type: 'button', onclick: () => { const d = propose; propose = null; location.hash = adresse(d); } }, 'Jouer ce duo'),
        h('button', { class: 'bouton', type: 'button', onclick: changer }, 'Changer de duo'),
        h('fieldset', { class: 'niveaux' }, h('legend', {}, 'Difficulté'), niveau('facile', 'Facile'), niveau('moyen', 'Moyen'), niveau('difficile', 'Difficile')),
        h('label', { class: 'option' },
          h('input', { type: 'checkbox', checked: reglages.auHasard, onchange: (e) => { reglages.auHasard = e.target.checked; changer(); } }),
          h('span', {}, 'Contrainte au hasard'))),
      bilan && h('p', { class: 'bilan' }, `${pluriel(bilan.parties, 'partie')} ${bilan.parties > 1 ? 'gagnées' : 'gagnée'}, dont ${bilan.parfaites} au minimum de coups.`),
      h('section', { class: 'regles' },
        h('h2', {}, 'Comment on joue'),
        h('p', {}, 'Pars du premier film et choisis quelqu’un de son générique : acteur, réalisatrice, scénariste ou compositeur. Choisis ensuite un autre de ses films, et continue jusqu’au film cible.'),
        h('p', {}, 'Une contrainte tirée au hasard complique chaque duo : une période, un métier, des gens ou des films interdits. Décoche la case pour jouer sans.'),
        h('p', {}, `Chaque choix coûte un coup. Revenir en arrière aussi. Un indice en coûte ${M.COUT_INDICE}. Le but est d’approcher le minimum possible.`)));
  }

  // --- Duo du jour -----------------------------------------------------------------

  function vueJour() {
    const aujourdhui = cleDate(new Date());
    const resultats = memoire.lire('resultats', {});
    const ligne = (date) => {
      const duo = M.duoDuJour(g, date);
      const r = resultats[cleDuo(duo)];
      return h('li', {}, h('a', { href: adresse(duo, date) },
        h('span', { class: 'date' }, dateLisible(date)),
        h('span', { class: 'duo' }, h('b', {}, infos(duo.depart).nom), ' vers ', h('b', {}, infos(duo.cible).nom)),
        h('span', { class: `etat${r ? ' fait' : ''}` }, r ? pluriel(r.coups, 'coup') : 'À jouer')));
    };
    const jours = Array.from({ length: 10 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - i - 1); return cleDate(d); });
    const duo = M.duoDuJour(g, aujourdhui);
    const fait = resultats[cleDuo(duo)];
    const saisie = h('input', { type: 'date', id: 'autre-date', max: aujourdhui, value: jours[0], required: true });
    return h('div', { class: 'jour' },
      h('h1', {}, `Duo du ${dateLisible(aujourdhui, { day: 'numeric', month: 'long' })}`),
      h('div', { class: 'scene' }, pellicule([duo.depart], { attente: duo.cible, etiquette: 'Duo du jour' })),
      h('div', { class: 'commandes' },
        h('a', { class: 'bouton principal', href: adresse(duo, aujourdhui) }, fait ? 'Rejouer le duo du jour' : 'Jouer le duo du jour'),
        fait && h('p', {}, `Ton record : ${pluriel(fait.coups, 'coup')} en ${duree(fait.ms)}`)),
      h('h2', {}, 'Jours précédents'),
      h('ul', { class: 'archives' }, jours.map(ligne)),
      h('form', { class: 'remonter', onsubmit: (e) => { e.preventDefault(); location.hash = adresse(M.duoDuJour(g, saisie.value), saisie.value); } },
        h('label', { for: 'autre-date' }, 'Remonter à une autre date'), saisie, h('button', { class: 'bouton', type: 'submit' }, 'Jouer cette date')));
  }

  // --- Choisir ses films --------------------------------------------------------------

  const index = globalThis.CATALOGUE.films.map(([, titre]) => M.normaliser(titre));

  function chercher(texte) {
    const q = M.normaliser(texte);
    if (!q) return [];
    const debut = [];
    const milieu = [];
    for (let i = 0; i < index.length; i++) {
      if (index[i].startsWith(q)) debut.push(i);
      else if (` ${index[i]}`.includes(` ${q}`)) milieu.push(i);
    }
    return [...debut, ...milieu].slice(0, 8);
  }

  function champFilm(id, etiquette, surChoix) {
    const liste = h('ul', { class: 'suggestions', id: `${id}-liste`, hidden: true });
    const apercu = h('div', { class: 'apercu' }, h('span', { class: 'trou' }, '?'));
    const saisie = h('input', { type: 'search', id, autocomplete: 'off', placeholder: 'Titre du film' });
    const choisir = (n) => {
      saisie.value = titreAnnee(n);
      liste.hidden = true;
      apercu.replaceChildren(affiche(n));
      surChoix(n);
    };
    saisie.addEventListener('input', () => {
      surChoix(null);
      apercu.replaceChildren(h('span', { class: 'trou' }, '?'));
      const trouves = chercher(saisie.value);
      liste.hidden = !saisie.value.trim();
      liste.replaceChildren(...(trouves.length
        ? trouves.map((n) => h('li', {}, h('button', { type: 'button', onclick: () => { choisir(n); saisie.focus(); } }, titreAnnee(n))))
        : [h('li', { class: 'rien' }, 'Aucun film à ce titre dans le catalogue')]));
    });
    saisie.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') liste.hidden = true;
      if (e.key === 'Enter' && !liste.hidden) {
        e.preventDefault();
        const [premier] = chercher(saisie.value);
        if (premier !== undefined) choisir(premier);
      }
    });
    return h('div', { class: 'champ' }, apercu, h('div', { class: 'saisie' }, h('label', { for: id }, etiquette), saisie, liste));
  }

  function vueChoisir() {
    const duo = { depart: null, cible: null, contrainte: null };
    const erreur = h('p', { class: 'erreur', role: 'alert', hidden: true });
    const dire = (t) => { erreur.textContent = t; erreur.hidden = !t; };
    return h('div', { class: 'choisir' },
      h('h1', {}, 'Choisis tes deux films'),
      h('form', {
        onsubmit: (e) => {
          e.preventDefault();
          if (duo.depart === null || duo.cible === null) return dire('Choisis les deux films dans les suggestions.');
          try { M.creerPartie(g, duo); } catch (x) { return dire(`${x.message}. Change l’un des deux.`); }
          location.hash = adresse(duo);
        },
      },
      champFilm('film-depart', 'Film de départ', (n) => { duo.depart = n; dire(''); }),
      champFilm('film-cible', 'Film cible', (n) => { duo.cible = n; dire(''); }),
      erreur,
      h('button', { class: 'bouton principal', type: 'submit' }, 'Jouer ce duo')));
  }

  // --- Décompte : l'amorce de pellicule qui tourne avant le film ----------------------------

  const SECONDES = 3;

  function decompte(duo, surFin) {
    const amorce = h('span', { class: 'amorce' });
    const afficherChiffre = (n) => {
      // Tout recréer à chaque seconde relance le balayage du cercle.
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 100 100');
      svg.innerHTML = '<circle class="fond" cx="50" cy="50" r="48"/><circle class="balayage" cx="50" cy="50" r="24" pathLength="1"/>'
        + '<path d="M50 2v96M2 50h96"/><circle class="anneau" cx="50" cy="50" r="44"/><circle class="anneau" cx="50" cy="50" r="36"/>';
      amorce.replaceChildren(svg, h('b', {}, String(n)));
    };
    let reste = SECONDES;
    afficherChiffre(reste);
    const minuterie = setInterval(() => { if (--reste) afficherChiffre(reste); else finir(); }, 1000);
    const arreter = () => clearInterval(minuterie);
    const finir = () => { arreter(); surFin(); };
    annoncer(`${titreAnnee(duo.depart)} vers ${titreAnnee(duo.cible)}. La partie commence dans ${SECONDES} secondes.`);
    const vueDecompte = h('div', { class: 'decompte' },
      h('h1', {}, 'Ça tourne dans…'),
      h('div', { class: 'scene' }, pellicule([duo.depart], { attente: duo.cible, trou: amorce, etiquette: 'Duo à relier' })),
      duo.contrainte && h('p', { class: 'regle' }, texteContrainte(duo.contrainte)),
      h('button', { class: 'bouton', type: 'button', onclick: finir }, 'Commencer tout de suite'));
    return { vueDecompte, arreter };
  }

  // --- Partie -----------------------------------------------------------------------------

  let quitter = null; // arrête le chrono de la partie affichée

  function vueJeu(parametres) {
    const duo = {
      depart: g.parId.get(`f${parametres.get('de')}`),
      cible: g.parId.get(`f${parametres.get('vers')}`),
      contrainte: M.lireContrainte(g, parametres.get('regle')),
    };
    const jour = parametres.get('jour');
    if (duo.depart === undefined || duo.cible === undefined || (parametres.has('regle') && !duo.contrainte)) {
      return messageErreur('Ce duo n’existe pas dans ton catalogue', 'Le lien vient peut-être d’un catalogue différent.');
    }
    let partie;
    try { partie = M.creerPartie(g, duo); } catch (e) { return messageErreur(e.message, 'Tire un autre duo pour jouer.'); }

    // Reprise d'une partie interrompue
    const cle = cleDuo(duo);
    const sauvegarde = memoire.lire('encours', null);
    let ms = 0;
    if (sauvegarde?.cle === cle && Array.isArray(sauvegarde.chaine)) {
      const complet = sauvegarde.chaine.every((id) => { const n = g.parId.get(id); return n !== undefined && partie.avancer(n); });
      if (complet && partie.etat === 'en cours') ({ coups: partie.coups, indices: partie.indices, ms } = sauvegarde);
      else partie = M.creerPartie(g, duo);
    }
    let lancee = partie.coups > 0 || ms > 0; // une partie reprise repart sans décompte
    const sauver = () => lancee && memoire.ecrire('encours', partie.etat === 'en cours'
      ? { cle, ms, coups: partie.coups, indices: partie.indices, chaine: partie.chaine.slice(1).map((n) => (M.estFilm(g, n) ? 'f' : 'p') + infos(n).id) }
      : null);

    const racine = h('div', { class: 'jeu' });
    const chrono = h('span', {}, duree(ms));
    let dernier = performance.now();
    const battre = () => {
      const t = performance.now();
      if (lancee && !document.hidden && partie.etat === 'en cours') ms += t - dernier;
      dernier = t;
      chrono.textContent = duree(ms);
    };
    const minuterie = setInterval(battre, 500);
    const surVisibilite = () => { if (document.hidden) { ms += lancee && partie.etat === 'en cours' ? performance.now() - dernier : 0; sauver(); } dernier = performance.now(); };
    document.addEventListener('visibilitychange', surVisibilite);
    window.addEventListener('pagehide', sauver);
    let arreterDecompte = null;
    quitter = () => {
      arreterDecompte?.();
      battre();
      sauver();
      clearInterval(minuterie);
      document.removeEventListener('visibilitychange', surVisibilite);
      window.removeEventListener('pagehide', sauver);
    };

    let tri = 'connus';
    let suggere = -1;

    function jouer(action, message) {
      if (!action) return;
      suggere = -1;
      battre();
      sauver();
      if (partie.etat === 'gagnée') return finir();
      dessiner(true);
      annoncer(message);
    }

    function dessiner(bouge) {
      const ici = partie.ici;
      const surFilm = M.estFilm(g, ici);
      const nom = infos(ici).nom;
      const liste = h(surFilm ? 'div' : 'ul', { class: surFilm ? 'metiers' : 'films' });
      const filtre = h('input', { type: 'search', id: 'filtre', autocomplete: 'off', placeholder: surFilm ? 'Un nom' : 'Un titre' });

      const correspond = (n) => {
        const q = M.normaliser(filtre.value);
        return !q || ` ${M.normaliser(infos(n).nom)}`.includes(` ${q}`);
      };
      const filmsVisibles = () => {
        const choix = partie.choix().filter(correspond);
        if (tri === 'recents') choix.sort((a, b) => infos(b).annee - infos(a).annee);
        else if (tri === 'alphabet') choix.sort((a, b) => infos(a).nom.localeCompare(infos(b).nom, 'fr'));
        else choix.sort((a, b) => a - b);
        return choix;
      };
      const avancer = (n) => jouer(partie.avancer(n), `${infos(n).nom}. ${pluriel(partie.coups, 'coup')}.`);
      const bouton = (n, ...contenu) => h('button', {
        type: 'button',
        class: [n === partie.cible && 'gagnant', n === suggere && 'suggere'].filter(Boolean).join(' ') || null,
        onclick: () => avancer(n),
      }, vignette(n), h('span', { class: 'texte' }, h('b', {}, infos(n).nom), ...contenu));
      let premier; // ce que choisit la touche Entrée
      const remplir = () => {
        if (surFilm) {
          const metiers = parMetier(ici, partie.contrainte, correspond);
          premier = metiers[0]?.gens[0];
          liste.replaceChildren(...listeMetiers(ici, metiers, (n) => bouton(n, n === suggere && h('small', {}, 'Indice'))));
        } else {
          const films = filmsVisibles();
          [premier] = films;
          liste.replaceChildren(...films.map((n) => h('li', {}, bouton(n,
            h('small', {}, n === suggere ? 'Indice : passe par ici' : `${infos(n).annee}, ${M.rolesEntre(g, ici, n).join(', ')}`)))));
        }
        if (premier === undefined) {
          liste.replaceChildren(h(surFilm ? 'p' : 'li', { class: 'rien' }, filtre.value ? `Rien ne correspond à « ${filtre.value} ».` : 'Impasse à cause de la contrainte. Reviens en arrière sur la pellicule.'));
        }
      };
      filtre.addEventListener('input', remplir);
      filtre.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && filtre.value.trim() && premier !== undefined) avancer(premier);
      });
      remplir();

      const option = (valeur, texte) => h('option', { value: valeur, selected: tri === valeur }, texte);
      const titre = h('h1', { tabindex: '-1' }, surFilm ? nom : `Quel film avec ${nom} ?`);
      const bande = pellicule(partie.chaine, {
        attente: partie.cible, etiquette: 'Ta chaîne', neuf: bouge,
        surRetour: (i) => jouer(partie.revenir(i), `Retour à ${infos(partie.ici).nom}. ${pluriel(partie.coups, 'coup')}.`),
      });
      racine.replaceChildren(
        h('div', { class: 'table' }, bande,
          h('div', { class: 'compteurs' },
            h('span', {}, h('b', {}, String(partie.coups)), partie.coups > 1 ? ' coups' : ' coup'),
            h('span', {}, 'minimum ', h('b', {}, String(partie.minimum))),
            h('span', { class: 'chrono' }, chrono),
            h('button', { type: 'button', class: 'lien', onclick: montrerCible }, 'Générique de la cible'),
            h('button', {
              type: 'button', class: 'lien',
              onclick: () => { suggere = partie.indice(); const n = suggere; sauver(); dessiner(false); annoncer(`Indice : ${infos(n).nom}`); racine.querySelector('.suggere')?.scrollIntoView({ block: 'center' }); },
            }, `Indice (+${M.COUT_INDICE} coups)`),
            h('button', { type: 'button', class: 'lien', onclick: () => { partie.abandonner(); battre(); sauver(); finir(); } }, 'Voir la solution'))),
        partie.contrainte ? h('p', { class: 'regle' }, texteContrainte(partie.contrainte)) : '',
        ...(surFilm
          ? [h('div', { class: 'fiche' }, enteteFilm(ici, titre),
            h('div', { class: 'outils' }, h('label', { for: 'filtre' }, 'Choisis quelqu’un de ce film'), filtre),
            liste)]
          : [h('div', { class: 'question' }, titre,
            h('div', { class: 'outils' },
              h('label', { for: 'filtre' }, 'Filtrer'), filtre,
              h('label', { for: 'tri' }, 'Trier'),
              h('select', { id: 'tri', onchange: (e) => { tri = e.target.value; remplir(); } }, option('connus', 'Les plus connus'), option('recents', 'Les plus récents'), option('alphabet', 'De A à Z')))),
          liste]));
      const rail = bande.querySelector('ol');
      requestAnimationFrame(() => { rail.scrollLeft = rail.scrollWidth; });
      if (bouge) {
        if (matchMedia('(pointer: fine)').matches) filtre.focus({ preventScroll: true });
        else titre.focus({ preventScroll: true });
        window.scrollTo({ top: 0 });
      }
    }

    function montrerCible() {
      const film = partie.cible;
      const metiers = parMetier(film, partie.contrainte).map((m) => ({ ...m, gens: m.gens.slice(0, 20) }));
      const boite = h('dialog', { class: 'generique', onclose: () => boite.remove(), onclick: (e) => { if (e.target === boite) boite.close(); } },
        h('div', { class: 'fiche' },
          enteteFilm(film, h('h1', {}, infos(film).nom)),
          h('div', { class: 'metiers' }, listeMetiers(film, metiers, (n) => h('span', { class: 'etiquette' }, portrait(n), h('b', {}, infos(n).nom)))),
          h('button', { class: 'bouton', type: 'button', onclick: () => boite.close() }, 'Fermer')));
      document.body.append(boite);
      boite.showModal();
      boite.scrollTop = 0; // le navigateur descend jusqu'au bouton Fermer pour lui donner le focus
    }

    function finir() {
      const gagne = partie.etat === 'gagnée';
      const resultat = { coups: partie.coups, ms: Math.round(ms), minimum: partie.minimum };
      const { ancien, record } = gagne ? noterResultat(duo, resultat) : {};
      const parfait = gagne && partie.coups === partie.minimum;
      const titre = h('h1', { tabindex: '-1' }, !gagne ? 'Voilà un chemin possible' : parfait ? 'Raccord parfait !' : `Raccordé en ${pluriel(partie.coups, 'coup')}`);
      const partage = h('button', { class: 'bouton', type: 'button', onclick: () => partager(partage, partie, ms, jour) }, 'Copier mon résultat');
      const solution = partie.solution();
      const memeChemin = gagne && solution.join() === partie.chaine.join();
      racine.replaceChildren(h('div', { class: 'fin' },
        titre,
        h('p', { class: 'score' }, gagne
          ? `${parfait ? `${pluriel(partie.coups, 'coup')}, impossible de faire mieux` : `Le minimum était de ${partie.minimum}`}. Temps : ${duree(ms)}${partie.indices ? `, avec ${pluriel(partie.indices, 'indice')}` : ''}.`
          : `${titreAnnee(partie.depart)} et ${titreAnnee(partie.cible)} se relient en ${partie.minimum} coups.`,
        gagne && ancien ? (record ? ` Tu bats ton record de ${pluriel(ancien.coups, 'coup')}.` : ` Ton record reste à ${pluriel(ancien.coups, 'coup')}.`) : ''),
        gagne && pellicule(partie.chaine, { etiquette: 'Ta chaîne', neuf: true }),
        !memeChemin && h('div', {}, h('h2', {}, gagne ? (parfait ? 'Un autre chemin aussi court' : 'Un chemin plus court') : 'La solution'), pellicule(solution, { etiquette: 'Chemin le plus court' })),
        h('p', {}, partie.routes === 1 ? 'C’était le seul chemin aussi court.' : `Il existe ${partie.routes.toLocaleString('fr-FR')} chemins en ${partie.minimum} coups.`),
        h('div', { class: 'commandes' },
          h('button', { class: 'bouton principal', type: 'button', onclick: () => { location.hash = adresse(nouveauDuo()); } }, 'Nouveau duo'),
          h('button', { class: 'bouton', type: 'button', onclick: afficher }, 'Rejouer celui-ci'),
          gagne && partage)));
      annoncer(titre.textContent);
      titre.focus({ preventScroll: true });
      window.scrollTo({ top: 0 });
    }

    if (lancee) dessiner(false);
    else {
      const { vueDecompte, arreter } = decompte(duo, () => { lancee = true; dernier = performance.now(); dessiner(true); });
      arreterDecompte = arreter;
      racine.append(vueDecompte);
    }
    return racine;
  }

  async function partager(bouton, partie, ms, jour) {
    const lignes = [
      `Raccord${jour ? `, duo du ${dateLisible(jour, { day: 'numeric', month: 'long' })}` : ''}`,
      `${infos(partie.depart).nom} 🎞️ ${infos(partie.cible).nom}`,
      ...(partie.contrainte ? [texteContrainte(partie.contrainte)] : []),
      `${pluriel(partie.coups, 'coup')} (minimum ${partie.minimum}) en ${duree(ms)}`,
      '🟨'.repeat(partie.minimum) + '🟥'.repeat(Math.min(12, partie.coups - partie.minimum)),
    ];
    if (location.protocol.startsWith('http') && !/^(localhost|127\.)/.test(location.hostname)) lignes.push(location.href);
    try {
      await navigator.clipboard.writeText(lignes.join('\n'));
      bouton.textContent = 'Résultat copié';
    } catch {
      bouton.after(h('textarea', { rows: '5', readonly: true, 'aria-label': 'Résultat à copier' }, lignes.join('\n')));
      bouton.remove();
    }
  }

  function messageErreur(titre, detail) {
    return h('div', { class: 'message' }, h('h1', {}, titre), h('p', {}, detail), h('a', { class: 'bouton principal', href: '#' }, 'Tirer un autre duo'));
  }

  // --- Navigation ----------------------------------------------------------------------------

  function afficher() {
    quitter?.();
    quitter = null;
    const [nom, parametres = ''] = location.hash.slice(1).split('?');
    const vues = { jour: vueJour, choisir: vueChoisir, jeu: () => vueJeu(new URLSearchParams(parametres)) };
    vue.replaceChildren((vues[nom] ?? vueAccueil)());
    for (const lien of document.querySelectorAll('nav a')) {
      if (lien.dataset.vue === (nom || 'accueil')) lien.setAttribute('aria-current', 'page');
      else lien.removeAttribute('aria-current');
    }
    window.scrollTo({ top: 0 });
  }

  // Logo et phrase exigés par TMDB : https://developer.themoviedb.org/docs/faq
  const mentionTmdb = () => [
    h('a', { href: 'https://www.themoviedb.org', class: 'tmdb' },
      h('img', { src: 'https://www.themoviedb.org/assets/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg', alt: 'TMDB' })),
    h('span', { lang: 'en' }, 'This product uses the TMDB API but is not endorsed or certified by TMDB.'),
    ' Films, affiches et photos : TMDB.',
  ];
  document.getElementById('credits').append(...(globalThis.CATALOGUE.source === 'tmdb'
    ? mentionTmdb()
    : ['Films et génériques : Wikidata, domaine public (CC0).']),
  ` ${g.nbFilms.toLocaleString('fr-FR')} films, ${(g.voisins.length - g.nbFilms).toLocaleString('fr-FR')} personnes.`);

  window.addEventListener('hashchange', afficher);
  afficher();
})();
