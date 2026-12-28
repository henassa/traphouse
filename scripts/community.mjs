// Fonctions « communauté » : alertes Discord (matchs et lives), streamers Twitch, calendrier des matchs.

// Alertes Discord dans un salon dédié (secret DISCORD_ALERTS_WEBHOOK_URL) :
//  - les nouveaux matchs du feed, une carte par match (les membres qui ont joué ensemble sont regroupés) ;
//  - un message quand un streamer de la liste passe en direct.
// Les clés déjà annoncées sont gardées avec le site (latest.alerts) pour ne jamais poster deux fois.
// Réglage dans players.json : "alerts": "highlights" pour ne poster que les gros moments (par défaut : tous les matchs).

const MODE = { faceit: 'FACEIT', premier: 'Premier', mm: 'Compétitif', wingman: 'Wingman', renown: 'Renown' };
const RESULT = { W: 'Victoire', L: 'Défaite', T: 'Égalité' };
const COLOR = { W: 0x5ba32b, L: 0xc23b22 };
const two = (v) => v.toFixed(2).replace('.', ',');
const num = (n) => n.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ');
const clean = (s) => String(s ?? '').replace(/([*_`~|\\>])/g, '\\$1');
const rating = (x) => { const v = Math.abs(x) <= 1 ? x * 100 : x; return `${v > 0 ? '+' : ''}${two(v)}`; };
// Une partie terminée depuis plus de 12 h n'est plus annoncée (après une panne, pas de rafale de vieux matchs).
const MAX_AGE = 12 * 3600e3;

function entries(latest, bundle) {
  const out = [];
  for (const p of latest.players ?? []) {
    for (const m of p.matches ?? []) {
      const lr = m.leetifyId ? bundle?.[m.leetifyId]?.players?.find((x) => x.steam64 === p.steam64) : null;
      const r = lr ?? m.fs ?? null;
      const hl = r?.k5 ? (r.k5 > 1 ? `${r.k5} ACES` : 'ACE') : r?.k4 ? (r.k4 > 1 ? `${r.k4}× 4K` : '4K') : r?.k >= 30 ? `${r.k} KILLS` : null;
      const lRating = typeof (lr?.rating ?? m.rating) === 'number' ? (lr?.rating ?? m.rating) : null;
      const stats = r ? [`${r.k}/${r.d}/${r.a}`, r.adr != null && `ADR ${Math.round(r.adr)}`, lRating != null ? `Leetify ${rating(lRating)}` : m.fs?.rating != null && `F. Rating ${two(m.fs.rating)}`].filter(Boolean).join(' · ') : null;
      const extra = m.source === 'premier' && m.rank ? `Premier ${num(m.rank)}` : m.source === 'faceit' && p.faceit?.elo ? `FACEIT ${num(p.faceit.elo)}` : null;
      out.push({
        key: `cs:${m.source === 'faceit' ? m.id : m.leetifyId ?? m.id}`, at: m.at, result: m.result,
        head: `CS2 · ${MODE[m.source] ?? 'Match'}${m.map ? ` · ${m.map}` : ''}`,
        title: `${RESULT[m.result] ?? 'Match terminé'}${m.score ? ` ${m.score[0]}–${m.score[1]}` : ''}`,
        url: m.leetifyId && lr ? `https://leetify.com/app/match-details/${m.leetifyId}` : m.url ?? null,
        name: p.name, avatar: p.avatar, hl, line: [stats, extra].filter(Boolean).join(' · '),
      });
    }
  }
  for (const p of latest.valorant?.players ?? []) {
    for (const m of p.recent ?? []) {
      out.push({
        key: `val:${m.id}`, at: m.at, result: m.result,
        head: `Valorant · Compétitif${m.map ? ` · ${m.map}` : ''}`,
        title: `${RESULT[m.result] ?? 'Match terminé'}${m.score ? ` ${m.score[0]}–${m.score[1]}` : ''}`,
        url: `https://tracker.gg/valorant/profile/riot/${encodeURIComponent(p.riotId ?? '')}/matches`,
        name: p.name, avatar: p.card, hl: m.k >= 30 ? `${m.k} KILLS` : m.acs >= 300 ? `ACS ${m.acs}` : null,
        line: [m.agent, `${m.k}/${m.d}/${m.a}`, m.acs != null && `ACS ${m.acs}`, m.hs != null && `HS ${m.hs} %`].filter(Boolean).join(' · '),
      });
    }
  }
  for (const p of latest.lol?.players ?? []) {
    for (const m of p.recent ?? []) {
      const kda = m.d ? (m.k + m.a) / m.d : null;
      const perfect = m.d === 0 && m.k + m.a >= 10;
      out.push({
        key: `lol:${m.id}`, at: m.at, result: m.result,
        head: `League of Legends · ${m.queue === 'flex' ? 'Flex' : 'Solo/Duo'} · ${m.minutes} min`,
        title: m.result ? RESULT[m.result] : 'Remake',
        url: `https://www.op.gg/summoners/${p.region ?? 'euw'}/${encodeURIComponent((p.riotId ?? '').replace('#', '-'))}`,
        name: p.name, avatar: p.avatar, hl: m.multi ?? (perfect ? 'PARTIE PARFAITE' : null),
        line: [m.champion, `${m.k}/${m.d}/${m.a}`, `KDA ${kda == null ? 'parfait' : two(kda)}`, `${m.cs} CS`].filter(Boolean).join(' · '),
        thumb: m.version && m.champion ? `https://ddragon.leagueoflegends.com/cdn/${m.version}/img/champion/${m.champion}.png` : null,
      });
    }
  }
  // Regroupe par match.
  const groups = new Map();
  for (const e of out) {
    const g = groups.get(e.key);
    if (!g) groups.set(e.key, { ...e, players: [e] });
    else if (!g.players.some((x) => x.name === e.name)) g.players.push(e);
  }
  return [...groups.values()].map((g) => ({ ...g, hl: g.players.find((x) => x.hl)?.hl ?? null }));
}

