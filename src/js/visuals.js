// Visuels du générateur d'images (en plus des classements) : carte joueur, face-à-face, récap du mois,
// maps, records, séries en cours, progression de saison. Chaque fonction renvoie le HTML du visuel.
//
// ctx = { data (latest.json), series (series.json), base (dossier des données),
//         rows(game, id) : lignes d'archive du joueur sur la période choisie,
//         range : { from, to, label } }
// Ligne d'archive : [clé, date (s), mode, résultat, kills, morts, ADR/ACS/CS, rating ×100 (KDA ×100 en LoL), 4K, aces, map/champion]
import { esc, faceitBadge, fmt, mmBadge, premierBadge, wingmanBadge } from './ui.js';
import { mmName, premierColor } from './ranks.js';
import { avatarImg, localImg, lolRank, pct, ratio, signed2, two, valRank, wrapCard } from './cardview.js';

export const GAME_TITLE = { cs: 'Counter-Strike 2', valorant: 'Valorant', lol: 'League of Legends', deadlock: 'Deadlock' };
export const DL_RANKS = ['Obscurus', 'Initiate', 'Seeker', 'Alchemist', 'Arcanist', 'Ritualist', 'Emissary', 'Archon', 'Oracle', 'Phantom', 'Ascendant', 'Eternus'];
const LOL_TIERS = ['Fer', 'Bronze', 'Argent', 'Or', 'Platine', 'Émeraude', 'Diamant', 'Maître', 'Grand Maître', 'Challenger'];
const LOL_KEYS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
const LOL_DIV = { IV: 0, III: 1, II: 2, I: 3 };

