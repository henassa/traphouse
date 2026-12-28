import { faceitColor, mmName, premierColor } from './ranks.js';
import { CARD_GAMES, FORMATS, fitFrame, renderCard, waitImages } from './cardview.js';
import { GAME_TITLE, maps, peopleOf, playerCard, progress, recap, records, streaks, versus } from './visuals.js';
import { buildModel } from './stats.js';
import { ago, avatar, delta, esc, faceitBadge, fmt, icon, leetifyRating, mmBadge, premierBadge, wingmanBadge } from './ui.js';

const DEMO = new URLSearchParams(location.search).has('demo');
const BASE = DEMO ? 'demo/' : 'data/';
const app = document.getElementById('app');

// Colonnes du classement : largeur fixe pour que rien ne bouge quand on trie.
const COLUMNS = {
  elo: { label: 'FACEIT', width: 100 },
  premier: { label: 'Premier', width: 96 },
  mm: { label: 'MM', width: 80 },
  wingman: { label: 'Wingman', width: 84 },
  leetify: { label: 'Leetify', width: 76 },
  kd: { label: 'K/D', width: 64 },
  games: { label: 'Matchs', width: 70 },
};

// Liens vers les profils publics (nouvel onglet).
const LOL_OPGG = { euw: 'euw', eune: 'eune', tr: 'tr', ru: 'ru', na: 'na', br: 'br', lan: 'lan', las: 'las', kr: 'kr', jp: 'jp', oce: 'oce' };
const steamUrl = (p) => `https://steamcommunity.com/profiles/${p.steam64}`;
const leetifyUrl = (p) => `https://leetify.com/app/profile/${p.steam64}`;
const trackerUrl = (p) => `https://tracker.gg/valorant/profile/riot/${encodeURIComponent(p.riotId ?? '')}/overview`;
const opggUrl = (p) => `https://www.op.gg/summoners/${LOL_OPGG[p.region] ?? 'euw'}/${encodeURIComponent((p.riotId ?? '').replace('#', '-'))}`;
const ext = (url, html, cls = '') => (url ? `<a class="ext ${cls}" href="${esc(url)}" target="_blank" rel="noopener">${html}</a>` : html);
const whoCell = (p, url) => `<td class="who">${ext(url, `<span class="who-in">${avatar(p, 32)}<span>${esc(p.name)}</span></span>`, 'who-link')}</td>`;

const VAL_COLUMNS = {
  elo: { label: 'Rang', width: 170 },
  rr: { label: 'RR', width: 56 },
  peak: { label: 'Pic', width: 150 },
  kd: { label: 'K/D', width: 60 },
  winrate: { label: 'Victoires', width: 84 },
  games: { label: 'Parties', width: 70 },
};

const LOL_COLUMNS = {
  solo: { label: 'Solo/Duo', width: 170 },
  lp: { label: 'LP', width: 60 },
  flex: { label: 'Flex', width: 190 },
  winrate: { label: 'Victoires', width: 84 },
  games: { label: 'Parties', width: 70 },
};

const DL_COLUMNS = {
  rank: { label: 'Rang', width: 190 },
  winrate: { label: 'Victoires', width: 84 },
  kda: { label: 'KDA', width: 64 },
  matches: { label: 'Derniers', width: 76 },
  last: { label: 'Dernier match', width: 120 },
};

// Paliers LoL, du plus bas au plus haut, avec une couleur par palier.
const LOL_TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
const LOL_COLORS = { IRON: '#8a8a8a', BRONZE: '#b0764b', SILVER: '#aab4c0', GOLD: '#e5b84c', PLATINUM: '#4fb8a8', EMERALD: '#3fc36b', DIAMOND: '#6f8cff', MASTER: '#c45cff', GRANDMASTER: '#ff5555', CHALLENGER: '#f4d27a' };
const LOL_DIVS = { IV: 0, III: 1, II: 2, I: 3 };
const lolScore = (q) => (q ? LOL_TIERS.indexOf(q.tier) * 400 + (LOL_DIVS[q.division] ?? 0) * 100 + (q.lp ?? 0) : null);
const lolTierName = (q) => {
  const t = q.tier.charAt(0) + q.tier.slice(1).toLowerCase();
  return LOL_TIERS.indexOf(q.tier) >= 7 ? t : `${t} ${q.division ?? ''}`.trim();
};

// Emblèmes de rang du catalogue public de Riot (servis par valorant-api.com).
// Emblème publié avec le site par le workflow ; à défaut, la même image chez valorant-api.com.
// Couleur du nom de rang Valorant, par palier (3–5 Fer … 27 Radiant).
const VAL_COLORS = ['#8a8a8a', '#b0764b', '#aab4c0', '#e5b84c', '#4fb8c8', '#c084fc', '#3fc36b', '#e0566b', '#fff1a8'];
const valColor = (tier) => VAL_COLORS[Math.min(8, Math.max(0, Math.floor((tier - 3) / 3)))];
const valTierIcon = (tier) => `${BASE}valorant-tiers/${tier}.png`;
const valTierRemote = (tier) => `https://media.valorant-api.com/competitivetiers/03621f52-342b-cf4e-4f86-9350a49c6d04/${tier}/largeicon.png`;

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

const state = {
  model: null,
  latest: null,
  now: new Date(),
  // Toujours par ELO FACEIT à l'ouverture, du plus haut au plus bas.
  sort: 'elo',
  sortDir: 'desc',
  page: ({ '#calendrier': 'calendar', '#feed': 'feed', '#images': 'images' })[location.hash] ?? 'ladder',
  game: ({ '#valorant': 'val', '#lol': 'lol', '#deadlock': 'dl' })[location.hash] ?? 'cs',
  feedGame: 'all',
  img: { games: ['cs', 'valorant', 'lol'], top: '10', split: '1', format: 'auto', layout: 'wide', title: 'TRAPHOUSE', subtitle: '', arrows: true, sort: {}, columns: {}, period: 'profile', mode: 'all', stacks: '0', stackGame: 'cs', view: 'ladder', zoom: '1', quality: '3', player: '', a: '', b: '', month: 'this', vgame: 'cs', rgame: 'all', metric: 'elo', count: '5' },
  archive: null,
  bundle: null,
  lolSort: 'solo',
  lolSortDir: 'desc',
  dlSort: 'rank',
  dlSortDir: 'desc',
  valSort: 'elo',
  valSortDir: 'desc',
  period: 1,
  query: '',
  funOpen: store.get('funOpen', true),
  homeScroll: 0,
  playerMetric: null,
  navigated: false,
};

