// Relais de la feuille partagée de D’ici là.
// Il met en relation les téléphones qui ont le même lien et fait suivre leurs messages.
// Les messages sont chiffrés par les téléphones : le relais ne peut pas les lire.
// Il n’écrit rien sur le disque, ne tient aucun journal des salons ni des adresses.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8787;
const SALON = /^[A-Za-z0-9_-]{20}$/;
const MESSAGE_MAX = 24 * 1024;      // un message chiffré fait au plus 24 Ko
const PAR_SALON = 4;                // deux téléphones, plus de la marge pendant une reconnexion
const SALONS_MAX = 5000;
const RESERVE = 1200, PAR_SECONDE = 60;   // débit : une réserve pour redire toute une feuille, puis 60 messages par seconde
const SILENCE_MAX = 60 * 1000;      // un téléphone muet depuis une minute est décroché

const FICHIERS = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/page.js': ['page.js', 'text/javascript; charset=utf-8'],
  '/page.css': ['page.css', 'text/css; charset=utf-8'],
};
const contenu = Object.fromEntries(Object.entries(FICHIERS).map(([chemin, [nom, type]]) => [chemin, { type, corps: readFileSync(path.join(ICI, 'public', nom)) }]));

function entetes(hote) {
  // La page ne charge rien d’ailleurs et ne parle qu’à ce relais.
  const sur = typeof hote === 'string' && /^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(hote) ? ` wss://${hote} ws://${hote}` : '';
  return {
    'Content-Security-Policy': `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'${sur}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex, nofollow',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cache-Control': 'no-cache',
  };
}

const http = createServer((req, res) => {
  const chemin = (req.url || '/').split('?')[0];
  const base = entetes(req.headers.host);
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, base).end(); return; }
  if (chemin === '/sante') { res.writeHead(200, { ...base, 'Content-Type': 'text/plain; charset=utf-8' }).end('ok'); return; }
  if (chemin === '/robots.txt') { res.writeHead(200, { ...base, 'Content-Type': 'text/plain; charset=utf-8' }).end('User-agent: *\nDisallow: /\n'); return; }
  const f = contenu[chemin];
  if (!f) { res.writeHead(404, { ...base, 'Content-Type': 'text/plain; charset=utf-8' }).end('Page introuvable.'); return; }
  res.writeHead(200, { ...base, 'Content-Type': f.type }).end(req.method === 'HEAD' ? undefined : f.corps);
});

/** salon -> téléphones présents. Tout est en mémoire et disparaît quand le salon se vide. */
const salons = new Map();
const wss = new WebSocketServer({ noServer: true, maxPayload: MESSAGE_MAX, perMessageDeflate: false });

http.on('upgrade', (req, prise, tete) => {
  let salon = '';
  try { const u = new URL(req.url || '/', 'http://relais'); if (u.pathname === '/ws') salon = u.searchParams.get('s') || ''; } catch { /* adresse illisible */ }
  const presents = salons.get(salon);
  if (!SALON.test(salon) || (presents ? presents.size >= PAR_SALON : salons.size >= SALONS_MAX)) { prise.destroy(); return; }
  wss.handleUpgrade(req, prise, tete, (ws) => brancher(ws, salon));
});

function brancher(ws, salon) {
  let presents = salons.get(salon);
  if (!presents) { presents = new Set(); salons.set(salon, presents); }
  presents.add(ws);
  ws.vivant = true; ws.vu = Date.now(); ws.reserve = RESERVE; ws.compte = Date.now();
  ws.on('pong', () => { ws.vivant = true; });
  ws.on('message', (donnee, binaire) => {
    const h = Date.now();
    ws.reserve = Math.min(RESERVE, ws.reserve + ((h - ws.compte) / 1000) * PAR_SECONDE) - 1; ws.compte = h; ws.vu = h;
    if (binaire || ws.reserve < 0) { ws.close(1008); return; }
    // On fait suivre tel quel aux autres téléphones du salon. Rien n’est gardé.
    for (const autre of presents) if (autre !== ws && autre.readyState === 1 && autre.bufferedAmount < 1024 * 1024) autre.send(donnee, { binary: false });
  });
  const partir = () => { presents.delete(ws); if (!presents.size && salons.get(salon) === presents) salons.delete(salon); };
  ws.on('close', partir);
  ws.on('error', () => { partir(); ws.terminate(); });
}

// Les connexions mortes sont décrochées.
const menage = setInterval(() => {
  const h = Date.now();
  for (const presents of salons.values()) for (const ws of presents) {
    if (!ws.vivant || h - ws.vu > SILENCE_MAX) { ws.terminate(); continue; }
    ws.vivant = false; ws.ping();
  }
}, 25000);

// Chez certains hébergeurs (alwaysdata), le programme doit écouter l'adresse qu'ils donnent dans IP.
const ADRESSE = process.env.IP || undefined;
http.listen(PORT, ADRESSE, () => console.log(`Relais D’ici là en service sur le port ${PORT}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { clearInterval(menage); for (const p of salons.values()) for (const ws of p) ws.close(1001); http.close(() => process.exit(0)); setTimeout(() => process.exit(0), 2000).unref(); });
