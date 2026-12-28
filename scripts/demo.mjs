// Génère demo/ avec 25 joueurs fictifs et 45 jours d'historique, au même format que fetch.mjs.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { addDays, dayKey, mergeMatches, perfOf, snapshotOf, writeAll } from './lib/store.mjs';
import { positions } from './discord.mjs';

const OUT = new URL('../demo', import.meta.url).pathname;
const TZ = 'Europe/Zurich';
const DAYS = 45;
const now = new Date();

let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = (a) => a[Math.floor(rand() * a.length)];
const between = (a, b) => a + rand() * (b - a);

const MAPS = ['Mirage', 'Inferno', 'Dust2', 'Nuke', 'Ancient', 'Anubis', 'Train', 'Overpass'];
const NAMES = ['Max', 'Léa', 'Tom', 'Nico', 'Hugo', 'Inès', 'Sami', 'Jules', 'Yanis', 'Chloé', 'Bastien', 'Enzo',
  'Lucas', 'Malik', 'Théo', 'Romain', 'Sarah', 'Kevin', 'Axel', 'Noah', 'Mathis', 'Camille', 'Alex', 'Rayan', 'Lina'];

const levelOf = (elo) => [500, 750, 900, 1050, 1200, 1350, 1530, 1750, 2000].findIndex((t) => elo <= t) + 1 || 10;

// Quelques histoires pour que la démo ait du relief : Max grimpe, Hugo chute, Jules joue tout le temps.
const STORY = { 0: 0.85, 4: -0.75 };

const players = NAMES.map((name, i) => {
  const skill = STORY[i] ?? between(-1, 1);
  return {
    name,
    steam64: String(76561198000000000n + BigInt(1000 + i * 37)),
    skill,
    activity: i === 7 ? 0.98 : between(0.25, 0.85),
    hasFaceit: ![3, 11, 19].includes(i),
    unrankedFaceit: [3, 19].includes(i),
    hasLeetify: i !== 22,
    privateLeetify: i === 15,
    elo: Math.round(1250 + skill * 650 + between(-120, 120)),
    premier: Math.round(13500 + skill * 7500 + between(-1500, 1500)),
    mmMaps: Object.fromEntries(MAPS.slice(0, 3 + Math.floor(rand() * 5)).map((m) => [m, Math.max(1, Math.min(18, Math.round(10 + skill * 7 + between(-2, 2))))])),
    favMap: pick(MAPS),
    matches: [],
  };
});

await rm(OUT, { recursive: true, force: true });
await mkdir(`${OUT}/history`, { recursive: true });

const today = dayKey(now, TZ);
for (let d = DAYS - 1; d >= 0; d--) {
  const date = addDays(today, -d);
  for (const p of players) {
    if (rand() > p.activity) continue;
    const n = 1 + Math.floor(rand() * (p.activity > 0.9 ? 6 : 4));
    for (let k = 0; k < n; k++) {
      const at = new Date(`${date}T${String(16 + Math.floor(rand() * 6)).padStart(2, '0')}:${String(Math.floor(rand() * 60)).padStart(2, '0')}:00Z`);
      if (at > now) continue;
      const win = rand() < 0.5 + p.skill * 0.12;
      const loserRounds = Math.floor(between(3, 12));
      const map = rand() < 0.35 ? p.favMap : pick(MAPS);
      const rating = (win ? 0.03 : -0.03) + p.skill * 0.015 + between(-0.025, 0.025);
      const roll = rand();
      const source = !p.hasFaceit ? (roll < 0.7 ? 'premier' : 'mm') : roll < 0.5 ? 'faceit' : roll < 0.85 ? 'premier' : 'mm';

      const match = {
        id: `demo:${p.steam64}:${at.getTime()}:${k}`,
        source,
        at: at.toISOString(),
        map,
        result: win ? 'W' : 'L',
        score: win ? [13, loserRounds] : [loserRounds, 13],
        rating: Math.round(rating * 1e4) / 1e4,
      };
      if (source === 'faceit') {
        p.elo = Math.max(100, p.elo + (win ? 1 : -1) * Math.round(between(19, 31)));
      } else if (source === 'premier') {
        p.premier = Math.max(1000, p.premier + (win ? 1 : -1) * Math.round(between(120, 380)));
        match.rank = p.premier;
      } else {
        const r = p.mmMaps[map] ?? 9;
        if (rand() < 0.18) p.mmMaps[map] = Math.max(1, Math.min(18, r + (win ? 1 : -1)));
        match.rank = p.mmMaps[map] ?? null;
      }
      if (!p.privateLeetify || source === 'faceit') p.matches.push(match);
    }
  }

  if (d > 0) {
    const snap = { date, updatedAt: `${date}T22:17:00.000Z`, players: {} };
    for (const p of players) snap.players[p.steam64] = snapshotOf(toLatest(p));
    await writeFile(`${OUT}/history/${date}.json`, JSON.stringify(snap) + '\n');
  }
}

