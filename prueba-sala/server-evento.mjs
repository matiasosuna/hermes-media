// Prueba de la sala de un EVENTO pago (12/12/2026, antes del live de las 11 am NY; Matías: «probala vos con github»).
// Una copia en esta máquina: la web de tarot-web main armada con build.sh (sitio/ + functions/_middleware.js, como Pages),
// la API real (functions/api) con D1 en memoria (tests/helpers.js), el Realtime de PREVIEW y un R2 de mentira en memoria
// (la grabación se arma acá y se guarda en GRAB_OUT: no va a R2, ni a Telegram, ni a la biblioteca de producción).
// El evento se crea como en producción (crearEvento de worker/eventos.js: sala al azar, publica = 1, bloqueada = 1, mic solo de
// quien modera) y empieza en EMPIEZA_MIN minutos. Cuentas de prueba: owner = Hermes (admin), c1 = Clara (compró el lugar),
// n1 = Nora (cuenta con login que NO compró). Uso: node server-evento.mjs <repo tarot-web> <puerto>
import http from 'node:http';
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
const [REPO, PUERTO = '8798'] = process.argv.slice(2);
const GRAB_OUT = process.env.GRAB_OUT || 'grabacion.webm';
const EMPIEZA_MIN = +(process.env.EMPIEZA_MIN || 13);
const H = await import(REPO + '/tests/helpers.js');
const { onRequest } = await import(REPO + '/functions/api/[[path]].js');
const { crearEvento } = await import(REPO + '/worker/eventos.js');
const SECRET = process.env.REALTIME_CLUB_APP_SECRET; if (!SECRET) { console.error('falta REALTIME_CLUB_APP_SECRET'); process.exit(1); }

// R2 de mentira (binding GRABACIONES): multipart en memoria; al terminar, el archivo entero va a GRAB_OUT
const r2 = new Map(), subidas = new Map(), r2log = [];
const GRABACIONES = {
  async createMultipartUpload(key) { const id = 'up' + (subidas.size + 1); subidas.set(id, { key, partes: new Map() }); r2log.push({ t: Date.now(), op: 'iniciar', key }); return { key, uploadId: id }; },
  resumeMultipartUpload(key, id) {
    const s = subidas.get(id);
    return {
      async uploadPart(n, data) {
        const b = Buffer.from(data instanceof ArrayBuffer ? new Uint8Array(data) : data);
        s.partes.set(n, b); r2log.push({ t: Date.now(), op: 'parte', n, bytes: b.length });
        return { partNumber: n, etag: `e${n}-${b.length}` };
      },
      async complete(parts) {
        const buf = Buffer.concat([...parts].sort((a, b) => a.partNumber - b.partNumber).map((p) => s.partes.get(p.partNumber)));
        r2.set(key, buf); writeFileSync(GRAB_OUT, buf); r2log.push({ t: Date.now(), op: 'terminar', partes: parts.length, bytes: buf.length });
        return { key, size: buf.length };
      },
      async abort() { subidas.delete(id); r2log.push({ t: Date.now(), op: 'cancelar' }); },
    };
  },
  async get(key) { const b = r2.get(key); return b ? { body: b, size: b.length } : null; },
  async delete(key) { r2.delete(key); },
};

const env = H.makeEnv({ REALTIME_APP_ID: '1c62613e0e7304537450ce8d734942d7', REALTIME_APP_SECRET: SECRET, GRABACIONES });
const raw = env.DB.raw;

// el aviso al instante (Durable Object SalaAviso en producción): WebSockets en este mismo servidor
const { WebSocketServer } = await import('ws');
const wss = new WebSocketServer({ noServer: true }), socketsDe = new Map();
env.AVISO = { idFromName: (n) => n, get: (sala) => ({ fetch: async (u) => {
  const url = new URL(u);
  if (url.pathname === '/avisar') {
    const menos = url.searchParams.get('menos');
    for (const w of socketsDe.get(sala) || []) if (w.sid !== menos) try { w.send('cambio'); } catch (e) {}
    return new Response('ok');
  }
  return new Response(null, { headers: { 'x-aviso-sala': sala, 'x-aviso-sid': url.searchParams.get('s') || '' } });
} }) };

const key = await H.makeKey(); H.mockJwks([key]);
const cuentas = {
  owner: H.claims({ sub: 'owner-1', email: 'owner@example.com', name: 'Hermes', picture: '' }),
  c1: H.claims({ sub: 'c-1', email: 'clara@example.com', name: 'Clara', picture: '' }),
  n1: H.claims({ sub: 'n-1', email: 'nora@example.com', name: 'Nora', picture: '' }),
};
for (const c of Object.values(cuentas)) await H.login(env, key, c); // crea las cuentas (users)
const idDe = (email) => raw.prepare('SELECT id FROM users WHERE email = ?').get(email)?.id;

// el evento, como lo crea Hermes desde el panel (el taller de hoy es «taller», 90 min); empieza en EMPIEZA_MIN minutos
const inicio = Math.floor((Date.now() + EMPIEZA_MIN * 60e3) / 60e3) * 60e3;
const ev = await crearEvento(env, { tipo: 'taller', inicio, titulo: 'Test workshop · copy', minutos: 90, precio: 22 });
// Clara compró su lugar (lo que deja el webhook de Stripe: compra pagada con su cuenta)
const ahora = Date.now();
raw.prepare(`INSERT INTO compras (session_id, producto, email, estado, token, creada, pagada, monto, moneda, evento_id, user_id, nombre)
  VALUES ('cs_test_prueba_clara', 'evento', 'clara@example.com', 'pagada', 'tok_prueba_clara', ?, ?, 2200, 'usd', ?, ?, 'Clara')`)
  .run(ahora, ahora, ev.id, String(idDe('clara@example.com')));
