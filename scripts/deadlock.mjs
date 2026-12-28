// Deadlock (Valve) via deadlock-api.com (API communautaire gratuite, sans clé).
// Les comptes sont les mêmes que Steam : on prend les Steam ID des joueurs du classement Counter-Strike 2,
// plus ceux de la liste « deadlock » de players.json. Seuls ceux qui ont un rang apparaissent.
//  - rang : GET /v1/players/rank?account_ids=… (jusqu'à 1000 d'un coup) → badge, rank (0 à 11), subrank (1 à 6)
//  - 20 derniers matchs (une fois par jour et par joueur) : GET /v1/players/{steamID3}/match-history
// Rangs : Obscurus (placement) puis Initiate, Seeker, Alchemist, Arcanist, Ritualist, Emissary, Archon,
// Oracle, Phantom, Ascendant, Eternus ; badge = rang × 10 + sous-rang.

const API = 'https://api.deadlock-api.com';
export const DL_RANKS = ['Obscurus', 'Initiate', 'Seeker', 'Alchemist', 'Arcanist', 'Ritualist', 'Emissary', 'Archon', 'Oracle', 'Phantom', 'Ascendant', 'Eternus'];
const STEAM64 = 76561197960265728n;
const toId3 = (steam64) => Number(BigInt(steam64) - STEAM64);

async function get(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (res.status === 404) return null;
  if (!res.ok) { const e = new Error(`HTTP ${res.status}`); e.status = res.status; throw e; }
  return res.json();
}

// Résumé des 20 derniers matchs. Le format exact n'est pas documenté partout : lecture prudente des champs.
function summarize(list) {
  const rows = (Array.isArray(list) ? list : list?.matches ?? []).slice(0, 20);
  if (!rows.length) return null;
  let w = 0, l = 0, k = 0, d = 0, a = 0;
  const recent = [];
  for (const m of rows) {
    const team = m.player_team ?? m.team;
    const won = typeof m.match_result === 'number' && typeof team === 'number' ? m.match_result === team : typeof m.won === 'boolean' ? m.won : null;
    if (won === true) w++; else if (won === false) l++;
    k += m.player_kills ?? m.kills ?? 0;
    d += m.player_deaths ?? m.deaths ?? 0;
    a += m.player_assists ?? m.assists ?? 0;
    recent.push({ id: String(m.match_id ?? ''), at: m.start_time ? new Date(m.start_time * 1000).toISOString() : null, result: won == null ? null : won ? 'W' : 'L', k: m.player_kills ?? null, d: m.player_deaths ?? null, a: m.player_assists ?? null, hero: m.hero_id ?? null });
  }
  return {
    matches: rows.length,
    winrate: w + l ? Math.round((w / (w + l)) * 100) : null,
    kda: d ? Math.round(((k + a) / d) * 100) / 100 : null,
    recent: recent.filter((m) => m.id),
  };
}

export async function fetchDeadlock(steamIds, names, previous, now) {
  const ids = [...new Set(steamIds.filter((x) => /^\d{17}$/.test(String(x))).map(String))];
  if (!ids.length) return null;
  const prevById = new Map((previous?.players ?? []).map((p) => [p.id, p]));
  const sources = { ok: 0, failed: 0 };
  let ranks = [];
  try {
    ranks = (await get(`${API}/v1/players/rank?account_ids=${ids.join(',')}`)) ?? [];
    sources.ok++;
  } catch (e) {
    console.log(`[Deadlock] rangs indisponibles (${e.message}), on garde les précédents`);
    sources.failed++;
    return previous ? { ...previous, sources } : null;
  }
  const byId3 = new Map(ranks.map((r) => [Number(r.account_id), r]));
  const players = [];
  for (const steam64 of ids) {
    const r = byId3.get(toId3(steam64)) ?? byId3.get(Number(steam64));
    const prev = prevById.get(steam64) ?? {};
    if (!r || !r.rank) {
      if (prev.rank) players.push({ ...prev, rank: null });
      continue;
    }
    const out = {
      ...prev,
      id: steam64,
      steam64,
      name: names.get(steam64) ?? prev.name ?? steam64,
      rank: { tier: r.rank, subrank: r.subrank ?? null, badge: r.badge ?? r.rank * 10 + (r.subrank ?? 0), name: `${DL_RANKS[r.rank] ?? 'Rang'}${r.subrank ? ` ${r.subrank}` : ''}`, image: `${API}/v1/assets/ranks/${r.rank}/${r.subrank || 1}/image` },
      lastMatch: r.last_match ? new Date((typeof r.last_match === 'number' ? r.last_match * 1000 : r.last_match)).toISOString() : prev.lastMatch ?? null,
    };
    // Historique : une fois par jour, pour rester loin des limites de l'API.
    if (!prev.statsAt || now - new Date(prev.statsAt) > 20 * 3600e3) {
      try {
        const h = summarize(await get(`${API}/v1/players/${toId3(steam64)}/match-history`));
        if (h) { out.stats = { matches: h.matches, winrate: h.winrate, kda: h.kda }; out.recent = h.recent.slice(0, 10); }
        out.statsAt = now.toISOString();
      } catch (e) {
        console.log(`[Deadlock] ${out.name} : historique indisponible (${e.message})`);
      }
      await new Promise((res) => setTimeout(res, 400));
    }
    players.push(out);
  }
  console.log(`[Deadlock] ${players.filter((p) => p.rank).length} joueur(s) classé(s) sur ${ids.length} comptes Steam`);
  return { generatedAt: now.toISOString(), sources, players };
}