function toLatest(p) {
  const competitive = Object.entries(p.mmMaps).map(([map, rank]) => ({ map, rank })).sort((a, b) => b.rank - a.rank);
  return {
    id: p.steam64,
    name: p.name,
    steam64: p.steam64,
    avatar: null,
    steamName: null,
    faceit: p.hasFaceit
      ? { playerId: `demo-${p.steam64}`, nickname: p.name.normalize('NFD').replace(/\W/g, '') + 'CS', avatar: null, elo: p.elo, level: levelOf(p.elo), url: null, updatedAt: now.toISOString() }
      : p.unrankedFaceit
        ? { playerId: `demo-${p.steam64}`, nickname: p.name.normalize('NFD').replace(/\W/g, '') + 'CS', avatar: null, elo: null, level: null, unranked: true, url: null, updatedAt: now.toISOString() }
        : null,
    leetify: p.hasLeetify
      ? {
          name: p.name,
          privacy: p.privateLeetify ? 'private' : 'public',
          premier: p.premier,
          wingman: Math.max(1, Math.min(18, Math.round(10 + p.skill * 7 + between(-3, 3)))),
          leetify: Math.round((p.skill * 3 + 0.2) * 100) / 100,
          avgRating: (() => { const r = p.matches.map((m) => m.rating).filter((x) => typeof x === 'number').slice(0, 50); return r.length ? r.reduce((a, b) => a + b, 0) / r.length : null; })(),
          competitive,
          mmBest: competitive[0] ?? null,
          rating: {
            aim: Math.round(50 + p.skill * 30 + between(-5, 5)),
            positioning: Math.round(50 + p.skill * 20 + between(-10, 10)),
            utility: Math.round(50 + between(-25, 25)),
            clutch: Math.round((0.1 + p.skill * 0.05) * 1000) / 1000,
            opening: Math.round(p.skill * 0.04 * 1000) / 1000,
            ct_leetify: Math.round(p.skill * 0.03 * 1e4) / 1e4,
            t_leetify: Math.round(p.skill * 0.025 * 1e4) / 1e4,
          },
          winrate: 0.5 + p.skill * 0.08,
          totalMatches: 300 + Math.floor(rand() * 900),
          url: null,
          updatedAt: now.toISOString(),
        }
      : null,
    // Sans Leetify, FACEIT ne donne que la date et le résultat.
    matches: mergeMatches([], p.hasLeetify ? p.matches : p.matches.filter((m) => m.source === 'faceit').map(({ id, source, at, result }) => ({ id, source, at, result })), now),
    perf: p.perf ?? null,
    errors: [],
  };
}