function matchEmbed(g) {
  const star = g.players.find((x) => x.hl);
  return {
    author: { name: g.head },
    title: star ? `${star.name} : ${star.hl}` : g.title,
    url: g.url ?? undefined,
    color: star ? 0xc4b550 : COLOR[g.result] ?? 0x7a7a7a,
    description: [
      star ? `**${g.title}**${g.players.length > 1 ? ', en groupe' : ''}` : g.players.length > 1 ? 'En groupe' : null,
      ...g.players.map((x) => `**${clean(x.name)}**${x.line ? ` — ${x.line}` : ''}${x.hl ? ` · **${x.hl}**` : ''}`),
    ].filter(Boolean).join('\n'),
    thumbnail: g.players.length === 1 && (g.thumb ?? g.players[0].avatar) ? { url: g.thumb ?? g.players[0].avatar } : undefined,
    timestamp: g.at,
  };
}

// Photo d'un streamer : celle du profil Steam du membre au même nom (ou au steam64 indiqué), sinon Twitch.
const squash = (x) => String(x ?? '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
function memberAvatar(latest, s) {
  const keys = [squash(s.name), squash(s.login)].filter(Boolean);
  const all = [...(latest.players ?? []), ...(latest.valorant?.players ?? []).map((p) => ({ ...p, avatar: p.card })), ...(latest.lol?.players ?? [])];
  const hit = (s.steam64 && all.find((p) => p.steam64 === s.steam64)) || all.find((p) => p.avatar && keys.includes(squash(p.name)));
  return hit?.avatar ?? s.avatar ?? null;
}

function streamEmbed(s) {
  return {
    author: { name: `${s.name} est en live sur Twitch` },
    title: s.title || s.url,
    url: s.url,
    color: 0x9146ff,
    description: [s.game && `Joue à **${clean(s.game)}**`, s.viewers != null && `${num(s.viewers)} spectateurs`].filter(Boolean).join(' · ') || undefined,
    thumbnail: s.avatar ? { url: s.avatar } : undefined,
  };
}

async function post(url, embeds, siteUrl) {
  for (let i = 0; i < embeds.length; i += 10) {
    const body = { username: 'TRAPHOUSE', avatar_url: siteUrl ? `${siteUrl}icon-180.png` : undefined, embeds: embeds.slice(i, i + 10), allowed_mentions: { parse: [] } };
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) { console.log(`[Alertes] envoi refusé : HTTP ${res.status}`); return false; }
    } catch (e) {
      console.log(`[Alertes] envoi impossible : ${e.message}`);
      return false;
    }
  }
  return true;
}

