// Page card.html : le visuel du classement, capturé par le workflow « Classement Discord » à 20:00.
// Paramètres possibles : ?demo, ?top=15, ?layout=tall, ?games=cs,lol
import { renderCard, waitImages } from './cardview.js';

const params = new URLSearchParams(location.search);
const BASE = params.has('demo') ? 'demo/' : 'data/';
const root = document.getElementById('card');

try {
  const res = await fetch(`${BASE}latest.json`, { cache: 'no-cache' });
  const data = await res.json();
  root.innerHTML = renderCard(data, {
    base: BASE,
    top: Number(params.get('top')) || 10,
    layout: params.get('layout') === 'tall' ? 'tall' : 'wide',
    games: params.get('games')?.split(',') ?? undefined,
  });
  await waitImages(root);
  // Le workflow attend ce signal (images chargées) avant la capture.
  document.body.dataset.ready = '1';
} catch (e) {
  root.textContent = `Erreur : ${e.message}`;
  document.body.dataset.ready = 'error';
}
