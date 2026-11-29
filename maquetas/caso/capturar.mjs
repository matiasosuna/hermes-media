// La pantalla del caso (Beginner 2), como la ve el alumno en el celu, con la página nueva y la API simulada: nada llega a la
// API de verdad (todo /api/ lo contesta este script). Los estilos y scripts son los publicados en hermestarot444.com.
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';
const dir = new URL('./', import.meta.url).pathname;
const html = readFileSync(dir + 'exercises.html', 'utf8');
mkdirSync(dir + 'out', { recursive: true });
const CONSIGNA = `**Someone asks:** “I want to leave my job and open my own business. What should I keep in mind?”

**They drew:** The Fool.

Book T reads the Fool by the kind of question ([Major Arcana: 0 to 4](https://hermestarot444.com/course/study/#l/majors-0-4)). What kind is this one?

**What do you tell them?** Three lines at most.`;
const ej = { id: 901, titulo: 'Beginner 2 · Case: a new business', consigna: CONSIGNA, cartas: [['0', 0]], hasta: '', created_at: '2026-11-29T20:00:00.000Z', autocheck: false, lineas: 3 };
const me = { user: { id: 'u1', name: 'Ana Uno', email: 'ana@example.com', picture: '' }, miembro: true, admin: false };
let mensajes = [], estado = 'hacer';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA, serviceWorkers: 'block' });
const json = (route, x, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(x) });
await ctx.route('**/*', async (route) => {
  const r = route.request(), u = new URL(r.url());
  if (u.hostname !== 'hermestarot444.com' && !/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) return route.abort();
  if (u.pathname === '/course/exercises/') return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html });
  if (!u.pathname.startsWith('/api/')) return r.method() === 'GET' ? route.continue() : route.abort();
  if (u.pathname === '/api/me') return json(route, me);
  if (u.pathname === '/api/club/avisos') return json(route, { avisos: [], sin_leer: 0 });
  if (u.pathname === '/api/club/ejercicios/901') return json(route, { ejercicio: ej, mensajes, resultado: '', estado, admin: false, rapido: { pedido: false } });
  if (u.pathname === '/api/club/ejercicios/901/mensajes' && r.method() === 'POST') {
    const b = JSON.parse(r.postData() || '{}');
    mensajes = [{ id: 1, admin: false, texto: b.texto, cartas: [], created_at: new Date().toISOString(), nombre: 'Ana Uno', foto: '', mio: true, editable: true }];
    estado = 'enviado';
    return json(route, { ok: true, created_at: new Date().toISOString() }, 201);
  }
  return json(route, {});
});
const page = await ctx.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
await page.goto('https://hermestarot444.com/course/exercises/?id=901', { waitUntil: 'networkidle' });
await page.waitForSelector('#escribir textarea');
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(800);
const leer = () => page.evaluate(() => ({ cuenta: document.querySelector('#escribir .cuenta')?.textContent, pasado: !!document.querySelector('#escribir .cuenta.pasado'),
  enviar: !document.querySelector('#escribir .enviar')?.disabled, cartas: !!document.querySelector('#escribir .btn.sec'), filas: document.querySelector('#escribir textarea').rows }));
const log = [];
await page.screenshot({ path: dir + 'out/1-caso.png', fullPage: true });
log.push(['vacío', await leer()]);
const ta = page.locator('#escribir textarea');
await ta.click();
await ta.pressSequentially('It’s a material question, so Book T reads the Fool as folly. Don’t jump blind: plan the money first.', { delay: 5 });
await page.waitForTimeout(300);
log.push(['bien', await leer()]);
await page.screenshot({ path: dir + 'out/2-escribiendo.png' });
await ta.pressSequentially(' Keep your job until the first clients are real, and write down what the business needs each month to survive.', { delay: 5 });
await page.waitForTimeout(300);
log.push(['de más', await leer()]);
await page.screenshot({ path: dir + 'out/3-de-mas.png' });
// vuelve a 3 líneas y lo manda
await ta.fill('It’s a material question, so Book T reads the Fool as folly. Don’t jump blind: plan the money first.');
await ta.dispatchEvent('input');
await page.waitForTimeout(300);
await page.locator('#escribir .enviar').click();
await page.waitForTimeout(1200);
log.push(['mandado', await leer()]);
await page.screenshot({ path: dir + 'out/4-mandado.png', fullPage: true });
// en la compu: el mismo cuadro, más ancho
await page.setViewportSize({ width: 1280, height: 900 });
await page.waitForTimeout(500);
await page.screenshot({ path: dir + 'out/5-compu.png' });
console.log(JSON.stringify({ log, errores }, null, 1));
await browser.close();
