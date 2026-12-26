// Visuel des classements (top N de chaque jeu) dans le style du site.
// Utilisé par card.html (capture postée sur Discord à 20:00) et par l'onglet « Images » du site.
import { esc, faceitBadge, fmt, premierBadge } from './ui.js';
import { premierColor } from './ranks.js';

const LOL_TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
const LOL_COLORS = { IRON: '#8a8a8a', BRONZE: '#b0764b', SILVER: '#aab4c0', GOLD: '#e5b84c', PLATINUM: '#4fb8a8', EMERALD: '#3fc36b', DIAMOND: '#6f8cff', MASTER: '#c45cff', GRANDMASTER: '#ff5555', CHALLENGER: '#f4d27a' };
const LOL_DIVS = { IV: 0, III: 1, II: 2, I: 3 };
const VAL_COLORS = ['#8a8a8a', '#b0764b', '#aab4c0', '#e5b84c', '#4fb8c8', '#c084fc', '#3fc36b', '#e0566b', '#fff1a8'];
const valColor = (tier) => VAL_COLORS[Math.min(8, Math.max(0, Math.floor((tier - 3) / 3)))];
const cap = (s) => s.charAt(0) + s.slice(1).toLowerCase();

// Image servie par le site (copiée par le workflow) quand elle existe : indispensable pour l'export PNG.
export const localImg = (data, base, url) => (url && data.mirror?.[url] ? base + data.mirror[url] : url);

function avatarImg(p, url, size) {
  const style = `width:${size}px;height:${size}px`;
  if (url) return `<img src="${esc(url)}" alt="" class="avatar" style="${style}">`;
  const initials = p.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return `<span class="avatar" style="${style};font-size:${Math.round(size * 0.4)}px">${esc(initials)}</span>`;
}

const two = (v) => v.toFixed(2).replace('.', ',');
const signed2 = (v) => `${v > 0 ? '+' : ''}${two(v)}`;
const lolScore = (q) => (q ? LOL_TIERS.indexOf(q.tier) * 400 + (LOL_DIVS[q.division] ?? 0) * 100 + (q.lp ?? 0) : null);
const lolName = (q) => { const t = cap(q.tier); return LOL_TIERS.indexOf(q.tier) >= 7 ? t : `${t} ${q.division ?? ''}`.trim(); };
const lolRank = (q) => `<span class="c-rank"><img class="rank-img" src="img/lol/${q.tier}.png" alt="" style="height:24px;width:auto"><b style="color:${LOL_COLORS[q.tier]}">${lolName(q)}</b></span>`;
const valRank = (p, base) => `<span class="c-rank"><img class="rank-img" src="${base}valorant-tiers/${p.mmr.tier}.png" alt="" width="24" height="24" data-remote="https://media.valorant-api.com/competitivetiers/03621f52-342b-cf4e-4f86-9350a49c6d04/${p.mmr.tier}/largeicon.png" onerror="if(this.dataset.remote){this.src=this.dataset.remote;this.dataset.remote=''}else{this.remove()}"><b style="color:${valColor(p.mmr.tier)}">${esc(p.mmr.tierName ?? '')}</b></span>`;
const ratio = (v, good = 1) => `<b class="${v >= good ? 'up' : 'down'}">${two(v)}</b>`;
const pct = (v) => `<b class="${v >= 50 ? 'up' : 'down'}">${v} %</b>`;