async function load() {
  const get = async (file) => {
    const res = await fetch(BASE + file, { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status);
    return res.json();
  };
  try {
    const [latest, series] = await Promise.all([get('latest.json'), get('series.json').catch(() => null)]);
    state.latest = latest;
    state.series = series;
    // La démo est figée : on la calcule à la date où elle a été générée.
    state.now = DEMO ? new Date(new Date(latest.generatedAt).getTime() + 14 * 60e3) : new Date();
    state.model = buildModel(latest, series, state.now);
  } catch {
    state.model = null;
  }
}

const win = (name, body, cls = '', id = '') =>
  `<section class="window ${cls}" name="${esc(name)}"${id ? ` id="${id}"` : ''}>${body}</section>`;

// Accueil

function staleBanner() {
  const { latest } = state;
  const failed = Object.entries(latest.sources ?? {}).filter(([, s]) => s.failed || s.error).map(([k]) => k);
  const age = Date.now() - new Date(latest.generatedAt).getTime();
  if (DEMO || (!failed.length && age < 3 * 3600e3)) return '';
  const names = { faceit: 'FACEIT', leetify: 'Leetify', steam: 'Steam' };
  const keyRefused = latest.sources?.leetify?.error?.startsWith('Clé refusée');
  const msg = keyRefused
    ? 'La clé Leetify a été refusée : collecte sans clé, avec des limites plus basses. Vérifie le secret LEETIFY_API_KEY.'
    : failed.length
    ? `${failed.map((f) => names[f]).join(' et ')} n’a pas répondu pour certains joueurs. Dernières données connues affichées.`
    : `Pas de mise à jour depuis ${ago(latest.generatedAt).replace('il y a ', '')}. Dernières données connues affichées.`;
  return `<div class="sunken mt-2.5 flex items-start gap-2 px-2.5 py-2 text-[13px]"><span class="accent">${icon('warning')}</span><span>${msg}</span></div>`;
}

function rankingRows() {
  const { sort, sortDir, query } = state;
  const COLS = COLUMNS;
  const q = query.trim().toLowerCase();
  const dir = sortDir === 'asc' ? 1 : -1;
  // Les joueurs sans valeur restent en bas, quel que soit le sens du tri.
  const sorted = [...state.model.players].sort((a, b) => {
    const va = a.cur[sort], vb = b.cur[sort];
    // Sur la colonne FACEIT, les « Non classé » passent avant ceux qui n'ont pas de compte.
    if (va == null && vb == null) return (sort === 'elo' ? !!b.faceit?.unranked - !!a.faceit?.unranked : 0) || a.name.localeCompare(b.name);
    if (va == null) return 1;
    if (vb == null) return -1;
    return (va - vb) * dir || (b.cur.elo ?? 0) - (a.cur.elo ?? 0);
  });
  const shown = sorted.map((p, i) => ({ p, i }))
    .filter(({ p }) => !q || `${p.name} ${p.faceit?.nickname ?? ''} ${p.steamName ?? ''}`.toLowerCase().includes(q));

  const dash = '<span class="muted">—</span>';
  const two = (v) => v.toFixed(2).replace('.', ',');
  const small = (d, unit = '') => (d ? `<br><span class="text-[11px]">${delta(d, unit)}</span>` : '');
  const cell = (p, key) => {
    const v = p.cur[key];
    if (v == null) return dash;
    switch (key) {
      case 'elo': return ext(p.faceit?.url, `<span class="inline-flex items-center gap-1">${faceitBadge(p.faceit.level, 20)}<b>${fmt(v)}</b></span>`) + small(p.delta[1].elo);
      case 'premier': return `${premierBadge(v, premierColor(v))}${small(p.delta[1].premier)}`;
      case 'mm': return mmBadge(v, `${mmName(v)} · ${p.leetify.mmBest.map}`, 24);
      case 'wingman': return wingmanBadge(v, mmName(v), 24);
      case 'leetify': return ext(leetifyUrl(p), `<b class="${v >= 0 ? 'up' : 'down'}">${v > 0 ? '+' : ''}${two(v)}</b>`);
      case 'aim': return `<b>${Math.round(v)}</b>`;
      case 'games': return `<b>${fmt(v)}</b>`;
      default: return `<b class="${v >= 1 ? 'up' : 'down'}">${two(v)}</b>`;
    }
  };

  const arrow = (k) => `<span class="arrow">${k === sort ? (sortDir === 'asc' ? '▲' : '▼') : ''}</span>`;
  const head = Object.entries(COLS).map(([k, c]) =>
    `<th><a href="#" data-sort="${k}" class="${k === sort ? 'accent' : ''}">${c.label}${arrow(k)}</a></th>`).join('');
  const cols = `<col style="width:30px"><col style="width:150px">${Object.values(COLS).map((c) => `<col style="width:${c.width}px">`).join('')}`;
  const total = 180 + Object.values(COLS).reduce((n, c) => n + c.width, 0);

  const rows = shown.map(({ p, i }) => {
    const ranked = p.cur[sort] != null;
    return `<tr>
      <td class="rank ${ranked && i < 3 ? 'accent font-bold' : 'muted'}">${ranked ? i + 1 : '–'}</td>
      ${whoCell(p, steamUrl(p))}
      ${Object.keys(COLS).map((k) => `<td>${cell(p, k)}</td>`).join('')}
    </tr>`;
  }).join('');

  return `<div class="sunken ranking-scroll">
      <table class="ranking" style="width:100%;min-width:${total}px">
        <colgroup>${cols}</colgroup>
        <thead><tr><th class="rank">#</th><th class="who">Joueur</th>${head}</tr></thead>
        <tbody>${rows || `<tr><td colspan="${2 + Object.keys(COLS).length}" class="muted italic">${q ? 'Aucun joueur trouvé' : 'Aucun joueur'}</td></tr>`}</tbody>
      </table>
    </div>`;
}

function valPlayers() {
  return (state.latest.valorant?.players ?? []).map((p) => ({
    ...p,
    avatar: p.card ?? null,
    profileUrl: trackerUrl(p),
    cur: {
      elo: p.mmr?.elo ?? (p.mmr?.tier ? p.mmr.tier * 100 + (p.mmr.rr ?? 0) : null),
      rr: p.mmr?.tier ? p.mmr.rr ?? null : null,
      peak: p.mmr?.peakTier || null,
      kd: p.stats?.kd ?? null,
      hs: p.stats?.hs ?? null,
      acs: p.stats?.acs ?? null,
      winrate: p.stats?.winrate ?? null,
      games: p.mmr?.seasonGames ?? null,
    },
  }));
}

function valRows() {
  const { valSort: sort, valSortDir: sortDir, query } = state;
  const q = query.trim().toLowerCase();
  const dir = sortDir === 'asc' ? 1 : -1;
  const sorted = valPlayers().sort((a, b) => {
    const va = a.cur[sort], vb = b.cur[sort];
    if (va == null && vb == null) return a.name.localeCompare(b.name);
    if (va == null) return 1;
    if (vb == null) return -1;
    return (va - vb) * dir || (b.cur.elo ?? 0) - (a.cur.elo ?? 0);
  });
  const shown = sorted.map((p, i) => ({ p, i })).filter(({ p }) => !q || `${p.name} ${p.riotId}`.toLowerCase().includes(q));
  const dash = '<span class="muted">—</span>';
  const tier = (id, name) => `<span class="inline-flex items-center gap-1.5"><img class="rank-img" src="${valTierIcon(id)}" alt="" width="26" height="26" style="width:26px;height:26px" data-remote="${valTierRemote(id)}" onerror="if(this.dataset.remote){this.src=this.dataset.remote;this.dataset.remote=''}else{this.remove()}"><b class="truncate" style="color:${valColor(id)}">${esc(name ?? '')}</b></span>`;
  const cell = (p, key) => {
    const v = p.cur[key];
    if (v == null) return dash;
    switch (key) {
      case 'elo': return p.mmr?.tier ? tier(p.mmr.tier, p.mmr.tierName) : dash;
      case 'rr': return `<b>${v}</b>${p.mmr?.lastChange ? `<br><span class="text-[11px]">${delta(p.mmr.lastChange)}</span>` : ''}`;
      case 'peak': return tier(v, p.mmr.peakName);
      case 'kd': return `<b class="${v >= 1 ? 'up' : 'down'}">${v.toFixed(2).replace('.', ',')}</b>`;
      case 'hs': return `<b>${String(v).replace('.', ',')} %</b>`;
      case 'acs': return `<b>${v}</b>`;
      case 'games': return `<b>${fmt(v)}</b>`;
      default: return `<b>${v} %</b>`;
    }
  };
  return tableHtml(VAL_COLUMNS, sort, sortDir, shown, cell, q);
}

// Tableau commun aux deux jeux : largeurs fixes, # et joueur collés à gauche.
function tableHtml(columns, sort, sortDir, shown, cell, q) {
  const arrow = (k) => `<span class="arrow">${k === sort ? (sortDir === 'asc' ? '▲' : '▼') : ''}</span>`;
  const head = Object.entries(columns).map(([k, c]) =>
    `<th><a href="#" data-sort="${k}" class="${k === sort ? 'accent' : ''}">${c.label}${arrow(k)}</a></th>`).join('');
  const cols = `<col style="width:30px"><col style="width:150px">${Object.values(columns).map((c) => `<col style="width:${c.width}px">`).join('')}`;
  const total = 180 + Object.values(columns).reduce((n, c) => n + c.width, 0);
  const rows = shown.map(({ p, i }) => {
    const ranked = p.cur[sort] != null;
    return `<tr>
      <td class="rank ${ranked && i < 3 ? 'accent font-bold' : 'muted'}">${ranked ? i + 1 : '–'}</td>
      ${whoCell(p, p.profileUrl)}
      ${Object.keys(columns).map((k) => `<td>${cell(p, k)}</td>`).join('')}
    </tr>`;
  }).join('');
  return `<div class="sunken ranking-scroll">
      <table class="ranking" style="width:100%;min-width:${total}px">
        <colgroup>${cols}</colgroup>
        <thead><tr><th class="rank">#</th><th class="who">Joueur</th>${head}</tr></thead>
        <tbody>${rows || `<tr><td colspan="${2 + Object.keys(columns).length}" class="muted italic">${q ? 'Aucun joueur trouvé' : 'Aucun joueur'}</td></tr>`}</tbody>
      </table>
    </div>`;
}

function lolPlayers() {
  return (state.latest.lol?.players ?? []).map((p) => {
    const g = p.solo ? p.solo.wins + p.solo.losses : null;
    return {
      ...p,
      profileUrl: opggUrl(p),
      cur: {
        solo: lolScore(p.solo),
        lp: p.solo ? p.solo.lp : null,
        flex: lolScore(p.flex),
        winrate: g ? Math.round((p.solo.wins / g) * 100) : null,
        games: g || null,
      },
    };
  });
}

function lolRows() {
  const { lolSort: sort, lolSortDir: sortDir, query } = state;
  const q = query.trim().toLowerCase();
  const dir = sortDir === 'asc' ? 1 : -1;
  const sorted = lolPlayers().sort((a, b) => {
    const va = a.cur[sort], vb = b.cur[sort];
    if (va == null && vb == null) return a.name.localeCompare(b.name);
    if (va == null) return 1;
    if (vb == null) return -1;
    return (va - vb) * dir || (b.cur.solo ?? 0) - (a.cur.solo ?? 0);
  });
  const shown = sorted.map((p, i) => ({ p, i })).filter(({ p }) => !q || `${p.name} ${p.riotId}`.toLowerCase().includes(q));
  const dash = '<span class="muted">—</span>';
  // Emblèmes officiels Riot (ranked-emblems-latest), réduits dans src/img/lol.
  const rank = (r, extra = '') => `<span class="inline-flex items-center gap-1.5"><img class="rank-img" src="img/lol/${r.tier}.png" alt="" style="height:26px;width:auto" onerror="this.remove()"><b style="color:${LOL_COLORS[r.tier] ?? 'inherit'}">${esc(lolTierName(r))}</b>${extra}</span>`;
  const cell = (p, key) => {
    const v = p.cur[key];
    if (v == null) return dash;
    switch (key) {
      case 'solo': return rank(p.solo);
      case 'flex': return rank(p.flex, `<span class="text-[11px] muted">${p.flex.lp} LP</span>`);
      case 'lp': return `<b>${v}</b>`;
      case 'winrate': return `<b class="${v >= 50 ? 'up' : 'down'}">${v} %</b><br><span class="text-[11px] muted">${p.solo.wins} V · ${p.solo.losses} D</span>`;
      default: return `<b>${v}</b>`;
    }
  };
  return tableHtml(LOL_COLUMNS, sort, sortDir, shown, cell, q);
}

// Deadlock : rang (badge = rang × 10 + sous-rang) via deadlock-api.com, photo Steam du membre.
function dlPlayers() {
  const steam = new Map((state.latest.players ?? []).map((p) => [p.steam64, p]));
  return (state.latest.deadlock?.players ?? []).filter((p) => p.rank).map((p) => ({
    ...p,
    avatar: steam.get(p.steam64)?.avatar ?? null,
    profileUrl: `https://deadlock-api.com/tracker/${p.steam64}`,
    cur: {
      rank: p.rank?.badge ?? null,
      winrate: p.stats?.winrate ?? null,
      kda: p.stats?.kda ?? null,
      matches: p.stats?.matches ?? null,
      last: p.lastMatch ? new Date(p.lastMatch).getTime() : null,
    },
  }));
}

function dlRows() {
  const { dlSort: sort, dlSortDir: sortDir, query } = state;
  const q = query.trim().toLowerCase();
  const dir = sortDir === 'asc' ? 1 : -1;
  const sorted = dlPlayers().sort((a, b) => {
    const va = a.cur[sort], vb = b.cur[sort];
    if (va == null && vb == null) return a.name.localeCompare(b.name);
    if (va == null) return 1;
    if (vb == null) return -1;
    return (va - vb) * dir || (b.cur.rank ?? 0) - (a.cur.rank ?? 0);
  });
  const shown = sorted.map((p, i) => ({ p, i })).filter(({ p }) => !q || p.name.toLowerCase().includes(q));
  const cell = (p, key) => {
    const v = p.cur[key];
    if (v == null) return '<span class="muted">—</span>';
    switch (key) {
      case 'rank': return `<span class="inline-flex items-center gap-1.5"><img class="rank-img" src="${esc(pic(p.rank.image))}" alt="" style="height:30px;width:auto" onerror="this.remove()"><b>${esc(p.rank.name)}</b></span>`;
      case 'winrate': return `<b class="${v >= 50 ? 'up' : 'down'}">${v} %</b>`;
      case 'kda': return `<b>${two(v)}</b>`;
      case 'matches': return `<b>${v}</b>`;
      default: return `<span class="text-[12px]">${ago(p.lastMatch, state.now)}</span>`;
    }
  };
  return tableHtml(DL_COLUMNS, sort, sortDir, shown, cell, q);
}

const DL_NOTE = 'Rangs Deadlock via deadlock-api.com (API communautaire, d’après les données de Valve), pour les comptes Steam du classement Counter-Strike 2 et la liste « deadlock » de players.json. Victoires et KDA sur les 20 derniers matchs, mis à jour une fois par jour.';

const LOL_NOTE = 'Rangs Solo/Duo et Flex via l’API officielle de Riot. LP, victoires et parties en Solo/Duo sur la saison en cours. Clique sur un joueur pour ouvrir son profil op.gg.';

const CS_NOTE = 'Évolution FACEIT et Premier depuis hier soir. FACEIT « — » = pas de compte, pas classé, ou encore en placement depuis le début de la saison (10 matchs). MM = meilleur rang toutes cartes. Leetify = rating global Leetify. Matchs = nombre total de matchs analysés par Leetify. Clique sur un joueur pour ouvrir son profil Steam, sur l’ELO pour FACEIT, sur le rating Leetify pour Leetify. K/D calculé sur les tableaux des scores Leetify depuis le début du suivi.';
const VAL_NOTE = 'Rang, RR (avec la variation du dernier match) et pic de rang via HenrikDev. K/D et victoires sur les 20 derniers matchs compétitifs, parties sur l’acte en cours. Clique sur un joueur pour ouvrir son profil tracker.gg.';

function pageTabs() {
  const t = (id, href, label) => `<li aria-selected="${state.page === id}"><a href="${href}" data-page="${id}">${label}</a></li>`;
  return `<nav class="tabs" style="grid-template-columns:repeat(4,1fr)">${t('ladder', '#', 'Ladder')}${t('feed', '#feed', 'Feed')}${t('calendar', '#calendrier', 'Calendrier')}${t('images', '#images', 'Images')}</nav>`;
}

function gameTabs() {
  return `<nav class="tabs sub" style="grid-template-columns:repeat(4,1fr)">
    <li aria-selected="${state.game === 'cs'}"><a href="#" data-game="cs">Counter-Strike 2</a></li>
    <li aria-selected="${state.game === 'val'}"><a href="#valorant" data-game="val">Valorant</a></li>
    <li aria-selected="${state.game === 'lol'}"><a href="#lol" data-game="lol">League of Legends</a></li>
    <li aria-selected="${state.game === 'dl'}"><a href="#deadlock" data-game="dl">Deadlock</a></li>
  </nav>`;
}

function currentRows() {
  return state.game === 'val' ? valRows() : state.game === 'lol' ? lolRows() : state.game === 'dl' ? dlRows() : rankingRows();
}

// Données absentes pour un jeu : on explique quoi configurer.
function missingFor(game) {
  if (game === 'val' && !state.latest.valorant) return 'Pas encore de données Valorant : ajoute le secret <code>HENRIK_API_KEY</code> et des Riot ID dans la liste <code>valorant</code> de <code>players.json</code>.';
  if (game === 'dl' && !state.latest.deadlock?.players?.some((p) => p.rank)) return 'Pas encore de joueur classé en Deadlock. Les comptes Steam du classement Counter-Strike 2 sont vérifiés tout seuls ; pour en ajouter d’autres, mets leur Steam ID dans la liste <code>deadlock</code> de <code>players.json</code>.';
  if (game === 'lol' && !state.latest.lol) return 'Pas encore de données League of Legends : ajoute le secret <code>RIOT_API_KEY</code> (clé personnelle Riot) et des Riot ID dans la liste <code>lol</code> de <code>players.json</code>.';
  return null;
}

function ranking() {
  const g = state.game;
  const data = g === 'val' ? state.latest.valorant : g === 'lol' ? state.latest.lol : g === 'dl' ? state.latest.deadlock : state.latest;
  const missing = missingFor(g);
  const note = g === 'val' ? VAL_NOTE : g === 'lol' ? LOL_NOTE : g === 'dl' ? DL_NOTE : CS_NOTE;
  return win('Traphouse', `
    <input id="search" class="search mb-2" type="search" placeholder="Rechercher un joueur…" autocomplete="off" value="${esc(state.query)}">
    ${g === 'cs' && staleBanner() ? `<div class="mb-2">${staleBanner()}</div>` : ''}
    <div id="rows">${missing ? `<div class="sunken px-2.5 py-2 text-[13px]">${missing}</div>` : currentRows()}</div>
    <p class="mx-0 mb-0 mt-2 text-[12px] muted">${data?.generatedAt ? `Mis à jour ${ago(data.generatedAt, state.now)}. ` : ''}Clique sur une colonne pour trier, une deuxième fois pour inverser. ${note}</p>`,
  'no-resize', 'ranking');
}

function footer() {
  const { latest } = state;
  const at = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: latest.timezone }).format(new Date(latest.generatedAt));
  // Mention exigée par la politique développeur de Riot (Valorant et League of Legends).
  return `<p class="mx-0 mt-4 text-center text-[12px] muted">Données FACEIT, Leetify, HenrikDev et Riot, mises à jour toutes les heures.<br>Dernière mise à jour : ${at}${DEMO ? ' · données de démonstration' : ''}</p>
    <p class="mx-auto mt-2 max-w-[640px] text-center text-[11px] muted">TRAPHOUSE is not endorsed by Riot Games and does not reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.</p>`;
}

