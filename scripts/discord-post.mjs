// Poste le classement du jour sur Discord à partir du site publié.
// Lancé chaque jour à 20:00 pile par le workflow « Classement Discord » : capture de la page card.html (les trois
// top 10 dans le style du site) avec le Chrome du runner. Si la capture échoue, on poste la version texte.
import { postDaily, postImage } from './discord.mjs';

const url = (process.env.DISCORD_WEBHOOK_URL ?? '').trim();
const site = (process.env.PAGES_URL ?? '').replace(/\/?$/, '/');
if (!url) {
  console.log('Secret DISCORD_WEBHOOK_URL absent : rien à poster.');
  process.exit(0);
}

const res = await fetch(`${site}data/latest.json?t=${Date.now()}`, { signal: AbortSignal.timeout(15000) });
if (!res.ok) {
  console.error(`Classement publié introuvable (HTTP ${res.status}).`);
  process.exit(1);
}
const latest = await res.json();
const tz = latest.timezone ?? 'Europe/Zurich';

async function capture() {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1240, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark' });
    await page.goto(`${site}card.html?t=${Date.now()}`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForSelector('body[data-ready="1"]', { timeout: 20000 });
    return await (await page.$('#card .card-root')).screenshot({ type: 'png' });
  } finally {
    await browser.close();
  }
}

let ok = false;
try {
  ok = await postImage(url, await capture(), site, tz);
} catch (e) {
  console.log(`Capture impossible (${e.message}), on poste la version texte.`);
}
if (!ok) ok = await postDaily(url, latest, site, tz);
process.exit(ok ? 0 : 1);