console.log(`evento ${ev.id} sala ${ev.sala} empieza ${new Date(inicio).toISOString()}`);

const tipos = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', json: 'application/json',
  webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', ico: 'image/x-icon', woff2: 'font/woff2', webmanifest: 'application/manifest+json', mp3: 'audio/mpeg' };
function estatico(ruta) {
  let f = REPO + '/sitio' + decodeURIComponent(ruta);
  if (existsSync(f) && statSync(f).isDirectory()) {
    if (!ruta.endsWith('/')) return new Response(null, { status: 308, headers: { location: ruta + '/' } });
    f += 'index.html';
  }
  if (!existsSync(f)) return new Response('not found', { status: 404 });
  return new Response(readFileSync(f), { headers: { 'content-type': tipos[f.split('.').pop()] || 'application/octet-stream' } });
}
const MW = await import(REPO + '/functions/_middleware.js');
const api = []; // las llamadas a /api/grabaciones y los errores de /api/sala (para el resumen)
const json = (res, d, st = 200) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(d)); };
const filas = (sql, ...a) => { try { return raw.prepare(sql).all(...a).map((r) => ({ ...r })); } catch (e) { return [{ error: e.message }]; } };

const servidor = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === '/control/hora') return json(res, { t: Date.now() });
    if (url.pathname === '/debug/estado') return json(res, {
      evento: { ...ev, inicio: Number(ev.inicio) }, ids: { clara: idDe('clara@example.com'), nora: idDe('nora@example.com'), hermes: idDe('owner@example.com') },
      sala_estado: filas('SELECT sala, publica, bloqueada, permisos, admitidos, grabando FROM sala_estado WHERE sala = ?', ev.sala)[0] || null,
      grabaciones: filas('SELECT id, nombre, titulo, fecha, estado, tamano, gratis FROM grabaciones'), r2: r2log, api,
      correo: filas('SELECT tipo, para, asunto FROM correo_cola').length,
    });
    if (url.pathname === '/entrar-como') {
      const c = await H.login(env, key, cuentas[url.searchParams.get('u')]);
      res.writeHead(302, { 'set-cookie': c + '; Path=/; HttpOnly; SameSite=Lax', location: url.searchParams.get('a') || '/room/?r=' + ev.sala }); return res.end();
    }
    if (url.pathname.startsWith('/api/')) {
      const trozos = []; for await (const c of req) trozos.push(c);
      const body = Buffer.concat(trozos); // binario: los pedazos de la grabación
      const request = new Request(url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body });
      const r = await onRequest({ request, env, params: {}, waitUntil: () => {}, next: () => new Response(null, { status: 404 }) });
      const buf = Buffer.from(await r.arrayBuffer());
      const ruta = url.pathname.replace('/api/', '');
      if (ruta.startsWith('grabaciones')) api.push({ t: Date.now(), m: req.method, ruta, status: r.status, enviado: body.length, resp: buf.toString().slice(0, 160) });
      else if (r.status >= 400 && ruta.startsWith('sala') && ruta !== 'sala/stats') api.push({ t: Date.now(), m: req.method, ruta, status: r.status, resp: buf.toString().slice(0, 160) });
      const h = {}; r.headers.forEach((v, k) => { h[k] = v; });
      if (h['set-cookie']) h['set-cookie'] = h['set-cookie'].replace(/;\s*Secure/gi, '');
      res.writeHead(r.status, h); return res.end(buf);
    }
    const request = new Request(url, { method: req.method, headers: req.headers });
    const r = await MW.onRequest({ request, env: { ...env, ASSETS: { fetch: (rq) => estatico(new URL(rq.url).pathname) } }, params: {},
      waitUntil: () => {}, next: () => estatico(url.pathname) });
    const h = {}; r.headers.forEach((v, k) => { h[k] = v; });
    if (h['set-cookie']) h['set-cookie'] = h['set-cookie'].replace(/;\s*Secure/gi, '');
    res.writeHead(r.status, h); return res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) { console.error('error del servidor:', e.stack); res.writeHead(500); res.end('error'); }
});
servidor.on('upgrade', async (req, socket, head) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname !== '/api/sala/eventos') return socket.destroy();
    const r = await onRequest({ request: new Request(url, { method: 'GET', headers: req.headers }), env, params: {}, waitUntil: () => {}, next: () => new Response(null, { status: 404 }) });
    const sala = r.headers.get('x-aviso-sala');
    if (!sala) { socket.write(`HTTP/1.1 ${r.status} No\r\n\r\n`); return socket.destroy(); }
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.sid = r.headers.get('x-aviso-sid');
      if (!socketsDe.has(sala)) socketsDe.set(sala, new Set());
      socketsDe.get(sala).add(ws);
      ws.on('message', (m) => { if (String(m) === 'ping') ws.send('pong'); });
      ws.on('close', () => socketsDe.get(sala)?.delete(ws));
    });
  } catch (e) { console.error('error del aviso:', e.message); socket.destroy(); }
});
servidor.listen(+PUERTO, '127.0.0.1', () => console.log(`copia del evento lista en :${PUERTO}`));
