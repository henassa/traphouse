// Classement sur Discord : chaque jour à 20:00 pile, un message avec le top 10 de chaque jeu.
// L'envoi est fait par ce même fichier lancé avec « node scripts/discord.mjs post » (workflow « Classement Discord »,
// déclenché à 20:00 par cron-job.org).
// Les flèches montrent qui a bougé depuis le message précédent.

const LOL_TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
const LOL_DIVS = { IV: 0, III: 1, II: 2, I: 3 };
const TOP = 10;
const cap = (s) => s.charAt(0) + s.slice(1).toLowerCase();
const num = (n) => n.toLocaleString('fr-FR').replace(/ | /g, ' ');
const clean = (s) => String(s).replace(/([*_`~|\\>])/g, '\\$1');

const GAMES = [
  {
    key: 'cs',
    title: 'CS2',
    color: 0xc4b550,
    players: (latest) => latest?.players ?? [],
    score: (p) => (p.faceit?.level && p.faceit?.elo ? p.faceit.elo : null),
    label: (p) => `FACEIT ${num(p.faceit.elo)}${p.leetify?.premier ? ` · Premier ${num(p.leetify.premier)}` : ''}`,
  },
  {
    key: 'valorant',
    title: 'Valorant',
    color: 0xff4655,
    players: (latest) => latest?.valorant?.players ?? [],
    score: (p) => (p.mmr?.tier ? p.mmr.elo ?? p.mmr.tier * 100 + (p.mmr.rr ?? 0) : null),
    label: (p) => `${p.mmr.tierName ?? `Rang ${p.mmr.tier}`} · ${p.mmr.rr ?? 0} RR`,
  },
  {
    key: 'lol',
    title: 'League of Legends',
    color: 0xc89b3c,
    players: (latest) => latest?.lol?.players ?? [],
    score: (p) => (p.solo ? LOL_TIERS.indexOf(p.solo.tier) * 400 + (LOL_DIVS[p.solo.division] ?? 0) * 100 + (p.solo.lp ?? 0) : null),
    label: (p) => {
      const t = cap(p.solo.tier);
      return `${LOL_TIERS.indexOf(p.solo.tier) >= 7 ? t : `${t} ${p.solo.division ?? ''}`.trim()} · ${p.solo.lp} LP`;
    },
  },
];

function ladder(game, latest) {
  return game.players(latest)
    .map((p) => ({ p, score: game.score(p) }))
    .filter((x) => x.score != null)
    .sort((a, b) => b.score - a.score)
    .map((x, i) => ({ ...x, pos: i + 1 }));
}

const MEDALS = ['🥇', '🥈', '🥉'];

// Places de chacun, gardées avec le site pour calculer les flèches le lendemain.
export function positions(latest) {
  return Object.fromEntries(GAMES.map((g) => [g.key, Object.fromEntries(ladder(g, latest).map((x) => [x.p.id, x.pos]))]));
}

const dayOf = (date, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);

export function ladderEmbeds(before, latest, siteUrl, label) {
  const embeds = [];
  for (const game of GAMES) {
    const rows = ladder(game, latest);
    if (!rows.length) continue;
    const old = before?.[game.key] ?? null;
    const lines = rows.slice(0, TOP).map((x) => {
      const was = old?.[x.p.id];
      const move = !old || !Object.keys(old).length ? '' : was == null ? ' 🆕' : was > x.pos ? ` ▲${was - x.pos}` : was < x.pos ? ` ▼${x.pos - was}` : '';
      return `${MEDALS[x.pos - 1] ?? `\`${String(x.pos).padStart(2)}.\``} **${clean(x.p.name)}** — ${game.label(x.p)}${move}`;
    });
    embeds.push({
      title: `Top ${Math.min(TOP, rows.length)} ${game.title}`,
      url: siteUrl ? `${siteUrl}${game.key === 'cs' ? '' : `#${game.key}`}` : undefined,
      color: game.color,
      description: lines.join('\n'),
      footer: rows.length > TOP ? { text: `${rows.length} joueurs classés · classement complet sur le site` } : undefined,
    });
  }
  return embeds;
}

// Le classement est posté chaque jour à 20:00. Au premier passage horaire après 20:00, on garde
// les places du classement publié juste avant, celui que le message vient d'afficher.
// Les flèches du message du lendemain comparent à ces places, 24 h plus tôt.
const slotOf = (date, tz) => dayOf(new Date(date.getTime() - 20 * 3600e3), tz);

export function trackDay(state, previous, latest, timezone = 'Europe/Zurich', now = new Date()) {
  const slot = slotOf(now, timezone);
  if (!state?.day) return { day: slot, positions: positions(latest) };
  if (state.day === slot) return state;
  return { day: slot, positions: positions(previous?.players ? previous : latest) };
}

// Titre du message : « classement du soir » à l'heure prévue, sinon la date et l'heure (lancement à la main).
export function postTitle(timezone = 'Europe/Zurich', now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hourCycle: 'h23' }).format(now));
  const date = new Intl.DateTimeFormat('fr-FR', { timeZone: timezone, weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  if (hour >= 19 && hour < 22) return `classement du soir, ${date}`;
  const time = new Intl.DateTimeFormat('fr-FR', { timeZone: timezone, hour: '2-digit', minute: '2-digit' }).format(now);
  return `${date}, ${time}`;
}

// Poste le classement en texte (secours si l'image échoue). Flèches : places gardées par trackDay.
export async function postDaily(url, latest, siteUrl, timezone = 'Europe/Zurich', now = new Date()) {
  const label = postTitle(timezone, now);
  const embeds = ladderEmbeds(latest.discord?.positions, latest, siteUrl);
  if (!embeds.length) {
    console.log('[Discord] classement vide, rien à poster');
    return true;
  }
  const body = {
    username: 'TRAPHOUSE',
    avatar_url: siteUrl ? `${siteUrl}icon-180.png` : undefined,
    content: `**TRAPHOUSE — ${label}**`,
    embeds,
    allowed_mentions: { parse: [] },
  };
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (res.ok) {
        console.log('[Discord] classement du jour posté');
        return true;
      }
      console.log(`[Discord] envoi refusé : HTTP ${res.status}`);
      if (res.status !== 429 && res.status < 500) return false;
    } catch (e) {
      console.log(`[Discord] envoi impossible : ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, 5000 * attempt));
  }
  return false;
}