// Chaque jeu : colonne principale (le rang), colonne secondaire par défaut, et les colonnes de tri possibles.
// Trier sur une autre colonne l'affiche à la place de la colonne secondaire.
export const CARD_GAMES = [
  {
    key: 'cs', title: 'CS2',
    players: (d) => (d.players ?? []).map((p) => ({ ...p, pic: p.avatar })),
    main: { label: 'FACEIT', cell: (p) => (p.faceit?.level && p.faceit?.elo ? `<span class="c-rank">${faceitBadge(p.faceit.level, 22)}<b>${fmt(p.faceit.elo)}</b></span>` : '<span class="muted">—</span>') },
    side: 'premier',
    sorts: {
      elo: { label: 'ELO FACEIT', value: (p) => (p.faceit?.level && p.faceit?.elo ? p.faceit.elo : null) },
      premier: { label: 'Premier', value: (p) => p.leetify?.premier ?? null, cell: (p, v) => premierBadge(v, premierColor(v)) },
      frating: { label: 'FACEIT Rating', head: 'F. Rating', value: (p) => (typeof p.faceit?.rating === 'number' ? p.faceit.rating : null), cell: (p, v) => ratio(v) },
      leetify: { label: 'Rating Leetify', head: 'Leetify', value: (p) => (typeof p.leetify?.leetify === 'number' ? p.leetify.leetify : null), cell: (p, v) => `<b class="${v >= 0 ? 'up' : 'down'}">${signed2(v)}</b>` },
      kd: { label: 'K/D', value: (p) => p.perf?.all?.kd ?? null, cell: (p, v) => ratio(v) },
      avg: { label: 'L. Rating (moyenne des matchs)', head: 'L. Rating', value: (p) => (typeof p.leetify?.avgRating === 'number' ? (Math.abs(p.leetify.avgRating) <= 1 ? p.leetify.avgRating * 100 : p.leetify.avgRating) : null), cell: (p, v) => `<b class="${v >= 0 ? 'up' : 'down'}">${signed2(v)}</b>` },
    },
  },
  {
    key: 'valorant', title: 'Valorant',
    players: (d) => (d.valorant?.players ?? []).map((p) => ({ ...p, pic: p.card })),
    main: { label: 'Rang', cell: (p, base) => (p.mmr?.tier ? valRank(p, base) : '<span class="muted">—</span>') },
    side: 'rr',
    sorts: {
      elo: { label: 'Rang', value: (p) => (p.mmr?.tier ? p.mmr.elo ?? p.mmr.tier * 100 + (p.mmr.rr ?? 0) : null) },
      rr: { label: 'RR', value: (p) => (p.mmr?.tier ? p.mmr.rr ?? 0 : null), cell: (p, v) => `<b>${v}</b> <span class="muted">RR</span>`, sortable: false },
      kd: { label: 'K/D', value: (p) => p.stats?.kd ?? null, cell: (p, v) => ratio(v) },
      winrate: { label: 'Victoires', head: 'Vict.', value: (p) => p.stats?.winrate ?? null, cell: (p, v) => pct(v) },
    },
  },
  {
    key: 'lol', title: 'League of Legends',
    players: (d) => (d.lol?.players ?? []).map((p) => ({ ...p, pic: p.avatar })),
    main: { label: 'Solo/Duo', cell: (p) => (p.solo ? lolRank(p.solo) : '<span class="muted">—</span>') },
    side: 'lp',
    sorts: {
      solo: { label: 'Solo/Duo', value: (p) => lolScore(p.solo) },
      lp: { label: 'LP', value: (p) => (p.solo ? p.solo.lp : null), cell: (p, v) => `<b>${v}</b> <span class="muted">LP</span>`, sortable: false },
      flex: { label: 'Flex', value: (p) => lolScore(p.flex), cell: (p) => `<span class="text-[12px]">${lolName(p.flex)}</span>` },
      winrate: { label: 'Victoires Solo/Duo', head: 'Vict.', value: (p) => (p.solo && p.solo.wins + p.solo.losses ? Math.round((p.solo.wins / (p.solo.wins + p.solo.losses)) * 100) : null), cell: (p, v) => pct(v) },
    },
  },
];

const defaultSort = (g) => Object.keys(g.sorts)[0];