export async function sendAlerts({ url, previous, latest, bundle, siteUrl, mode = 'all', now = new Date() }) {
  const groups = entries(latest, bundle);
  const live = (latest.streams?.list ?? []).filter((s) => s.live).map((s) => s.login);
  const state = { seen: groups.map((g) => g.key).slice(0, 2000), live };
  // Tout premier passage : on note ce qui existe déjà, sans rien poster.
  if (!url || !previous) return state;

  const seen = new Set(previous.seen ?? []);
  const fresh = groups
    .filter((g) => !seen.has(g.key) && g.at && now - new Date(g.at) < MAX_AGE)
    .filter((g) => mode !== 'highlights' || g.hl)
    .sort((a, b) => a.at.localeCompare(b.at))
    .slice(-20);
  const wasLive = new Set(previous.live ?? []);
  const started = (latest.streams?.list ?? []).filter((s) => s.live && !wasLive.has(s.login));

  const embeds = [...started.map((x) => streamEmbed({ ...x, avatar: memberAvatar(latest, x) })), ...fresh.map(matchEmbed)];
  if (!embeds.length) {
    console.log('[Alertes] rien de nouveau');
    return state;
  }
  const ok = await post(url, embeds, siteUrl);
  console.log(`[Alertes] ${started.length} stream(s), ${fresh.length} match(s) ${ok ? 'annoncé(s)' : 'non envoyé(s)'}`);
  // Si Discord a refusé, on réessaiera au passage suivant.
  return ok ? state : { seen: [...seen], live: [...wasLive] };
}

// ——— Streamers Twitch ———
// Streamers du Discord : liste « streams » de players.json (liens Twitch ou pseudos).
// Avec les secrets TWITCH_CLIENT_ID et TWITCH_CLIENT_SECRET (application gratuite sur dev.twitch.tv),
// on sait qui est en direct, avec le titre, le jeu et le nombre de spectateurs. Sans eux : juste les liens.

const login = (entry) => {
  const raw = typeof entry === 'string' ? entry : entry?.url ?? entry?.twitch ?? '';
  const m = String(raw).trim().match(/(?:twitch\.tv\/)?([A-Za-z0-9_]{3,25})\/?$/);
  return m ? m[1].toLowerCase() : null;
};

export async function fetchStreams(config, previous, clientId, clientSecret, now) {
  const entries = (config ?? []).map((e) => ({ login: login(e), name: typeof e === 'object' ? e.name ?? null : null, steam64: typeof e === 'object' && e.steam64 ? String(e.steam64) : null })).filter((e) => e.login);
  if (!entries.length) return null;
  const prev = new Map((previous?.list ?? []).map((x) => [x.login, x]));
  const base = entries.map((e) => ({ ...prev.get(e.login), login: e.login, steam64: e.steam64, name: e.name ?? prev.get(e.login)?.name ?? e.login, url: `https://www.twitch.tv/${e.login}`, live: false }));
  if (!clientId || !clientSecret) {
    console.log('[Twitch] pas de secrets TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET : liens sans statut en direct');
    return { generatedAt: now.toISOString(), checked: false, list: base };
  }

  const tok = await fetch(`https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(clientId)}&client_secret=${encodeURIComponent(clientSecret)}&grant_type=client_credentials`, { method: 'POST', signal: AbortSignal.timeout(15000) });
  if (!tok.ok) throw new Error(`jeton refusé (HTTP ${tok.status})`);
  const { access_token: token } = await tok.json();
  const headers = { 'Client-Id': clientId, Authorization: `Bearer ${token}` };
  const q = (key) => entries.map((e) => `${key}=${e.login}`).join('&');

  const users = await (await fetch(`https://api.twitch.tv/helix/users?${q('login')}`, { headers, signal: AbortSignal.timeout(15000) })).json();
  const streams = await (await fetch(`https://api.twitch.tv/helix/streams?${q('user_login')}&first=100`, { headers, signal: AbortSignal.timeout(15000) })).json();
  const userBy = new Map((users.data ?? []).map((u) => [u.login, u]));
  const liveBy = new Map((streams.data ?? []).map((s) => [s.user_login, s]));

  const list = base.map((x) => {
    const u = userBy.get(x.login);
    const s = liveBy.get(x.login);
    return {
      ...x,
      name: entries.find((e) => e.login === x.login)?.name ?? u?.display_name ?? x.name,
      avatar: u?.profile_image_url ?? x.avatar ?? null,
      live: !!s,
      title: s?.title ?? null,
      game: s?.game_name ?? null,
      viewers: s?.viewer_count ?? null,
      startedAt: s?.started_at ?? null,
    };
  }).sort((a, b) => (b.live - a.live) || (b.viewers ?? 0) - (a.viewers ?? 0) || a.name.localeCompare(b.name));
  console.log(`[Twitch] ${list.filter((x) => x.live).length}/${list.length} en direct`);
  return { generatedAt: now.toISOString(), checked: true, list };
}


