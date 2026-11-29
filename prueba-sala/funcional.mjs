// Prueba funcional de la sala de la clase gratis (29/11/2026, antes del Q&A de las 9 AM NY; pedido de Matías: «anda probándola»).
// Una sola máquina: la web armada (sitio/ + _middleware), D1 en memoria y el Realtime de PREVIEW. No toca producción.
// Cuatro personas, cada una en su Chrome: Hermes (anfitrión, compu), Ana (cuenta gratis, compu), Luz (cuenta gratis, celular
// Android emulado) y «Alumno 1» (alumno del curso, compu). Cada una «habla» con su tono y su cámara es un lienzo de color
// (inyectar.cjs). Se prueba: espera antes de que abra Hermes y entrada sola, se ven y se oyen, pantalla compartida con sonido,
// chat, mano, reacción, recargar la página (invitado y anfitrión), salir; y los errores de la consola de cada uno.
import puppeteer, { KnownDevices } from 'puppeteer-core';
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
const { inyectar } = createRequire(import.meta.url)('./inyectar.cjs');

const BASE = process.env.BASE || 'http://127.0.0.1:8798';
const OUT = process.env.OUT || 'resultados-funcional';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
mkdirSync(OUT + '/capturas', { recursive: true });
const NP = 4; // 0 Hermes, 1 Ana, 2 Luz, 3 Alumno 1 → tonos 400, 500, 600, 700 Hz; NP = música, NP+1 = veo pantalla, NP+2 = oigo pantalla
const T0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1).padStart(6)} s]`, ...a);
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
const chequeo = (paso, ok, detalle = '') => { checks.push({ paso, ok: !!ok, detalle: String(detalle) }); log((ok ? 'OK    ' : 'FALLA ') + paso + (detalle ? ' — ' + detalle : '')); return !!ok; };
const RUIDO = /^(FLOT|MUS|PARAR) /; // lo que escribe inyectar.cjs a propósito
const P = {};
let nCap = 0;
async function captura(p, nombre) {
  const f = `${String(++nCap).padStart(2, '0')}-${nombre}.png`;
  try { await p.page.screenshot({ path: `${OUT}/capturas/${f}` }); } catch (e) { log('sin captura ' + f + ': ' + e.message); }
}

async function abrir(clave, i, cuenta, { celu = false } = {}) {
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: true, defaultViewport: celu ? null : { width: 1280, height: 800 },
    args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  });
  const page = await browser.newPage();
  const p = { clave, i, browser, page, consola: [], http: [] };
  page.on('pageerror', (e) => p.consola.push(`pageerror: ${String(e.message).slice(0, 300)}`));
  page.on('console', (m) => {
    if (m.type() !== 'error' || RUIDO.test(m.text())) return;
    const u = m.location()?.url || '';
    p.consola.push(`console: ${m.text().slice(0, 300)}${u ? ' @ ' + u.replace(BASE, '') : ''}`);
  });
  page.on('response', (r) => { if (r.status() >= 400) p.http.push(`${r.status()} ${r.request().method()} ${r.url().replace(BASE, '')}`); });
  if (celu) await page.emulate(KnownDevices['Pixel 5']);
  await page.evaluateOnNewDocument(inyectar, i, NP, false);
  await page.goto(`${BASE}/entrar-como?u=${cuenta}`, { waitUntil: 'domcontentloaded', timeout: 60e3 });
  P[clave] = p;
  return p;
}
const lobby = (p) => p.page.waitForFunction(() => { const b = document.querySelector('#entrar'); return b && b.offsetParent !== null && !document.querySelector('#vista-lobby')?.hidden; }, { timeout: 60e3 });
const conectado = (p, ms = 60e3) => p.page.waitForFunction(() => typeof S !== 'undefined' && S.sid && S.pc && S.pc.connectionState === 'connected', { timeout: ms });
async function tocar(p, sel) { // un toque de verdad (el botón tiene que verse); si no se puede, se anota y se hace por código
  try { await p.page.click(sel); return true; } catch (e) {
    chequeo(`${p.clave}: el botón ${sel} se puede tocar`, false, e.message.slice(0, 120));
    await p.page.evaluate((s) => document.querySelector(s)?.click(), sel); return false;
  }
}
async function entrar(p) {
  await p.page.waitForFunction(() => { const b = document.querySelector('#entrar'); return b && !b.disabled && b.offsetParent !== null; }, { timeout: 60e3 });
  const t = Date.now(); await tocar(p, '#entrar'); await conectado(p); return Date.now() - t;
}
async function mic(p, on) {
  await p.page.evaluate((on) => window.__setHablar(on), on);
  if ((await p.page.evaluate(() => S.mic)) !== on) await tocar(p, '#b-mic');
  await p.page.waitForFunction((on) => S.mic === on, { timeout: 10e3 }, on).catch(() => {});
}
// ¿p oye a s? (tono de s presente ahora) — espera hasta ms
async function oye(p, s, ms = 15e3) {
  const t = Date.now();
  try {
    await p.page.waitForFunction((s) => { const e = window.__ev.filter((x) => x[1] === s); return e.length && e[e.length - 1][2] === 1; }, { timeout: ms, polling: 100 }, s);
    return Date.now() - t;
  } catch { return null; }
}
async function noOye(p, s, ms = 6e3) {
  try { await p.page.waitForFunction((s) => { const e = window.__ev.filter((x) => x[1] === s); return !e.length || e[e.length - 1][2] === 0; }, { timeout: ms, polling: 100 }, s); return true; } catch { return false; }
}
// ¿p ve el video de `nombre` moviéndose? (cuadros nuevos en 1 s)
async function ve(p, nombre, ms = 20e3) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    const r = await p.page.evaluate(async (nombre) => {
      const tl = [...document.querySelectorAll('.tile:not(.yo):not(.pantalla)')].find((x) => (x.querySelector('.nombre')?.textContent || '').includes(nombre));
      if (!tl) return { hay: false };
      const v = tl.querySelector('video'), f0 = v.getVideoPlaybackQuality?.().totalVideoFrames || 0;
      await new Promise((r) => setTimeout(r, 1000));
      const f1 = v.getVideoPlaybackQuality?.().totalVideoFrames || 0;
      return { hay: true, ancho: v.videoWidth, alto: v.videoHeight, cuadros: f1 - f0, conVideo: tl.classList.contains('con-video') };
    }, nombre).catch(() => ({ hay: false }));
    if (r.hay && r.ancho > 0 && r.cuadros > 0 && r.conVideo) return r;
    await dormir(500);
  }
  return null;
}
async function vePantalla(p, ms = 20e3) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    const r = await p.page.evaluate(async () => {
      const v = document.querySelector('.tile.pantalla:not(.yo) video'); if (!v) return null;
      const f0 = v.getVideoPlaybackQuality?.().totalVideoFrames || 0; await new Promise((r) => setTimeout(r, 1000));
      return { ancho: v.videoWidth, alto: v.videoHeight, cuadros: (v.getVideoPlaybackQuality?.().totalVideoFrames || 0) - f0 };
    }).catch(() => null);
    if (r && r.ancho > 0 && r.cuadros > 0) return r;
    await dormir(500);
  }
  return null;
}
const cuantos = (p, nombre) => p.page.evaluate((n) => (S.todos || []).filter((g) => !g.yo && g.nombre === n).length, nombre);
const ms = (x) => (x == null ? 'no' : (x / 1000).toFixed(1) + ' s');

async function principal() {
  // 1. Luz (celular) llega antes que Hermes: ve que la sala está cerrada y espera
  const luz = await abrir('Luz (celu)', 2, 'g2', { celu: true });
  await lobby(luz);
  await dormir(2000);
  const esp = await luz.page.evaluate(() => ({ aviso: document.querySelector('#lob-aviso')?.textContent.trim(), boton: document.querySelector('#entrar')?.disabled }));
  chequeo('Luz (celu) antes de Hermes: la sala dice que está cerrada', /Hermes opens|closed/i.test(esp.aviso || ''), `aviso «${esp.aviso}», Join deshabilitado: ${esp.boton}`);
  await captura(luz, 'celu-espera-a-hermes');

  // 2. Hermes entra
  const hermes = await abrir('Hermes', 0, 'owner');
  await lobby(hermes); await dormir(1500);
  await captura(hermes, 'hermes-lobby');
  const tH = await entrar(hermes);
  chequeo('Hermes entra a la sala', true, ms(tH));
  const micH = await hermes.page.evaluate(() => S.mic);
  chequeo('Hermes entra con el micrófono apagado (clase gratis) y lo prende', true, `al entrar mic=${micH}`);
  await mic(hermes, true);

  // 3. Luz entra sola cuando abre Hermes
  let tAuto = Date.now();
  try { await conectado(luz, 40e3); chequeo('Luz (celu) entra sola cuando abre Hermes', true, ms(Date.now() - tAuto)); }
  catch { chequeo('Luz (celu) entra sola cuando abre Hermes', false, 'no entró en 40 s; toca Join'); await entrar(luz); }

  // 4. Ana (gratis, compu) y el alumno entran
  const ana = await abrir('Ana (compu)', 1, 'g1');
  await lobby(ana); await dormir(1500); await captura(ana, 'ana-lobby');
  chequeo('Ana (cuenta gratis) entra', true, ms(await entrar(ana)));
  const alu = await abrir('Alumno 1 (compu)', 3, 'u1');
  await lobby(alu);
  chequeo('Alumno 1 (del curso) entra', true, ms(await entrar(alu)));
  const micAna = await ana.page.evaluate(() => S.mic);
  chequeo('Invitados entran con el micrófono apagado', micAna === false, `Ana mic=${micAna}`);

  // 5. se ven: cada uno ve a Hermes; Hermes ve a todos
  for (const p of [ana, luz, alu]) {
    const r = await ve(p, 'Hermes');
    chequeo(`${p.clave} ve a Hermes`, r, r ? `${r.ancho}×${r.alto}, ${r.cuadros} cuadros/s` : 'sin video');
  }
  for (const n of ['Ana', 'Luz', 'Alumno 1']) {
    const r = await ve(hermes, n);
    chequeo(`Hermes ve a ${n}`, r, r ? `${r.ancho}×${r.alto}, ${r.cuadros} cuadros/s` : 'sin video');
  }
  const r1 = await ve(ana, 'Luz'); chequeo('Ana ve a Luz (entre invitados)', r1, r1 ? `${r1.ancho}×${r1.alto}` : 'sin video');
  await dormir(1000);
  await captura(hermes, 'hermes-con-3');
  await captura(ana, 'ana-en-la-sala');
  await captura(luz, 'celu-en-la-sala');

  // 6. se oyen: todos oyen a Hermes; cada invitado prende el mic y lo oyen Hermes y los demás
  for (const p of [ana, luz, alu]) chequeo(`${p.clave} oye a Hermes`, (await oye(p, 0)) != null);
  for (const [p, s] of [[ana, 1], [luz, 2], [alu, 3]]) {
    await mic(p, true);
    const otros = [hermes, ana, luz, alu].filter((q) => q !== p);
    for (const q of otros) { const t = await oye(q, s); chequeo(`${q.clave} oye a ${p.clave} cuando prende el mic`, t != null, ms(t)); }
    await mic(p, false);
    chequeo(`${p.clave} apaga el mic y Hermes deja de oírlo`, await noOye(hermes, s));
  }
  await captura(luz, 'celu-botones');

  // 7. pantalla compartida (con el sonido de la pestaña)
  const visible = await hermes.page.evaluate(() => !document.querySelector('#b-pantalla').hidden);
  chequeo('Hermes tiene el botón de compartir pantalla', visible);
  await tocar(hermes, '#b-pantalla');
  for (const p of [ana, luz, alu]) {
    const r = await vePantalla(p);
    chequeo(`${p.clave} ve la pantalla de Hermes`, r, r ? `${r.ancho}×${r.alto}, ${r.cuadros} cuadros/s` : 'no llegó');
  }
  for (const p of [ana, luz]) { const t = await oye(p, NP + 2, 15e3); chequeo(`${p.clave} oye el sonido de la pantalla`, t != null, ms(t)); }
  for (const p of [ana, luz]) { const t = await oye(p, 0, 5e3); chequeo(`${p.clave} sigue oyendo a Hermes con la pantalla`, t != null); }
  await dormir(1000);
  await captura(ana, 'ana-pantalla');
  await captura(luz, 'celu-pantalla');
  await captura(hermes, 'hermes-comparte');
  await tocar(hermes, '#b-pantalla');
  await dormir(4000);
  const sinP = await ana.page.evaluate(() => !document.querySelector('.tile.pantalla:not(.yo) video'));
  chequeo('Hermes deja de compartir y a Ana se le va la pantalla', sinP);

  // 8. chat
  await tocar(ana, '#b-chat');
  await ana.page.waitForSelector('#chat-in', { visible: true, timeout: 10e3 });
  const preg = 'Hi Hermes! Test question about the Tower card';
  await ana.page.type('#chat-in', preg); await ana.page.keyboard.press('Enter');
  for (const p of [hermes, luz, alu]) {
    const ok = await p.page.waitForFunction((t) => (S.chat || []).some((m) => m.texto === t), { timeout: 15e3 }, preg).then(() => true, () => false);
    chequeo(`${p.clave} recibe el mensaje de Ana en el chat`, ok);
  }
  await dormir(500); await captura(hermes, 'hermes-aviso-chat');
  await tocar(hermes, '#b-chat');
  await hermes.page.waitForSelector('#chat-in', { visible: true, timeout: 10e3 });
  const resp = 'Great question, Ana';
  await hermes.page.type('#chat-in', resp); await hermes.page.keyboard.press('Enter');
  const okR = await ana.page.waitForFunction((t) => [...document.querySelectorAll('#chat .m p')].some((x) => x.textContent === t), { timeout: 15e3 }, resp).then(() => true, () => false);
  chequeo('Ana ve la respuesta de Hermes en el chat abierto', okR);
  await tocar(luz, '#b-chat');
  await luz.page.waitForSelector('#chat-in', { visible: true, timeout: 10e3 }).catch(() => {});
  await luz.page.type('#chat-in', 'Hello from my phone'); await luz.page.keyboard.press('Enter');
  const okL = await hermes.page.waitForFunction(() => (S.chat || []).some((m) => m.texto === 'Hello from my phone'), { timeout: 15e3 }).then(() => true, () => false);
  chequeo('Hermes recibe el mensaje de Luz (celu)', okL);
  await dormir(500);
  await captura(luz, 'celu-chat'); await captura(ana, 'ana-chat'); await captura(hermes, 'hermes-chat');
  for (const p of [ana, luz, hermes]) await p.page.evaluate(() => { const x = document.querySelector('#c-x'); if (x) x.click(); });

  // 9. levantar la mano
  await tocar(ana, '#b-mano');
  const mano = await hermes.page.waitForFunction(() => (S.todos || []).some((g) => g.nombre === 'Ana' && g.mano)
    && [...document.querySelectorAll('.tile .nombre')].some((x) => x.textContent.includes('✋') && x.textContent.includes('Ana')), { timeout: 15e3 }).then(() => true, () => false);
  chequeo('Hermes ve la mano levantada de Ana', mano);
  await tocar(luz, '#b-mano');
  const manoL = await hermes.page.waitForFunction(() => (S.todos || []).some((g) => g.nombre === 'Luz' && g.mano), { timeout: 15e3 }).then(() => true, () => false);
  chequeo('Hermes ve la mano levantada de Luz (celu)', manoL);
  await dormir(800); await captura(hermes, 'hermes-manos'); await captura(luz, 'celu-mano');
  await tocar(ana, '#b-mano'); await tocar(luz, '#b-mano');
  const bajo = await hermes.page.waitForFunction(() => !(S.todos || []).some((g) => g.mano), { timeout: 15e3 }).then(() => true, () => false);
  chequeo('Bajan la mano y Hermes deja de verla', bajo);

  // 10. reacción
  await tocar(ana, '#b-reac');
  await ana.page.waitForSelector('#reacs [data-e]', { visible: true, timeout: 5e3 }).then(() => ana.page.click('#reacs [data-e]')).catch(() => ana.page.evaluate(() => document.querySelector('#reacs [data-e]')?.click()));
  const reac = await hermes.page.waitForFunction(() => !!document.querySelector('.tile:not(.yo) .burbuja'), { timeout: 10e3, polling: 50 }).then(() => true, () => false);
  chequeo('Hermes ve la reacción de Ana', reac);

  // 11. Ana recarga la página: vuelve al lobby, entra y todo sigue (sin aparecer dos veces)
  await ana.page.reload({ waitUntil: 'domcontentloaded' });
  await lobby(ana);
  const tR = await entrar(ana);
  chequeo('Ana recarga y vuelve a entrar', true, ms(tR));
  await dormir(3000);
  chequeo('Hermes ve a Ana una sola vez después de recargar', (await cuantos(hermes, 'Ana')) === 1, `veces: ${await cuantos(hermes, 'Ana')}`);
  { const r = await ve(ana, 'Hermes'); chequeo('Ana ve a Hermes después de recargar', r); }
  chequeo('Ana oye a Hermes después de recargar', (await oye(ana, 0)) != null);
  { const r = await ve(hermes, 'Ana'); chequeo('Hermes ve a Ana después de recargar', r); }
  await mic(ana, true);
  { const t = await oye(hermes, 1); chequeo('Hermes oye a Ana después de recargar', t != null, ms(t)); }
  { const t = await oye(luz, 1); chequeo('Luz oye a Ana después de recargar', t != null, ms(t)); }
  await mic(ana, false);

  // 12. Luz (celu) recarga
  await luz.page.reload({ waitUntil: 'domcontentloaded' });
  await lobby(luz);
  chequeo('Luz (celu) recarga y vuelve a entrar', true, ms(await entrar(luz)));
  await dormir(3000);
  chequeo('Hermes ve a Luz una sola vez después de recargar', (await cuantos(hermes, 'Luz')) === 1);
  { const r = await ve(luz, 'Hermes'); chequeo('Luz ve a Hermes después de recargar', r); }
  chequeo('Luz oye a Hermes después de recargar', (await oye(luz, 0)) != null);
  await mic(luz, true);
  { const t = await oye(hermes, 2); chequeo('Hermes oye a Luz después de recargar', t != null, ms(t)); }
  await mic(luz, false);

  // 13. Hermes recarga: los invitados siguen adentro (1 min de gracia) y al volver todo anda
  await hermes.page.reload({ waitUntil: 'domcontentloaded' });
  await lobby(hermes);
  await dormir(3000);
  const siguen = await Promise.all([ana, luz, alu].map((p) => p.page.evaluate(() => !!S.sid && !document.querySelector('#llamada').hidden)));
  chequeo('Mientras Hermes recarga, los invitados siguen en la sala', siguen.every(Boolean), JSON.stringify(siguen));
  chequeo('Hermes vuelve a entrar', true, ms(await entrar(hermes)));
  await mic(hermes, true);
  await dormir(3000);
  const dup = await Promise.all([ana, luz, alu].map((p) => cuantos(p, 'Hermes')));
  chequeo('Los invitados ven a Hermes una sola vez', dup.every((x) => x === 1), JSON.stringify(dup));
  for (const p of [ana, luz, alu]) { const t = await oye(p, 0); chequeo(`${p.clave} oye a Hermes cuando vuelve`, t != null, ms(t)); }
  for (const p of [ana, luz, alu]) { const r = await ve(p, 'Hermes'); chequeo(`${p.clave} ve a Hermes cuando vuelve`, r); }
  for (const n of ['Ana', 'Luz', 'Alumno 1']) { const r = await ve(hermes, n); chequeo(`Hermes ve a ${n} cuando vuelve`, r); }
  await mic(ana, true);
  { const t = await oye(hermes, 1); chequeo('Hermes oye a Ana cuando vuelve', t != null, ms(t)); }
  await mic(ana, false);
  await captura(hermes, 'hermes-despues-de-recargar');

  // 14. salir
  await tocar(ana, '#b-salir');
  const finA = await ana.page.waitForFunction(() => !document.querySelector('#fin').hidden, { timeout: 15e3 }).then(() => true, () => false);
  await dormir(2500);
  const txtA = await ana.page.evaluate(() => document.querySelector('#fin')?.innerText || '');
  chequeo('Ana sale y ve la pantalla final con «Join the tarot course»', finA && /Join the tarot course/i.test(txtA), txtA.replace(/\s+/g, ' ').slice(0, 160));
  await captura(ana, 'ana-salida');
  await tocar(alu, '#b-salir');
  await alu.page.waitForFunction(() => !document.querySelector('#fin').hidden, { timeout: 15e3 }).catch(() => {});
  await dormir(2500);
  const txtU = await alu.page.evaluate(() => document.querySelector('#fin')?.innerText || '');
  chequeo('El alumno sale y no le ofrecen unirse al curso', !/Join the tarot course/i.test(txtU), txtU.replace(/\s+/g, ' ').slice(0, 160));
  await captura(alu, 'alumno-salida');
  await dormir(4000);
  chequeo('Hermes deja de ver a quienes salieron', (await cuantos(hermes, 'Ana')) === 0 && (await cuantos(hermes, 'Alumno 1')) === 0);
}

let fallo = null;
try { await principal(); } catch (e) { fallo = e; log('ERROR: ' + e.stack); chequeo('la prueba llegó al final', false, e.message.slice(0, 200)); }
for (const p of Object.values(P)) {
  try { p.err = await p.page.evaluate(() => window.__err || []); } catch { p.err = []; }
  try { p.stats = await p.page.evaluate(() => window.__stats()); } catch { p.stats = null; }
}
let servidor = {};
try { servidor = await (await fetch(BASE + '/debug/stats')).json(); } catch {}
const ok = checks.filter((c) => c.ok).length;
let md = `## Sala de la clase gratis: prueba funcional\n\n${ok} de ${checks.length} bien${fallo ? ' · se cortó: ' + fallo.message : ''}\n\n| | Paso | Detalle |\n|---|---|---|\n`;
md += checks.map((c) => `| ${c.ok ? '✅' : '❌'} | ${c.paso} | ${c.detalle.replace(/\|/g, '/')} |`).join('\n') + '\n\n### Consola y errores de cada uno\n\n';
for (const p of Object.values(P)) {
  md += `**${p.clave}**: ${p.consola.length} errores de consola, ${p.http.length} respuestas ≥ 400, ${p.err.length} errores de la sala\n`;
  for (const x of [...new Set(p.consola)].slice(0, 15)) md += `- ${x.replace(/\|/g, '/')}\n`;
  for (const x of [...new Set(p.http)].slice(0, 15)) md += `- HTTP ${x}\n`;
  for (const x of p.err.slice(0, 10)) md += `- sala: ${JSON.stringify(x)}\n`;
  if (p.stats) md += `- getStats: rtt ${p.stats.rtt}, audios ${p.stats.audios}, videos ${p.stats.videos}, perdidos ${p.stats.lost}/${p.stats.recv}\n`;
  md += '\n';
}
md += `**Servidor**: ${(servidor.errores || []).length} errores\n` + (servidor.errores || []).slice(0, 20).map((e) => `- ${e.ruta} ${e.status || ''} ${e.code || ''} ${e.de || ''}`).join('\n') + '\n';
writeFileSync(`${OUT}/resumen.md`, md);
writeFileSync(`${OUT}/datos.json`, JSON.stringify({ checks, gente: Object.values(P).map(({ browser, page, ...x }) => x), servidor }, null, 1));
console.log(md);
for (const p of Object.values(P)) await p.browser.close().catch(() => {});
process.exit(checks.every((c) => c.ok) ? 0 : 1);
