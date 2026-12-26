// Image du classement posté sur Discord chaque jour à 20:00 : les top 10 CS2, Valorant et League of Legends
// dans le style du site. Le workflow « Classement Discord » ouvre cette page et en fait une capture.
// Les flèches comparent aux places du message précédent (latest.discord.positions, gardées par fetch.mjs).
import { avatar, esc, faceitBadge, fmt, premierBadge } from './ui.js';
import { premierColor } from './ranks.js';

const params = new URLSearchParams(location.search);
const BASE = params.has('demo') ? 'demo/' : 'data/';
const TOP = 10;

const LOL_TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
const LOL_COLORS = { IRON: '#8a8a8a', BRONZE: '#b0764b', SILVER: '#aab4c0', GOLD: '#e5b84c', PLATINUM: '#4fb8a8', EMERALD: '#3fc36b', DIAMOND: '#6f8cff', MASTER: '#c45cff', GRANDMASTER: '#ff5555', CHALLENGER: '#f4d27a' };
const LOL_DIVS = { IV: 0, III: 1, II: 2, I: 3 };
const VAL_COLORS = ['#8a8a8a', '#b0764b', '#aab4c0', '#e5b84c', '#4fb8c8', '#c084fc', '#3fc36b', '#e0566b', '#fff1a8'];
const valColor = (tier) => VAL_COLORS[Math.min(8, Math.max(0, Math.floor((tier - 3) / 3)))];
const cap = (s) => s.charAt(0) + s.slice(1).toLowerCase();

// Même ordre que le message Discord : ELO FACEIT, rang Valorant, rang Solo/Duo.
const GAMES = [
  {
    key: 'cs', title: 'CS2',
    players: (d) => d.players ?? [],
    score: (p) => (p.faceit?.level && p.faceit?.elo ? p.faceit.elo : null),
    cells: (p) => `<td class="c-main"><span class="c-rank">${faceitBadge(p.faceit.level, 22)}<b>${fmt(p.faceit.elo)}</b></span></td>
      <td class="c-side">${p.leetify?.premier ? premierBadge(p.leetify.premier, premierColor(p.leetify.premier)) : '<span class="muted">—</span>'}</td>`,
    head: '<th>FACEIT</th><th>Premier</th>',
  },
  {
    key: 'valorant', title: 'Valorant',
    players: (d) => (d.valorant?.players ?? []).map((p) => ({ ...p, avatar: p.card ?? null })),
    score: (p) => (p.mmr?.tier ? p.mmr.elo ?? p.mmr.tier * 100 + (p.mmr.rr ?? 0) : null),
    cells: (p) => `<td class="c-main"><span class="c-rank"><img class="rank-img" src="${BASE}valorant-tiers/${p.mmr.tier}.png" alt="" width="24" height="24" onerror="this.src='https://media.valorant-api.com/competitivetiers/03621f52-342b-cf4e-4f86-9350a49c6d04/${p.mmr.tier}/largeicon.png';this.onerror=null"><b style="color:${valColor(p.mmr.tier)}">${esc(p.mmr.tierName ?? '')}</b></span></td>
      <td class="c-side"><b>${p.mmr.rr ?? 0}</b> <span class="muted">RR</span></td>`,
    head: '<th>Rang</th><th>RR</th>',
  },
  {
    key: 'lol', title: 'League of Legends',
    players: (d) => d.lol?.players ?? [],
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

function table(game, data) {
  const rows = game.players(data)
    .map((p) => ({ p, score: game.score(p) }))
    .filter((x) => x.score != null)
    .sort((a, b) => b.score - a.score);
  if (!rows.length) return '';
  const before = data.discord?.positions?.[game.key];
  const hasBefore = before && Object.keys(before).length;
  const body = rows.slice(0, TOP).map(({ p }, i) => {
    const pos = i + 1;
    const was = before?.[p.id];
    const move = !hasBefore ? '' : was == null ? '<span class="accent">NEW</span>' : was > pos ? `<span class="up">▲${was - pos}</span>` : was < pos ? `<span class="down">▼${pos - was}</span>` : '';
    return `<tr>
      <td class="c-pos ${pos <= 3 ? 'accent' : 'muted'}">${pos}</td>
      <td class="c-who"><span class="who-in">${avatar(p, 26)}<span class="truncate">${esc(p.name)}</span></span></td>
      ${game.cells(p)}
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

const root = document.getElementById('card');
try {
  const res = await fetch(`${BASE}latest.json`, { cache: 'no-cache' });
  const data = await res.json();
  const tz = data.timezone ?? 'Europe/Zurich';
  // À l'heure prévue (20:00) : classement du soir. Lancé à la main à une autre heure : date et heure.
  const now = params.get('date') ? new Date(params.get('date')) : new Date();
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(now));
  const date = new Intl.DateTimeFormat('fr-FR', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now);
  const time = new Intl.DateTimeFormat('fr-FR', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(now);
  const day = hour >= 19 && hour < 22 ? `Classement du soir · ${date}` : `Classement · ${date}, ${time}`;
  const [cs, val, lol] = GAMES.map((g) => table(g, data));
  root.innerHTML = `<header class="card-head">
      <img src="icon-64.png" alt="" width="40" height="40">
      <div><h1>TRAPHOUSE</h1><p class="muted">${esc(day)}</p></div>
    </header>
    <div class="card-grid">${cs}${val}${lol}</div>`;
  // Le workflow attend ce signal (images chargées) avant la capture.
  await Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))));
  document.body.dataset.ready = '1';
} catch (e) {
  root.textContent = `Erreur : ${e.message}`;
  document.body.dataset.ready = 'error';
}
