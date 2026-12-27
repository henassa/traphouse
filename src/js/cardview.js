// Visuel des classements dans le style du site.
// Utilisé par card.html (capture postée sur Discord à 20:00) et par l'onglet « Images » du site.
// Options : jeux, colonnes affichées, colonne de tri, top N, top coupé en plusieurs colonnes,
// et formats réseaux (16:9, carré, story) où le contenu est mis à l'échelle pour tenir dans le cadre.
import { esc, faceitBadge, fmt, mmBadge, premierBadge, wingmanBadge } from './ui.js';
import { mmName, premierColor } from './ranks.js';

const LOL_TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
const LOL_COLORS = { IRON: '#8a8a8a', BRONZE: '#b0764b', SILVER: '#aab4c0', GOLD: '#e5b84c', PLATINUM: '#4fb8a8', EMERALD: '#3fc36b', DIAMOND: '#6f8cff', MASTER: '#c45cff', GRANDMASTER: '#ff5555', CHALLENGER: '#f4d27a' };
const LOL_DIVS = { IV: 0, III: 1, II: 2, I: 3 };
const VAL_COLORS = ['#8a8a8a', '#b0764b', '#aab4c0', '#e5b84c', '#4fb8c8', '#c084fc', '#3fc36b', '#e0566b', '#fff1a8'];
const valColor = (tier) => VAL_COLORS[Math.min(8, Math.max(0, Math.floor((tier - 3) / 3)))];
const cap = (s) => s.charAt(0) + s.slice(1).toLowerCase();
const two = (v) => v.toFixed(2).replace('.', ',');
const signed2 = (v) => `${v > 0 ? '+' : ''}${two(v)}`;

// Image servie par le site (copiée par le workflow) quand elle existe : indispensable pour l'export PNG.
export const localImg = (data, base, url) => (url && data.mirror?.[url] ? base + data.mirror[url] : url);

function avatarImg(p, url, size) {
  const style = `width:${size}px;height:${size}px`;
  if (url) return `<img src="${esc(url)}" alt="" class="avatar" style="${style}">`;
  const initials = p.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return `<span class="avatar" style="${style};font-size:${Math.round(size * 0.4)}px">${esc(initials)}</span>`;
}

const lolScore = (q) => (q ? LOL_TIERS.indexOf(q.tier) * 400 + (LOL_DIVS[q.division] ?? 0) * 100 + (q.lp ?? 0) : null);
const lolName = (q) => { const t = cap(q.tier); return LOL_TIERS.indexOf(q.tier) >= 7 ? t : `${t} ${q.division ?? ''}`.trim(); };
const lolRank = (q) => `<span class="c-rank"><img class="rank-img" src="img/lol/${q.tier}.png" alt="" style="height:24px;width:auto"><b style="color:${LOL_COLORS[q.tier]}">${lolName(q)}</b></span>`;
const valRank = (id, name, base) => `<span class="c-rank"><img class="rank-img" src="${base}valorant-tiers/${id}.png" alt="" width="24" height="24" data-remote="https://media.valorant-api.com/competitivetiers/03621f52-342b-cf4e-4f86-9350a49c6d04/${id}/largeicon.png" onerror="if(this.dataset.remote){this.src=this.dataset.remote;this.dataset.remote=''}else{this.remove()}"><b style="color:${valColor(id)}">${esc(name ?? '')}</b></span>`;
const ratio = (v, good = 1) => `<b class="${v >= good ? 'up' : 'down'}">${two(v)}</b>`;
const pct = (v) => `<b class="${v >= 50 ? 'up' : 'down'}">${v} %</b>`;
const winrate = (q) => (q && q.wins + q.losses ? Math.round((q.wins / (q.wins + q.losses)) * 100) : null);