// Rang sous forme de nombre (même calcul que l'historique quotidien de fetch.mjs) et son libellé.
export const RANK_SCORE = {
  elo: (p) => (p.faceit?.level ? p.faceit.elo : null),
  premier: (p) => p.leetify?.premier ?? null,
  valorant: (p) => (p.mmr?.tier ? p.mmr.elo ?? p.mmr.tier * 100 + (p.mmr.rr ?? 0) : null),
  lol: (p) => (p.solo ? Math.min(7, LOL_KEYS.indexOf(p.solo.tier)) * 400 + (LOL_KEYS.indexOf(p.solo.tier) >= 7 ? 0 : (LOL_DIV[p.solo.division] ?? 0) * 100) + (p.solo.lp ?? 0) : null),
  deadlock: (p) => p.rank?.badge ?? null,
};
export const RANK_LABEL = {
  elo: (v) => fmt(v), premier: (v) => fmt(v), valorant: (v) => fmt(v),
  lol: (v) => { if (v >= 2800) return `Maître+ ${fmt(v - 2800)} LP`; const t = Math.max(0, Math.floor(v / 400)); return `${LOL_TIERS[t]} ${['IV', 'III', 'II', 'I'][Math.max(0, Math.min(3, Math.floor((v % 400) / 100)))]}`; },
  deadlock: (v) => `${DL_RANKS[Math.floor(v / 10)] ?? '?'} ${v % 10 || ''}`.trim(),
};
export const RANK_UNIT = { elo: 'ELO', premier: '', valorant: 'RR', lol: 'LP', deadlock: 'crans' };
export const METRIC_TITLE = { elo: 'ELO FACEIT', premier: 'Premier', valorant: 'Valorant', lol: 'League of Legends (Solo/Duo)', deadlock: 'Deadlock' };
const squash = (x) => String(x ?? '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const day = (s) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(new Date(s * 1000));
const muted = '<span class="muted">—</span>';

// Joueurs d'un jeu, avec la photo à utiliser.
export function peopleOf(data, game) {
  if (game === 'cs') return (data.players ?? []).map((p) => ({ ...p, pic: p.avatar }));
  if (game === 'valorant') return (data.valorant?.players ?? []).map((p) => ({ ...p, pic: p.card }));
  if (game === 'deadlock') {
    const steam = new Map((data.players ?? []).map((p) => [p.steam64, p]));
    return (data.deadlock?.players ?? []).filter((p) => p.rank).map((p) => ({ ...p, pic: steam.get(p.steam64)?.avatar ?? null }));
  }
  return (data.lol?.players ?? []).map((p) => ({ ...p, pic: p.avatar }));
}

// Stats d'une liste de lignes d'archive.
export function stats(rows, game = 'cs') {
  const n = rows.length;
  const wins = rows.filter((r) => r[3] === 'W').length;
  const kd = rows.filter((r) => r[4] != null && r[5] != null);
  const deaths = kd.reduce((a, r) => a + r[5], 0);
  const avg = (i, div = 1) => { const v = rows.filter((r) => r[i] != null); return v.length ? v.reduce((a, r) => a + r[i], 0) / v.length / div : null; };
  return {
    games: n, wins, losses: rows.filter((r) => r[3] === 'L').length,
    winrate: n ? Math.round((wins / n) * 100) : null,
    kd: kd.length && deaths ? kd.reduce((a, r) => a + r[4], 0) / deaths : null,
    third: avg(6),
    rating: avg(7, 100),
    k4: rows.reduce((a, r) => a + (r[8] ?? 0), 0),
    aces: rows.reduce((a, r) => a + (r[9] ?? 0), 0),
    game,
  };
}

const THIRD = { cs: 'ADR', valorant: 'ACS', lol: 'CS', deadlock: null };
const RATING = { cs: 'Rating', valorant: null, lol: 'KDA', deadlock: 'KDA' };
const ACE = { cs: 'Aces', valorant: null, lol: 'Pentakills', deadlock: null };
const K4 = { cs: '4K', lol: 'Quadrakills' };
const ratingCell = (v, game) => (v == null ? muted : game !== 'cs' ? `<b>${two(v)}</b>` : `<b class="${v >= 0 ? 'up' : 'down'}">${signed2(v)}</b>`);
const ratingText = (v, game) => (game === 'cs' ? signed2(v) : two(v));
const av = (ctx, p, size) => avatarImg(p, localImg(ctx.data, ctx.base, p.pic ?? p.avatar), size);
const box = (title, inner, cls = '') => `<section class="window card-win ${cls}" name="${esc(title)}">${inner}</section>`;
const tile = (label, value, sub = '') => `<div class="v-tile"><span class="v-label">${label}</span><span class="v-value">${value}</span>${sub ? `<span class="v-sub">${sub}</span>` : ''}</div>`;
const dots = (rows) => `<span class="v-dots">${rows.slice(0, 10).reverse().map((r) => `<i class="d-${r[3] || 'X'}"></i>`).join('')}</span>`;

// Même personne dans un autre jeu : même compte Steam, sinon même pseudo.
function sameIn(ctx, game, ref) {
  const list = peopleOf(ctx.data, game);
  return (ref.steam64 && list.find((p) => p.steam64 === ref.steam64)) || list.find((p) => squash(p.name) === squash(ref.name)) || null;
}
const dlRank = (ctx, r) => `<span class="c-rank">${r.image ? `<img src="${esc(localImg(ctx.data, ctx.base, r.image))}" alt="" width="30" height="30" style="object-fit:contain">` : ''}<b>${esc(r.name)}</b></span>`;

// Tuiles « Rangs » : tous les jeux où on retrouve la personne.
function rankTiles(ctx, ref, game) {
  const cs = game === 'cs' ? ref : sameIn(ctx, 'cs', ref);
  const val = game === 'valorant' ? ref : sameIn(ctx, 'valorant', ref);
  const lol = game === 'lol' ? ref : sameIn(ctx, 'lol', ref);
  const dl = game === 'deadlock' ? ref : sameIn(ctx, 'deadlock', ref);
  const csTiles = cs ? [
    cs.faceit?.level && cs.faceit?.elo ? tile('FACEIT', `<span class="c-rank">${faceitBadge(cs.faceit.level, 30)}<b class="v-big">${fmt(cs.faceit.elo)}</b></span>`) : '',
    cs.leetify?.premier ? tile('Premier', premierBadge(cs.leetify.premier, premierColor(cs.leetify.premier), 'big')) : '',
    cs.leetify?.mmBest?.rank ? tile('Compétitif', mmBadge(cs.leetify.mmBest.rank, mmName(cs.leetify.mmBest.rank), 30)) : '',
    cs.leetify?.wingman ? tile('Wingman', wingmanBadge(cs.leetify.wingman, mmName(cs.leetify.wingman), 30)) : '',
  ] : [];
  const others = [
    val?.mmr?.tier ? tile('Valorant', valRank(val.mmr.tier, val.mmr.tierName, ctx.base), `${val.mmr.rr ?? 0} RR`) : '',
    lol?.solo ? tile('League of Legends', lolRank(lol.solo), `${lol.solo.lp} LP`) : '',
    dl?.rank ? tile('Deadlock', dlRank(ctx, dl.rank)) : '',
  ];
  // Le jeu choisi passe en premier.
  const first = { cs: csTiles, valorant: [others[0]], lol: [others[1]], deadlock: [others[2]] }[game];
  const rest = [...csTiles, ...others].filter((t) => !first.includes(t));
  return [...first, ...rest].filter(Boolean).join('');
}

// Tuiles de stats d'un jeu.
function statTiles(s, game) {
  return [
    tile('Matchs', `<b class="v-big">${s.games}</b>`, `${s.wins} V · ${s.losses} D`),
    tile('Victoires', s.winrate == null ? muted : pct(s.winrate)),
    tile('K/D', s.kd == null ? muted : ratio(s.kd)),
    THIRD[game] ? tile(game === 'lol' ? 'CS moyen' : THIRD[game], s.third == null ? muted : `<b>${Math.round(s.third)}</b>`) : '',
    RATING[game] ? tile(RATING[game], ratingCell(s.rating, game)) : '',
    ACE[game] ? tile(`${ACE[game]} · ${K4[game]}`, `<b>${s.aces}</b> · <b>${s.k4}</b>`) : '',
  ].filter(Boolean).join('');
}

// ——— Carte joueur ———
export function playerCard(ctx, opts) {
  const game = opts.game ?? 'cs';
  const list = peopleOf(ctx.data, game);
  const me = list.find((p) => p.id === opts.player) ?? list[0];
  if (!me) return wrapCard('<p class="muted">Aucun joueur pour ce jeu.</p>', opts);
  const rows = ctx.rows(game, me.id);
  const s = stats(rows, game);
  const ranks = rankTiles(ctx, me, game);
  const inner = `<div class="v-player">
    <div class="v-id">${av(ctx, me, 96)}<div><h2>${esc(me.name)}</h2><p class="muted">Membre TRAPHOUSE</p>${dots(rows)}</div></div>
    ${box('Rangs', `<div class="v-tiles">${ranks || '<p class="muted">Aucun rang.</p>'}</div>`)}
    ${box(`${GAME_TITLE[game]} · ${ctx.range.label || 'tout le suivi'}`, s.games ? `<div class="v-tiles">${statTiles(s, game)}</div>` : '<p class="muted">Pas de match sur la période.</p>')}
  </div>`;
  return wrapCard(inner, { ...opts, subtitle: opts.subtitle || `Carte joueur · ${GAME_TITLE[game]}` });
}

// ——— Face-à-face ———
export function versus(ctx, opts) {
  const game = opts.game ?? 'cs';
  const all = peopleOf(ctx.data, game);
  const a = all.find((p) => p.id === opts.a) ?? all[0];
  const b = all.find((p) => p.id === opts.b && p.id !== a?.id) ?? all.find((p) => p.id !== a?.id);
  if (!a || !b) return wrapCard('<p class="muted">Il faut deux joueurs.</p>', opts);
  const sa = stats(ctx.rows(game, a.id), game), sb = stats(ctx.rows(game, b.id), game);
  const head = {
    cs: [
      ['ELO FACEIT', RANK_SCORE.elo(a), RANK_SCORE.elo(b), fmt],
      ['Premier', RANK_SCORE.premier(a), RANK_SCORE.premier(b), fmt],
      ['Rating Leetify (profil)', a.leetify?.leetify ?? null, b.leetify?.leetify ?? null, signed2],
    ],
    valorant: [['Rang', RANK_SCORE.valorant(a), RANK_SCORE.valorant(b), (v) => (v === RANK_SCORE.valorant(a) ? a : b).mmr?.tierName ?? fmt(v)]],
    lol: [['Rang Solo/Duo', RANK_SCORE.lol(a), RANK_SCORE.lol(b), (v) => { const p = v === RANK_SCORE.lol(a) ? a : b; return `${RANK_LABEL.lol(v)}${p.solo?.lp != null ? ` · ${p.solo.lp} LP` : ''}`; }]],
    deadlock: [['Rang', RANK_SCORE.deadlock(a), RANK_SCORE.deadlock(b), (v) => (v === RANK_SCORE.deadlock(a) ? a : b).rank?.name ?? RANK_LABEL.deadlock(v)]],
  }[game];
  const lines = [
    ...head,
    ['Matchs', sa.games, sb.games, (v) => String(v)],
    ['Victoires', sa.winrate, sb.winrate, (v) => `${v} %`],
    ['K/D', sa.kd, sb.kd, two],
    ...(THIRD[game] ? [[game === 'lol' ? 'CS moyen' : THIRD[game], sa.third, sb.third, (v) => String(Math.round(v))]] : []),
    ...(RATING[game] ? [[game === 'cs' ? 'Rating moyen' : 'KDA moyen', sa.rating, sb.rating, (v) => ratingText(v, game)]] : []),
    ...(ACE[game] ? [[ACE[game], sa.aces, sb.aces, (v) => String(v)]] : []),
  ];
  let wa = 0, wb = 0;
  const rows = lines.map(([label, va, vb, f]) => {
    const win = va != null && vb != null && va !== vb ? (va > vb ? 'a' : 'b') : null;
    if (win === 'a') wa++; else if (win === 'b') wb++;
    return `<tr><td class="vs-a ${win === 'a' ? 'vs-win' : ''}">${va == null ? '—' : f(va)}</td><td class="vs-l">${label}</td><td class="vs-b ${win === 'b' ? 'vs-win' : ''}">${vb == null ? '—' : f(vb)}</td></tr>`;
  }).join('');
  const inner = box(`Face-à-face ${GAME_TITLE[game]} · ${ctx.range.label || 'tout le suivi'}`, `<div class="vs">
      <div class="vs-head">${av(ctx, a, 72)}<b>${esc(a.name)}</b><span class="vs-score ${wa > wb ? 'up' : ''}">${wa}</span></div>
      <div class="vs-mid">VS</div>
      <div class="vs-head">${av(ctx, b, 72)}<b>${esc(b.name)}</b><span class="vs-score ${wb > wa ? 'up' : ''}">${wb}</span></div>
    </div>
    <div class="sunken"><table class="vs-table"><tbody>${rows}</tbody></table></div>`);
  return wrapCard(inner, { ...opts, subtitle: opts.subtitle || `${a.name} contre ${b.name}` });
}

// ——— Séries de matchs pour un jeu, triées du plus récent au plus ancien ———
const streakOf = (rows) => {
  const res = rows[0]?.[3];
  if (res !== 'W' && res !== 'L') return { res: null, n: 0 };
  let n = 0;
  for (const r of rows) { if (r[3] !== res) break; n++; }
  return { res, n };
};
const longestWin = (rows) => {
  let best = 0, cur = 0;
  for (const r of [...rows].reverse()) { cur = r[3] === 'W' ? cur + 1 : 0; best = Math.max(best, cur); }
  return best;
};

// Meilleur stack Counter-Strike 2 sur la période (toutes tailles, 3 matchs ensemble minimum).
export function topStack(ctx, game = 'cs') {
  const people = new Map(peopleOf(ctx.data, game).map((p) => [p.id, p]));
  const byKey = new Map();
  for (const id of people.keys()) for (const r of ctx.rows(game, id)) byKey.set(r[0], [...(byKey.get(r[0]) ?? []), [id, r]]);
  const stacks = new Map();
  for (const members of byKey.values()) {
    if (members.length < 2) continue;
    const ids = members.map(([id]) => id).sort();
    const st = stacks.get(ids.join('+')) ?? { ids, games: 0, wins: 0, losses: 0 };
    st.games++;
    if (members[0][1][3] === 'W') st.wins++; else if (members[0][1][3] === 'L') st.losses++;
    stacks.set(ids.join('+'), st);
  }
  return [...stacks.values()].filter((st) => st.games >= 3)
    .map((st) => ({ ...st, players: st.ids.map((id) => people.get(id)), winrate: Math.round((st.wins / st.games) * 100) }))
    .sort((a, b) => b.winrate - a.winrate || b.games - a.games)[0] ?? null;
}

// ——— Récap du mois ———
// opts.game : 'all' (Counter-Strike 2 en détail + le plus de matchs dans chaque jeu) ou un seul jeu.
export function recap(ctx, opts) {
  const game = opts.game ?? 'all';
  const tiles = [];
  const add = (label, p, value, sub) => p && tiles.push(`<div class="rc-tile">${av(ctx, p, 44)}<div><span class="v-label">${label}</span><b>${esc(p.name)}</b><span class="rc-val">${value}</span>${sub ? `<span class="v-sub">${sub}</span>` : ''}</div></div>`);
  const best = (list, f) => list.map((p) => ({ p, v: f(p) })).filter((x) => x.v != null && x.v > 0).sort((a, b) => b.v - a.v)[0];

  // Montées de rang : écart entre le début et la fin de la période (historique quotidien).
  const dates = ctx.series?.dates ?? [];
  const fromKey = new Date(ctx.range.from).toISOString().slice(0, 10);
  const toKey = new Date(ctx.range.to ?? Date.now()).toISOString().slice(0, 10);
  const i0 = dates.findIndex((d) => d >= fromKey);
  let i1 = dates.length - 1; while (i1 > 0 && dates[i1] > toKey) i1--;
  const gain = (p, m) => {
    const s = seriesOf(ctx, m, p.id);
    if (!s || i0 < 0) return null;
    const first = s.slice(i0, i1 + 1).find((v) => v != null);
    const last = [...s.slice(i0, i1 + 1)].reverse().find((v) => v != null);
    return first != null && last != null ? last - first : null;
  };
  const one = game === 'all' ? 'cs' : game;
  const people = peopleOf(ctx.data, one);
  const climb = (m, label) => { const g = best(peopleOf(ctx.data, m === 'elo' || m === 'premier' ? 'cs' : m), (p) => gain(p, m)); if (g) add(label, g.p, `+${fmt(g.v)}${RANK_UNIT[m] ? ` ${RANK_UNIT[m]}` : ''}`); };
  if (one === 'cs') { climb('elo', 'Plus grosse montée FACEIT'); climb('premier', 'Plus grosse montée Premier'); }
  else climb(one, `Plus grosse montée ${GAME_TITLE[one]}`);

  for (const g of game === 'all' ? ['cs', 'valorant', 'lol', 'deadlock'] : [one]) {
    const m = best(peopleOf(ctx.data, g), (p) => ctx.rows(g, p.id).length);
    if (m) add(game === 'all' ? `Le plus de matchs · ${GAME_TITLE[g]}` : 'Le plus de matchs', m.p, `${m.v} match${m.v > 1 ? 's' : ''}`);
  }
  // Meilleur match : rating Leetify (CS2), ACS (Valorant), KDA (LoL, Deadlock).
  const col = one === 'valorant' ? 6 : 7;
  let top = null;
  for (const p of people) for (const r of ctx.rows(one, p.id)) if (r[col] != null && (!top || r[col] > top.r[col])) top = { p, r };
  if (top) {
    const v = top.r[col];
    const txt = one === 'cs' ? `${signed2(v / 100)} de rating` : one === 'valorant' ? `${Math.round(v)} ACS` : `${two(v / 100)} de KDA`;
    add('Meilleur match', top.p, txt, `${top.r[4] ?? '?'}/${top.r[5] ?? '?'}${top.r[10] ? ` ${one === 'lol' ? 'avec' : 'sur'} ${esc(top.r[10])}` : ''} · ${day(top.r[1])}`);
  }
  if (ACE[one]) {
    const aces = best(people, (p) => stats(ctx.rows(one, p.id)).aces);
    if (aces) add(`Le plus de ${ACE[one].toLowerCase()}`, aces.p, `${aces.v}`);
  }
  const streak = best(people, (p) => longestWin(ctx.rows(one, p.id)));
  if (streak && streak.v >= 3) add('Plus longue série de victoires', streak.p, `${streak.v} victoires d’affilée`);
  // Le plus en forme : rating moyen en CS2, % de victoires ailleurs (5 matchs minimum).
  const pool = people.map((p) => ({ p, s: stats(ctx.rows(one, p.id), one) })).filter((x) => x.s.games >= 5);
  const form = one === 'cs' ? pool.filter((x) => x.s.rating != null).sort((a, b) => b.s.rating - a.s.rating)[0] : pool.sort((a, b) => b.s.winrate - a.s.winrate || b.s.games - a.s.games)[0];
  if (form) add('Le plus en forme', form.p, one === 'cs' ? `${signed2(form.s.rating)} de rating moyen` : `${form.s.winrate} % de victoires`, `${form.s.games} matchs`);
  const bestStack = (one === 'cs' ? opts.bestStack : null) ?? topStack(ctx, one);
  if (bestStack) tiles.push(`<div class="rc-tile rc-wide"><span class="stack">${bestStack.players.map((p) => av(ctx, p, 36)).join('')}</span><div><span class="v-label">Meilleur stack</span><b>${esc(bestStack.players.map((p) => p.name).join(' · '))}</b><span class="rc-val">${bestStack.winrate} % de victoires</span><span class="v-sub">${bestStack.wins} V · ${bestStack.losses} D</span></div></div>`);

  const what = game === 'all' ? '' : ` ${GAME_TITLE[game]}`;
  const inner = box(`Récap${what} · ${ctx.range.label}`, tiles.length ? `<div class="rc">${tiles.join('')}</div>` : '<p class="muted">Pas assez de matchs sur la période.</p>');
  return wrapCard(inner, { ...opts, subtitle: opts.subtitle || `Récap${what} · ${ctx.range.label}` });
}

// Historique quotidien d'un rang : ELO FACEIT / Premier (players) ou autres jeux (games).
const seriesOf = (ctx, metric, id) => (metric === 'elo' || metric === 'premier' || metric === 'mm' ? ctx.series?.players?.[id]?.[metric] : ctx.series?.games?.[metric]?.[id]) ?? null;

// ——— Maps (ou champions en LoL) ———
export function maps(ctx, opts) {
  const game = opts.game ?? 'cs';
  const seen = new Map();
  for (const p of peopleOf(ctx.data, game)) for (const r of ctx.rows(game, p.id)) {
    if (!r[10]) continue;
    const e = seen.get(r[0]) ?? { map: r[10], res: r[3], players: new Set() };
    e.players.add(p.name);
    seen.set(r[0], e);
  }
  const byMap = new Map();
  for (const e of seen.values()) {
    const m = byMap.get(e.map) ?? { map: e.map, games: 0, wins: 0, players: new Map() };
    m.games++;
    if (e.res === 'W') m.wins++;
    for (const n of e.players) m.players.set(n, (m.players.get(n) ?? 0) + 1);
    byMap.set(e.map, m);
  }
  const list = [...byMap.values()].sort((a, b) => b.games - a.games).slice(0, opts.top ?? 10);
  const max = Math.max(1, ...list.map((m) => m.games));
  const label = game === 'lol' ? 'Champion' : 'Map';
  const rows = list.map((m, i) => {
    const fan = [...m.players].sort((a, b) => b[1] - a[1])[0];
    const wr = Math.round((m.wins / m.games) * 100);
    return `<tr><td class="c-pos ${i < 3 ? 'accent' : 'muted'}">${i + 1}</td><td class="c-who"><b>${esc(m.map)}</b></td>
      <td class="mp-bar"><span style="width:${(m.games / max) * 100}%"></span><b>${m.games}</b></td><td>${pct(wr)}</td><td class="c-who muted">${fan ? `${esc(fan[0])} (${fan[1]})` : ''}</td></tr>`;
  }).join('');
  const inner = box(`${label}s les plus jouées · ${GAME_TITLE[game]}`, list.length ? `<div class="sunken"><table class="card-table" style="width:600px">
      <colgroup><col style="width:30px"><col style="width:130px"><col style="width:200px"><col style="width:70px"><col style="width:170px"></colgroup>
      <thead><tr><th>#</th><th class="c-who">${label}</th><th>Matchs</th><th>Vict.</th><th class="c-who">Le plus joué par</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="card-count muted">${ctx.range.label ? `${esc(ctx.range.label)} · ` : ''}Un match compte une fois même avec plusieurs membres</p>` : '<p class="muted">Pas encore de données.</p>');
  return wrapCard(inner, { ...opts, subtitle: opts.subtitle || `${label}s · ${GAME_TITLE[game]}` });
}

// ——— Records ———
export function records(ctx, opts) {
  const game = opts.game ?? 'cs';
  const people = peopleOf(ctx.data, game);
  const recs = [];
  const maxRow = (label, i, f, filter = () => true) => {
    let top = null;
    for (const p of people) for (const r of ctx.rows(game, p.id)) if (r[i] != null && filter(r) && (!top || r[i] > top.r[i])) top = { p, r };
    if (top) recs.push([label, f(top.r[i], top.r), top.p, top.r]);
  };
  maxRow('Plus de kills en un match', 4, (v) => `${v} kills`);
  if (THIRD[game]) maxRow(`Meilleur ${THIRD[game]}`, 6, (v) => `${Math.round(v)} ${THIRD[game]}`);
  if (RATING[game]) maxRow(game === 'cs' ? 'Meilleur rating' : 'Meilleur KDA', 7, (v) => (game === 'cs' ? `${signed2(v / 100)}` : `${two(v / 100)} KDA`));
  if (ACE[game]) {
    const a = people.map((p) => ({ p, v: ctx.rows(game, p.id).reduce((n, r) => n + (r[9] ?? 0), 0) })).sort((x, y) => y.v - x.v)[0];
    if (a?.v) recs.push([`Le plus de ${ACE[game].toLowerCase()}`, `${a.v}`, a.p, null]);
  }
  const ws = people.map((p) => ({ p, v: longestWin(ctx.rows(game, p.id)) })).sort((x, y) => y.v - x.v)[0];
  if (ws?.v >= 2) recs.push(['Plus longue série de victoires', `${ws.v} d’affilée`, ws.p, null]);
  // Le plus de matchs en une journée.
  let busy = null;
  for (const p of people) {
    const perDay = new Map();
    for (const r of ctx.rows(game, p.id)) { const d = new Date(r[1] * 1000).toISOString().slice(0, 10); perDay.set(d, (perDay.get(d) ?? 0) + 1); }
    for (const [d, n] of perDay) if (!busy || n > busy.n) busy = { p, n, d };
  }
  if (busy) recs.push(['Le plus de matchs en un jour', `${busy.n} matchs`, busy.p, [null, new Date(busy.d).getTime() / 1000]]);
  const rows = recs.map(([label, value, p, r]) => `<tr><td class="c-who"><span class="v-label">${label}</span></td><td><b class="accent">${value}</b></td>
      <td class="c-who"><span class="who-in">${av(ctx, p, 26)}<b>${esc(p.name)}</b></span></td><td class="muted">${r ? `${r[10] ? `${esc(r[10])} · ` : ''}${day(r[1])}` : ''}</td></tr>`).join('');
  const inner = box(`Records · ${GAME_TITLE[game]}`, recs.length ? `<div class="sunken"><table class="card-table" style="width:640px">
      <colgroup><col style="width:210px"><col style="width:120px"><col style="width:180px"><col style="width:130px"></colgroup><tbody>${rows}</tbody></table></div>
      <p class="card-count muted">${esc(ctx.range.label || 'Tout le suivi')}</p>` : '<p class="muted">Pas encore de données.</p>');
  return wrapCard(inner, { ...opts, subtitle: opts.subtitle || `Records · ${GAME_TITLE[game]}` });
}

// ——— Séries en cours ———
export function streaks(ctx, opts) {
  const game = opts.game ?? 'cs';
  const all = peopleOf(ctx.data, game).map((p) => ({ p, rows: ctx.rows(game, p.id) })).map((x) => ({ ...x, s: streakOf(x.rows) })).filter((x) => x.s.n >= 2);
  const list = (res) => all.filter((x) => x.s.res === res).sort((a, b) => b.s.n - a.s.n).slice(0, opts.top ?? 10);
  const table = (title, items, cls) => box(title, items.length ? `<div class="sunken"><table class="card-table" style="width:400px">
      <colgroup><col style="width:30px"><col style="width:170px"><col style="width:90px"><col style="width:110px"></colgroup>
      <tbody>${items.map((x, i) => `<tr><td class="c-pos muted">${i + 1}</td><td class="c-who"><span class="who-in">${av(ctx, x.p, 26)}<b>${esc(x.p.name)}</b></span></td><td><b class="${cls}">${x.s.n} ${x.s.res === 'W' ? 'V' : 'D'}</b></td><td>${dots(x.rows)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Personne pour l’instant.</p>');
  const inner = `<div class="card-grid">${table('En feu · victoires d’affilée', list('W'), 'up')}${table('Dans le dur · défaites d’affilée', list('L'), 'down')}</div>`;
  return wrapCard(inner, { ...opts, subtitle: opts.subtitle || `Séries en cours · ${GAME_TITLE[game]}` });
}

// ——— Progression de saison (courbes) ———
const PALETTE = ['#e5b84c', '#4fb8c8', '#e0566b', '#3fc36b', '#c084fc', '#ff8c42', '#6f8cff', '#f4d27a'];
export function progress(ctx, opts) {
  const metric = opts.metric ?? 'elo';
  const dates = ctx.series?.dates ?? [];
  const from = new Date(ctx.range.from || Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  const i0 = Math.max(0, dates.findIndex((d) => d >= from));
  const days = dates.slice(i0);
  const people = peopleOf(ctx.data, metric === 'elo' || metric === 'premier' ? 'cs' : metric)
    .map((p) => ({ p, s: (seriesOf(ctx, metric, p.id) ?? []).slice(i0) }))
    .filter((x) => x.s.some((v) => v != null))
    .sort((a, b) => ([...b.s].reverse().find((v) => v != null) ?? 0) - ([...a.s].reverse().find((v) => v != null) ?? 0));
  const chosen = opts.players?.length ? people.filter((x) => opts.players.includes(x.p.id)) : people.slice(0, opts.count ?? 5);
  if (!chosen.length || days.length < 2) return wrapCard(box('Progression', '<p class="muted">Pas encore assez d’historique.</p>'), opts);
  const W = 820, H = 360, L = metric === 'lol' ? 124 : metric === 'deadlock' ? 96 : 56, B = 28;
  const vals = chosen.flatMap((x) => x.s.filter((v) => v != null));
  let min = Math.min(...vals), max = Math.max(...vals);
  const pad = (max - min) * 0.08 || (metric === 'deadlock' ? 2 : 50); min -= pad; max += pad;
  const X = (i) => L + (i / (days.length - 1)) * (W - L - 10);
  const Y = (v) => 10 + (1 - (v - min) / (max - min)) * (H - B - 10);
  const grid = Array.from({ length: 5 }, (_, i) => min + ((max - min) * i) / 4).map((v) => `<line x1="${L}" x2="${W - 10}" y1="${Y(v)}" y2="${Y(v)}" class="pg-grid"/><text x="${L - 6}" y="${Y(v) + 4}" class="pg-ax" text-anchor="end">${RANK_LABEL[metric](Math.round(v))}</text>`).join('');
  const ticks = [0, Math.floor((days.length - 1) / 2), days.length - 1].map((i) => `<text x="${X(i)}" y="${H - 8}" class="pg-ax" text-anchor="middle">${new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(new Date(days[i]))}</text>`).join('');
  const lines = chosen.map((x, k) => {
    const pts = x.s.map((v, i) => (v == null ? null : [X(i), Y(v)])).filter(Boolean);
    const d = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
    const last = pts.at(-1);
    return `<path d="${d}" fill="none" stroke="${PALETTE[k % PALETTE.length]}" stroke-width="2.5"/><circle cx="${last[0]}" cy="${last[1]}" r="4" fill="${PALETTE[k % PALETTE.length]}"/>`;
  }).join('');
  const legend = chosen.map((x, k) => {
    const first = x.s.find((v) => v != null), last = [...x.s].reverse().find((v) => v != null);
    const diff = last - first;
    return `<div class="pg-leg"><i style="background:${PALETTE[k % PALETTE.length]}"></i>${av(ctx, x.p, 22)}<b>${esc(x.p.name)}</b><span>${esc(RANK_LABEL[metric](last))}</span><span class="${diff >= 0 ? 'up' : 'down'}">${diff >= 0 ? '+' : '−'}${fmt(Math.abs(diff))}${RANK_UNIT[metric] && metric !== 'elo' ? ` ${RANK_UNIT[metric]}` : ''}</span></div>`;
  }).join('');
  const label = METRIC_TITLE[metric] ?? metric;
  const inner = box(`Progression ${label} · ${ctx.range.label || '90 derniers jours'}`, `<div class="pg"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${grid}${ticks}${lines}</svg><div class="pg-legend">${legend}</div></div>`);
  return wrapCard(inner, { ...opts, subtitle: opts.subtitle || `Progression ${label}` });
}