function table(game, data, { top, arrows, base, sort }) {
  const key = game.sorts[sort] && game.sorts[sort].sortable !== false ? sort : defaultSort(game);
  const metric = game.sorts[key];
  const sideKey = key === defaultSort(game) ? game.side : key;
  const side = game.sorts[sideKey];
  const rows = game.players(data)
    .map((p) => ({ p, score: metric.value(p) }))
    .filter((x) => x.score != null)
    .sort((a, b) => b.score - a.score);
  if (!rows.length) return '';
  // Les flèches comparent aux places du classement par défaut : seulement sans tri personnalisé.
  const before = arrows && key === defaultSort(game) ? data.discord?.positions?.[game.key] : null;
  const hasBefore = before && Object.keys(before).length;
  const body = rows.slice(0, top).map(({ p }, i) => {
    const pos = i + 1;
    const was = before?.[p.id];
    const move = !hasBefore ? '' : was == null ? '<span class="accent">NEW</span>' : was > pos ? `<span class="up">▲${was - pos}</span>` : was < pos ? `<span class="down">▼${pos - was}</span>` : '';
    const sv = side.value(p);
    return `<tr>
      <td class="c-pos ${pos <= 3 ? 'accent' : 'muted'}">${pos}</td>
      <td class="c-who"><span class="who-in">${avatarImg(p, localImg(data, base, p.pic), 26)}<span class="truncate">${esc(p.name)}</span></span></td>
      <td class="c-main">${game.main.cell(p, base)}</td>
      <td class="c-side">${sv == null ? '<span class="muted">—</span>' : side.cell(p, sv)}</td>
      <td class="c-move">${move}</td>
    </tr>`;
  }).join('');
  return `<section class="window card-win" name="${esc(game.title)}">
    <div class="sunken"><table class="card-table">
      <colgroup><col style="width:30px"><col><col style="width:128px"><col style="width:${key === 'flex' ? 92 : 74}px"><col style="width:32px"></colgroup>
      <thead><tr><th>#</th><th class="c-who">Joueur</th><th>${game.main.label}</th><th class="${key !== defaultSort(game) ? 'accent' : ''}">${side.head ?? side.label}</th><th></th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>
    <p class="card-count muted">${key !== defaultSort(game) ? `Trié par ${metric.label} · ` : ''}${rows.length} joueurs classés</p>
  </section>`;
}

export function defaultSubtitle(data, now = new Date()) {
  const tz = data.timezone ?? 'Europe/Zurich';
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(now));
  const date = new Intl.DateTimeFormat('fr-FR', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now);
  const time = new Intl.DateTimeFormat('fr-FR', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(now);
  return hour >= 19 && hour < 22 ? `Classement du soir · ${date}` : `Classement · ${date}, ${time}`;
}

// opts : games (clés), top, arrows, layout ('wide' | 'tall'), title, subtitle, base (dossier des données),
// sort ({ cs: 'kd', … } : colonne de tri par jeu)
export function renderCard(data, opts = {}) {
  const { games = ['cs', 'valorant', 'lol'], top = 10, arrows = true, layout = 'wide', base = 'data/', sort = {} } = opts;
  const title = opts.title || 'TRAPHOUSE';
  const subtitle = opts.subtitle || defaultSubtitle(data);
  const tables = CARD_GAMES.filter((g) => games.includes(g.key)).map((g) => table(g, data, { top, arrows, base, sort: sort[g.key] })).filter(Boolean);
  const cols = layout === 'tall' ? 1 : Math.max(1, tables.length);
  return `<div class="card-root ${layout === 'tall' ? 'tall' : 'wide'}" style="--cols:${cols}">
    <header class="card-head">
      <img src="icon-64.png" alt="" width="40" height="40">
      <div><h1>${esc(title)}</h1><p class="muted">${esc(subtitle)}</p></div>
    </header>
    <div class="card-grid">${tables.join('') || '<p class="muted">Aucun classement à afficher.</p>'}</div>
  </div>`;
}

// Attend le chargement des images sans écraser leur propre onerror (repli sur une autre source).
export const waitImages = (root) => Promise.all([...root.querySelectorAll('img')].map((img) => (img.complete ? null : new Promise((r) => {
  img.addEventListener('load', r, { once: true });
  img.addEventListener('error', () => setTimeout(r, 1500), { once: true });
}))));
