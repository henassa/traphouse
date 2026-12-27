// Classement League of Legends via l'API officielle de Riot (clé personnelle) :
// Riot ID → PUUID (account-v1), icône et niveau (summoner-v4), rangs Solo/Duo et Flex (league-v4).
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Région saisie dans players.json → serveur de jeu (plateforme) et routage régional.
const ROUTES = {
  euw: ['euw1', 'europe'], eune: ['eun1', 'europe'], tr: ['tr1', 'europe'], ru: ['ru', 'europe'],
  na: ['na1', 'americas'], br: ['br1', 'americas'], lan: ['la1', 'americas'], las: ['la2', 'americas'],
  kr: ['kr', 'asia'], jp: ['jp1', 'asia'], oce: ['oc1', 'sea'],
};

export function parseLolId(entry, defaultRegion) {
  const e = typeof entry === 'string' ? { riot: entry } : entry;
  const [name, tag] = String(e.riot ?? '').split('#');
  if (!name || !tag) return null;
  const region = String(e.region ?? defaultRegion ?? 'euw').toLowerCase();
  return { name: name.trim(), tag: tag.trim(), region, route: ROUTES[region] ?? ROUTES.euw, label: e.name ?? null, id: `${name.trim()}#${tag.trim()}`.toLowerCase() };
}

// Clé personnelle : 100 requêtes toutes les 2 minutes, donc une toutes les 1,3 s.
let last = 0;
async function riot(url, key) {
  const wait = last + 1300 - Date.now();
  if (wait > 0) await sleep(wait);
  last = Date.now();
  const res = await fetch(url, { headers: { 'X-Riot-Token': key }, signal: AbortSignal.timeout(15000) });
  if (res.status === 404) return null;
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} sur ${new URL(url).pathname.split('/').slice(0, 5).join('/')}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

const enc = encodeURIComponent;

function queue(entries, type) {
  const q = entries?.find((e) => e.queueType === type);
  if (!q) return null;
  return { tier: q.tier, division: q.rank ?? null, lp: q.leaguePoints ?? 0, wins: q.wins ?? 0, losses: q.losses ?? 0 };
}

async function ddragonVersion() {
  const res = await fetch('https://ddragon.leagueoflegends.com/api/versions.json', { signal: AbortSignal.timeout(15000) }).catch(() => null);
  return res?.ok ? (await res.json())[0] : null;
}