// Tableaux des scores fictifs pour les 4 derniers matchs de chaque joueur (un seul fichier pour la démo).
const OTHERS = ['zoro', 'kebabmaster', 'Nyx', 'pipou', 'xX_Sn1p3r_Xx', 'tartiflette', 'Raven', 'b0ss', 'mumu', 'Kaze', 'flicky', 'lemon', 'Vortex', 'gégé', 'Ozzy'];
const details = {};
for (const p of players) {
  if (!p.hasLeetify) continue;
  for (const m of [...p.matches].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 4)) {
    m.leetifyId = `demo-${p.steam64.slice(-4)}-${new Date(m.at).getTime()}`;
    m.details = true;
    const [mine, theirs] = m.score;
    const rounds = mine + theirs;
    const mates = players.filter((o) => o !== p && o.hasLeetify && rand() < 0.08).slice(0, 2);
    const row = (steam64, name, team, skill) => {
      const k = Math.max(2, Math.round(rounds * (0.55 + skill * 0.25 + between(-0.25, 0.3))));
      const dd = Math.max(3, Math.round(rounds * (0.7 - skill * 0.15 + between(-0.2, 0.2))));
      return {
        steam64, name, team, k, d: dd, a: Math.round(between(1, 8)),
        adr: Math.round((k / rounds) * 105 + between(-12, 12)), hs: between(0.12, 0.32), hsKills: Math.round(k * between(0.3, 0.6)),
        rating: Math.round(((k - dd) / rounds * 0.12 + between(-0.02, 0.02)) * 1e4) / 1e4, mvps: Math.round(between(0, 5)),
        k1: Math.round(k * 0.45), k2: Math.round(k * 0.12), k3: Math.round(between(0, 2)), k4: rand() < 0.2 ? 1 : 0, k5: rand() < 0.04 ? 1 : 0,
        acc: between(0.25, 0.5), preaim: between(7, 15), reaction: between(0.45, 0.75), flashed: Math.round(between(2, 12)),
        flashKills: Math.round(between(0, 3)), he: between(2, 12), trades: Math.round(between(0, 4)), rounds,
      };
    };
    const team = [row(p.steam64, p.name, 3, p.skill), ...mates.map((o) => row(o.steam64, o.name, 3, o.skill))];
    while (team.length < 5) team.push(row(`7656119${Math.floor(rand() * 1e10)}`, pick(OTHERS), 3, between(-0.5, 0.5)));
    const enemies = Array.from({ length: 5 }, () => row(`7656119${Math.floor(rand() * 1e10)}`, pick(OTHERS), 2, between(-0.4, 0.6)));
    details[m.leetifyId] = {
      id: m.leetifyId, finishedAt: m.at, dataSource: m.source, map: m.map, bannedPlayer: false,
      teams: [{ team: 3, score: mine }, { team: 2, score: theirs }], players: [...team, ...enemies],
    };
  }
}

const allDetails = Object.values(details);
const weekDetails = allDetails.filter((x) => now - new Date(x.finishedAt) < 7 * 864e5);
for (const p of players) p.perf = { all: perfOf(allDetails, p.steam64), week: perfOf(weekDetails, p.steam64) };

// Tableau Valorant de démo : rangs de 3 (Iron 1) à 27 (Radiant), sans cartes de joueur.
const VAL_TIERS = ['Iron 1','Iron 2','Iron 3','Bronze 1','Bronze 2','Bronze 3','Silver 1','Silver 2','Silver 3','Gold 1','Gold 2','Gold 3','Platinum 1','Platinum 2','Platinum 3','Diamond 1','Diamond 2','Diamond 3','Ascendant 1','Ascendant 2','Ascendant 3','Immortal 1','Immortal 2','Immortal 3','Radiant'];
const VAL_NAMES = ['Max', 'Léa', 'Inès', 'Yanis', 'Sami', 'Chloé', 'Kevin', 'Rayan', 'Malik', 'Noah', 'Lina', 'Hugo'];
const valorant = {
  generatedAt: new Date(now.getTime() - 14 * 60e3).toISOString(),
  sources: { ok: VAL_NAMES.length, failed: 0, error: null },
  players: VAL_NAMES.map((name, i) => {
    const skill = between(-1, 1);
    const tier = i === 11 ? null : Math.max(3, Math.min(27, Math.round(15 + skill * 9 + between(-2, 2))));
    const rr = tier ? Math.floor(between(0, 100)) : null;
    const peakTier = tier ? Math.min(27, tier + Math.floor(between(0, 4))) : null;
    return {
      id: `${name.toLowerCase()}#euw`, riotId: `${name}#EUW`, name, region: 'eu', card: null, errors: [],
      mmr: tier ? { tier, tierName: VAL_TIERS[tier - 3], rr, elo: tier * 100 + rr, lastChange: Math.round(between(-22, 24)), peakTier, peakName: VAL_TIERS[peakTier - 3], peakSeason: 'e9a3' } : null,
      stats: tier ? { matches: 20, kd: Math.round((1 + skill * 0.35 + between(-0.1, 0.1)) * 100) / 100, hs: Math.round((22 + skill * 8 + between(-3, 3)) * 10) / 10, acs: Math.round(210 + skill * 60 + between(-20, 20)), winrate: Math.round(50 + skill * 10 + between(-5, 5)) } : null,
    };
  }),
};