// ——— Calendrier ———

const GAME_LABEL = { cs2: 'Counter-Strike 2', valorant: 'Valorant', lol: 'League of Legends' };
const SOURCE_TAG = { pracc: 'PRACC', esea: 'ESEA', faceit: 'FACEIT', manual: 'PRÉVU' };

function calendarPage() {
  const tz = state.latest.timezone;
  const now = state.now.getTime();
  const events = (state.latest.calendar?.events ?? []).filter((e) => new Date(e.end ?? new Date(e.start).getTime() + 3 * 3600e3).getTime() > now);
  const day = (iso) => new Intl.DateTimeFormat('fr-FR', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso));
  const time = (iso) => new Intl.DateTimeFormat('fr-FR', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  const groups = new Map();
  for (const e of events) groups.set(day(e.start), [...(groups.get(day(e.start)) ?? []), e]);

  const row = (e) => {
    const start = new Date(e.start).getTime();
    const live = e.live || (start <= now && now < new Date(e.end ?? start + 2 * 3600e3).getTime());
    const details = e.details ? `<div class="text-[12px] muted whitespace-pre-line">${esc(e.details)}</div>` : '';
    const tags = `<span class="tag">${GAME_LABEL[e.game] ?? esc(e.game)}</span> <span class="tag accent">${SOURCE_TAG[e.source] ?? esc(e.source)}</span>`;
    return `<tr>
      <td class="cal-time">${e.allDay ? '<span class="muted">Journée</span>' : `<b>${time(e.start)}</b>`}${live ? '<br><span class="live">EN COURS</span>' : ''}</td>
      <td class="cal-tags">${tags}</td>
      <td class="cal-what"><span class="cal-tags-in">${tags}</span><b>${esc(e.title)}</b>${details}</td>
      <td class="cal-link">${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">Ouvrir</a>` : ''}</td>
    </tr>`;
  };
  const body = events.length
    ? [...groups].map(([d, list]) => `<h3 class="cal-day">${d.charAt(0).toUpperCase() + d.slice(1)}</h3>
        <div class="sunken"><table class="cal"><tbody>${list.map(row).join('')}</tbody></table></div>`).join('')
    : '<div class="sunken px-2.5 py-3 text-[13px] muted">Aucun match prévu pour le moment.</div>';
  const note = 'Praccs de pracc.com, matchs de ligue FACEIT (ESEA…) de nos équipes, et matchs ajoutés à la main dans <code>players.json</code>. Heures de Zurich.';
  return win('Calendrier', `${body}
    <p class="mx-0 mb-0 mt-2 text-[12px] muted">${state.latest.calendar?.generatedAt ? `Mis à jour ${ago(state.latest.calendar.generatedAt, state.now)}. ` : ''}${note}</p>`, 'no-resize');
}

// ——— Feed (tous les jeux) ———
// Les derniers matchs des membres, façon fil d'actu. Une carte par match : les membres qui ont joué
// ensemble sont regroupés dans la même carte.

const MODE_LABEL = { faceit: 'FACEIT', premier: 'Premier', mm: 'Compétitif', wingman: 'Wingman', renown: 'Renown' };
const RESULT = { W: ['Victoire', 'up'], L: ['Défaite', 'down'], T: ['Égalité', 'muted'] };
const GAME_NAME = { cs: 'Counter-Strike 2', valorant: 'Valorant', lol: 'League of Legends' };
const two = (v) => v.toFixed(2).replace('.', ',');
const pic = (url) => (url && state.latest.mirror?.[url] ? BASE + state.latest.mirror[url] : url);

async function loadBundle() {
  if (state.bundle) return;
  try {
    const res = await fetch(BASE + 'matches.json', { cache: 'no-cache' });
    state.bundle = res.ok ? await res.json() : {};
  } catch {
    state.bundle = {};
  }
}

// Une entrée par joueur et par match ; la clé est commune aux membres du même match.
function csEntries(since) {
  const out = [];
  for (const p of state.latest.players ?? []) {
    for (const m of p.matches ?? []) {
      if (new Date(m.at).getTime() < since) continue;
      const lr = m.leetifyId ? state.bundle?.[m.leetifyId]?.players?.find((x) => x.steam64 === p.steam64) : null;
      // Stats du tableau Leetify en priorité, sinon celles de FACEIT (matchs FACEIT sans démo sur Leetify).
      const r = lr ?? m.fs ?? null;
      const lRating = typeof (lr?.rating ?? m.rating) === 'number' ? (lr?.rating ?? m.rating) : null;
      out.push({
        key: `cs:${m.source === 'faceit' ? m.id : m.leetifyId ?? m.id}`, game: 'cs', at: m.at, result: m.result,
        mode: MODE_LABEL[m.source] ?? 'Match', place: m.map ?? null, score: m.score ?? null,
        link: m.leetifyId && lr ? `https://leetify.com/app/match-details/${m.leetifyId}` : m.url, linkLabel: m.leetifyId && lr ? 'Leetify' : m.url ? 'FACEIT' : null,
        who: p, avatar: pic(p.avatar), profile: steamUrl(p), sub: null,
        stats: r ? [
          [`${r.k}/${r.d}/${r.a}`, 'K/D/A'],
          r.adr != null && [Math.round(r.adr), 'ADR'],
          lRating != null && [leetifyRating(lRating), 'Leetify', lRating >= 0 ? 'up' : 'down'],
        ].filter(Boolean) : [],
        badge: m.source === 'premier' && m.rank ? premierBadge(m.rank, premierColor(m.rank), 'small') : m.source === 'faceit' && p.faceit?.level ? `<span class="c-rank">${faceitBadge(p.faceit.level, 18)}<b class="text-[12px]">${fmt(p.faceit.elo)}</b></span>` : '',
      });
    }
  }
  return out;
}