// ——— Calendrier ———
// Calendrier des matchs à venir : praccs (flux .ics de pracc.com), matchs de ligue FACEIT (ESEA…)
// et événements ajoutés à la main dans players.json.
// Une source en panne garde ses événements du passage précédent au lieu de les faire disparaître.

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const idFrom = (s) => String(s ?? '').match(UUID)?.[0] ?? null;

// ——— ICS (pracc.com) ———

const unescapeIcs = (s) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

// Date ICS : 20261228T190000Z (UTC), 20261228T200000 avec TZID, ou 20261228 (journée entière).
function icsDate(value, params, zonedToUtc) {
  const m = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h = '00', mi = '00', s = '00', z] = m;
  if (z) return new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s)).toISOString();
  const tz = params.TZID?.replace(/^"|"$/g, '');
  return zonedToUtc(`${y}-${mo}-${d}T${h}:${mi}:${s}`, tz);
}

export function parseIcs(text, zonedToUtc) {
  // Les lignes longues sont repliées : une ligne qui commence par un espace continue la précédente.
  const lines = text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const events = [];
  let cal = {};
  let ev = null;
  for (const line of lines) {
    const i = line.indexOf(':');
    if (i < 0) continue;
    const [name, ...rawParams] = line.slice(0, i).split(';');
    const value = line.slice(i + 1);
    const params = Object.fromEntries(rawParams.map((p) => p.split('=')));
    const key = name.toUpperCase();
    if (key === 'BEGIN' && value === 'VEVENT') ev = {};
    else if (key === 'END' && value === 'VEVENT') { if (ev) events.push(ev); ev = null; }
    else if (ev) {
      if (key === 'DTSTART' || key === 'DTEND') ev[key] = icsDate(value, params, zonedToUtc);
      else ev[key] = unescapeIcs(value);
    } else cal[key] = unescapeIcs(value);
  }
  return { cal, events };
}

