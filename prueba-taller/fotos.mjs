// Prueba de la herramienta del taller 12/12 (tarot-web rama taller-1212), sin gente real: la sala real con D1 en memoria y el Realtime
// de PREVIEW (prueba-taller/server.mjs). Hermes (con una persona de cámara) abre los 6 pasos; Lucía usa el mazo de la web y Tomás el
// suyo. Capturas en tamaño celular (390×844 @2x) de cada paso, de los tres, y dos de computadora. Nada toca producción.
import puppeteer from 'puppeteer-core';
import { writeFileSync, mkdirSync } from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8799', CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const OUT = process.env.OUT || 'fotos', VIDEO = process.env.VIDEO || '';
mkdirSync(OUT, { recursive: true });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const registro = [], fallas = [];
const anotar = (s) => { const l = `${new Date().toISOString().slice(11, 23)} ${s}`; console.log(l); registro.push(l); };
const MOVIL = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const PC = { width: 1280, height: 800, deviceScaleFactor: 1, isMobile: true, hasTouch: true }; // sin cambiar isMobile: si no, puppeteer recarga y se sale de la llamada

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required',
    ...(VIDEO ? [`--use-file-for-fake-video-capture=${VIDEO}`] : [])],
});
async function abrir(quien, { cam = true } = {}) {
  const ctx = await browser.createBrowserContext(); // cada uno con sus cookies
  const page = await ctx.newPage();
  page.on('response', (r) => { if (r.status() >= 400) anotar(`[${quien}] ${r.status()} ${r.url().replace(BASE, '')}`); });
  page.on('console', (m) => { if (['error', 'warn'].includes(m.type())) anotar(`[${quien}] ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => { anotar(`[${quien}] pageerror: ${e.message}`); fallas.push(`${quien}: ${e.message}`); });
  await page.setViewport(MOVIL);
  await page.goto(`${BASE}/entrar-como?u=${quien}`, { waitUntil: 'domcontentloaded', timeout: 90e3 });
  await page.waitForFunction(() => { const b = document.querySelector('#entrar'); return b && !b.disabled && b.offsetParent !== null; }, { timeout: 90e3 });
  await espera(1200);
  if (!cam) await page.evaluate(() => { if (S.cam) document.querySelector('#lob-cam').click(); });
  await page.evaluate(() => document.querySelector('#entrar').click());
  await page.waitForFunction(() => document.body.classList.contains('en-llamada') && S.sid, { timeout: 90e3, polling: 300 });
  try { await page.waitForFunction(() => S.pc?.connectionState === 'connected', { timeout: 45e3, polling: 300 }); }
  catch { anotar(`[${quien}] el video no conectó (sigue la prueba de la herramienta)`); }
  anotar(`[${quien}] en la sala`);
  return page;
}
const foto = async (page, nombre) => { await espera(400); await page.screenshot({ path: `${OUT}/${nombre}.png` }); anotar(`foto ${nombre}`); };
const tocar = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); if (!el) throw new Error('no está: ' + s); el.click(); }, sel);
const hasta = (page, fn, arg, ms = 20e3) => page.waitForFunction(fn, { timeout: ms, polling: 200 }, arg);
const enPaso = (page, n) => hasta(page, (n) => (document.querySelector('#taller .tl-cab small')?.textContent || '') === (n ? `Step ${n} of 6` : ''), n);
const cartasEnMesa = (page) => page.evaluate(() => document.querySelectorAll('#taller .tl-meses .c img').length);
async function abrirPaso(n) { await tocar(H, '#taller [data-a="abrir"]'); await enPaso(H, n); await Promise.all([enPaso(L, n), enPaso(T, n)]); await espera(300); }

let H, L, T;
try {
  H = await abrir('owner');
  L = await abrir('u1', { cam: false });
  T = await abrir('u2', { cam: false });
  await Promise.all([H, L, T].map((p) => hasta(p, () => !!document.querySelector('#taller'), null, 30e3)));
  anotar('el panel apareció en los tres');

  // 0 · antes de empezar: cada uno elige el mazo
  await foto(L, '01-alumna-antes-de-empezar');
  await tocar(L, '#taller .tl-mazo[data-v="web"]'); await hasta(L, () => !!document.querySelector('#taller .tl-mazo.on[data-v="web"]'));
  await tocar(T, '#taller .tl-mazo[data-v="propio"]'); await hasta(T, () => !!document.querySelector('#taller .tl-mazo.on[data-v="propio"]'));
  await foto(L, '02-alumna-eligio-mazo-web');
  await espera(2800); await foto(H, '03-hermes-antes-de-empezar');

  // 1 · barajar
  await abrirPaso(1);
  await foto(L, '04-alumna-paso1');
  await tocar(L, '#taller [data-a="barajar"]'); await espera(700); await foto(L, '05-alumna-barajando');
  await hasta(L, () => !!document.querySelector('#taller .tl-btn.hecho'));
  await foto(T, '06-propio-paso1');
  await tocar(T, '#taller [data-a="listo"]'); await hasta(T, () => !!document.querySelector('#taller .tl-btn.hecho'));
  await hasta(H, () => (document.querySelector('#taller .listos')?.textContent || '').startsWith('2 of 2'), null, 15e3)
    .catch(() => fallas.push('Hermes no vio «2 of 2 done» en el paso 1'));
  await foto(H, '07-hermes-paso1-todos-listos');

  // 2 · sacar el año
  await abrirPaso(2);
  await foto(L, '08-alumna-paso2');
  for (let i = 0; i < 12; i++) {
    const n = await cartasEnMesa(L);
    await tocar(L, '#taller [data-a="sacar"]');
    await hasta(L, (n) => document.querySelectorAll('#taller .tl-meses .c img').length > n, n);
    if (i === 4) { await espera(150); await foto(L, '09-alumna-sacando'); }
  }
  await espera(800); await foto(L, '10-alumna-su-anio');
  if (await L.evaluate(() => !!document.querySelector('#taller [data-a="sacar"]'))) fallas.push('después de 12 cartas todavía se puede sacar');
  // Tomás anota dos cartas de su mazo (opcional) y marca Done
  await tocar(T, '#taller [data-a="anotar"][data-v="0"]'); await hasta(T, () => (document.querySelector('#tl-elegir') || { hidden: true }).hidden === false);
  await foto(T, '11-propio-anotar-carta');
  await tocar(T, '#tl-elegir [data-c="XVII"]'); await hasta(T, () => !!document.querySelector('#taller .tl-mes img[src$="/XVII.webp"]'));
  await tocar(T, '#taller [data-a="anotar"][data-v="1"]'); await hasta(T, () => (document.querySelector('#tl-elegir') || { hidden: true }).hidden === false);
  if (!(await T.evaluate(() => document.querySelector('#tl-elegir [data-c="XVII"]')?.disabled))) fallas.push('la carta ya anotada se puede volver a elegir');
  await tocar(T, '#tl-elegir [data-c="C3"]'); await hasta(T, () => !!document.querySelector('#taller .tl-mes img[src$="/C3.webp"]'));
  await foto(T, '12-propio-paso2');
  await tocar(T, '#taller [data-a="listo"]'); await hasta(T, () => !!document.querySelector('#taller .tl-btn.hecho'));
  await espera(2800); await foto(H, '13-hermes-paso2');

  // 3 · elegir el mes
  await abrirPaso(3);
  await tocar(L, '#taller [data-a="mes"][data-v="4"]'); await hasta(L, () => !!document.querySelector('#taller .tl-mes.elegido'));
  await foto(L, '14-alumna-eligio-mayo');
  await tocar(T, '#taller [data-a="mes"][data-v="1"]'); await hasta(T, () => !!document.querySelector('#taller .tl-mes.elegido'));
  await foto(T, '15-propio-eligio-febrero');
  // Ana llega tarde (Hermes ya abrió el 3): primero saca su año, después elige el mes
  const A = await abrir('u3', { cam: false });
  await hasta(A, () => (document.querySelector('#taller .tl-cab small')?.textContent || '') === 'Step 3 of 6', null, 30e3);
  await foto(A, '15b-tarde-llega-en-el-paso3');
  for (let i = 0; i < 12; i++) {
    const n = await cartasEnMesa(A);
    await tocar(A, '#taller [data-a="sacar"]');
    await hasta(A, (n) => document.querySelectorAll('#taller .tl-meses .c img').length > n, n);
  }
  await hasta(A, () => !!document.querySelector('#taller [data-a="mes"]'));
  await tocar(A, '#taller [data-a="mes"][data-v="9"]'); await hasta(A, () => !!document.querySelector('#taller .tl-mes.elegido'));
  await foto(A, '15c-tarde-ya-eligio-octubre');
  await A.close();

  // 4 · la carta nueva (a cara vista)
  await abrirPaso(4);
  await foto(L, '16-alumna-paso4');
  await tocar(L, '#taller [data-a="elegir"]'); await hasta(L, () => (document.querySelector('#tl-elegir') || { hidden: true }).hidden === false);
  await foto(L, '17-alumna-elige-carta');
  const nueva = await L.evaluate(() => ['XIX', 'XVII', 'III', 'C10', 'P10', 'W1'].find((id) => !document.querySelector(`#tl-elegir [data-c="${id}"]`)?.disabled));
  await tocar(L, `#tl-elegir [data-c="${nueva}"]`); await hasta(L, () => !!document.querySelector('#taller .lado.nueva img'));
  await foto(L, '18-alumna-carta-nueva');
  await foto(T, '19-propio-paso4');
  await foto(H, '19b-hermes-paso4');
  await tocar(T, '#taller [data-a="listo"]'); await hasta(T, () => !!document.querySelector('#taller .tl-btn.hecho'));

  // 5 · como es arriba es abajo
  await abrirPaso(5);
  await foto(L, '20-alumna-paso5');
  await foto(T, '21-propio-paso5');
  await espera(2800); await foto(H, '22-hermes-paso5');
  const fin = await L.evaluate(() => ({ texto: document.querySelector('#taller .tl-ind')?.textContent, mayo: document.querySelector('#taller .tl-mes.elegido img')?.getAttribute('src') }));
  anotar('paso 5 de Lucía: ' + JSON.stringify(fin));
  if (!fin.mayo?.endsWith(`/${nueva}.webp`)) fallas.push('en el paso 5 mayo no tiene la carta nueva');

  // 6 · leer su año (Matías, 29/11): cada uno toca un mes, lee su carta explicada y escribe qué significa para él
  await abrirPaso(6);
  await foto(L, '22b-alumna-paso6');
  const hojaAbierta = (page, mes) => hasta(page, (mes) => { const h = document.querySelector('#tl-hoja');
    return !!h && !h.hidden && h.getAttribute('aria-label') === `${mes} 2027` && !!h.querySelector('textarea'); }, mes);
  await tocar(L, '#taller [data-a="leer"][data-v="0"]'); await hojaAbierta(L, 'January');
  await hasta(L, () => !!document.querySelector('#tl-hoja .sec') && document.querySelector('#tl-hoja .th-cab img')?.complete);
  await foto(L, '22c-alumna-hoja-enero');
  await L.type('#tl-hoja textarea', 'A fresh start: say yes to the new project.');
  await L.evaluate(() => { const h = document.querySelector('#tl-hoja .hoja'); h.scrollTop = h.scrollHeight; });
  await foto(L, '22d-alumna-escribe-enero');
  await tocar(L, '#tl-hoja .flechas .sig'); await hojaAbierta(L, 'February');
  await L.type('#tl-hoja textarea', 'Celebrate with my people, not alone.');
  await tocar(L, '#tl-hoja .x');
  await hasta(L, () => document.querySelectorAll('#taller .tl-mes.ok').length === 2).catch(() => fallas.push('no aparecen los ✓ de los dos meses escritos'));
  await foto(L, '22e-alumna-paso6-dos-escritos');
  await tocar(L, '#taller [data-a="leer"][data-v="4"]'); await hojaAbierta(L, 'May'); // mayo, el que cambió: su carta nueva
  await hasta(L, () => document.querySelector('#tl-hoja .th-cab img')?.complete);
  const mayo6 = await L.evaluate(() => document.querySelector('#tl-hoja .th-cab img')?.getAttribute('src'));
  if (!mayo6?.endsWith(`/${nueva}.jpg`)) fallas.push('en el paso 6 mayo no muestra la carta nueva: ' + mayo6);
  await foto(L, '22f-alumna-hoja-mayo-carta-nueva');
  await tocar(L, '#tl-hoja .x');
  await espera(600);
  const notas = await L.evaluate(async () => (await (await fetch('/api/taller?r=' + S.sala, { credentials: 'same-origin' })).json()).mio.notas);
  anotar('lo escrito por Lucía (servidor): ' + JSON.stringify(notas));
  if (notas[0] !== 'A fresh start: say yes to the new project.' || notas[1] !== 'Celebrate with my people, not alone.') fallas.push('lo escrito no quedó guardado');
  // Tomás (su mazo): marzo sin anotar → «Which card is it?» → la elige ahí y aparece explicada
  await tocar(T, '#taller [data-a="leer"][data-v="2"]'); await hojaAbierta(T, 'March');
  await foto(T, '22g-propio-hoja-sin-carta');
  await tocar(T, '#tl-hoja [data-carta]'); await hasta(T, () => (document.querySelector('#tl-elegir') || { hidden: true }).hidden === false);
  if (!(await T.evaluate(() => !!document.elementFromPoint(195, 420)?.closest('#tl-elegir')))) fallas.push('la lista de cartas queda debajo de la hoja');
  await foto(T, '22h-propio-elige-desde-la-hoja');
  const libreT = await T.evaluate(() => ['XIX', 'XXI', 'W1', 'P1'].find((id) => !document.querySelector(`#tl-elegir [data-c="${id}"]`)?.disabled));
  await tocar(T, `#tl-elegir [data-c="${libreT}"]`);
  await hasta(T, (id) => !!document.querySelector('#tl-hoja .sec') && !!document.querySelector('#tl-hoja .th-cab img')?.getAttribute('src')?.endsWith(`/${id}.jpg`), libreT);
  await hasta(T, () => document.querySelector('#tl-hoja .th-cab img')?.complete);
  await foto(T, '22i-propio-carta-explicada');
  await tocar(T, '#tl-hoja .x');
  await tocar(T, '#taller [data-a="leer"][data-v="1"]'); await hojaAbierta(T, 'February'); // el que cambió, sin anotar la nueva: no muestra la de antes
  if (await T.evaluate(() => !document.querySelector('#tl-hoja [data-carta]'))) fallas.push('febrero (cambiado, sin anotar la nueva) muestra la carta de antes');
  await tocar(T, '#tl-hoja .x');
  await espera(2800); await foto(H, '22j-hermes-paso6');

  // plegar el panel: el video queda grande
  await tocar(L, '#taller [data-a="plegar"]'); await foto(L, '23-alumna-panel-plegado'); await tocar(L, '#taller [data-a="plegar"]');
  // en la computadora
  await H.setViewport(PC); await L.setViewport(PC); await espera(1500);
  await foto(H, '24-hermes-computadora'); await foto(L, '25-alumna-computadora');
  await tocar(L, '#taller [data-a="leer"][data-v="0"]'); await hasta(L, () => document.querySelector('#tl-hoja .th-cab img')?.complete);
  await foto(L, '25b-alumna-computadora-hoja'); await tocar(L, '#tl-hoja .x');
  // el mail del año, al terminar (el código real, 10 h después): en el celular, entero
  const M = await (await browser.createBrowserContext()).newPage();
  await M.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  for (const [u, n] of [['u1', '26-mail-lucia'], ['u2', '27-mail-tomas']]) {
    const r = await M.goto(`${BASE}/debug/mail?u=${u}`, { waitUntil: 'networkidle0', timeout: 60e3 });
    anotar(`mail ${u}: ${r.status()} «${decodeURIComponent(r.headers()['x-asunto'] || '')}»`);
    await M.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });
    const txt = await M.evaluate(() => document.body.innerText);
    if (u === 'u1' && !(txt.includes('A fresh start') && txt.includes('Celebrate with my people'))) fallas.push('el mail de Lucía no trae lo que escribió');
    const rotas = await M.evaluate(() => [...document.images].filter((i) => !i.complete || !i.naturalWidth).length);
    if (rotas) fallas.push(`el mail de ${u} tiene ${rotas} imágenes rotas`);
    // los meses sin carta ni texto: el guion de todos en la misma columna (29/11: quedaban corridos según el ancho del mes)
    const xs = await M.evaluate(() => [...document.querySelectorAll('td')].filter((t) => t.textContent.trim() === '—').map((t) => Math.round(t.getBoundingClientRect().left)));
    anotar(`mail ${u}: guiones en x=${[...new Set(xs)].join(',') || '-'}`);
    if (new Set(xs).size > 1) fallas.push(`el mail de ${u} tiene los guiones desalineados (${[...new Set(xs)]})`);
  }
} catch (e) {
  fallas.push(e.message); anotar('ERROR: ' + e.stack);
  for (const [p, n] of [[H, 'hermes'], [L, 'lucia'], [T, 'tomas']]) if (p) await foto(p, 'zz-error-' + n).catch(() => {});
} finally { await browser.close().catch(() => {}); }
const errores = await fetch(BASE + '/debug/errores').then((r) => r.json()).catch(() => []);
writeFileSync(`${OUT}/registro.txt`, registro.join('\n') + '\n\nErrores de la API:\n' + JSON.stringify(errores, null, 1) + '\n\nFallas:\n' + fallas.join('\n') + '\n');
if (fallas.length) { console.error('FALLÓ:\n' + fallas.join('\n')); process.exit(1); }
console.log('OK');
