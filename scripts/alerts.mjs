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
