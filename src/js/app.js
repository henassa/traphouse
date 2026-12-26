import { mmName, premierColor } from './ranks.js';
import { renderCard, waitImages } from './cardview.js';
import { buildModel } from './stats.js';
import { ago, avatar, delta, esc, faceitBadge, fmt, icon, leetifyRating, mmBadge, premierBadge, wingmanBadge } from './ui.js';

const DEMO = new URLSearchParams(location.search).has('demo');
const BASE = DEMO ? 'demo/' : 'data/';
const app = document.getElementById('app');

// Colonnes du classement : largeur fixe pour que rien ne bouge quand on trie.
const COLUMNS = {
  elo: { label: 'FACEIT', width: 100 },
  frating: { label: 'F. Rating', width: 80 },
  premier: { label: 'Premier', width: 96 },
  mm: { label: 'MM', width: 80 },
  wingman: { label: 'Wingman', width: 84 },
  leetify: { label: 'Leetify', width: 76 },
  kd: { label: 'K/D', width: 64 },
  avg: { label: 'L. Rating', width: 80 },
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
};

const LOL_COLUMNS = {
  solo: { label: 'Solo/Duo', width: 170 },
  lp: { label: 'LP', width: 60 },
  flex: { label: 'Flex', width: 190 },
  winrate: { label: 'Victoires', width: 84 },
  games: { label: 'Parties', width: 70 },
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
  game: location.hash === '#valorant' ? 'val' : location.hash === '#lol' ? 'lol' : 'cs',
  feedGame: 'all',
  feedHl: false,
  img: { games: ['cs', 'valorant', 'lol'], top: '10', layout: 'wide', title: 'TRAPHOUSE', subtitle: '', arrows: true },
  bundle: null,
  lolSort: 'solo',
  lolSortDir: 'desc',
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
  // La colonne FACEIT Rating n'apparaît que si l'API FACEIT en donne au moins un.
  const COLS = Object.fromEntries(Object.entries(COLUMNS).filter(([k]) => k !== 'frating' || state.model.players.some((p) => p.cur.frating != null)));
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
    if (v == null && key === 'elo' && p.faceit?.unranked) return '<span class="muted text-[12px]">Non classé</span>';
    if (v == null) return dash;
    switch (key) {
      case 'elo': return ext(p.faceit?.url, `<span class="inline-flex items-center gap-1">${faceitBadge(p.faceit.level, 20)}<b>${fmt(v)}</b></span>`) + small(p.delta[1].elo);
      case 'frating': return `<b class="${v >= 1 ? 'up' : 'down'}">${two(v)}</b>`;
      case 'premier': return `${premierBadge(v, premierColor(v))}${small(p.delta[1].premier)}`;
      case 'mm': return mmBadge(v, `${mmName(v)} · ${p.leetify.mmBest.map}`, 24);
      case 'wingman': return wingmanBadge(v, mmName(v), 24);
      case 'leetify': return ext(leetifyUrl(p), `<b class="${v >= 0 ? 'up' : 'down'}">${v > 0 ? '+' : ''}${two(v)}</b>`);
      case 'aim': return `<b>${Math.round(v)}</b>`;
      case 'avg': { const x = Math.abs(v) <= 1 ? v * 100 : v; return `<b class="${x >= 0 ? 'up' : 'down'}">${x > 0 ? '+' : ''}${two(x)}</b>`; }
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

const LOL_NOTE = 'Rangs Solo/Duo et Flex via l’API officielle de Riot. LP, victoires et parties en Solo/Duo sur la saison en cours. Clique sur un joueur pour ouvrir son profil op.gg.';

const CS_NOTE = 'Évolution FACEIT et Premier depuis hier soir. « Non classé » = compte FACEIT sans niveau (pas encore classé ou en placement après un reset). MM = meilleur rang toutes cartes. F. Rating = moyenne du FACEIT Rating sur les 30 derniers matchs FACEIT. Leetify = rating global Leetify, L. Rating = moyenne des ratings Leetify sur ses derniers matchs. Clique sur un joueur pour ouvrir son profil Steam, sur l’ELO pour FACEIT, sur le rating Leetify pour Leetify. K/D calculé sur les tableaux des scores Leetify depuis le début du suivi.';
const VAL_NOTE = 'Rang, RR (avec la variation du dernier match) et pic de rang via HenrikDev. K/D et victoires sur les 20 derniers matchs compétitifs. Clique sur un joueur pour ouvrir son profil tracker.gg.';

function pageTabs() {
  const t = (id, href, label) => `<li aria-selected="${state.page === id}"><a href="${href}" data-page="${id}">${label}</a></li>`;
  return `<nav class="tabs" style="grid-template-columns:repeat(4,1fr)">${t('ladder', '#', 'Ladder')}${t('feed', '#feed', 'Feed')}${t('calendar', '#calendrier', 'Calendrier')}${t('images', '#images', 'Images')}</nav>`;
}

function gameTabs() {
  return `<nav class="tabs sub" style="grid-template-columns:repeat(3,1fr)">
    <li aria-selected="${state.game === 'cs'}"><a href="#" data-game="cs">CS2</a></li>
    <li aria-selected="${state.game === 'val'}"><a href="#valorant" data-game="val">Valorant</a></li>
    <li aria-selected="${state.game === 'lol'}"><a href="#lol" data-game="lol">League of Legends</a></li>
  </nav>`;
}

function currentRows() {
  return state.game === 'val' ? valRows() : state.game === 'lol' ? lolRows() : rankingRows();
}

// Données absentes pour un jeu : on explique quoi configurer.
function missingFor(game) {
  if (game === 'val' && !state.latest.valorant) return 'Pas encore de données Valorant : ajoute le secret <code>HENRIK_API_KEY</code> et des Riot ID dans la liste <code>valorant</code> de <code>players.json</code>.';
  if (game === 'lol' && !state.latest.lol) return 'Pas encore de données League of Legends : ajoute le secret <code>RIOT_API_KEY</code> (clé personnelle Riot) et des Riot ID dans la liste <code>lol</code> de <code>players.json</code>.';
  return null;
}

function ranking() {
  const g = state.game;
  const data = g === 'val' ? state.latest.valorant : g === 'lol' ? state.latest.lol : state.latest;
  const missing = missingFor(g);
  const note = g === 'val' ? VAL_NOTE : g === 'lol' ? LOL_NOTE : CS_NOTE;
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

const GAME_LABEL = { cs2: 'CS2', valorant: 'Valorant', lol: 'LoL' };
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
// Les derniers matchs des membres, façon fil d'actu : CS2 (FACEIT, Premier, MM…), Valorant et LoL.
// Les gros moments (ACE, 4K, 30 kills, pentakill, partie parfaite…) sont mis en avant.

const MODE_LABEL = { faceit: 'FACEIT', premier: 'Premier', mm: 'Compétitif', wingman: 'Wingman', renown: 'Renown' };
const RESULT = { W: ['Victoire', 'up'], L: ['Défaite', 'down'], T: ['Égalité', 'muted'] };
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

function csPosts(since) {
  const out = [];
  for (const p of state.latest.players ?? []) {
    for (const m of p.matches ?? []) {
      if (new Date(m.at).getTime() < since) continue;
      const lr = m.leetifyId ? state.bundle?.[m.leetifyId]?.players?.find((x) => x.steam64 === p.steam64) : null;
      // Stats du tableau Leetify en priorité, sinon celles de FACEIT (matchs FACEIT sans démo sur Leetify).
      const r = lr ?? m.fs ?? null;
      const k5 = r?.k5, k4 = r?.k4;
      const hl = k5 ? (k5 > 1 ? `${k5} ACES` : 'ACE') : k4 ? (k4 > 1 ? `${k4}× 4K` : '4K') : r?.k >= 30 ? `${r.k} KILLS` : null;
      const where = m.map ? ` sur ${esc(m.map)}` : '';
      const score = m.score ? ` ${m.score[0]}–${m.score[1]}` : '';
      const [res] = RESULT[m.result] ?? ['Match terminé'];
      const text = k5 ? `a mis ${k5 > 1 ? `${k5} aces` : 'un ACE'}${where}`
        : k4 ? `a sorti ${k4 > 1 ? `${k4} 4K` : 'un 4K'}${where}`
        : r?.k >= 30 ? `a lâché ${r.k} kills${where}`
        : `${res}${score}${where}`;
      const lRating = typeof (lr?.rating ?? m.rating) === 'number' ? (lr?.rating ?? m.rating) : null;
      const stats = r ? [
        ['K / D / A', `${r.k} / ${r.d} / ${r.a}`],
        r.adr != null && ['ADR', Math.round(r.adr)],
        lRating != null ? ['Leetify', leetifyRating(lRating), lRating >= 0 ? 'up' : 'down'] : m.fs?.rating != null && ['F. Rating', two(m.fs.rating), m.fs.rating >= 1 ? 'up' : 'down'],
      ].filter(Boolean) : [];
      out.push({
        game: 'cs', tag: `CS2 · ${MODE_LABEL[m.source] ?? 'Match'}`, at: m.at, who: p, avatar: pic(p.avatar), profile: steamUrl(p),
        text, hl, result: m.result, resultText: `${res}${score}${where}`, stats,
        rank: m.source === 'premier' && m.rank ? premierBadge(m.rank, premierColor(m.rank), 'small') : '',
        link: m.leetifyId && lr ? `https://leetify.com/app/match-details/${m.leetifyId}` : m.url, linkLabel: m.leetifyId && lr ? 'Voir sur Leetify' : m.url ? 'Voir sur FACEIT' : null,
      });
    }
  }
  return out;
}

function valPosts(since) {
  const out = [];
  for (const p of state.latest.valorant?.players ?? []) {
    for (const m of p.recent ?? []) {
      if (new Date(m.at).getTime() < since) continue;
      const [res] = RESULT[m.result] ?? ['Match terminé'];
      const score = m.score ? ` ${m.score[0]}–${m.score[1]}` : '';
      const where = m.map ? ` sur ${esc(m.map)}` : '';
      const agent = m.agent ? ` avec ${esc(m.agent)}` : '';
      const hl = m.k >= 30 ? `${m.k} KILLS` : m.acs >= 300 ? `ACS ${m.acs}` : null;
      const text = m.k >= 30 ? `a lâché ${m.k} kills${agent}${where}` : m.acs >= 300 ? `a fini à ${m.acs} d’ACS${agent}${where}` : `${res}${score}${where}${agent}`;
      out.push({
        game: 'valorant', tag: 'Valorant · Compétitif', at: m.at, who: p, avatar: pic(p.card), profile: trackerUrl(p),
        text, hl, result: m.result, resultText: `${res}${score}${where}`,
        stats: [['K / D / A', `${m.k} / ${m.d} / ${m.a}`], m.acs != null && ['ACS', m.acs], m.hs != null && ['HS', `${m.hs} %`]].filter(Boolean),
        thumb: m.agentId ? `https://media.valorant-api.com/agents/${m.agentId}/displayicon.png` : null,
        link: trackerUrl(p).replace('/overview', '/matches'), linkLabel: 'Voir sur tracker.gg',
      });
    }
  }
  return out;
}

function lolPosts(since) {
  const out = [];
  for (const p of state.latest.lol?.players ?? []) {
    for (const m of p.recent ?? []) {
      if (new Date(m.at).getTime() < since) continue;
      const [res] = RESULT[m.result] ?? ['Remake'];
      const champ = esc(m.champion ?? '');
      const kda = m.d ? (m.k + m.a) / m.d : null;
      const perfect = m.d === 0 && m.k + m.a >= 10;
      const hl = m.multi ?? (perfect ? 'PARFAIT' : kda != null && kda >= 6 ? 'CARRY' : null);
      const q = m.queue === 'flex' ? 'Flex' : 'Solo/Duo';
      const text = m.multi ? `a fait un ${m.multi.toLowerCase()} avec ${champ}`
        : perfect ? `partie parfaite avec ${champ}, zéro mort`
        : `${res} en ${q} avec ${champ} (${m.minutes} min)`;
      out.push({
        game: 'lol', tag: `LoL · ${q}`, at: m.at, who: p, avatar: pic(p.avatar), profile: opggUrl(p),
        text, hl, result: m.result, resultText: `${res} · ${m.minutes} min`,
        stats: [['K / D / A', `${m.k} / ${m.d} / ${m.a}`], ['KDA', kda == null ? 'parfait' : two(kda)], ['CS', m.cs], m.kp != null && ['KP', `${m.kp} %`]].filter(Boolean),
        thumb: m.version && m.champion ? `https://ddragon.leagueoflegends.com/cdn/${m.version}/img/champion/${m.champion}.png` : null,
        link: opggUrl(p), linkLabel: 'Voir sur op.gg',
      });
    }
  }
  return out;
}

const FEED_FILTERS = [['all', 'Tout'], ['cs', 'CS2'], ['valorant', 'Valorant'], ['lol', 'LoL']];

function feedPage() {
  if (!state.bundle) {
    loadBundle().then(() => { if (state.page === 'feed') renderHome(); });
    return win('Feed', '<p class="m-0 text-[13px]">Chargement des matchs…</p>', 'no-resize');
  }
  const since = state.now.getTime() - 14 * 864e5;
  let posts = [...csPosts(since), ...valPosts(since), ...lolPosts(since)].sort((a, b) => b.at.localeCompare(a.at));
  if (state.feedGame !== 'all') posts = posts.filter((x) => x.game === state.feedGame);
  if (state.feedHl) posts = posts.filter((x) => x.hl);
  posts = posts.slice(0, 80);

  const post = (x) => {
    const [, cls] = RESULT[x.result] ?? ['', 'muted'];
    return `<article class="post ${x.hl ? 'post-hl' : ''}">
      <header class="post-head">
        ${ext(x.profile, avatar({ ...x.who, avatar: x.avatar }, 40))}
        <div class="post-who">${ext(x.profile, `<b>${esc(x.who.name)}</b>`)}<span class="muted"> · ${ago(x.at, state.now)}</span><br><span class="post-tag">${x.tag}</span></div>
        ${x.thumb ? `<img class="post-thumb" src="${esc(x.thumb)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
      </header>
      ${x.hl ? `<div class="post-hl-label">${x.hl}</div>` : ''}
      <p class="post-text">${x.text}</p>
      ${x.stats.length ? `<div class="post-stats">${x.stats.map(([l, v, c]) => `<div class="stat"><b class="${c ?? ''}">${v}</b><span>${l}</span></div>`).join('')}</div>` : ''}
      <footer class="post-foot"><b class="${cls}">${x.resultText}</b>${x.rank ? ` ${x.rank}` : ''}${x.link ? `<a class="post-link" href="${esc(x.link)}" target="_blank" rel="noopener">${x.linkLabel} →</a>` : ''}</footer>
    </article>`;
  };
  const chips = FEED_FILTERS.map(([k, l]) => `<button type="button" class="chip ${state.feedGame === k ? 'on' : ''}" data-feed="${k}">${l}</button>`).join('');
  const body = posts.length ? posts.map(post).join('') : `<div class="sunken px-2.5 py-3 text-[13px] muted">${state.feedHl ? 'Pas de gros moment ces 14 derniers jours.' : 'Aucun match ces 14 derniers jours.'}</div>`;
  return win('Feed', `<div class="feed-bar">${chips}<label class="feed-toggle"><input type="checkbox" id="feed-hl" ${state.feedHl ? 'checked' : ''}> Gros moments seulement</label></div>
    <div class="feed-list">${body}</div>
    <p class="mx-0 mb-0 mt-2 text-[12px] muted">Matchs des 14 derniers jours. Stats CS2 du tableau Leetify, ou de FACEIT pour les matchs FACEIT absents de Leetify. Valorant via HenrikDev, LoL via l’API Riot.</p>`, 'no-resize');
}

// ——— Colonne de droite : serveur Discord et résumé de la semaine ———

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

function weekBox() {
  const since = state.now.getTime() - 7 * 864e5;
  const inWeek = (at) => new Date(at).getTime() >= since;
  const items = [];
  const best = (list, val) => list.map((p) => ({ p, v: val(p) })).filter((x) => x.v != null && x.v > 0).sort((a, b) => b.v - a.v)[0];

  const cs = state.model.players;
  const most = best(cs, (p) => (p.matches ?? []).filter((m) => inWeek(m.at)).length);
  if (most) items.push(['Le plus de matchs CS2', most.p, `${most.v} match${most.v > 1 ? 's' : ''}`, steamUrl(most.p)]);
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
  if (lol) items.push(['Le plus de parties LoL', lol.p, `${lol.v}${lol.v >= 10 ? '+' : ''} partie${lol.v > 1 ? 's' : ''}`, opggUrl(lol.p)]);

  const list = items.map(([label, p, value, url]) => `<li>
      ${ext(url, avatar({ ...p, avatar: pic(p.avatar) }, 32))}
      <div><span class="wk-label">${label}</span><br>${ext(url, `<b>${esc(p.name)}</b>`)} <span class="muted">· ${value}</span></div>
    </li>`).join('');
  return win('Cette semaine', list ? `<ul class="wk">${list}</ul>` : '<p class="m-0 text-[13px] muted">Pas encore assez de matchs cette semaine.</p>', 'no-resize side-box');
}

// ——— Générateur d'images ———

function imagesPage() {
  const o = state.img;
  const check = (k, l) => `<label class="img-opt"><input type="checkbox" data-img-game="${k}" ${o.games.includes(k) ? 'checked' : ''}> ${l}</label>`;
  // Boutons à choix unique (les boutons radio n'ont pas de style dans le thème).
  const radio = (name, v, l, cur) => `<button type="button" class="chip ${cur === v ? 'on' : ''}" data-img-set="${name}" data-value="${v}">${l}</button>`;
  return win('Générateur d’images', `<div class="img-tool">
      <div class="img-form">
        <fieldset><legend>Jeux</legend>${check('cs', 'CS2')}${check('valorant', 'Valorant')}${check('lol', 'League of Legends')}</fieldset>
        <fieldset><legend>Joueurs par classement</legend><div class="chips">${[5, 10, 15, 20].map((n) => radio('top', String(n), `Top ${n}`, String(o.top))).join('')}</div></fieldset>
        <fieldset><legend>Format</legend><div class="chips">${radio('layout', 'wide', 'Paysage', o.layout)}${radio('layout', 'tall', 'Vertical', o.layout)}</div></fieldset>
        <fieldset><legend>Textes</legend>
          <input class="search" type="text" data-img="title" value="${esc(o.title)}" placeholder="Titre">
          <input class="search mt-1.5" type="text" data-img="subtitle" value="${esc(o.subtitle)}" placeholder="Sous-titre">
          <label class="img-opt mt-1.5"><input type="checkbox" data-img="arrows" ${o.arrows ? 'checked' : ''}> Flèches depuis le dernier classement Discord</label>
        </fieldset>
        <button type="button" id="img-download" class="dc-join">Télécharger le PNG</button>
        <p id="img-status" class="text-[12px] muted m-0 mt-1.5"></p>
      </div>
      <div class="img-preview sunken"><div id="img-card">${renderCard(state.latest, { ...o, base: BASE, top: Number(o.top) })}</div></div>
    </div>
    <p class="mx-0 mb-0 mt-2 text-[12px] muted">Le visuel reprend le style du site (thème clair ou sombre selon ton appareil). L’image est générée dans ton navigateur, en haute définition.</p>`, 'no-resize');
}

function refreshCard() {
  const el = document.getElementById('img-card');
  if (!el) return;
  el.innerHTML = renderCard(state.latest, { ...state.img, base: BASE, top: Number(state.img.top) });
  fitPreview();
}

// L'aperçu est réduit pour tenir dans la page ; l'image téléchargée garde sa taille réelle.
function fitPreview() {
  const el = document.getElementById('img-card');
  const box = el?.parentElement;
  const card = el?.querySelector('.card-root');
  if (!card) return;
  el.style.zoom = '';
  el.style.zoom = String(Math.min(1, (box.clientWidth - 2) / card.offsetWidth));
}
window.addEventListener('resize', fitPreview);

async function downloadCard() {
  const status = document.getElementById('img-status');
  const node = document.querySelector('#img-card .card-root');
  if (!node) return;
  status.textContent = 'Génération…';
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
    const holder = document.getElementById('img-card');
    const zoom = holder.style.zoom;
    holder.style.zoom = '';
    let url;
    try { url = await window.htmlToImage.toPng(node, { pixelRatio: 2, cacheBust: true }); } finally { holder.style.zoom = zoom; }
    const a = document.createElement('a');
    a.href = url;
    a.download = `traphouse-classement-${new Date().toISOString().slice(0, 10)}.png`;
    a.click();
    status.textContent = 'Image téléchargée.';
  } catch (e) {
    status.textContent = `Impossible de générer l’image (${e.message ?? e}).`;
  }
}

function homeContent() {
  const side = `<aside class="side">${discordBox()}${weekBox()}</aside>`;
  const main = state.page === 'calendar' ? calendarPage()
    : state.page === 'feed' ? feedPage()
    : state.page === 'images' ? imagesPage()
    : gameTabs() + ranking();
  return `${pageTabs()}<div class="layout"><div class="main-col">${main}</div>${side}</div>${footer()}`;
}

function renderHome() {
  document.title = 'TRAPHOUSE';
  app.innerHTML = `<div class="app"><div id="content">${homeContent()}</div></div>`;
  if (state.page === 'images') fitPreview();
}

function sortBy(key) {
  // Deuxième clic sur la même colonne : on inverse le sens.
  const [k, d] = state.game === 'val' ? ['valSort', 'valSortDir'] : state.game === 'lol' ? ['lolSort', 'lolSortDir'] : ['sort', 'sortDir'];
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
    const hash = ({ calendar: '#calendrier', feed: '#feed', images: '#images' })[state.page] ?? (state.game === 'val' ? '#valorant' : state.game === 'lol' ? '#lol' : '');
    history.replaceState(null, '', hash || location.pathname + location.search);
    renderHome();
    return;
  }
  const game = e.target.closest('[data-game]');
  if (game) {
    e.preventDefault();
    state.game = game.dataset.game;
    history.replaceState(null, '', state.game === 'val' ? '#valorant' : state.game === 'lol' ? '#lol' : location.pathname + location.search);
    renderHome();
    return;
  }
  const chip = e.target.closest('[data-feed]');
  if (chip) { state.feedGame = chip.dataset.feed; renderHome(); return; }
  if (e.target.closest('#img-download')) { downloadCard(); return; }
  const set = e.target.closest('[data-img-set]');
  if (set) {
    state.img[set.dataset.imgSet] = set.dataset.value;
    set.parentElement.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === set));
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
  if (t.id === 'feed-hl') { state.feedHl = t.checked; renderHome(); return; }
  if (t.dataset.imgGame) {
    const set = new Set(state.img.games);
    if (t.checked) set.add(t.dataset.imgGame); else set.delete(t.dataset.imgGame);
    state.img.games = ['cs', 'valorant', 'lol'].filter((k) => set.has(k));
    refreshCard();
    return;
  }
  if (t.dataset.img) {
    state.img[t.dataset.img] = t.type === 'checkbox' ? t.checked : t.value;
    refreshCard();
  }
});

app.addEventListener('input', (e) => {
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