async function fetchPracc(url, zonedToUtc) {
  const res = await fetch(url, { headers: { Accept: 'text/calendar' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const { cal, events } = parseIcs(await res.text(), zonedToUtc);
  const team = cal['X-WR-CALNAME'] || cal.DESCRIPTION?.match(/team (.+)$/i)?.[1] || null;
  return events
    .filter((e) => e.DTSTART)
    .map((e) => ({
      id: `pracc:${e.UID ?? e.DTSTART + e.SUMMARY}`,
      source: 'pracc',
      game: 'cs2',
      team,
      title: e.SUMMARY || 'Pracc',
      start: e.DTSTART,
      end: e.DTEND ?? null,
      details: [e.LOCATION, e.DESCRIPTION].filter(Boolean).join('\n').trim() || null,
      url: e.URL || null,
    }));
}

// ——— Ligues FACEIT (ESEA, championnats) ———
// Les compétitions sont trouvées dans l'historique FACEIT des joueurs (un match de la saison suffit),
// ou ajoutées à la main dans players.json (« calendar.faceit »).

async function fetchChampionship(c, getJson, key) {
  const headers = { Authorization: `Bearer ${key}` };
  const out = [];
  for (const type of ['ongoing', 'upcoming']) {
    for (let offset = 0; offset < 1000; offset += 100) {
      const page = await getJson(`https://open.faceit.com/data/v4/championships/${c.id}/matches?type=${type}&offset=${offset}&limit=100`, { headers, gap: 250 });
      const items = page?.items ?? [];
      for (const m of items) {
        const factions = Object.values(m.teams ?? {});
        const mine = factions.find((t) => c.teams.has(t.faction_id) || c.teams.has(t.team_id));
        if (!mine) continue;
        const other = factions.find((t) => t !== mine);
        const at = m.scheduled_at ?? m.started_at ?? m.configured_at;
        if (!at) continue;
        out.push({
          id: `faceit:${m.match_id}`,
          source: /esea/i.test(m.competition_name ?? c.name ?? '') ? 'esea' : 'faceit',
          game: 'cs2',
          team: mine.name ?? null,
          title: `${mine.name ?? 'TRAPHOUSE'} vs ${other?.name ?? 'à définir'}`,
          start: new Date(at * 1000).toISOString(),
          end: null,
          details: m.competition_name ?? c.name ?? null,
          url: m.faceit_url?.replace('{lang}', 'fr') ?? null,
          live: type === 'ongoing',
        });
      }
      if (items.length < 100) break;
    }
  }
  return out;
}

async function teamCompetitions(teamId, getJson, key, now) {
  const headers = { Authorization: `Bearer ${key}` };
  const team = await getJson(`https://open.faceit.com/data/v4/teams/${teamId}`, { headers, gap: 250 });
  const members = (team?.members ?? []).map((m) => m.user_id).filter(Boolean).slice(0, 10);
  const from = Math.floor(now.getTime() / 1000) - 120 * 86400;
  const out = new Map();
  for (const uid of members) {
    const h = await getJson(`https://open.faceit.com/data/v4/players/${uid}/history?game=cs2&from=${from}&limit=50`, { headers, gap: 250 }).catch(() => null);
    for (const m of h?.items ?? []) {
      if (m.competition_type !== 'championship' || !m.competition_id) continue;
      const ours = Object.values(m.teams ?? {}).some((t) => t.team_id === teamId || t.faction_id === teamId);
      if (!ours) continue;
      const at = m.finished_at ? new Date(m.finished_at * 1000).toISOString() : null;
      const prev = out.get(m.competition_id);
      if (!prev || (at && at > (prev.at ?? ''))) out.set(m.competition_id, { id: m.competition_id, name: m.competition_name ?? null, at });
    }
  }
  return [...out.values()];
}

// ——— Événements ajoutés à la main ———
// { "date": "2026-12-28 20:00", "title": "Pracc vs Team X", "game": "valorant", "details": "Ascent / Lotus", "url": "…" }
function manualEvents(list, zonedToUtc, timezone) {
  return (list ?? []).flatMap((e, i) => {
    const m = String(e.date ?? '').match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}):(\d{2}))?/);
    if (!m) return [];
    const start = zonedToUtc(`${m[1]}T${(m[2] ?? '00').padStart(2, '0')}:${m[3] ?? '00'}:00`, timezone);
    return [{
      id: `manual:${i}:${m[0]}`,
      source: 'manual',
      game: e.game ?? 'cs2',
      team: e.team ?? null,
      title: e.title ?? 'Match',
      start,
      end: null,
      details: e.details ?? null,
      url: e.url ?? null,
      allDay: !m[2],
    }];
  });
}

// Heure locale « 2026-12-28T20:00:00 » dans un fuseau → ISO UTC.
export function zonedToUtcFactory(defaultTz) {
  return (local, tz = defaultTz) => {
    const zone = tz || defaultTz;
    const guess = new Date(`${local}Z`);
    if (Number.isNaN(guess.getTime())) return null;
    try {
      const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
        timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
      }).formatToParts(guess).map((p) => [p.type, p.value]));
      const asZone = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
      return new Date(guess.getTime() - (asZone - guess.getTime())).toISOString();
    } catch {
      return guess.toISOString();
    }
  };
}