// Colonnes possibles par jeu. La première sert de tri par défaut ; `show` = colonnes affichées par défaut.
// width : largeur de la colonne en pixels ; sortable: false = pas proposée comme tri.
export const CARD_GAMES = [
  {
    key: 'cs', title: 'Counter-Strike 2',
    players: (d) => (d.players ?? []).map((p) => ({ ...p, pic: p.avatar })),
    show: ['elo', 'premier'],
    cols: {
      elo: { label: 'FACEIT', width: 104, value: (p) => (p.faceit?.level && p.faceit?.elo ? p.faceit.elo : null), cell: (p) => `<span class="c-rank">${faceitBadge(p.faceit.level, 22)}<b>${fmt(p.faceit.elo)}</b></span>` },
      premier: { label: 'Premier', width: 92, value: (p) => p.leetify?.premier ?? null, cell: (p, v) => premierBadge(v, premierColor(v)) },
      mm: { label: 'MM', head: 'MM', width: 78, value: (p) => p.leetify?.mmBest?.rank ?? null, cell: (p, v) => mmBadge(v, mmName(v), 22) },
      wingman: { label: 'Wingman', width: 84, value: (p) => p.leetify?.wingman || null, cell: (p, v) => wingmanBadge(v, mmName(v), 22) },
      frating: { label: 'FACEIT Rating', head: 'F. Rating', width: 74, value: (p) => (typeof p.faceit?.rating === 'number' ? p.faceit.rating : null), cell: (p, v) => ratio(v) },
      leetify: { label: 'Rating Leetify', head: 'Leetify', width: 70, value: (p) => (typeof p.leetify?.leetify === 'number' ? p.leetify.leetify : null), cell: (p, v) => `<b class="${v >= 0 ? 'up' : 'down'}">${signed2(v)}</b>` },
      kd: { label: 'K/D', width: 58, value: (p) => p.perf?.all?.kd ?? null, cell: (p, v) => ratio(v) },
      games: { label: 'Matchs', width: 66, value: (p) => p.leetify?.totalMatches ?? null, cell: (p, v) => `<b>${fmt(v)}</b>` },
    },
  },
  {
    key: 'valorant', title: 'Valorant',
    players: (d) => (d.valorant?.players ?? []).map((p) => ({ ...p, pic: p.card })),
    show: ['elo', 'rr'],
    cols: {
      elo: { label: 'Rang', width: 132, value: (p) => (p.mmr?.tier ? p.mmr.elo ?? p.mmr.tier * 100 + (p.mmr.rr ?? 0) : null), cell: (p, v, base) => valRank(p.mmr.tier, p.mmr.tierName, base) },
      rr: { label: 'RR', width: 64, value: (p) => (p.mmr?.tier ? p.mmr.rr ?? 0 : null), cell: (p, v) => `<b>${v}</b> <span class="muted">RR</span>`, sortable: false },
      peak: { label: 'Pic', width: 132, value: (p) => p.mmr?.peakTier || null, cell: (p, v, base) => valRank(v, p.mmr.peakName, base) },
      kd: { label: 'K/D', width: 58, value: (p) => p.stats?.kd ?? null, cell: (p, v) => ratio(v) },
      winrate: { label: 'Victoires', head: 'Vict.', width: 62, value: (p) => p.stats?.winrate ?? null, cell: (p, v) => pct(v) },
      games: { label: 'Parties', width: 62, value: (p) => p.mmr?.seasonGames ?? null, cell: (p, v) => `<b>${fmt(v)}</b>` },
    },
  },
  {
    key: 'lol', title: 'League of Legends',
    players: (d) => (d.lol?.players ?? []).map((p) => ({ ...p, pic: p.avatar })),
    show: ['solo', 'lp'],
    cols: {
      solo: { label: 'Solo/Duo', width: 132, value: (p) => lolScore(p.solo), cell: (p) => lolRank(p.solo) },
      lp: { label: 'LP', width: 64, value: (p) => (p.solo ? p.solo.lp : null), cell: (p, v) => `<b>${v}</b> <span class="muted">LP</span>`, sortable: false },
      flex: { label: 'Flex', width: 132, value: (p) => lolScore(p.flex), cell: (p) => lolRank(p.flex) },
      winrate: { label: 'Victoires', head: 'Vict.', width: 62, value: (p) => winrate(p.solo), cell: (p, v) => pct(v) },
      games: { label: 'Parties', width: 62, value: (p) => (p.solo ? p.solo.wins + p.solo.losses : null), cell: (p, v) => `<b>${fmt(v)}</b>` },
    },
  },
];

const defaultSort = (g) => Object.keys(g.cols)[0];
const POS_W = 30, WHO_W = 150, MOVE_W = 32;

function table(game, data, { top, arrows, base, sort, columns, split }) {
  const key = game.cols[sort] && game.cols[sort].sortable !== false ? sort : defaultSort(game);
  const metric = game.cols[key];
  // Colonnes affichées (ordre de la définition) ; la colonne triée est toujours visible.
  let shown = Object.keys(game.cols).filter((k) => (columns ?? game.show).includes(k));
  if (!shown.includes(key)) shown = [...shown, key];
  const rows = game.players(data)
    .map((p) => ({ p, score: metric.value(p) }))
    .filter((x) => x.score != null)
    .sort((a, b) => b.score - a.score)
    .slice(0, top);
  if (!rows.length) return '';
  // Les flèches comparent au classement par défaut (celui du message Discord) : seulement sans tri personnalisé.
  const before = arrows && key === defaultSort(game) ? data.discord?.positions?.[game.key] : null;
  const hasBefore = before && Object.keys(before).length;
  const width = POS_W + WHO_W + shown.reduce((n, k) => n + game.cols[k].width, 0) + (hasBefore ? MOVE_W : 0);

  const tr = ({ p }, i) => {
    const pos = i + 1;
    const was = before?.[p.id];
    const move = !hasBefore ? '' : `<td class="c-move">${was == null ? '<span class="accent">NEW</span>' : was > pos ? `<span class="up">▲${was - pos}</span>` : was < pos ? `<span class="down">▼${pos - was}</span>` : ''}</td>`;
    return `<tr>
      <td class="c-pos ${pos <= 3 ? 'accent' : 'muted'}">${pos}</td>
      <td class="c-who"><span class="who-in">${avatarImg(p, localImg(data, base, p.pic), 26)}<span class="truncate">${esc(p.name)}</span></span></td>
      ${shown.map((k) => { const v = game.cols[k].value(p); return `<td>${v == null ? '<span class="muted">—</span>' : game.cols[k].cell(p, v, base)}</td>`; }).join('')}
      ${move}
    </tr>`;
  };
  const head = `<colgroup><col style="width:${POS_W}px"><col style="width:${WHO_W}px">${shown.map((k) => `<col style="width:${game.cols[k].width}px">`).join('')}${hasBefore ? `<col style="width:${MOVE_W}px">` : ''}</colgroup>
    <thead><tr><th>#</th><th class="c-who">Joueur</th>${shown.map((k) => `<th class="${k === key && key !== defaultSort(game) ? 'accent' : ''}">${game.cols[k].head ?? game.cols[k].label}</th>`).join('')}${hasBefore ? '<th></th>' : ''}</tr></thead>`;

  // Top coupé en plusieurs colonnes (ex. top 20 en 2 × 10) pour les formats larges.
  const parts = Math.max(1, Math.min(split || 1, rows.length));
  const per = Math.ceil(rows.length / parts);
  const tables = Array.from({ length: parts }, (_, i) => rows.slice(i * per, (i + 1) * per))
    .filter((chunk) => chunk.length)
    .map((chunk, i) => `<div class="sunken"><table class="card-table" style="width:${width}px">${head}<tbody>${chunk.map((r, j) => tr(r, i * per + j)).join('')}</tbody></table></div>`)
    .join('');
  return `<section class="window card-win" name="${esc(game.title)}">
    <div class="card-parts">${tables}</div>
    <p class="card-count muted">${key !== defaultSort(game) ? `Trié par ${metric.label} · ` : ''}${game.players(data).filter((p) => metric.value(p) != null).length} joueurs classés</p>
  </section>`;
}

