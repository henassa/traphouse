// Classement Valorant via HenrikDev (API non officielle) : rang, RR et pic de rang (MMR v3),
// K/D, % de headshots et ACS sur les matchs compétitifs enregistrés, carte de joueur comme photo.
const BASE = 'https://api.henrikdev.xyz/valorant';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function parseRiotId(entry, defaultRegion) {
  const e = typeof entry === 'string' ? { riot: entry } : entry;
  const [name, tag] = String(e.riot ?? '').split('#');
  if (!name || !tag) return null;
  return { name: name.trim(), tag: tag.trim(), region: e.region ?? defaultRegion ?? 'eu', label: e.name ?? null, id: `${name.trim()}#${tag.trim()}`.toLowerCase() };
}

// La clé "Basic" autorise 30 requêtes par minute : on en fait une toutes les 2,2 s.
let last = 0;
async function henrik(path, key) {
  const wait = last + 2200 - Date.now();
  if (wait > 0) await sleep(wait);
  last = Date.now();
  const res = await fetch(`${BASE}${path}`, { headers: { Authorization: key, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (res.status === 404) return null;
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} sur ${path.split('?')[0]}`);
    err.status = res.status;
    throw err;
  }
  return (await res.json())?.data ?? null;
}

const enc = encodeURIComponent;

async function fetchCard(p, key) {
  const a = await henrik(`/v1/account/${enc(p.name)}/${enc(p.tag)}`, key);
  const card = a?.card;
  const url = typeof card === 'string'
    ? `https://media.valorant-api.com/playercards/${card}/smallart.png`
    : card?.small ?? (card?.id ? `https://media.valorant-api.com/playercards/${card.id}/smallart.png` : null);
  return { card: url, puuid: a?.puuid ?? null, level: a?.account_level ?? null };
}

async function fetchMmr(p, key) {
  const d = await henrik(`/v3/mmr/${p.region}/pc/${enc(p.name)}/${enc(p.tag)}`, key);
  if (!d) return null;
  return {
    tier: d.current?.tier?.id ?? null,
    tierName: d.current?.tier?.name ?? null,
    rr: d.current?.rr ?? null,
    elo: d.current?.elo ?? null,
    lastChange: d.current?.last_change ?? null,
    peakTier: d.peak?.tier?.id ?? null,
    peakName: d.peak?.tier?.name ?? null,
    peakSeason: d.peak?.season?.short ?? null,
    // Parties et victoires de la saison en cours (dernier acte de la liste « seasonal »).
    seasonGames: d.seasonal?.at(-1)?.games ?? null,
    seasonWins: d.seasonal?.at(-1)?.wins ?? null,
  };
}

// Matchs déjà enregistrés chez HenrikDev : ça ne coûte presque rien en limite de requêtes.
async function fetchStats(p, key) {
  const list = await henrik(`/v1/stored-matches/${p.region}/${enc(p.name)}/${enc(p.tag)}?mode=competitive&size=20`, key);
  let k = 0, d = 0, head = 0, shots = 0, score = 0, rounds = 0, n = 0, wins = 0;
  for (const m of list ?? []) {
    const s = m.stats ?? {};
    if (typeof s.kills !== 'number') continue;
    n++;
    k += s.kills;
    d += s.deaths ?? 0;
    head += s.shots?.head ?? 0;
    shots += (s.shots?.head ?? 0) + (s.shots?.body ?? 0) + (s.shots?.leg ?? 0);
    const red = m.teams?.red ?? 0, blue = m.teams?.blue ?? 0;
    const r = typeof red === 'number' && typeof blue === 'number' ? red + blue : 0;
    if (r) { score += s.score ?? 0; rounds += r; }
    const team = String(s.team ?? '').toLowerCase();
    if (team && typeof m.teams?.[team] === 'number' && m.teams[team] > m.teams[team === 'red' ? 'blue' : 'red']) wins++;
  }
  if (!n) return null;
  return {
    matches: n,
    kd: Math.round((d ? k / d : k) * 100) / 100,
    hs: shots ? Math.round((head / shots) * 1000) / 10 : null,
    acs: rounds ? Math.round(score / rounds) : null,
    winrate: Math.round((wins / n) * 100),
  };
}

// Emblèmes de rang : liste officielle (catalogue public de Riot via valorant-api.com), téléchargés à chaque
// passage dans data/valorant-tiers/ pour être publiés avec le site plutôt que chargés depuis un autre domaine.
export async function downloadTiers(dir) {
  const { mkdir, writeFile } = await import('node:fs/promises');
  const res = await fetch('https://valorant-api.com/v1/competitivetiers', { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`liste des rangs : HTTP ${res.status}`);
  const sets = (await res.json())?.data ?? [];
  const latest = sets.at(-1);
  await mkdir(dir, { recursive: true });
  let saved = 0;
  for (const t of latest?.tiers ?? []) {
    if (!t.largeIcon || t.tier < 3) continue;
    const img = await fetch(t.largeIcon, { signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (!img?.ok) continue;
    await writeFile(`${dir}/${t.tier}.png`, Buffer.from(await img.arrayBuffer()));
    saved++;
  }
  return saved;
}

// Derniers matchs compétitifs (API v4 de HenrikDev, en direct de Riot) pour le feed.
async function fetchRecent(p, key) {
  const list = await henrik(`/v4/matches/${p.region}/pc/${enc(p.name)}/${enc(p.tag)}?mode=competitive&size=5`, key);
  if (!Array.isArray(list)) return [];
  const me = (m) => m.players?.find((x) => String(x.name).toLowerCase() === p.name.toLowerCase() && String(x.tag).toLowerCase() === p.tag.toLowerCase());
  return list.filter((m) => m.metadata?.match_id && me(m)).map((m) => {
    const pl = me(m);
    const s = pl.stats ?? {};
    const mine = m.teams?.find((t) => t.team_id === pl.team_id);
    const won = mine?.rounds?.won, lost = mine?.rounds?.lost;
    const rounds = typeof won === 'number' && typeof lost === 'number' ? won + lost : 0;
    const shots = (s.headshots ?? 0) + (s.bodyshots ?? 0) + (s.legshots ?? 0);
    const start = m.metadata.started_at ? new Date(m.metadata.started_at).getTime() : null;
    return {
      id: m.metadata.match_id,
      at: start ? new Date(start + (m.metadata.game_length_in_ms ?? 0)).toISOString() : null,
      map: m.metadata.map?.name ?? null,
      agent: pl.agent?.name ?? null,
      agentId: pl.agent?.id ?? null,
      k: s.kills ?? 0, d: s.deaths ?? 0, a: s.assists ?? 0,
      acs: rounds ? Math.round((s.score ?? 0) / rounds) : null,
      hs: shots ? Math.round(((s.headshots ?? 0) / shots) * 100) : null,
      score: rounds ? [won, lost] : null,
      result: !rounds ? null : won > lost ? 'W' : won < lost ? 'L' : 'T',
    };
  }).filter((m) => m.at);
}

export async function fetchValorant(config, previous, key, now) {
  const entries = (config.valorant ?? []).map((e) => parseRiotId(e, config.valorantRegion)).filter(Boolean);
  const prevById = new Map((previous?.players ?? []).map((p) => [p.id, p]));
  const sources = { ok: 0, failed: 0, error: null };
  const players = [];
  let down = false;

  for (const p of entries) {
    const prev = prevById.get(p.id) ?? {};
    const { seen, ...keep } = prev;
    const out = { ...keep, id: p.id, riotId: `${p.name}#${p.tag}`, name: p.label || p.name, region: p.region, errors: [] };
    if (!down) {
      try {
        // La carte (photo) une fois par jour, le rang et les stats à chaque passage.
        if (!prev.card || !prev.cardAt || now - new Date(prev.cardAt) > 864e5) {
          Object.assign(out, await fetchCard(p, key).catch(() => ({})), { cardAt: now.toISOString() });
        }
        const mmr = await fetchMmr(p, key);
        if (mmr) out.mmr = mmr;
        const stats = await fetchStats(p, key).catch((e) => { out.errors.push(`stats : ${e.message}`); return null; });
        if (stats) out.stats = stats;
        // Matchs des 14 derniers jours pour le feed (10 au plus par joueur).
        const recent = await fetchRecent(p, key).catch((e) => { out.errors.push(`matchs : ${e.message}`); return null; });
        if (recent) {
          const byId = new Map([...(prev.recent ?? []), ...recent].map((m) => [m.id, m]));
          out.recent = [...byId.values()].filter((m) => now - new Date(m.at) < 14 * 864e5).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);
        }
        out.updatedAt = now.toISOString();
        sources.ok++;
      } catch (e) {
        sources.failed++;
        out.errors.push(e.message);
        if (e.status === 429) { down = true; sources.error = 'Limite HenrikDev atteinte (429)'; }
        if (e.status === 401 || e.status === 403) { down = true; sources.error = 'Clé HenrikDev refusée'; }
      }
    }
    const status = out.errors.length ? out.errors.join(' | ') : out.mmr?.tierName ? `${out.mmr.tierName} ${out.mmr.rr ?? ''} RR` : 'pas de rang';
    console.log(`[Valo] ${out.riotId.padEnd(22)} ${status}`);
    players.push(out);
  }
  return { generatedAt: now.toISOString(), sources, players };
}