function valEntries(since) {
  const out = [];
  for (const p of state.latest.valorant?.players ?? []) {
    for (const m of p.recent ?? []) {
      if (new Date(m.at).getTime() < since) continue;
      out.push({
        key: `val:${m.id}`, game: 'valorant', at: m.at, result: m.result,
        mode: 'Compétitif', place: m.map ?? null, score: m.score ?? null,
        link: trackerUrl(p).replace('/overview', '/matches'), linkLabel: 'tracker.gg',
        who: { ...p, avatar: p.card }, avatar: pic(p.card), profile: trackerUrl(p), sub: m.agent ? esc(m.agent) : null,
        icon: m.agentId ? `https://media.valorant-api.com/agents/${m.agentId}/displayicon.png` : null,
        stats: [[`${m.k}/${m.d}/${m.a}`, 'K/D/A'], m.acs != null && [m.acs, 'ACS'], m.hs != null && [`${m.hs} %`, 'HS']].filter(Boolean),
        badge: p.mmr?.tier ? `<span class="c-rank"><img class="rank-img" src="${valTierIcon(p.mmr.tier)}" alt="" width="18" height="18" data-remote="${valTierRemote(p.mmr.tier)}" onerror="if(this.dataset.remote){this.src=this.dataset.remote;this.dataset.remote=''}else{this.remove()}"><b class="text-[12px]" style="color:${valColor(p.mmr.tier)}">${esc(p.mmr.tierName ?? '')}</b></span>` : '',
      });
    }
  }
  return out;
}

function lolEntries(since) {
  const out = [];
  for (const p of state.latest.lol?.players ?? []) {
    for (const m of p.recent ?? []) {
      if (new Date(m.at).getTime() < since) continue;
      const kda = m.d ? (m.k + m.a) / m.d : null;
      out.push({
        key: `lol:${m.id}`, game: 'lol', at: m.at, result: m.result,
        mode: m.queue === 'flex' ? 'Flex' : 'Solo/Duo', place: `${m.minutes} min`, score: null,
        link: opggUrl(p), linkLabel: 'op.gg',
        who: p, avatar: pic(p.avatar), profile: opggUrl(p), sub: m.champion ? esc(m.champion) : null,
        icon: m.version && m.champion ? `https://ddragon.leagueoflegends.com/cdn/${m.version}/img/champion/${m.champion}.png` : null,
        stats: [[`${m.k}/${m.d}/${m.a}`, 'K/D/A'], [kda == null ? 'parfait' : two(kda), 'KDA'], [m.cs, 'CS'], m.kp != null && [`${m.kp} %`, 'KP']].filter(Boolean),
        badge: p.solo ? `<span class="c-rank"><img class="rank-img" src="img/lol/${p.solo.tier}.png" alt="" style="height:18px;width:auto"><b class="text-[12px]" style="color:${LOL_COLORS[p.solo.tier]}">${esc(lolTierName(p.solo))}</b></span>` : '',
      });
    }
  }
  return out;
}

function feedPage() {
  if (!state.bundle) {
    loadBundle().then(() => { if (state.page === 'feed') renderHome(); });
    return win('Feed', '<p class="m-0 text-[13px]">Chargement des matchs…</p>', 'no-resize');
  }
  const since = state.now.getTime() - 14 * 864e5;
  const groups = new Map();
  for (const e of [...csEntries(since), ...valEntries(since), ...lolEntries(since)]) {
    const g = groups.get(e.key);
    if (g) { if (!g.players.some((x) => x.who.id === e.who.id)) g.players.push(e); } else groups.set(e.key, { ...e, players: [e] });
  }
  const all = [...groups.values()].sort((a, b) => b.at.localeCompare(a.at));
  const count = (k) => all.filter((x) => x.game === k).length;
  const posts = (state.feedGame === 'all' ? all : all.filter((x) => x.game === state.feedGame)).slice(0, 60);

  const playerRow = (e) => `<div class="pp">
      ${ext(e.profile, avatar({ ...e.who, avatar: e.avatar }, 30))}
      <div class="pp-who">${ext(e.profile, `<b>${esc(e.who.name)}</b>`)}${e.sub ? `<span class="pp-sub">${e.sub}</span>` : ''}</div>
      ${e.icon ? `<img class="pp-icon" src="${esc(e.icon)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
      <div class="pp-stats">${e.stats.map(([v, l, c]) => `<span class="pp-stat"><b class="${c ?? ''}">${v}</b><i>${l}</i></span>`).join('')}</div>
      <div class="pp-badge">${e.badge}</div>
    </div>`;

  const post = (x) => {
    const [res, cls] = RESULT[x.result] ?? ['Terminé', 'muted'];
    return `<article class="post g-${x.game}">
      <header class="post-top">
        <span class="post-game">${GAME_NAME[x.game]}</span>
        <span class="post-mode">${x.mode}${x.place ? ` · ${esc(x.place)}` : ''}${x.players.length > 1 ? ` · ${x.players.length} membres` : ''}</span>
        <span class="post-time">${ago(x.at, state.now)}</span>
      </header>
      <div class="post-score">
        <span class="res res-${x.result ?? 'X'}">${res}</span>
        ${x.score ? `<span class="sc"><b class="${cls}">${x.score[0]}</b><span>–</span><b>${x.score[1]}</b></span>` : ''}
        ${x.link ? `<a class="post-link" href="${esc(x.link)}" target="_blank" rel="noopener">Voir sur ${x.linkLabel} →</a>` : ''}
      </div>
      <div class="post-players">${x.players.map(playerRow).join('')}</div>
    </article>`;
  };
  const chips = [['all', 'Tout', all.length], ['cs', GAME_NAME.cs, count('cs')], ['valorant', GAME_NAME.valorant, count('valorant')], ['lol', GAME_NAME.lol, count('lol')]]
    .map(([k, l, n]) => `<button type="button" class="chip ${state.feedGame === k ? 'on' : ''}" data-feed="${k}">${l} <span class="chip-n">${n}</span></button>`).join('');
  const body = posts.length ? posts.map(post).join('') : '<div class="sunken px-2.5 py-3 text-[13px] muted">Aucun match ces 14 derniers jours.</div>';
  const fresh = `<span class="feed-fresh">Données mises à jour ${ago(state.latest.generatedAt, state.now)}</span>`;
  return win('Feed', `<div class="feed-bar">${chips}${fresh}</div>
    <div class="feed-list">${body}</div>
    <p class="mx-0 mb-0 mt-2 text-[12px] muted">Matchs des 14 derniers jours (le nombre à côté de chaque jeu), regroupés quand plusieurs membres ont joué ensemble. Stats Counter-Strike 2 du tableau Leetify, ou de FACEIT pour les matchs absents de Leetify. Valorant via HenrikDev, League of Legends via l’API Riot.</p>`, 'no-resize');
}

// ——— Colonne de gauche : serveur Discord et streams en direct ———

function discordBox() {
  const s = state.latest.server;
  const url = s?.url ?? 'https://discord.com/invite/trvphouse';
  const icon = s?.icon ? `<img class="dc-icon" src="${esc(pic(s.icon))}" alt="">` : '<img class="dc-icon" src="icon-64.png" alt="">';
  const counts = s?.members != null
    ? `<p class="dc-counts"><span class="dc-dot"></span><b>${fmt(s.online ?? 0)}</b> en ligne<span class="muted"> · ${fmt(s.members)} membres</span></p>`
    : '';
  return win('Discord', `<div class="dc">
      ${icon}<div><b class="dc-name">${esc(s?.name ?? 'TRAPHOUSE')}</b>${counts}</div>
    </div>
    <a class="dc-join" href="${esc(url)}" target="_blank" rel="noopener">Rejoindre le serveur</a>`, 'no-resize side-box');
}

// Photo d'un streamer : celle du profil Steam du membre au même nom (ou au steam64 indiqué), sinon Twitch.
const squash = (x) => String(x ?? '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
function memberAvatar(x) {
  const keys = [squash(x.name), squash(x.login)].filter(Boolean);
  const all = [...(state.latest.players ?? []), ...(state.latest.valorant?.players ?? []).map((p) => ({ ...p, avatar: p.card })), ...(state.latest.lol?.players ?? [])];
  const hit = (x.steam64 && all.find((p) => p.steam64 === x.steam64)) || all.find((p) => p.avatar && keys.includes(squash(p.name)));
  return hit?.avatar ?? x.avatar ?? null;
}

// En jeu maintenant : Counter-Strike 2 (d'après Steam) et parties League of Legends en direct (API Riot).
function ingameBox() {
  const list = (state.latest.ingame ?? []).filter((x) => x.game === 'cs' || x.game === 'lol');
  if (!list.length) return '';
  const rows = list.map((x) => `<li>
      ${ext(x.url, avatar({ name: x.name, avatar: pic(x.avatar) }, 32))}
      <div class="min-w-0">${ext(x.url, `<b>${esc(x.name)}</b>`)}<br><span class="ig-game"><span class="ig-dot"></span>${GAME_NAME[x.game]}</span>${x.detail ? `<br><span class="text-[11px] muted">${esc(x.detail)}${x.since ? ` · ${ago(x.since, state.now).replace('il y a ', 'depuis ')}` : ''}</span>` : ''}</div>
      ${x.icon ? `<img class="pp-icon" src="${esc(x.icon)}" alt="" onerror="this.remove()">` : ''}
    </li>`).join('');
  return win(`En jeu (${list.length})`, `<ul class="wk">${rows}</ul>`, 'no-resize side-box');
}

// Seulement les streamers en direct ; l'encart disparaît quand personne ne stream.
function streamsBox() {
  const live = (state.latest.streams?.list ?? []).filter((x) => x.live);
  if (!live.length) return '';
  const rows = live.map((x) => `<li class="is-live">
      <a class="ext" href="${esc(x.url)}" target="_blank" rel="noopener">${avatar({ name: x.name, avatar: pic(memberAvatar(x)) }, 32)}</a>
      <div class="min-w-0">${ext(x.url, `<b>${esc(x.name)}</b>`)}${x.viewers != null ? `<span class="muted text-[12px]"> · ${fmt(x.viewers)} spect.</span>` : ''}
        <br><span class="text-[12px] st-title">${esc(x.title ?? '')}</span>${x.game ? `<span class="text-[11px] muted">${esc(x.game)}</span>` : ''}</div>
    </li>`).join('');
  return win(`En live (${live.length})`, `<ul class="wk streams">${rows}</ul>`, 'no-resize side-box');
}

// ——— Colonne de droite : la semaine et les statistiques par jeu ———

function weekBox() {
  const since = state.now.getTime() - 7 * 864e5;
  const inWeek = (at) => new Date(at).getTime() >= since;
  const items = [];
  const best = (list, val) => list.map((p) => ({ p, v: val(p) })).filter((x) => x.v != null && x.v > 0).sort((a, b) => b.v - a.v)[0];

  const cs = state.model.players;
  const most = best(cs, (p) => (p.matches ?? []).filter((m) => inWeek(m.at)).length);
  if (most) items.push(['Le plus de matchs Counter-Strike 2', most.p, `${most.v} match${most.v > 1 ? 's' : ''}`, steamUrl(most.p)]);
  const climb = best(cs, (p) => p.delta?.[7]?.elo);
  if (climb) items.push(['Plus grosse montée FACEIT', climb.p, `+${fmt(climb.v)} ELO`, climb.p.faceit?.url]);
  const premier = best(cs, (p) => p.delta?.[7]?.premier);
  if (premier) items.push(['Plus grosse montée Premier', premier.p, `+${fmt(premier.v)}`, steamUrl(premier.p)]);
  // En forme : meilleur rating Leetify moyen sur la semaine, 3 matchs minimum.
  const form = cs.map((p) => {
    const r = (p.matches ?? []).filter((m) => inWeek(m.at) && typeof m.rating === 'number').map((m) => (Math.abs(m.rating) <= 1 ? m.rating * 100 : m.rating));
    return { p, v: r.length >= 3 ? r.reduce((a, b) => a + b, 0) / r.length : null, n: r.length };
  }).filter((x) => x.v != null).sort((a, b) => b.v - a.v)[0];
  if (form) items.push(['Le plus en forme', form.p, `${form.v > 0 ? '+' : ''}${two(form.v)} de rating sur ${form.n} matchs`, leetifyUrl(form.p)]);
  const val = best(state.latest.valorant?.players ?? [], (p) => (p.recent ?? []).filter((m) => inWeek(m.at)).length);
  if (val) items.push(['Le plus de matchs Valorant', { ...val.p, avatar: val.p.card }, `${val.v}${val.v >= 10 ? '+' : ''} match${val.v > 1 ? 's' : ''}`, trackerUrl(val.p)]);
  const lol = best(state.latest.lol?.players ?? [], (p) => (p.recent ?? []).filter((m) => inWeek(m.at)).length);
  if (lol) items.push(['Le plus de parties League of Legends', lol.p, `${lol.v}${lol.v >= 10 ? '+' : ''} partie${lol.v > 1 ? 's' : ''}`, opggUrl(lol.p)]);

  const list = items.map(([label, p, value, url]) => `<li>
      ${ext(url, avatar({ ...p, avatar: pic(p.avatar) }, 32))}
      <div><span class="wk-label">${label}</span><br>${ext(url, `<b>${esc(p.name)}</b>`)} <span class="muted">· ${value}</span></div>
    </li>`).join('');
  return win('Cette semaine', list ? `<ul class="wk">${list}</ul>` : '<p class="m-0 text-[13px] muted">Pas encore assez de matchs cette semaine.</p>', 'no-resize side-box');
}

// Petite courbe SVG (30 derniers jours).
function sparkline(values) {
  const pts = values.map((v, i) => [i, v]).filter(([, v]) => v != null);
  if (pts.length < 2) return '';
  const min = Math.min(...pts.map(([, v]) => v)), max = Math.max(...pts.map(([, v]) => v));
  const W = 240, H = 40, n = values.length - 1 || 1;
  const xy = pts.map(([i, v]) => [(i / n) * W, H - 4 - ((v - min) / (max - min || 1)) * (H - 8)]);
  const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <path d="${d} L${W} ${H} L0 ${H} Z" class="spark-fill"/><path d="${d}" class="spark-line"/>
    <circle cx="${xy.at(-1)[0]}" cy="${xy.at(-1)[1]}" r="2.5" class="spark-dot"/></svg>`;
}