export function defaultSubtitle(data, now = new Date()) {
  const tz = data.timezone ?? 'Europe/Zurich';
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(now));
  const date = new Intl.DateTimeFormat('fr-FR', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now);
  const time = new Intl.DateTimeFormat('fr-FR', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(now);
  return hour >= 19 && hour < 22 ? `Classement du soir · ${date}` : `Classement · ${date}, ${time}`;
}

// Formats d'image : taille du cadre en pixels (avant la haute définition ×2).
export const FORMATS = {
  auto: { label: 'Libre' },
  twitter: { label: 'Twitter / X (16:9)', w: 1600, h: 900 },
  square: { label: 'Carré (Instagram)', w: 1080, h: 1080 },
  story: { label: 'Story (9:16)', w: 1080, h: 1920 },
};

// opts : games, columns ({ cs: ['elo', 'kd'] … }), sort ({ cs: 'kd' … }), top, split (colonnes par top),
// arrows, layout ('wide' | 'tall'), format (clé de FORMATS), title, subtitle, base (dossier des données)
export function renderCard(data, opts = {}) {
  const { games = ['cs', 'valorant', 'lol'], top = 10, arrows = true, layout = 'wide', base = 'data/', sort = {}, columns = {}, split = 1, format = 'auto' } = opts;
  const title = opts.title || 'TRAPHOUSE';
  const subtitle = opts.subtitle || defaultSubtitle(data);
  const tables = CARD_GAMES.filter((g) => games.includes(g.key))
    .map((g) => table(g, data, { top, arrows, base, sort: sort[g.key], columns: columns[g.key], split }))
    .filter(Boolean);
  const root = `<div class="card-root ${layout === 'tall' ? 'tall' : 'wide'}">
    <header class="card-head">
      <img src="icon-64.png" alt="" width="40" height="40">
      <div><h1>${esc(title)}</h1><p class="muted">${esc(subtitle)}</p></div>
    </header>
    <div class="card-grid">${tables.join('') || '<p class="muted">Aucun classement à afficher.</p>'}</div>
  </div>`;
  const f = FORMATS[format];
  if (!f?.w) return root;
  // Cadre de taille fixe : le contenu est centré, puis réduit ou agrandi par fitFrame() pour le remplir.
  return `<div class="card-frame" style="width:${f.w}px;height:${f.h}px"><div class="card-fit">${root}</div></div>`;
}

// À appeler après insertion dans la page : met le contenu à l'échelle du cadre (formats fixes).
export function fitFrame(container) {
  const frame = container.querySelector('.card-frame');
  if (!frame) return;
  const fit = frame.querySelector('.card-fit');
  const root = frame.querySelector('.card-root');
  fit.style.transform = '';
  const pad = 40;
  const scale = Math.min((frame.clientWidth - pad * 2) / root.offsetWidth, (frame.clientHeight - pad * 2) / root.offsetHeight, 2);
  const x = (frame.clientWidth - root.offsetWidth * scale) / 2;
  const y = (frame.clientHeight - root.offsetHeight * scale) / 2;
  fit.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
}

// Attend le chargement des images sans écraser leur propre onerror (repli sur une autre source).
export const waitImages = (root) => Promise.all([...root.querySelectorAll('img')].map((img) => (img.complete ? null : new Promise((r) => {
  img.addEventListener('load', r, { once: true });
  img.addEventListener('error', () => setTimeout(r, 1500), { once: true });
}))));
