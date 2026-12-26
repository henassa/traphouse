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