// Barres de répartition (niveaux FACEIT, rangs Valorant, paliers LoL).
function bars(label, items) {
  if (!items.some((x) => x.n)) return '';
  const top = Math.max(1, ...items.map((x) => x.n));
  return `<div class="gb"><span class="gb-label">${label}</span>
    <div class="lvl" style="grid-template-columns:repeat(${items.length},1fr)">${items.map((x) => `<div class="lvl-col" title="${esc(x.title)} : ${x.n} joueur${x.n > 1 ? 's' : ''}"><span class="lvl-n">${x.n || ''}</span><span class="lvl-bar" style="height:${(x.n / top) * 40}px;background:${x.color}"></span><span class="lvl-i">${x.short}</span></div>`).join('')}</div>
  </div>`;
}

const kv = (label, value, extra = '') => `<div class="gb gb-row"><span class="gb-label">${label}</span><span class="gb-n">${value}</span>${extra}</div>`;
const avg = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

function statsBox() {
  const sections = [];
  // Counter-Strike 2
  {
    const players = state.model.players;
    const dates = state.model.dates ?? [];
    const days = dates.slice(-30);
    const curveOf = (metric) => days.map((_, i) => avg(players.map((p) => p.series?.[metric]?.[dates.length - days.length + i]).filter((v) => typeof v === 'number' && v > 0)));
    const trend = (label, metric) => {
      const cur = players.map((p) => p.cur[metric]).filter((v) => v != null);
      const now = avg(cur);
      if (now == null) return '';
      const curve = curveOf(metric);
      const first = curve.find((v) => v != null);
      return `<div class="gb"><div class="gb-top"><span class="gb-label">${label}</span><span class="gb-n">${fmt(now)}</span></div>
        ${sparkline([...curve.slice(0, -1), now])}
        <div class="text-[11px] muted">${first != null ? `${delta(Math.round(now - first))} sur 30 jours · ` : ''}${cur.length} joueurs</div></div>`;
    };
    const levels = Array.from({ length: 10 }, (_, i) => ({ n: players.filter((p) => p.cur.elo != null && p.faceit?.level === i + 1).length, short: i + 1, title: `Niveau ${i + 1}`, color: `var(--rank-${faceitColor(i + 1)})` }));
    const body = trend('ELO FACEIT moyen', 'elo') + trend('Premier moyen', 'premier') + bars('Niveaux FACEIT', levels);
    if (body) sections.push(['Counter-Strike 2', body]);
  }
  // Valorant
  {
    const ranked = (state.latest.valorant?.players ?? []).filter((p) => p.mmr?.tier);
    if (ranked.length) {
      const NAMES = ['Iron', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Ascendant', 'Immortal', 'Radiant'];
      const mean = Math.round(avg(ranked.map((p) => p.mmr.tier)));
      const g = Math.min(8, Math.floor((mean - 3) / 3));
      const meanName = g >= 8 ? 'Radiant' : `${NAMES[g]} ${((mean - 3) % 3) + 1}`;
      const groups = NAMES.map((n, i) => ({ n: ranked.filter((p) => Math.min(8, Math.floor((p.mmr.tier - 3) / 3)) === i).length, short: n.slice(0, 3), title: n, color: VAL_COLORS[i] }));
      const wr = avg(ranked.map((p) => p.stats?.winrate).filter((v) => v != null));
      sections.push(['Valorant', kv('Rang moyen', `<span style="color:${valColor(mean)}">${meanName}</span>`, `<span class="text-[11px] muted">${ranked.length} joueurs classés</span>`)
        + bars('Répartition des rangs', groups)
        + (wr != null ? kv('Victoires moyennes', `${Math.round(wr)} %`) : '')]);
    }
  }
  // League of Legends
  {
    const ranked = (state.latest.lol?.players ?? []).filter((p) => p.solo);
    if (ranked.length) {
      const mean = avg(ranked.map((p) => lolScore(p.solo)));
      const ti = Math.min(9, Math.floor(mean / 400));
      const tier = LOL_TIERS[ti];
      const div = ti >= 7 ? '' : ` ${['IV', 'III', 'II', 'I'][Math.min(3, Math.floor((mean % 400) / 100))]}`;
      const tiers = LOL_TIERS.map((t) => ({ n: ranked.filter((p) => p.solo.tier === t).length, short: t === 'GRANDMASTER' ? 'GM' : t.slice(0, 2), title: t.charAt(0) + t.slice(1).toLowerCase(), color: LOL_COLORS[t] }));
      const wr = avg(ranked.filter((p) => p.solo.wins + p.solo.losses).map((p) => (p.solo.wins / (p.solo.wins + p.solo.losses)) * 100));
      sections.push(['League of Legends', kv('Rang moyen Solo/Duo', `<span style="color:${LOL_COLORS[tier]}">${tier.charAt(0) + tier.slice(1).toLowerCase()}${div}</span>`, `<span class="text-[11px] muted">${ranked.length} joueurs classés</span>`)
        + bars('Répartition des paliers', tiers)
        + (wr != null ? kv('Victoires moyennes', `${Math.round(wr)} %`) : '')]);
    }
  }
  if (!sections.length) return '';
  return win('Statistiques du Discord', sections.map(([t, b]) => `<section class="st-sec"><h4 class="st-h">${t}</h4>${b}</section>`).join(''), 'no-resize side-box');
}

// ——— Générateur d'images ———

const topOf = (v) => Math.min(99, Math.max(1, Math.round(Number(v)) || 10));

// Archive compacte des matchs Counter-Strike 2 : [clé, date (s), mode, résultat, kills, morts, ADR, rating ×100].
async function loadArchive() {
  if (state.archive) return;
  try {
    const res = await fetch(BASE + 'archive.json', { cache: 'no-cache' });
    state.archive = res.ok ? await res.json() : {};
  } catch {
    state.archive = {};
  }
}

const PERIODS = { profile: 'Profil (tout)', '30d': '30 derniers jours', faceit: 'Saison FACEIT', premier: 'Saison Premier' };
const MODES = { all: 'Tous', f: 'FACEIT', p: 'Premier', m: 'Compétitif', w: 'Wingman' };
const shortDate = (iso) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(new Date(iso));

function periodRange() {
  const o = state.img;
  const seasons = state.latest.seasons ?? {};
  if (o.period === '30d') return { from: state.now.getTime() - 30 * 864e5, label: '30 derniers jours' };
  if (o.period === 'faceit' && seasons.faceit) return { from: new Date(seasons.faceit).getTime(), label: `Saison FACEIT (depuis le ${shortDate(seasons.faceit)})` };
  if (o.period === 'premier' && seasons.premier) return { from: new Date(seasons.premier).getTime(), label: `Saison Premier (depuis le ${shortDate(seasons.premier)})` };
  return { from: 0, label: o.mode === 'all' ? '' : 'Tout le suivi' };
}

// Archive par jeu ({ cs, valorant, lol }) ; l'ancien format ne contenait que Counter-Strike 2.
const archiveOf = (game) => (state.archive?.cs || state.archive?.valorant || state.archive?.lol ? state.archive[game] ?? {} : game === 'cs' ? state.archive ?? {} : {});

function rowsFor(id, game = 'cs') {
  const { from, to = Infinity } = periodRange();
  const mode = state.img.mode;
  return (archiveOf(game)[id] ?? []).filter((r) => r[1] * 1000 >= from && r[1] * 1000 < to && (game !== 'cs' || mode === 'all' || r[2] === mode));
}

function aggregate(rows) {
  const games = rows.length;
  const wins = rows.filter((r) => r[3] === 'W').length;
  const kd = rows.filter((r) => r[4] != null && r[5] != null);
  const deaths = kd.reduce((n, r) => n + r[5], 0);
  const adr = rows.filter((r) => r[6] != null);
  const rt = rows.filter((r) => r[7] != null);
  return {
    games, wins,
    winrate: games ? Math.round((wins / games) * 100) : null,
    kd: kd.length && deaths ? kd.reduce((n, r) => n + r[4], 0) / deaths : null,
    adr: adr.length ? adr.reduce((n, r) => n + r[6], 0) / adr.length : null,
    rating: rt.length ? rt.reduce((n, r) => n + r[7], 0) / rt.length / 100 : null,
  };
}

// Données passées au visuel : stats de la période sur chaque joueur Counter-Strike 2 (sauf « Profil » + « Tous »).
function cardData() {
  const o = state.img;
  if (o.period === 'profile' && o.mode === 'all') return state.latest;
  return { ...state.latest, players: (state.latest.players ?? []).map((p) => ({ ...p, period: aggregate(rowsFor(p.id)) })) };
}

// Stacks : membres présents dans le même match (2 à 5), pour le jeu choisi. Classés par victoires,
// 3 matchs ensemble minimum. Détails : bilan, K/D du groupe, stat moyenne, dernière partie ensemble.
const STACK_STAT = { cs: 'Rating', valorant: 'ACS', lol: 'KDA' };
function stackRanking() {
  const size = state.img.stacks;
  if (size === '0' || !state.archive) return null;
  const game = state.img.stackGame;
  const list = game === 'cs' ? state.latest.players : game === 'valorant' ? (state.latest.valorant?.players ?? []).map((p) => ({ ...p, avatar: p.card })) : state.latest.lol?.players;
  const people = new Map((list ?? []).map((p) => [p.id, p]));
  const byKey = new Map();
  for (const id of people.keys()) for (const r of rowsFor(id, game)) byKey.set(r[0], [...(byKey.get(r[0]) ?? []), [id, r]]);
  const stacks = new Map();
  for (const members of byKey.values()) {
    if (members.length < 2) continue;
    if (size !== 'all' && members.length !== Number(size)) continue;
    const ids = members.map(([id]) => id).sort();
    const k = ids.join('+');
    const st = stacks.get(k) ?? { ids, games: 0, wins: 0, losses: 0, k: 0, d: 0, stat: [], last: 0 };
    st.games++;
    const res = members[0][1][3];
    if (res === 'W') st.wins++; else if (res === 'L') st.losses++;
    st.last = Math.max(st.last, members[0][1][1]);
    for (const [, r] of members) {
      if (r[4] != null && r[5] != null) { st.k += r[4]; st.d += r[5]; }
      const v = game === 'cs' ? r[7] : game === 'valorant' ? r[6] : r[7];
      if (v != null) st.stat.push(game === 'valorant' ? v : v / 100);
    }
    stacks.set(k, st);
  }
  return [...stacks.values()]
    .filter((st) => st.games >= 3)
    .map((st) => ({
      players: st.ids.map((id) => people.get(id)), games: st.games, wins: st.wins, losses: st.losses,
      winrate: Math.round((st.wins / st.games) * 100),
      kd: st.d ? st.k / st.d : null,
      stat: st.stat.length ? st.stat.reduce((a, b) => a + b, 0) / st.stat.length : null,
      statLabel: STACK_STAT[game], game,
      last: st.last ? new Date(st.last * 1000).toISOString() : null,
    }))
    .sort((a, b) => b.winrate - a.winrate || b.games - a.games);
}

// Visuels proposés par le générateur.
const VIEWS = [
  ['ladder', 'Classements'], ['player', 'Carte joueur'], ['versus', 'Face-à-face'], ['recap', 'Récap du mois'],
  ['maps', 'Maps'], ['records', 'Records'], ['streaks', 'Séries en cours'], ['progress', 'Progression'],
];

function imagesPage() {
  const o = state.img;
  const chip = (name, v, l, cur) => `<button type="button" class="chip ${String(cur) === String(v) ? 'on' : ''}" data-img-set="${name}" data-value="${v}">${l}</button>`;
  const csPeople = (state.latest.players ?? []).filter((p) => p.faceit?.elo || p.leetify?.premier || p.matches?.length);
  const select = (key, cur, list) => `<select data-img-pick="${key}">${list.map((p) => `<option value="${esc(p.id)}" ${p.id === cur ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`;
  const hasDl = !!state.latest.deadlock?.players?.some((p) => p.rank);
  const gameChips = (key, cur, withLol = true, withDl = hasDl) => `<div class="chips">${[['cs', 'Counter-Strike 2'], ['valorant', 'Valorant'], ...(withLol ? [['lol', 'League of Legends']] : []), ...(withDl ? [['deadlock', 'Deadlock']] : [])].map(([k, l]) => chip(key, k, l, cur)).join('')}</div>`;
  const peopleFor = (g) => (g === 'cs' ? csPeople : peopleOf(state.latest, g));
  const gameBlock = (g) => {
    const on = o.games.includes(g.key);
    const cols = o.columns[g.key] ?? g.show;
    const sort = o.sort[g.key] ?? Object.keys(g.cols)[0];
    return `<fieldset class="${on ? '' : 'off'}"><legend><label class="img-opt"><input type="checkbox" data-img-game="${g.key}" ${on ? 'checked' : ''}> ${g.title}</label></legend>
      <div class="img-cols">${Object.entries(g.cols).map(([k, c]) => `<label class="img-opt"><input type="checkbox" data-img-col="${g.key}:${k}" ${cols.includes(k) ? 'checked' : ''}> ${c.label}</label>`).join('')}</div>
      <label class="img-sort"><span>Trier par</span><select data-img-sort="${g.key}">${Object.entries(g.cols).filter(([, c]) => c.sortable !== false).map(([k, c]) => `<option value="${k}" ${sort === k ? 'selected' : ''}>${c.label}</option>`).join('')}</select></label>
    </fieldset>`;
  };
  const periodBox = (title = 'Période', modes = true) => `<fieldset><legend>${title}</legend>
      <div class="chips">${Object.entries(PERIODS).map(([k, l]) => chip('period', k, l, o.period)).join('')}</div>
      ${modes ? `<span class="img-sub">Matchs Counter-Strike 2 pris en compte</span>
      <div class="chips">${Object.entries(MODES).map(([k, l]) => chip('mode', k, l, o.mode)).join('')}</div>` : ''}
    </fieldset>`;
  const topBox = (split = true) => `<fieldset><legend>Nombre de lignes</legend>
      <div class="chips">${[3, 5, 10, 20].map((n) => chip('top', n, `Top ${n}`, o.top)).join('')}</div>
      <label class="img-opt mt-1.5">Top <input class="search img-num" type="number" min="1" max="99" data-img="top" value="${esc(String(o.top))}"></label>
      ${split ? `<span class="img-sub">Couper chaque top en</span><div class="chips">${[1, 2, 3].map((n) => chip('split', n, n === 1 ? '1 colonne' : `${n} colonnes`, o.split)).join('')}</div>` : ''}
    </fieldset>`;

  let controls = '';
  if (o.view === 'ladder') {
    controls = `${periodBox('Période (Counter-Strike 2)')}
      <p class="img-hint">Matchs, victoires, K/D, ADR et rating sont recalculés sur la période (3 matchs minimum pour être classé). « Profil » = chiffres du profil Leetify.</p>
      ${CARD_GAMES.map(gameBlock).join('')}
      <fieldset><legend>Meilleurs stacks</legend>
        ${gameChips('stackGame', o.stackGame)}
        <span class="img-sub">Taille</span>
        <div class="chips">${[['0', 'Aucun'], ['2', 'Duos'], ['3', 'Trios'], ['4', 'Stacks de 4'], ['5', 'Stacks de 5'], ['all', 'Tous']].map(([k, l]) => chip('stacks', k, l, o.stacks)).join('')}</div>
        <p class="img-hint">Membres qui ont joué ensemble, classés par pourcentage de victoires (3 matchs ensemble minimum), sur la période choisie.</p>
      </fieldset>
      ${topBox()}`;
  } else if (o.view === 'player') {
    const list = peopleFor(o.vgame);
    controls = `<fieldset><legend>Jeu</legend>${gameChips('vgame', o.vgame)}</fieldset>
      <fieldset><legend>Joueur</legend>${select('player', list.some((p) => p.id === o.player) ? o.player : list[0]?.id, list)}
      <p class="img-hint">Ses rangs dans tous les jeux (même compte Steam ou même pseudo) et ses stats ${esc(GAME_TITLE[o.vgame])} sur la période.</p></fieldset>${periodBox('Période', o.vgame === 'cs')}`;
  } else if (o.view === 'versus') {
    const list = peopleFor(o.vgame);
    const a = list.some((p) => p.id === o.a) ? o.a : list[0]?.id;
    const b = list.some((p) => p.id === o.b && p.id !== a) ? o.b : list.find((p) => p.id !== a)?.id;
    controls = `<fieldset><legend>Jeu</legend>${gameChips('vgame', o.vgame)}</fieldset>
      <fieldset><legend>Joueurs</legend>${select('a', a, list)}<span class="img-sub">contre</span>${select('b', b, list)}</fieldset>${periodBox('Période', o.vgame === 'cs')}`;
  } else if (o.view === 'recap') {
    controls = `<fieldset><legend>Jeu</legend><div class="chips">${chip('rgame', 'all', 'Tous les jeux', o.rgame)}</div>${gameChips('rgame', o.rgame)}</fieldset>
      <fieldset><legend>Mois</legend><div class="chips">${chip('month', 'this', 'Ce mois-ci', o.month)}${chip('month', 'last', 'Mois dernier', o.month)}</div>
      <p class="img-hint">Plus grosse montée de rang, le plus de matchs, meilleur match, plus longue série, le plus en forme et le meilleur stack. « Tous les jeux » est la version postée sur Discord le 1er de chaque mois.</p></fieldset>`;
  } else if (o.view === 'maps' || o.view === 'records' || o.view === 'streaks') {
    const g = o.view === 'maps' && o.vgame === 'deadlock' ? 'cs' : o.vgame;
    controls = `<fieldset><legend>Jeu</legend>${gameChips('vgame', g, true, o.view !== 'maps' && hasDl)}${o.view === 'maps' && g === 'lol' ? '<p class="img-hint">En League of Legends, ce sont les champions.</p>' : ''}</fieldset>${periodBox('Période', g === 'cs')}${o.view !== 'records' ? topBox(false) : ''}`;
  } else if (o.view === 'progress') {
    controls = `<fieldset><legend>Courbe</legend><div class="chips">${[['elo', 'ELO FACEIT'], ['premier', 'Premier'], ['valorant', 'Valorant'], ['lol', 'League of Legends'], ...(hasDl ? [['deadlock', 'Deadlock']] : [])].map(([k, l]) => chip('metric', k, l, o.metric)).join('')}</div>
      <span class="img-sub">Joueurs (les mieux classés)</span><div class="chips">${[3, 5, 8].map((n) => chip('count', n, `${n} joueurs`, o.count)).join('')}</div></fieldset>
      <fieldset><legend>Période</legend><div class="chips">${chip('period', 'profile', '90 derniers jours', o.period)}${chip('period', '30d', '30 derniers jours', o.period)}${chip('period', 'faceit', 'Saison FACEIT', o.period)}${chip('period', 'premier', 'Saison Premier', o.period)}</div>
      ${['valorant', 'lol', 'deadlock'].includes(o.metric) ? '<p class="img-hint">L’historique Valorant, LoL et Deadlock démarre avec cette version du site : les courbes se remplissent jour après jour.</p>' : ''}</fieldset>`;
  }

  return win('Générateur d’images', `<div class="img-tool">
      <div class="img-form">
        <fieldset><legend>Visuel</legend><div class="chips">${VIEWS.map(([k, l]) => chip('view', k, l, o.view)).join('')}</div></fieldset>
        ${controls}
        <fieldset><legend>Format</legend>
          <div class="chips">${Object.entries(FORMATS).map(([k, f]) => chip('format', k, f.label, o.format)).join('')}</div>
          ${o.format === 'auto' ? `<span class="img-sub">Taille du visuel</span><div class="chips">${[['1', 'Normale'], ['1.5', 'Grande'], ['2', 'Très grande']].map(([k, l]) => chip('zoom', k, l, o.zoom)).join('')}</div>` : ''}
          <span class="img-sub">Définition du PNG</span>
          <div class="chips">${[['2', '× 2'], ['3', '× 3 (HD)'], ['4', '× 4']].map(([k, l]) => chip('quality', k, l, o.quality)).join('')}</div>
          <p class="img-hint" id="img-size"></p>
          ${o.view === 'ladder' ? `<span class="img-sub">Disposition des jeux</span><div class="chips">${chip('layout', 'wide', 'Côte à côte', o.layout)}${chip('layout', 'tall', 'Les uns sous les autres', o.layout)}</div>` : ''}
        </fieldset>
        <fieldset><legend>Textes</legend>
          <input class="search" type="text" data-img="title" value="${esc(o.title)}" placeholder="Titre">
          <input class="search mt-1.5" type="text" data-img="subtitle" value="${esc(o.subtitle)}" placeholder="Sous-titre (automatique)">
          ${o.view === 'ladder' ? `<label class="img-opt mt-1.5"><input type="checkbox" data-img="arrows" ${o.arrows ? 'checked' : ''}> Flèches depuis le dernier classement Discord</label>` : ''}
        </fieldset>
        <button type="button" id="img-download" class="dc-join">Télécharger le PNG</button>
        <p id="img-status" class="text-[12px] muted m-0 mt-1.5"></p>
      </div>
      <div class="img-preview sunken"><div id="img-card"></div></div>
    </div>
    <p class="mx-0 mb-0 mt-2 text-[12px] muted">Fond sombre dans tous les cas. Les formats réseaux gardent la taille exacte (Twitter / X 1600 × 900, carré 1080 × 1080, story 1080 × 1920) et le PNG est exporté en double définition. Les stats par période viennent des matchs gardés par le site.</p>`, 'no-resize');
}

// Mois du récap : du 1er au dernier jour (heure de Zurich approximée par la date locale).
function monthRange(which) {
  const n = state.now;
  const start = new Date(n.getFullYear(), n.getMonth() - (which === 'last' ? 1 : 0), 1);
  const end = which === 'last' ? new Date(n.getFullYear(), n.getMonth(), 1) : n;
  return { from: start.getTime(), to: end.getTime(), label: new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(start) };
}

// Contexte des visuels : lignes d'archive filtrées par période (et mode pour Counter-Strike 2).
function visualCtx(range = periodRange()) {
  const to = range.to ?? Infinity;
  return {
    data: state.latest, series: state.series, base: BASE, range,
    rows: (game, id) => (archiveOf(game)[id] ?? []).filter((r) => r[1] * 1000 >= (range.from || 0) && r[1] * 1000 < to && (game !== 'cs' || state.img.mode === 'all' || r[2] === state.img.mode)),
  };
}

function renderVisual() {
  const o = state.img;
  const opts = { ...o, base: BASE, top: topOf(o.top) };
  if (o.view === 'player') return playerCard(visualCtx(), { ...opts, game: o.vgame });
  if (o.view === 'versus') return versus(visualCtx(), { ...opts, game: o.vgame });
  if (o.view === 'maps') return maps(visualCtx(), { ...opts, game: o.vgame === 'deadlock' ? 'cs' : o.vgame });
  if (o.view === 'records') return records(visualCtx(), { ...opts, game: o.vgame });
  if (o.view === 'streaks') return streaks(visualCtx(), { ...opts, game: o.vgame });
  if (o.view === 'progress') return progress(visualCtx(), { ...opts, count: Number(o.count) || 5 });
  if (o.view === 'recap') {
    // Récap : tous les modes Counter-Strike 2 sur le mois choisi.
    const mode = o.mode;
    o.mode = 'all';
    const html = recap(visualCtx(monthRange(o.month)), { ...opts, game: o.rgame });
    o.mode = mode;
    return html;
  }
  return renderCard(cardData(), cardOpts());
}

// Overlays OBS : style, joueur, options ; lien à copier dans une source « Navigateur » et aperçu.
const OV_STYLES = {
  bar: ['Bandeau', 'Rang, ELO du jour, Premier, bilan du jour et 5 derniers résultats.', 900, 100],
  compact: ['Compact', 'Juste le rang et l’écart du jour, pour un coin de l’écran.', 320, 70],
  card: ['Carte', 'Carte verticale avec photo, rang, bilan et 5 derniers résultats.', 280, 380],
  session: ['Session', 'Bilan depuis le début du live : matchs, V/D, K/D, rating, ELO gagné.', 900, 100],
  ticker: ['Top 10 défilant', 'Le classement du Discord qui défile en bas de l’écran.', 1140, 70],
};
function overlayBox() {
  const people = [
    ...(state.latest.players ?? []).filter((p) => p.faceit?.elo || p.leetify?.premier).map((p) => ['cs', p.name]),
    ...(state.latest.valorant?.players ?? []).filter((p) => p.mmr?.tier).map((p) => ['valorant', p.name]),
    ...(state.latest.lol?.players ?? []).filter((p) => p.solo).map((p) => ['lol', p.name]),
  ];
  if (!people.length) return '';
  const ov = state.ov ??= { style: 'bar', who: `${people[0][0]}|${people[0][1]}`, tgame: 'cs', bg: false, scale: '1', since: '' };
  const [game, name] = ov.who.split('|');
  const params = new URLSearchParams({ style: ov.style });
  if (ov.style === 'ticker') params.set('game', ov.tgame); else { params.set('player', name); params.set('game', game); }
  if (ov.style === 'session' && ov.since) params.set('since', ov.since);
  if (ov.scale !== '1') params.set('scale', ov.scale);
  if (ov.bg) params.set('bg', '1');
  const url = new URL(`overlay.html?${params}${DEMO ? '&demo' : ''}`, location.href).href;
  const [, desc, w, h] = OV_STYLES[ov.style];
  const label = { cs: 'Counter-Strike 2', valorant: 'Valorant', lol: 'League of Legends' };
  const ch = (key, v, l) => `<button type="button" class="chip ${String(ov[key]) === String(v) ? 'on' : ''}" data-ov="${key}" data-value="${v}">${l}</button>`;
  return win('Overlays pour stream', `<div class="ov-tool">
    <div class="img-form">
      <fieldset><legend>Style</legend><div class="chips">${Object.entries(OV_STYLES).map(([k, [l]]) => ch('style', k, l)).join('')}</div><p class="img-hint">${desc}</p></fieldset>
      ${ov.style === 'ticker'
        ? `<fieldset><legend>Jeu</legend><div class="chips">${Object.entries(label).map(([k, l]) => ch('tgame', k, l)).join('')}</div></fieldset>`
        : `<fieldset><legend>Joueur</legend><select id="ov-player">${people.map(([g, n]) => `<option value="${g}|${esc(n)}" ${`${g}|${n}` === ov.who ? 'selected' : ''}>${esc(n)} · ${label[g]}</option>`).join('')}</select></fieldset>`}
      ${ov.style === 'session' ? `<fieldset><legend>Début de la session</legend><input class="search" type="datetime-local" id="ov-since" value="${esc(ov.since)}"><p class="img-hint">Vide = depuis minuit.</p></fieldset>` : ''}
      <fieldset><legend>Options</legend><div class="chips">${['0.75', '1', '1.25', '1.5'].map((v) => ch('scale', v, `× ${v.replace('.', ',')}`)).join('')}</div>
        <label class="img-opt mt-1.5"><input type="checkbox" id="ov-bg" ${ov.bg ? 'checked' : ''}> Fond sombre (sinon transparent)</label></fieldset>
    </div>
    <div>
      <p class="m-0 mb-2 text-[13px]">Dans OBS ou Streamlabs : <b>Sources › Navigateur</b>, colle le lien, largeur <b>${Math.round(w * Number(ov.scale))}</b>, hauteur <b>${Math.round(h * Number(ov.scale))}</b>. Les chiffres se rechargent tout seuls toutes les 2 minutes.</p>
      <div class="flex gap-1.5"><input class="search ov-link" id="ov-url" type="text" readonly value="${esc(url)}"><button type="button" class="chip" id="ov-copy">Copier</button></div>
      <iframe class="ov-frame" style="height:${Math.round(h * Number(ov.scale)) + 20}px" src="${esc(url)}${ov.bg ? '' : '&bg=1'}" title="Aperçu de l’overlay"></iframe>
    </div>
  </div>`, 'no-resize');
}

function cardOpts() {
  return { ...state.img, base: BASE, top: topOf(state.img.top), split: Number(state.img.split) || 1, note: periodRange().label, stacks: stackRanking(), stackSize: Number(state.img.stacks) || 0 };
}

function refreshCard() {
  const el = document.getElementById('img-card');
  if (!el) return;
  if (!state.archive && (state.img.view !== 'ladder' || state.img.period !== 'profile' || state.img.mode !== 'all' || state.img.stacks !== '0')) {
    el.innerHTML = '<p class="p-3 text-[13px]">Chargement des matchs…</p>';
    loadArchive().then(refreshCard);
    return;
  }
  el.style.zoom = '';
  el.innerHTML = renderVisual();
  fitFrame(el);
  fitPreview();
  // Les images changent la largeur une fois chargées : on recadre ensuite.
  waitImages(el).then(() => { el.style.zoom = ''; fitFrame(el); fitPreview(); showSize(); });
}

// Taille réelle du PNG téléchargé (en pixels), affichée sous les réglages.
function showSize() {
  const node = document.getElementById('img-card')?.firstElementChild;
  const out = document.getElementById('img-size');
  if (!node || !out) return;
  const q = Number(state.img.quality) || 3;
  out.textContent = `Image téléchargée : ${fmt(node.offsetWidth * q)} × ${fmt(node.offsetHeight * q)} pixels.`;
}

// L'aperçu est réduit pour tenir dans la page ; l'image téléchargée garde sa taille réelle.
function fitPreview() {
  const el = document.getElementById('img-card');
  const box = el?.parentElement;
  const card = el?.firstElementChild;
  if (!card) return;
  el.style.zoom = '';
  el.style.zoom = String(Math.min(1, (box.clientWidth - 2) / card.offsetWidth, 900 / card.offsetHeight));
}
window.addEventListener('resize', fitPreview);

async function downloadCard() {
  const status = document.getElementById('img-status');
  const holder = document.getElementById('img-card');
  const node = holder?.firstElementChild;
  if (!node) return;
  status.textContent = 'Génération…';
  const zoom = holder.style.zoom;
  try {
    if (!window.htmlToImage) {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'js/vendor/html-to-image.js';
        s.onload = resolve;
        s.onerror = () => reject(new Error('bibliothèque introuvable'));
        document.head.append(s);
      });
    }
    await waitImages(node);
    holder.style.zoom = '';
    fitFrame(holder);
    const url = await window.htmlToImage.toPng(node, { pixelRatio: Number(state.img.quality) || 3, cacheBust: true });
    const a = document.createElement('a');
    a.href = url;
    a.download = `traphouse-${state.img.view}-${state.img.format !== 'auto' ? `${state.img.format}-` : ''}${new Date().toISOString().slice(0, 10)}.png`;
    a.click();
    status.textContent = 'Image téléchargée.';
  } catch (e) {
    status.textContent = `Impossible de générer l’image (${e.message ?? e}).`;
  } finally {
    holder.style.zoom = zoom;
  }
}

function homeContent() {
  const left = `<aside class="side side-l">${discordBox()}${streamsBox()}${ingameBox()}</aside>`;
  const right = `<aside class="side side-r">${weekBox()}${statsBox()}</aside>`;
  const main = state.page === 'calendar' ? calendarPage()
    : state.page === 'feed' ? feedPage()
    : state.page === 'images' ? imagesPage() + overlayBox()
    : gameTabs() + ranking();
  return `${pageTabs()}<div class="layout">${left}<div class="main-col">${main}</div>${right}</div>${footer()}`;
}

function renderHome() {
  document.title = 'TRAPHOUSE';
  app.innerHTML = `<div class="app"><div id="content">${homeContent()}</div></div>`;
  if (state.page === 'images') refreshCard();
}

function sortBy(key) {
  // Deuxième clic sur la même colonne : on inverse le sens.
  const [k, d] = state.game === 'val' ? ['valSort', 'valSortDir'] : state.game === 'lol' ? ['lolSort', 'lolSortDir'] : state.game === 'dl' ? ['dlSort', 'dlSortDir'] : ['sort', 'sortDir'];
  state[d] = state[k] === key && state[d] === 'desc' ? 'asc' : 'desc';
  state[k] = key;
  rerenderRows();
}

// On ne redessine que la liste : le champ de recherche garde le focus.
function rerenderRows() {
  const rows = document.getElementById('rows');
  if (rows && !missingFor(state.game)) rows.innerHTML = currentRows();
}

function render() {
  if (!state.model) return renderEmpty();
  renderHome();
}

function renderEmpty() {
  app.innerHTML = `<div class="app">${win('Traphouse', `
    <h1 class="m-0">Pas encore de données</h1>
    <p class="mx-0">Lance le workflow « Mise à jour » depuis l’onglet Actions du dépôt, puis recharge la page dans quelques minutes.</p>
    <p class="m-0"><a href="?demo">Voir avec des données de démonstration</a></p>`, 'no-resize')}</div>`;
}

function renderLoading() {
  app.innerHTML = `<div class="app">${win('Connexion…', `
    <p class="m-0 text-[13px]">Récupération des classements…</p>
    <progress class="meter" max="100"></progress>`, 'no-resize')}</div>`;
}

app.addEventListener('click', (e) => {
  const page = e.target.closest('[data-page]');
  if (page) {
    e.preventDefault();
    state.page = page.dataset.page;
    const hash = ({ calendar: '#calendrier', feed: '#feed', images: '#images' })[state.page] ?? (({ val: '#valorant', lol: '#lol', dl: '#deadlock' })[state.game] ?? '');
    history.replaceState(null, '', hash || location.pathname + location.search);
    renderHome();
    return;
  }
  const game = e.target.closest('[data-game]');
  if (game) {
    e.preventDefault();
    state.game = game.dataset.game;
    history.replaceState(null, '', ({ val: '#valorant', lol: '#lol', dl: '#deadlock' })[state.game] ?? location.pathname + location.search);
    renderHome();
    return;
  }
  const ovSet = e.target.closest('[data-ov]');
  if (ovSet) { state.ov[ovSet.dataset.ov] = ovSet.dataset.value; renderHome(); return; }
  if (e.target.closest('#ov-copy')) {
    const input = document.getElementById('ov-url');
    input.select();
    navigator.clipboard?.writeText(input.value).catch(() => document.execCommand('copy'));
    e.target.textContent = 'Copié';
    return;
  }
  const chip = e.target.closest('[data-feed]');
  if (chip) { state.feedGame = chip.dataset.feed; renderHome(); return; }
  if (e.target.closest('#img-download')) { downloadCard(); return; }
  const set = e.target.closest('[data-img-set]');
  if (set) {
    state.img[set.dataset.imgSet] = set.dataset.value;
    // Changer de visuel ou de jeu change les réglages affichés : on redessine tout l'onglet.
    if (set.dataset.imgSet === 'view' || set.dataset.imgSet === 'vgame' || set.dataset.imgSet === 'format') { renderHome(); return; }
    set.parentElement.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === set));
    // Saison FACEIT → matchs FACEIT, saison Premier → matchs Premier.
    if (set.dataset.imgSet === 'period' && (set.dataset.value === 'faceit' || set.dataset.value === 'premier')) {
      state.img.mode = set.dataset.value === 'faceit' ? 'f' : 'p';
      document.querySelectorAll('[data-img-set="mode"]').forEach((c) => c.classList.toggle('on', c.dataset.value === state.img.mode));
    }
    if (set.dataset.imgSet === 'top') { const n = document.querySelector('input[data-img="top"]'); if (n) n.value = set.dataset.value; }
    refreshCard();
    return;
  }
  const sortLink = e.target.closest('[data-sort]');
  if (sortLink) {
    e.preventDefault();
    sortBy(sortLink.dataset.sort);
  }
});

app.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.imgGame) {
    const set = new Set(state.img.games);
    if (t.checked) set.add(t.dataset.imgGame); else set.delete(t.dataset.imgGame);
    state.img.games = ['cs', 'valorant', 'lol'].filter((k) => set.has(k));
    t.closest('fieldset')?.classList.toggle('off', !t.checked);
    refreshCard();
    return;
  }
  if (t.dataset.imgCol) {
    const [game, col] = t.dataset.imgCol.split(':');
    const g = CARD_GAMES.find((x) => x.key === game);
    const set = new Set(state.img.columns[game] ?? g.show);
    if (t.checked) set.add(col); else set.delete(col);
    state.img.columns = { ...state.img.columns, [game]: Object.keys(g.cols).filter((k) => set.has(k)) };
    refreshCard();
    return;
  }
  if (t.dataset.imgPick) { state.img[t.dataset.imgPick] = t.value; refreshCard(); return; }
  if (t.id === 'ov-player') { state.ov.who = t.value; renderHome(); return; }
  if (t.id === 'ov-bg') { state.ov.bg = t.checked; renderHome(); return; }
  if (t.id === 'ov-since') { state.ov.since = t.value; renderHome(); return; }
  if (t.dataset.imgSort) {
    state.img.sort = { ...state.img.sort, [t.dataset.imgSort]: t.value };
    refreshCard();
    return;
  }
  if (t.dataset.img) {
    state.img[t.dataset.img] = t.type === 'checkbox' ? t.checked : t.value;
    refreshCard();
  }
});

app.addEventListener('input', (e) => {
  if (e.target.dataset.img === 'top') {
    state.img.top = e.target.value;
    document.querySelectorAll('[data-img-set="top"]').forEach((c) => c.classList.toggle('on', c.dataset.value === String(topOf(e.target.value))));
    refreshCard();
    return;
  }
  if (e.target.dataset.img === 'title' || e.target.dataset.img === 'subtitle') {
    state.img[e.target.dataset.img] = e.target.value;
    refreshCard();
    return;
  }
  if (e.target.id === 'search') {
    state.query = e.target.value;
    rerenderRows();
  }
});

renderLoading();
await load();
render();