// Tableau League of Legends de démo.
const LOL_T = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
const LOL_D = ['IV', 'III', 'II', 'I'];
const lolQueue = (skill) => {
  const t = Math.max(0, Math.min(8, Math.round(4 + skill * 4 + between(-1, 1))));
  const games = Math.round(between(30, 260));
  const wins = Math.round(games * (0.48 + skill * 0.05 + between(-0.03, 0.03)));
  return { tier: LOL_T[t], division: t >= 7 ? 'I' : pick(LOL_D), lp: t >= 7 ? Math.round(between(0, 600)) : Math.round(between(0, 99)), wins, losses: games - wins };
};
const LOL_NAMES = ['Max', 'Tom', 'Hugo', 'Sarah', 'Axel', 'Enzo', 'Lucas', 'Camille', 'Romain', 'Théo'];
const lol = {
  generatedAt: new Date(now.getTime() - 14 * 60e3).toISOString(),
  sources: { ok: LOL_NAMES.length, failed: 0, error: null },
  players: LOL_NAMES.map((name, i) => {
    const skill = between(-1, 1);
    return { id: `${name.toLowerCase()}#euw`, riotId: `${name}#EUW`, name, region: 'euw', avatar: null, errors: [],
      solo: i === 9 ? null : lolQueue(skill), flex: rand() < 0.6 ? lolQueue(skill - 0.2) : null };
  }),
};

// Calendrier de démonstration : un match en cours, des praccs, un match ESEA et un ajout manuel.
const at = (h) => new Date(Math.round((now.getTime() + h * 3600e3) / 900e3) * 900e3).toISOString();
const calendar = {
  generatedAt: new Date(now.getTime() - 14 * 60e3).toISOString(),
  competitions: [],
  errors: [],
  events: [
    { id: 'demo:1', source: 'pracc', game: 'cs2', team: 'TRAPHOUSE', title: 'TRAPHOUSE vs Nightfall', start: at(-0.5), end: at(1.5), details: 'Mirage, Inferno · serveur FACEIT', url: 'https://pracc.com' },
    { id: 'demo:2', source: 'pracc', game: 'cs2', team: 'TRAPHOUSE', title: 'TRAPHOUSE vs Kraken Esports', start: at(4), end: at(6), details: 'Ancient, Nuke', url: 'https://pracc.com' },
    { id: 'demo:3', source: 'esea', game: 'cs2', team: 'TRAPHOUSE', title: 'TRAPHOUSE vs Delta Five', start: at(28), end: null, details: 'ESEA Season 60: Open Division - Europe', url: 'https://www.faceit.com' },
    { id: 'demo:4', source: 'manual', game: 'valorant', team: null, title: 'Pracc Valorant vs Ember', start: at(50), end: null, details: 'Ascent / Lotus', url: null },
    { id: 'demo:5', source: 'pracc', game: 'cs2', team: 'TRAPHOUSE', title: 'TRAPHOUSE vs Polar', start: at(52), end: at(54), details: 'Dust2, Train', url: 'https://pracc.com' },
  ],
};