export async function buildCalendar({ config, previous, faceitKey, praccUrls, competitions, getJson, now, timezone }) {
  const zonedToUtc = zonedToUtcFactory(timezone);
  const prevEvents = previous?.events ?? [];
  const keep = (source) => prevEvents.filter((e) => e.source === source || (source === 'faceit' && e.source === 'esea'));
  const events = [];
  const errors = [];

  // Praccs
  if (praccUrls.length) {
    try {
      for (const url of praccUrls) events.push(...await fetchPracc(url, zonedToUtc));
      console.log(`[Calendrier] pracc : ${events.length} match(s) à venir`);
    } catch (e) {
      errors.push(`pracc : ${e.message}`);
      console.log(`[Calendrier] pracc indisponible (${e.message}), on garde les matchs déjà connus`);
      events.push(...keep('pracc'));
    }
  }

  // Ligues FACEIT : celles vues dans l'historique + celles de players.json
  // On continue de suivre une compétition 90 jours après le dernier match joué dedans.
  const champs = new Map();
  for (const c of previous?.competitions ?? []) {
    if (c.lastSeen && now - new Date(c.lastSeen) > 90 * 864e5) continue;
    champs.set(c.id, { id: c.id, name: c.name, teams: new Set(c.teams ?? []), lastSeen: c.lastSeen ?? null });
  }
  for (const c of competitions) {
    const entry = champs.get(c.id) ?? { id: c.id, name: c.name, teams: new Set() };
    if (c.teamId) entry.teams.add(c.teamId);
    entry.name = c.name ?? entry.name;
    entry.lastSeen = [entry.lastSeen, c.at].filter(Boolean).sort().at(-1) ?? null;
    champs.set(c.id, entry);
  }
  // Équipes FACEIT de players.json (« calendar.teams ») : on retrouve leurs compétitions (ESEA…)
  // dans l'historique des membres de l'équipe, même ceux qui ne sont pas dans le classement.
  if (faceitKey) {
    for (const t of config.calendar?.teams ?? []) {
      const teamId = idFrom(typeof t === 'string' ? t : t.team);
      if (!teamId) continue;
      try {
        const found = await teamCompetitions(teamId, getJson, faceitKey, now);
        for (const c of found) {
          const entry = champs.get(c.id) ?? { id: c.id, name: c.name, teams: new Set() };
          entry.teams.add(teamId);
          entry.name = c.name ?? entry.name;
          entry.lastSeen = [entry.lastSeen, c.at].filter(Boolean).sort().at(-1) ?? null;
          champs.set(c.id, entry);
        }
        console.log(`[Calendrier] équipe ${teamId} : ${found.length ? [...new Set(found.map((c) => c.name))].join(', ') : 'aucune compétition récente'}`);
      } catch (e) {
        errors.push(`équipe ${teamId} : ${e.message}`);
      }
    }
  }
  for (const c of config.calendar?.faceit ?? []) {
    const id = idFrom(c.championship);
    const team = idFrom(c.team);
    if (!id || !team) continue;
    const entry = champs.get(id) ?? { id, name: c.name ?? null, teams: new Set() };
    entry.teams.add(team);
    entry.lastSeen = now.toISOString();
    champs.set(id, entry);
  }
  if (faceitKey && champs.size) {
    const before = events.length;
    try {
      for (const c of champs.values()) if (c.teams.size) events.push(...await fetchChampionship(c, getJson, faceitKey));
      console.log(`[Calendrier] FACEIT : ${events.length - before} match(s) dans ${champs.size} compétition(s)`);
    } catch (e) {
      events.length = before;
      errors.push(`FACEIT : ${e.message}`);
      console.log(`[Calendrier] FACEIT indisponible (${e.message}), on garde les matchs déjà connus`);
      events.push(...keep('faceit'));
    }
  }

  events.push(...manualEvents(config.calendar?.events, zonedToUtc, timezone));

  // Seuls les événements à venir (ou commencés il y a moins de 3 h) sont gardés, sans doublon.
  const seen = new Set();
  const upcoming = events
    .filter((e) => e.start && new Date(e.end ?? e.start).getTime() > now.getTime() - 3 * 3600e3)
    .filter((e) => !seen.has(e.id) && seen.add(e.id))
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, 100);

  return {
    generatedAt: now.toISOString(),
    // Gardées pour les passages suivants : une compétition reste suivie même sans nouveau match joué.
    competitions: [...champs.values()].map((c) => ({ id: c.id, name: c.name, teams: [...c.teams], lastSeen: c.lastSeen ?? null })),
    events: upcoming,
    errors,
  };
}