export async function fetchLol(config, previous, key, now) {
  const entries = (config.lol ?? []).map((e) => parseLolId(e, config.lolRegion)).filter(Boolean);
  const prevById = new Map((previous?.players ?? []).map((p) => [p.id, p]));
  const version = await ddragonVersion();
  // Noms des champions (numéro → nom), chargés une fois et seulement si quelqu'un est en partie.
  let champCache = null;
  const champions = async () => {
    if (champCache) return champCache;
    champCache = {};
    try {
      const d = await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${version}/data/fr_FR/champion.json`, { signal: AbortSignal.timeout(15000) })).json();
      for (const c of Object.values(d.data ?? {})) champCache[c.key] = { id: c.id, name: c.name };
    } catch {}
    return champCache;
  };
  const sources = { ok: 0, failed: 0, error: null };
  const players = [];
  const matchCache = new Map();
  let down = false;

  for (const p of entries) {
    const prev = prevById.get(p.id) ?? {};
    const [platform, regional] = p.route;
    const { seen, ...keep } = prev;
    const out = { ...keep, id: p.id, riotId: `${p.name}#${p.tag}`, name: p.label || p.name, region: p.region, errors: [] };
    if (!down) {
      try {
        // Le PUUID ne change jamais : une seule recherche par joueur.
        if (!out.puuid) {
          const acc = await riot(`https://${regional}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${enc(p.name)}/${enc(p.tag)}`, key);
          if (!acc) throw new Error('Riot ID introuvable');
          out.puuid = acc.puuid;
        }
        // Icône et niveau une fois par jour, rangs à chaque passage.
        if (!prev.iconAt || now - new Date(prev.iconAt) > 864e5) {
          const s = await riot(`https://${platform}.api.riotgames.com/lol/summoner/v4/summoners/by-puuid/${out.puuid}`, key);
          if (s) {
            out.level = s.summonerLevel ?? null;
            out.avatar = version && s.profileIconId != null ? `https://ddragon.leagueoflegends.com/cdn/${version}/img/profileicon/${s.profileIconId}.png` : prev.avatar ?? null;
            out.iconAt = now.toISOString();
          }
        }
        const leagues = await riot(`https://${platform}.api.riotgames.com/lol/league/v4/entries/by-puuid/${out.puuid}`, key);
        out.solo = queue(leagues, 'RANKED_SOLO_5x5');
        out.flex = queue(leagues, 'RANKED_FLEX_SR');
        // Partie en cours (spectator-v5) : 404 = pas en jeu.
        const QUEUES = { 420: 'Solo/Duo', 440: 'Flex', 450: 'ARAM', 400: 'Normale', 430: 'Normale', 490: 'Partie rapide', 1700: 'Arena', 1900: 'URF' };
        const g = await riot(`https://${platform}.api.riotgames.com/lol/spectator/v5/active-games/by-summoner/${out.puuid}`, key).catch(() => null);
        const mine = g?.participants?.find((x) => x.puuid === out.puuid);
        const champ = mine ? (await champions())[String(mine.championId)] : null;
        out.live = g?.gameId ? {
          queue: QUEUES[g.gameQueueConfigId] ?? 'Partie',
          start: g.gameStartTime ? new Date(g.gameStartTime).toISOString() : null,
          champion: champ?.name ?? null,
          icon: champ && version ? `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${champ.id}.png` : null,
        } : null;
        // Parties classées récentes pour le feed (match-v5) : seules les nouvelles sont demandées en détail.
        const ids = (await riot(`https://${regional}.api.riotgames.com/lol/match/v5/matches/by-puuid/${out.puuid}/ids?type=ranked&start=0&count=5`, key)) ?? [];
        const known = new Map((prev.recent ?? []).map((m) => [m.id, m]));
        const recent = [];
        for (const id of ids) {
          if (known.has(id)) { recent.push(known.get(id)); continue; }
          if (!matchCache.has(id)) matchCache.set(id, await riot(`https://${regional}.api.riotgames.com/lol/match/v5/matches/${id}`, key).catch(() => null));
          const m = matchCache.get(id);
          const me = m?.info?.participants?.find((x) => x.puuid === out.puuid);
          if (!me) continue;
          const team = m.info.participants.filter((x) => x.teamId === me.teamId);
          const teamKills = team.reduce((n, x) => n + (x.kills ?? 0), 0);
          recent.push({
            id,
            at: new Date(m.info.gameEndTimestamp ?? m.info.gameCreation).toISOString(),
            queue: m.info.queueId === 440 ? 'flex' : 'solo',
            minutes: Math.round((m.info.gameDuration ?? 0) / 60),
            champion: me.championName,
            role: me.teamPosition || null,
            k: me.kills, d: me.deaths, a: me.assists,
            cs: (me.totalMinionsKilled ?? 0) + (me.neutralMinionsKilled ?? 0),
            kp: teamKills ? Math.round(((me.kills + me.assists) / teamKills) * 100) : null,
            multi: me.pentaKills ? 'PENTAKILL' : me.quadraKills ? 'QUADRAKILL' : null,
            result: me.gameEndedInEarlySurrender ? null : me.win ? 'W' : 'L',
            version,
          });
        }
        const merged = new Map([...(prev.recent ?? []), ...recent].map((m) => [m.id, m]));
        out.recent = [...merged.values()].filter((m) => now - new Date(m.at) < 14 * 864e5).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);
        out.updatedAt = now.toISOString();
        sources.ok++;
      } catch (e) {
        sources.failed++;
        out.errors.push(e.message);
        if (e.status === 429) { down = true; sources.error = 'Limite Riot atteinte (429)'; }
        if (e.status === 401 || e.status === 403) { down = true; sources.error = 'Clé Riot refusée ou expirée'; }
      }
    }
    const rank = (q) => (q ? `${q.tier} ${q.division ?? ''} ${q.lp} LP`.replace(/\s+/g, ' ') : 'non classé');
    console.log(`[LoL] ${out.riotId.padEnd(22)} ${out.errors.length ? out.errors.join(' | ') : `solo ${rank(out.solo)} · flex ${rank(out.flex)}`}`);
    players.push(out);
  }
  return { generatedAt: now.toISOString(), sources, players };
}