await writeAll(OUT, {
  generatedAt: new Date(now.getTime() - 14 * 60e3).toISOString(),
  timezone: TZ,
  group: 'Traphouse',
  sources: { faceit: { ok: 22, failed: 0 }, leetify: { ok: 24, failed: 0 }, steam: { ok: 0, failed: 0, skipped: true } },
  players: players.map(toLatest),
  valorant,
  lol,
  calendar,
}, { now });

// Places « de la veille » pour les flèches de l'image Discord : le classement du jour, un peu mélangé.
{
  const latest = JSON.parse(await (await import('node:fs/promises')).readFile(`${OUT}/latest.json`, 'utf8'));
  const yesterday = structuredClone(latest);
  for (const p of yesterday.players) if (p.faceit?.elo) p.faceit.elo += Math.round(between(-90, 90));
  for (const p of yesterday.valorant.players) if (p.mmr?.elo) p.mmr.elo += Math.round(between(-60, 60));
  for (const p of yesterday.lol.players) if (p.solo) p.solo.lp = Math.max(0, p.solo.lp + Math.round(between(-40, 40)));
  latest.discord = { day: dayKey(now, TZ), positions: positions(yesterday) };

  // FACEIT Rating et stats FACEIT par match, matchs récents Valorant et LoL, serveur Discord.
  for (const p of latest.players) {
    if (p.faceit?.level) { p.faceit.rating = Math.round(between(0.75, 1.45) * 100) / 100; p.faceit.ratingMatches = 30; }
    for (const m of p.matches) {
      if (m.source !== 'faceit' || m.leetifyId && details[m.leetifyId]) continue;
      const k = Math.round(between(8, 32));
      m.fs = { k, d: Math.round(between(10, 22)), a: Math.round(between(2, 9)), adr: Math.round(between(55, 115)), hs: Math.round(between(30, 65)), k3: rand() < 0.3 ? 1 : 0, k4: rand() < 0.12 ? 1 : 0, k5: rand() < 0.03 ? 1 : 0, rating: Math.round(between(0.6, 1.6) * 100) / 100 };
    }
  }
  // Placements de saison FACEIT et parties de l'acte Valorant.
  const unr = latest.players.find((p) => p.faceit?.unranked);
  if (unr) unr.faceit.placement = 4;
  for (const p of latest.valorant.players) if (p.mmr?.tier) { p.mmr.seasonGames = Math.round(between(8, 140)); p.mmr.seasonWins = Math.round(p.mmr.seasonGames * between(0.4, 0.6)); }
  const VAL_MAPS = ['Ascent', 'Bind', 'Haven', 'Lotus', 'Split', 'Sunset', 'Pearl'];
  const AGENTS = ['Jett', 'Reyna', 'Omen', 'Sova', 'Killjoy', 'Raze', 'Clove', 'Skye'];
  for (const p of latest.valorant.players) {
    if (!p.mmr?.tier) continue;
    p.recent = Array.from({ length: Math.round(between(1, 5)) }, (_, i) => {
      const won = rand() < 0.5;
      const lost = Math.round(between(3, 11));
      const k = Math.round(between(8, 33));
      return { id: `val-${p.id}-${i}`, at: new Date(now.getTime() - between(0.5, 13) * 864e5).toISOString(), map: pick(VAL_MAPS), agent: pick(AGENTS),
        k, d: Math.round(between(9, 20)), a: Math.round(between(2, 10)), acs: Math.round(120 + k * 8 + between(-30, 30)), hs: Math.round(between(15, 40)),
        score: won ? [13, lost] : [lost, 13], result: won ? 'W' : 'L' };
    }).sort((a, b) => b.at.localeCompare(a.at));
  }
  const CHAMPS = ['Ahri', 'Jinx', 'LeeSin', 'Thresh', 'Yasuo', 'Lux', 'Darius', 'KaiSa'];
  for (const p of latest.lol.players) {
    if (!p.solo) continue;
    p.recent = Array.from({ length: Math.round(between(1, 4)) }, (_, i) => {
      const r = rand();
      return { id: `lol-${p.id}-${i}`, at: new Date(now.getTime() - between(0.3, 13) * 864e5).toISOString(), queue: rand() < 0.8 ? 'solo' : 'flex',
        minutes: Math.round(between(20, 38)), champion: pick(CHAMPS), role: null, k: Math.round(between(1, 15)), d: Math.round(between(0, 10)), a: Math.round(between(2, 18)),
        cs: Math.round(between(90, 280)), kp: Math.round(between(35, 80)), multi: r < 0.04 ? 'PENTAKILL' : r < 0.12 ? 'QUADRAKILL' : null, result: rand() < 0.52 ? 'W' : 'L', version: '15.24.1' };
    }).sort((a, b) => b.at.localeCompare(a.at));
  }
  // Coéquipiers : un match détaillé apparaît aussi chez les autres membres présents dans le tableau des scores.
  const bySteam = new Map(latest.players.map((p) => [p.steam64, p]));
  for (const p of latest.players) {
    for (const m of [...p.matches]) {
      const d = m.leetifyId && details[m.leetifyId];
      if (!d) continue;
      for (const row of d.players) {
        const mate = bySteam.get(row.steam64);
        if (!mate || mate === p || mate.matches.some((x) => x.leetifyId === m.leetifyId)) continue;
        mate.matches.push({ ...m, id: m.id, rating: row.rating, rank: m.source === 'premier' && mate.leetify?.premier ? mate.leetify.premier : m.rank });
        mate.matches.sort((a, b) => b.at.localeCompare(a.at));
      }
    }
  }
  latest.streams = { generatedAt: latest.generatedAt, checked: true, list: [
    { login: 'kevin_cs', name: 'Kevin', url: 'https://www.twitch.tv/kevin_cs', live: true, title: 'Grind FACEIT lvl 10 avec la team', game: 'Counter-Strike', viewers: 48, avatar: null },
    { login: 'sarahvalo', name: 'Sarah', url: 'https://www.twitch.tv/sarahvalo', live: true, title: 'Ranked Valo, objectif Ascendant', game: 'VALORANT', viewers: 17, avatar: null },
    { login: 'maxlol', name: 'Max', url: 'https://www.twitch.tv/maxlol', live: false, avatar: null },
    { login: 'rayan', name: 'Rayan', url: 'https://www.twitch.tv/rayan', live: false, avatar: null },
  ] };
  // Archive compacte (même format que fetch.mjs) : stats par période et stacks dans le générateur.
  const SRC = { faceit: 'f', premier: 'p', mm: 'm', wingman: 'w', renown: 'r' };
  const archive = {};
  for (const p of latest.players) {
    archive[p.id] = p.matches.map((m) => {
      const row = m.leetifyId && details[m.leetifyId]?.players.find((x) => x.steam64 === p.steam64);
      const r = row || m.fs || {};
      const rating = row?.rating ?? m.rating;
      return [m.source === 'faceit' ? m.id : `l:${m.leetifyId ?? m.id}`, Math.floor(new Date(m.at).getTime() / 1000), SRC[m.source] ?? 'o', m.result ?? '', r.k ?? null, r.d ?? null, r.adr != null ? Math.round(r.adr) : null, typeof rating === 'number' ? Math.round((Math.abs(rating) <= 1 ? rating * 100 : rating) * 100) : null, r.k4 ?? null, r.k5 ?? null, m.map ?? null];
    });
  }
  // Valorant et LoL : quelques matchs joués ensemble (même identifiant) pour les stacks.
  const vp = latest.valorant.players.filter((p) => p.recent?.length);
  const lp = latest.lol.players.filter((p) => p.recent?.length);
  for (let i = 0; i + 1 < vp.length; i += 2) vp[i + 1].recent.forEach((m, j) => { if (vp[i].recent[j]) { m.id = vp[i].recent[j].id; m.at = vp[i].recent[j].at; m.result = vp[i].recent[j].result; } });
  for (let i = 0; i + 1 < lp.length; i += 2) lp[i + 1].recent.forEach((m, j) => { if (lp[i].recent[j]) { m.id = lp[i].recent[j].id; m.at = lp[i].recent[j].at; m.result = lp[i].recent[j].result; } });
  const t = (iso) => Math.floor(new Date(iso).getTime() / 1000);
  const full = {
    cs: archive,
    valorant: Object.fromEntries(latest.valorant.players.map((p) => [p.id, (p.recent ?? []).map((m) => [`v:${m.id}`, t(m.at), 'c', m.result, m.k, m.d, m.acs, null, null, null, m.map])])),
    lol: Object.fromEntries(latest.lol.players.map((p) => [p.id, (p.recent ?? []).map((m) => [`o:${m.id}`, t(m.at), m.queue === 'flex' ? 'x' : 's', m.result, m.k, m.d, m.cs, m.d ? Math.round(((m.k + m.a) / m.d) * 100) : (m.k + m.a) * 100, m.multi === 'QUADRAKILL' ? 1 : 0, m.multi === 'PENTAKILL' ? 1 : 0, m.champion])])),
  };
  // Quelques groupes réguliers pour la démo des stacks (un trio et un duo par jeu).
  const squad = (game, ids, n, mk) => { for (let j = 0; j < n; j++) { const at = t(new Date(now.getTime() - (j + 1) * 1.7 * 864e5).toISOString()); const res = rand() < 0.6 ? 'W' : 'L'; for (const id of ids) (full[game][id] ??= []).push(mk(`${game}-sq-${ids.join('')}-${j}`, at, res)); } };
  const cs = latest.players.map((p) => p.id), va = latest.valorant.players.map((p) => p.id), lo = latest.lol.players.map((p) => p.id);
  const MAPS = ['Mirage', 'Inferno', 'Nuke', 'Ancient', 'Anubis', 'Dust2', 'Train'];
  const csRow = (k, at, r) => [k, at, 'p', r, Math.round(between(10, 28)), Math.round(between(10, 20)), Math.round(between(60, 110)), Math.round(between(-400, 600)), rand() < 0.15 ? 1 : 0, rand() < 0.04 ? 1 : 0, MAPS[Math.abs(k.length + at) % MAPS.length]];
  squad('cs', cs.slice(0, 3), 7, csRow); squad('cs', cs.slice(3, 5), 5, csRow); squad('cs', cs.slice(5, 10), 4, csRow);
  squad('valorant', va.slice(0, 3), 5, (k, at, r) => [k, at, 'c', r, Math.round(between(10, 28)), Math.round(between(10, 20)), Math.round(between(150, 300)), null, null, null, 'Ascent']);
  squad('valorant', va.slice(3, 5), 4, (k, at, r) => [k, at, 'c', r, Math.round(between(10, 28)), Math.round(between(10, 20)), Math.round(between(150, 300)), null, null, null, 'Ascent']);
  squad('lol', lo.slice(0, 2), 6, (k, at, r) => [k, at, 's', r, Math.round(between(2, 12)), Math.round(between(1, 8)), Math.round(between(120, 260)), Math.round(between(150, 600)), 0, 0, 'Ahri']);
  await writeFile(`${OUT}/archive.json`, JSON.stringify(full));
  latest.seasons = { faceit: '2026-12-09', premier: '2026-07-09' };
  latest.ingame = [
    { game: 'cs', name: latest.players[2].name, avatar: latest.players[2].avatar, detail: `FACEIT ${latest.players[2].faceit?.elo ?? ''}`, url: '#' },
    { game: 'cs', name: latest.players[6].name, avatar: latest.players[6].avatar, detail: null, url: '#' },
    { game: 'lol', name: latest.lol.players[0].name, avatar: latest.lol.players[0].avatar, detail: 'Solo/Duo · Ahri', icon: null, since: new Date(now.getTime() - 18 * 60e3).toISOString(), url: '#' },
  ];
  // Deadlock : quelques membres classés.
  const DL = ['Obscurus', 'Initiate', 'Seeker', 'Alchemist', 'Arcanist', 'Ritualist', 'Emissary', 'Archon', 'Oracle', 'Phantom', 'Ascendant', 'Eternus'];
  latest.deadlock = { generatedAt: latest.generatedAt, sources: { ok: 1, failed: 0 }, players: latest.players.slice(0, 9).map((p, i) => {
    const tier = Math.max(1, 10 - i), sub = 1 + (i * 2) % 6;
    return { id: p.steam64, steam64: p.steam64, name: p.name, rank: { tier, subrank: sub, badge: tier * 10 + sub, name: `${DL[tier]} ${sub}`, image: null },
      lastMatch: new Date(now.getTime() - between(1, 200) * 3600e3).toISOString(), stats: { matches: 20, winrate: Math.round(between(38, 66)), kda: Math.round(between(1.4, 4.8) * 100) / 100 } };
  }) };
  latest.server = { name: 'TRAPHOUSE', icon: null, members: 412, online: 87, url: 'https://discord.com/invite/trvphouse', updatedAt: latest.generatedAt };
  await writeFile(`${OUT}/latest.json`, JSON.stringify(latest) + '\n');
}

