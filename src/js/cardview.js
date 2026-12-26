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

// Même ordre que le site et le message Discord : ELO FACEIT, rang Valorant, rang Solo/Duo.
export const CARD_GAMES = [
  {
    key: 'cs', title: 'CS2',
    players: (d) => (d.players ?? []).map((p) => ({ ...p, pic: p.avatar })),
    score: (p) => (p.faceit?.level && p.faceit?.elo ? p.faceit.elo : null),
    cells: (p) => `<td class="c-main"><span class="c-rank">${faceitBadge(p.faceit.level, 22)}<b>${fmt(p.faceit.elo)}</b></span></td>
      <td class="c-side">${p.leetify?.premier ? premierBadge(p.leetify.premier, premierColor(p.leetify.premier)) : '<span class="muted">—</span>'}</td>`,
    head: '<th>FACEIT</th><th>Premier</th>',
  },
  {
    key: 'valorant', title: 'Valorant',
    players: (d) => (d.valorant?.players ?? []).map((p) => ({ ...p, pic: p.card })),
    score: (p) => (p.mmr?.tier ? p.mmr.elo ?? p.mmr.tier * 100 + (p.mmr.rr ?? 0) : null),
    cells: (p, base) => `<td class="c-main"><span class="c-rank"><img class="rank-img" src="${base}valorant-tiers/${p.mmr.tier}.png" alt="" width="24" height="24" onerror="this.remove()"><b style="color:${valColor(p.mmr.tier)}">${esc(p.mmr.tierName ?? '')}</b></span></td>
      <td class="c-side"><b>${p.mmr.rr ?? 0}</b> <span class="muted">RR</span></td>`,
    head: '<th>Rang</th><th>RR</th>',
  },
  {
    key: 'lol', title: 'League of Legends',
    players: (d) => (d.lol?.players ?? []).map((p) => ({ ...p, pic: p.avatar })),
    score: (p) => (p.solo ? LOL_TIERS.indexOf(p.solo.tier) * 400 + (LOL_DIVS[p.solo.division] ?? 0) * 100 + (p.solo.lp ?? 0) : null),
    cells: (p) => {
      const t = cap(p.solo.tier);
      const name = LOL_TIERS.indexOf(p.solo.tier) >= 7 ? t : `${t} ${p.solo.division ?? ''}`.trim();
      return `<td class="c-main"><span class="c-rank"><img class="rank-img" src="img/lol/${p.solo.tier}.png" alt="" style="height:24px;width:auto"><b style="color:${LOL_COLORS[p.solo.tier]}">${name}</b></span></td>
        <td class="c-side"><b>${p.solo.lp}</b> <span class="muted">LP</span></td>`;
    },
    head: '<th>Solo/Duo</th><th>LP</th>',
  },
];

function table(game, data, { top, arrows, base }) {
  const rows = game.players(data)
    .map((p) => ({ p, score: game.score(p) }))
    .filter((x) => x.score != null)
    .sort((a, b) => b.score - a.score);
  if (!rows.length) return '';
  const before = arrows ? data.discord?.positions?.[game.key] : null;
  const hasBefore = before && Object.keys(before).length;
  const body = rows.slice(0, top).map(({ p }, i) => {
    const pos = i + 1;
    const was = before?.[p.id];
    const move = !hasBefore ? '' : was == null ? '<span class="accent">NEW</span>' : was > pos ? `<span class="up">▲${was - pos}</span>` : was < pos ? `<span class="down">▼${pos - was}</span>` : '';
    return `<tr>
      <td class="c-pos ${pos <= 3 ? 'accent' : 'muted'}">${pos}</td>
      <td class="c-who"><span class="who-in">${avatarImg(p, localImg(data, base, p.pic), 26)}<span class="truncate">${esc(p.name)}</span></span></td>
      ${game.cells(p, base)}
      <td class="c-move">${move}</td>
    </tr>`;
  }).join('');
  return `<section class="window card-win" name="${esc(game.title)}">
    <div class="sunken"><table class="card-table">
      <colgroup><col style="width:26px"><col><col style="width:128px"><col style="width:70px"><col style="width:32px"></colgroup>
      <thead><tr><th>#</th><th class="c-who">Joueur</th>${game.head}<th></th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>
    <p class="card-count muted">${rows.length} joueurs classés</p>
  </section>`;
}

export function defaultSubtitle(data, now = new Date()) {
  const tz = data.timezone ?? 'Europe/Zurich';
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(now));
  const date = new Intl.DateTimeFormat('fr-FR', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now);
  const time = new Intl.DateTimeFormat('fr-FR', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(now);
  return hour >= 19 && hour < 22 ? `Classement du soir · ${date}` : `Classement · ${date}, ${time}`;
}

// opts : games (clés), top, arrows, layout ('wide' | 'tall'), title, subtitle, base (dossier des données)
export function renderCard(data, opts = {}) {
  const { games = ['cs', 'valorant', 'lol'], top = 10, arrows = true, layout = 'wide', base = 'data/' } = opts;
  const title = opts.title || 'TRAPHOUSE';
  const subtitle = opts.subtitle || defaultSubtitle(data);
  const tables = CARD_GAMES.filter((g) => games.includes(g.key)).map((g) => table(g, data, { top, arrows, base })).filter(Boolean);
  const cols = layout === 'tall' ? 1 : Math.max(1, tables.length);
  return `<div class="card-root ${layout === 'tall' ? 'tall' : 'wide'}" style="--cols:${cols}">
    <header class="card-head">
      <img src="icon-64.png" alt="" width="40" height="40">
      <div><h1>${esc(title)}</h1><p class="muted">${esc(subtitle)}</p></div>
    </header>
    <div class="card-grid">${tables.join('') || '<p class="muted">Aucun classement à afficher.</p>'}</div>
  </div>`;
}

export const waitImages = (root) => Promise.all([...root.querySelectorAll('img')].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))));