// Poste l'image du classement (capture de card.html). Renvoie false si Discord refuse, pour retomber sur le texte.
export async function postImage(url, png, siteUrl, timezone = 'Europe/Zurich', now = new Date(), title = null) {
  const label = title ?? postTitle(timezone, now);
  const payload = {
    username: 'TRAPHOUSE',
    avatar_url: siteUrl ? `${siteUrl}icon-180.png` : undefined,
    content: `**TRAPHOUSE — ${label}**${siteUrl ? `\n<${siteUrl}>` : ''}`,
    attachments: [{ id: 0, filename: 'traphouse.png' }],
    allowed_mentions: { parse: [] },
  };
  for (let attempt = 1; attempt <= 3; attempt++) {
    const form = new FormData();
    form.append('payload_json', JSON.stringify(payload));
    form.append('files[0]', new Blob([png], { type: 'image/png' }), 'traphouse.png');
    try {
      const res = await fetch(url, { method: 'POST', body: form });
      if (res.ok) {
        console.log('[Discord] image du classement postée');
        return true;
      }
      console.log(`[Discord] image refusée : HTTP ${res.status}`);
      if (res.status !== 429 && res.status < 500) return false;
    } catch (e) {
      console.log(`[Discord] envoi impossible : ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, 5000 * attempt));
  }
  return false;
}

// ——— Envoi du classement (node scripts/discord.mjs post) ———
// Capture de la page card.html (les top 10 dans le style du site) avec le Chrome du runner.
// Si la capture échoue, on poste la version texte.
async function postFromSite() {
  const url = (process.env.DISCORD_WEBHOOK_URL ?? '').trim();
  const site = (process.env.PAGES_URL ?? '').replace(/\/?$/, '/');
  if (!url) {
    console.log('Secret DISCORD_WEBHOOK_URL absent : rien à poster.');
    return 0;
  }

  const res = await fetch(`${site}data/latest.json?t=${Date.now()}`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) {
    console.error(`Classement publié introuvable (HTTP ${res.status}).`);
    return 1;
  }
  const latest = await res.json();
  const tz = latest.timezone ?? 'Europe/Zurich';

  async function capture(query = '') {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ channel: 'chrome' });
    try {
      const page = await browser.newPage({ viewport: { width: 1240, height: 900 }, deviceScaleFactor: 3, colorScheme: 'dark' });
      await page.goto(`${site}card.html?t=${Date.now()}${query ? `&${query}` : ''}`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForSelector('body[data-ready="1"]', { timeout: 20000 });
      return await (await page.$('#card .card-root')).screenshot({ type: 'png' });
    } finally {
      await browser.close();
    }
  }

  let ok = false;
  try {
    ok = await postImage(url, await capture(), site, tz);
    // Le 1er du mois : récap du mois précédent en plus.
    const dayOfMonth = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: 'numeric' }).format(new Date()));
    if (dayOfMonth === 1) {
      const png = await capture('view=recap');
      const label = new Intl.DateTimeFormat('fr-FR', { timeZone: tz, month: 'long', year: 'numeric' }).format(new Date(Date.now() - 2 * 864e5));
      await postImage(url, png, site, tz, new Date(), `Récap du mois · ${label}`);
    }
  } catch (e) {
    console.log(`Capture impossible (${e.message}), on poste la version texte.`);
  }
  if (!ok) ok = await postDaily(url, latest, site, tz);
  return ok ? 0 : 1;
}

if (process.argv[2] === 'post') process.exit(await postFromSite());