await writeFile(`${OUT}/matches.json`, JSON.stringify(details) + '\n');

// Historique des rangs des autres jeux (courbes) et matchs Deadlock dans l'archive.
{
  const fs = await import('node:fs/promises');
  const latest = JSON.parse(await fs.readFile(`${OUT}/latest.json`, 'utf8'));
  const series = JSON.parse(await fs.readFile(`${OUT}/series.json`, 'utf8'));
  const archive = JSON.parse(await fs.readFile(`${OUT}/archive.json`, 'utf8'));
  const n = series.dates.length;
  const walk = (end, step, lo = 0) => { const out = Array(n).fill(null); let v = end; for (let i = n - 1; i >= 0; i--) { out[i] = Math.max(lo, Math.round(v)); v -= between(-step, step * 1.1); } return out; };
  const LT = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
  const LD = { IV: 0, III: 1, II: 2, I: 3 };
  series.games = {
    valorant: Object.fromEntries(latest.valorant.players.filter((p) => p.mmr?.elo).map((p) => [p.id, walk(p.mmr.elo, 22)])),
    lol: Object.fromEntries(latest.lol.players.filter((p) => p.solo).map((p) => [p.id, walk(Math.min(7, LT.indexOf(p.solo.tier)) * 400 + (LT.indexOf(p.solo.tier) >= 7 ? 0 : (LD[p.solo.division] ?? 0) * 100) + p.solo.lp, 30)])),
    deadlock: Object.fromEntries(latest.deadlock.players.map((p) => [p.id, walk(p.rank.badge, 0.6, 11).map((v) => Math.max(11, Math.min(116, v - (v % 10 === 0 ? 1 : 0) - (v % 10 > 6 ? v % 10 - 6 : 0))))])),
  };
  archive.deadlock = {};
  latest.deadlock.players.forEach((p, k) => {
    archive.deadlock[p.id] = Array.from({ length: 14 }, (_, j) => {
      const kills = Math.round(between(2, 16)), d = Math.round(between(1, 9)), a = Math.round(between(4, 22));
      const shared = k < 3 && j < 5;
      return [`d:${shared ? `sq${j}` : `${k}-${j}`}`, Math.floor(now.getTime() / 1000) - (j + 1) * 30000 - (shared ? 0 : k * 700), 'd', shared ? (j % 3 ? 'W' : 'L') : rand() < 0.52 ? 'W' : 'L', kills, d, null, Math.round(((kills + a) / Math.max(1, d)) * 100), null, null, null];
    });
  });
  await fs.writeFile(`${OUT}/series.json`, JSON.stringify(series));
  await fs.writeFile(`${OUT}/archive.json`, JSON.stringify(archive));
}
console.log(`demo/ : ${players.length} joueurs, ${DAYS} jours, ${Object.keys(details).length} matchs détaillés`);
