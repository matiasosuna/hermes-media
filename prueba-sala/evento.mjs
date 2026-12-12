// Prueba de la sala de un evento pago (12/12/2026, antes del live; Matías: «probala vos con github»). Sobre la copia de
// server-evento.mjs (nada de producción). Tres personas, cada una en su Chrome con cámara y micrófono FALSOS de Chrome:
// Hermes (admin, compu), Clara (compró el lugar, celular Android emulado) y Nora (cuenta con login que no compró, compu).
// Se prueba: /events/ muestra «Join the room» recién 10 min antes; la sala está cerrada hasta que entra Hermes; Clara entra y
// Nora ve «locked»; Clara ve y oye a Hermes (cuadros que cambian y no negros, pico de audio) y Hermes no oye a Clara (mic solo
// de quien modera); chat y mano; Hermes graba ~1 min con «Record» y la grabación sube entera (iniciar → partes → terminar, al
// R2 de mentira); recargar (Clara y Hermes) y salir.
import puppeteer, { KnownDevices } from 'puppeteer-core';
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
const { medir } = createRequire(import.meta.url)('./medir.cjs');

const BASE = process.env.BASE || 'http://127.0.0.1:8798';
const OUT = process.env.OUT || 'resultados-evento';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const GRABAR_S = +(process.env.GRABAR_S || 65);
mkdirSync(OUT + '/capturas', { recursive: true });
const T0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1).padStart(6)} s]`, ...a);
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
const chequeo = (paso, ok, detalle = '') => { checks.push({ paso, ok: !!ok, detalle: typeof detalle === 'string' ? detalle : JSON.stringify(detalle) }); log((ok ? 'OK    ' : 'FALLA ') + paso + (detalle ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : '')); return !!ok; };
const P = {};
let nCap = 0;
async function captura(p, nombre) {
  const f = `${String(++nCap).padStart(2, '0')}-${nombre}.png`;
  try { await p.page.screenshot({ path: `${OUT}/capturas/${f}` }); } catch (e) { log('sin captura ' + f + ': ' + e.message); }
}
const estado = async () => (await fetch(BASE + '/debug/estado')).json();

async function abrir(clave, cuenta, a, { celu = false } = {}) {
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: true, defaultViewport: celu ? null : { width: 1280, height: 800 },
    args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  });
  const page = await browser.newPage();
  const p = { clave, browser, page, consola: [], http: [] };
  page.on('pageerror', (e) => p.consola.push(`pageerror: ${String(e.message).slice(0, 300)}`));
  page.on('console', (m) => { if (m.type() === 'error') p.consola.push(`console: ${m.text().slice(0, 300)}`); });
  page.on('response', (r) => { if (r.status() >= 400) p.http.push(`${r.status()} ${r.request().method()} ${r.url().replace(BASE, '')}`); });
  if (celu) await page.emulate(KnownDevices['Pixel 5']);
  p.script = (await page.evaluateOnNewDocument(medir, 0)).identifier;
  await page.goto(`${BASE}/entrar-como?u=${cuenta}&a=${encodeURIComponent(a)}`, { waitUntil: 'domcontentloaded', timeout: 60e3 });
  P[clave] = p;
  return p;
}
const lobby = (p) => p.page.waitForFunction(() => { const b = document.querySelector('#entrar'); return b && b.offsetParent !== null && !document.querySelector('#vista-lobby')?.hidden; }, { timeout: 60e3 });
const conectado = (p, ms = 60e3) => p.page.waitForFunction(() => typeof S !== 'undefined' && S.sid && S.pc && S.pc.connectionState === 'connected', { timeout: ms });
const aviso = (p) => p.page.evaluate(() => (document.querySelector('#lob-aviso')?.hidden ? '' : document.querySelector('#lob-aviso')?.textContent.trim()) || '');
async function tocar(p, sel) {
  try { await p.page.click(sel); return true; } catch (e) {
    chequeo(`${p.clave}: el botón ${sel} se puede tocar`, false, e.message.slice(0, 120));
    await p.page.evaluate((s) => document.querySelector(s)?.click(), sel); return false;
  }
}
async function entrar(p) {
  await p.page.waitForFunction(() => { const b = document.querySelector('#entrar'); return b && !b.disabled && b.offsetParent !== null; }, { timeout: 60e3 });
  const t = Date.now(); await tocar(p, '#entrar'); await conectado(p); return Date.now() - t;
}
// ¿p ve el video de `nombre`? cuadros nuevos, brillo (0–255), contraste y cuánto cambia la imagen en 1 s (no negro, no congelado)
async function ve(p, nombre, ms = 25e3) {
  const t = Date.now(); let r = null;
  while (Date.now() - t < ms) {
    r = await p.page.evaluate(async (nombre) => {
      const tl = [...document.querySelectorAll('.tile:not(.yo):not(.pantalla)')].find((x) => (x.querySelector('.nombre')?.textContent || '').includes(nombre));
      if (!tl) return { hay: false };
      const v = tl.querySelector('video');
      if (!v || !v.videoWidth) return { hay: true, ancho: 0 };
      const c = document.createElement('canvas'); c.width = 64; c.height = 36; const x = c.getContext('2d', { willReadFrequently: true });
      const foto = () => { x.drawImage(v, 0, 0, 64, 36); const d = x.getImageData(0, 0, 64, 36).data, l = []; let s = 0, s2 = 0;
        for (let i = 0; i < d.length; i += 4) { const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; l.push(y); s += y; s2 += y * y; }
        const m = s / l.length; return { m, sd: Math.sqrt(Math.max(0, s2 / l.length - m * m)), l }; };
      const f0 = v.getVideoPlaybackQuality?.().totalVideoFrames || 0, a = foto();
      await new Promise((r) => setTimeout(r, 1000));
      const b = foto(), f1 = v.getVideoPlaybackQuality?.().totalVideoFrames || 0;
      let dif = 0; for (let i = 0; i < a.l.length; i++) dif += Math.abs(a.l[i] - b.l[i]);
      return { hay: true, ancho: v.videoWidth, alto: v.videoHeight, cuadros: f1 - f0, brillo: +a.m.toFixed(1), contraste: +a.sd.toFixed(1), cambio: +(dif / a.l.length).toFixed(2), conVideo: tl.classList.contains('con-video') };
    }, nombre).catch((e) => ({ hay: false, e: e.message }));
    if (r.hay && r.ancho > 0 && r.cuadros > 0 && r.conVideo && r.brillo > 8 && r.cambio > 0) return { ok: true, ...r };
    await dormir(700);
  }
  return { ok: false, ...(r || {}) };
}
const oye = async (p, ms = 5000) => p.page.evaluate((ms) => window.__nivelAudio(ms), ms);
const rtp = (p) => p.page.evaluate(() => window.__rtp());
const veces = (p, nombre) => p.page.evaluate((n) => (S.todos || []).filter((g) => !g.yo && g.nombre === n).length, nombre);
const seg = (x) => (x == null ? 'no' : (x / 1000).toFixed(1) + ' s');

async function principal() {
  const e0 = await estado();
  const ev = e0.evento, SALA = ev.sala, LINK = '/room/?r=' + SALA;
  const se = e0.sala_estado || {};
  chequeo('La sala del evento nace como en producción: abierta a cuentas con login, bloqueada y mic solo de quien modera',
    se.publica === 1 && se.bloqueada === 1 && /"mic":0/.test(se.permisos || ''), { sala: SALA, publica: se.publica, bloqueada: se.bloqueada, permisos: se.permisos });
  log(`evento ${ev.id}: «${ev.titulo}» empieza ${new Date(ev.inicio).toISOString()} (en ${((ev.inicio - Date.now()) / 60e3).toFixed(1)} min)`);

  // 1. Clara (celu) en /events/ 13 min antes: tiene su lugar pero todavía no ve «Join the room»
  const clara = await abrir('Clara (celu, compró)', 'c1', '/events/?e=' + ev.id, { celu: true });
  await clara.page.waitForFunction(() => /You have a seat/.test(document.body.innerText), { timeout: 30e3 }).catch(() => {});
  await dormir(1500);
  const antes = await clara.page.evaluate(() => ({ txt: document.body.innerText, join: [...document.querySelectorAll('a')].some((a) => /Join the room/i.test(a.textContent)) }));
  const lin = (antes.txt.match(/[^\n]*(room opens|seat)[^\n]*/gi) || []).join(' / ').slice(0, 200);
  chequeo('/events/ 13 min antes: Clara ve su lugar y «The room opens at…», sin «Join the room»', /room opens at/i.test(antes.txt) && !antes.join, lin);
  await captura(clara, 'celu-events-13-min-antes');
  const api = await clara.page.evaluate(async () => (await (await fetch('/api/eventos', { credentials: 'same-origin' })).json()).eventos);
  const evA = (api || []).find((e) => e.id === ev.id) || {};
  chequeo('/api/eventos: abre = inicio − 10 min, y a Clara le da el link de la sala', evA.abre === ev.inicio - 10 * 60e3 && evA.sala === LINK && evA.mio === true, { abre: evA.abre, inicio: evA.inicio, sala: evA.sala, mio: evA.mio });
  const e1 = await estado();
  chequeo('Al abrir /events/, Clara queda en «admitidos» de la sala (sincronizar)', String(e1.sala_estado?.admitidos || '').includes(String(e0.ids.clara)), e1.sala_estado?.admitidos);

  // 2. con el reloj del celu 4 min más tarde (9 min antes): aparece «Join the room»
  await clara.page.removeScriptToEvaluateOnNewDocument(clara.script);
  clara.script = (await clara.page.evaluateOnNewDocument(medir, 4 * 60e3)).identifier;
  await clara.page.reload({ waitUntil: 'domcontentloaded' });
  const hayJoin = await clara.page.waitForFunction(() => [...document.querySelectorAll('a')].some((a) => /Join the room/i.test(a.textContent)), { timeout: 30e3 }).then(() => true, () => false);
  const href = await clara.page.evaluate(() => [...document.querySelectorAll('a')].find((a) => /Join the room/i.test(a.textContent))?.getAttribute('href') || '');
  chequeo('/events/ 9 min antes (reloj del celu +4 min): aparece «Join the room» con el link de la sala', hayJoin && href === LINK, href);
  await captura(clara, 'celu-events-9-min-antes');

  // 3. Clara toca «Join the room»: llega al lobby; Hermes no está → cerrada, Join deshabilitado
  await Promise.all([clara.page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30e3 }).catch(() => {}), clara.page.evaluate(() => [...document.querySelectorAll('a')].find((a) => /Join the room/i.test(a.textContent))?.click())]);
  await lobby(clara); await dormir(2500);
  const avC = await aviso(clara), disC = await clara.page.evaluate(() => document.querySelector('#entrar').disabled);
  chequeo('Clara llega a la sala antes que Hermes: «closed» y Join deshabilitado', /closed/i.test(avC) && disC, `«${avC}», deshabilitado: ${disC}`);
  await captura(clara, 'celu-sala-cerrada-antes-de-hermes');

  // 4. Nora (no compró) también llega antes
  const nora = await abrir('Nora (no compró)', 'n1', LINK);
  await lobby(nora); await dormir(2000);
  chequeo('Nora llega antes que Hermes: ve la sala cerrada', /closed/i.test(await aviso(nora)), await aviso(nora));

  // 5. Hermes entra con cámara y micrófono (falsos de Chrome)
  const hermes = await abrir('Hermes', 'owner', LINK);
  await lobby(hermes); await dormir(1500);
  await captura(hermes, 'hermes-lobby');
  chequeo('Hermes entra a la sala', true, seg(await entrar(hermes)));
  let mc = await hermes.page.evaluate(() => ({ mic: S.mic, cam: S.cam }));
  if (!mc.cam) { await tocar(hermes, '#b-cam'); await hermes.page.waitForFunction(() => S.cam, { timeout: 10e3 }).catch(() => {}); }
  if (!mc.mic) { await tocar(hermes, '#b-mic'); await hermes.page.waitForFunction(() => S.mic, { timeout: 10e3 }).catch(() => {}); }
  const mc2 = await hermes.page.evaluate(() => ({ mic: S.mic, cam: S.cam, audio: !!S.audio && S.audio.readyState === 'live' && S.audio.enabled, video: !!S.video && S.video.readyState === 'live' }));
  chequeo('Hermes tiene cámara y micrófono prendidos', mc2.mic && mc2.cam && mc2.audio && mc2.video, { alEntrar: mc, ahora: mc2 });

  // 6. Clara: el lobby se habilita solo (consulta cada 5 s) y entra
  const tHab = Date.now();
  const hab = await clara.page.waitForFunction(() => !document.querySelector('#entrar').disabled, { timeout: 20e3 }).then(() => true, () => false);
  chequeo('A Clara se le habilita «Join now» cuando entra Hermes (sin recargar)', hab, seg(Date.now() - tHab));
  const sola = await clara.page.evaluate(() => !!S.sid);
  chequeo('Clara entra (compró: está en admitidos)', true, (sola ? 'entró sola, ' : 'tocó Join, ') + seg(sola ? 0 : await entrar(clara)));
  const micC = await clara.page.evaluate(() => ({ mic: S.mic, permisoMic: S.estado?.permisos?.mic }));

  // 7. Nora: toca Join y ve «locked»
  await nora.page.waitForFunction(() => !document.querySelector('#entrar').disabled, { timeout: 20e3 }).catch(() => {});
  await tocar(nora, '#entrar');
  const locked = await nora.page.waitForFunction(() => /locked/i.test(document.querySelector('#lob-aviso')?.textContent || ''), { timeout: 20e3 }).then(() => true, () => false);
  const dentroN = await nora.page.evaluate(() => !!S.sid);
  chequeo('Nora (no compró) toca Join y ve «The room is locked», no entra', locked && !dentroN, `«${await aviso(nora)}», adentro: ${dentroN}`);
  await captura(nora, 'nora-locked');

  // 8. Clara ve y oye a Hermes; Hermes ve a Clara y NO la oye (mic solo de quien modera)
  const v1 = await ve(clara, 'Hermes');
  chequeo('Clara (celu) ve a Hermes: video que se mueve y no está negro', v1.ok, v1);
  const a1 = await oye(clara, 6000), r1 = await rtp(clara);
  chequeo('Clara (celu) oye a Hermes: llega audio con sonido (pico > 0.01)', a1.pistas > 0 && Math.max(0, ...a1.picos) > 0.01, { ...a1, rtp: r1.audio });
  const v2 = await ve(hermes, 'Clara');
  chequeo('Hermes ve a Clara (su cámara)', v2.ok, v2);
  const a2 = await oye(hermes, 6000);
  chequeo('Hermes NO oye a Clara (en el evento el mic es solo de quien modera)', a2.pistas === 0 || Math.max(0, ...a2.picos) < 0.01, { ...a2, clara: micC });
  await dormir(500);
  await captura(clara, 'celu-ve-a-hermes');
  await captura(hermes, 'hermes-con-clara');

  // 9. chat y mano
  await tocar(clara, '#b-chat');
  await clara.page.waitForSelector('#chat-in', { visible: true, timeout: 10e3 }).catch(() => {});
  await clara.page.type('#chat-in', 'Hi Hermes, test from my phone'); await clara.page.keyboard.press('Enter');
  chequeo('Hermes recibe el mensaje de Clara en el chat', await hermes.page.waitForFunction(() => (S.chat || []).some((m) => m.texto === 'Hi Hermes, test from my phone'), { timeout: 15e3 }).then(() => true, () => false));
  await clara.page.evaluate(() => document.querySelector('#c-x')?.click());
  await tocar(clara, '#b-mano');
  chequeo('Hermes ve la mano levantada de Clara', await hermes.page.waitForFunction(() => (S.todos || []).some((g) => g.nombre === 'Clara' && g.mano), { timeout: 15e3 }).then(() => true, () => false));
  await dormir(800); await captura(hermes, 'hermes-mano-de-clara');
  await tocar(clara, '#b-mano');

  // 10. Hermes graba ~1 min con «Record» (video) y la grabación sube entera
  const visible = await hermes.page.evaluate(() => !document.querySelector('#b-grabar').hidden);
  chequeo('Hermes tiene el botón Record', visible);
  await tocar(hermes, '#b-grabar');
  const opc = await hermes.page.waitForSelector('[data-rec="v"]', { visible: true, timeout: 10e3 }).then(() => true, () => false);
  await captura(hermes, 'hermes-elige-video-o-audio');
  chequeo('Al tocar Record ofrece «Video» (Chrome de escritorio)', opc);
  await hermes.page.click('[data-rec="v"]').catch(() => hermes.page.evaluate(() => document.querySelector('[data-rec="v"]')?.click()));
  const tRec = Date.now();
  const grabando = await hermes.page.waitForFunction(() => !!S.rec && S.rec.mr?.state === 'recording', { timeout: 10e3 }).then(() => true, () => false);
  chequeo('Hermes está grabando (MediaRecorder en «recording»)', grabando, await hermes.page.evaluate(() => S.rec ? { tipo: S.rec.tipo, nombre: S.rec.nombre } : null));
  const avisoC = await clara.page.waitForFunction(() => !document.querySelector('#cab-rec').hidden, { timeout: 15e3 }).then(() => true, () => false);
  chequeo('Clara ve que se está grabando («Recording» arriba)', avisoC, await clara.page.evaluate(() => document.querySelector('#cab-rec')?.textContent || ''));
  await dormir(3000);
  await captura(hermes, 'hermes-grabando'); await captura(clara, 'celu-ve-recording');
  const ini = (await estado()).api.filter((x) => /iniciar/.test(x.ruta));
  chequeo('La grabación se inició en el servidor (POST /api/grabaciones/iniciar → 200)', ini.some((x) => x.status === 200), ini.map((x) => `${x.status} ${x.resp}`).join(' / '));
  while (Date.now() - tRec < GRABAR_S * 1000) await dormir(1000);
  await tocar(hermes, '#b-grabar'); // Stop recording
  const tStop = Date.now();
  const subio = await hermes.page.waitForFunction(() => !S.rec && !S.subiendo && !!S.recAviso, { timeout: 180e3 }).then(() => true, () => false);
  const recAviso = await hermes.page.evaluate(() => (S.recAviso || '').replace(/<[^>]+>/g, ''));
  chequeo(`Hermes para a los ${Math.round((tStop - tRec) / 1000)} s y la grabación termina de subir`, subio && /Recording uploaded/i.test(recAviso), `${recAviso} (${seg(Date.now() - tStop)} después de parar)`);
  await dormir(500); await captura(hermes, 'hermes-grabacion-subida');
  const e2 = await estado();
  const ops = e2.r2.map((x) => x.op), partes = e2.r2.filter((x) => x.op === 'parte'), fin = e2.r2.find((x) => x.op === 'terminar');
  chequeo('Subida completa: iniciar → partes → terminar (R2 de prueba)', ops[0] === 'iniciar' && partes.length >= 1 && !!fin,
    `${ops.join(' → ')}; partes: ${partes.map((x) => (x.bytes / 1048576).toFixed(1) + ' MB').join(', ')}; total ${fin ? (fin.bytes / 1048576).toFixed(1) + ' MB' : '-'}`);
  const g = e2.grabaciones[0] || {};
  chequeo('La grabación queda «pendiente» (lista para que el robot la pase a Telegram) con su tamaño y el nombre de la sala',
    g.estado === 'pendiente' && g.tamano > 0 && g.nombre?.startsWith('sala-' + SALA + '-') && /\.webm$/.test(g.nombre), g);
  const sinRec = await clara.page.waitForFunction(() => document.querySelector('#cab-rec').hidden, { timeout: 15e3 }).then(() => true, () => false);
  chequeo('A Clara se le va el «Recording» al parar', sinRec);

  // 11. Clara recarga: vuelve a entrar y sigue viendo y oyendo a Hermes
  await clara.page.reload({ waitUntil: 'domcontentloaded' });
  await lobby(clara);
  chequeo('Clara (celu) recarga y vuelve a entrar', true, seg(await entrar(clara)));
  await dormir(2500);
  chequeo('Hermes ve a Clara una sola vez después de recargar', (await veces(hermes, 'Clara')) === 1, `veces: ${await veces(hermes, 'Clara')}`);
  { const v = await ve(clara, 'Hermes'); chequeo('Clara ve a Hermes después de recargar', v.ok, v); }
  { const a = await oye(clara, 5000); chequeo('Clara oye a Hermes después de recargar', a.pistas > 0 && Math.max(0, ...a.picos) > 0.01, a); }

  // 12. Hermes recarga: Clara sigue adentro (1 min de gracia) y al volver lo ve y lo oye
  await hermes.page.reload({ waitUntil: 'domcontentloaded' });
  await lobby(hermes); await dormir(3000);
  chequeo('Mientras Hermes recarga, Clara sigue en la sala', await clara.page.evaluate(() => !!S.sid && !document.querySelector('#llamada').hidden));
  chequeo('Hermes vuelve a entrar', true, seg(await entrar(hermes)));
  const mc3 = await hermes.page.evaluate(() => ({ mic: S.mic, cam: S.cam }));
  if (!mc3.cam) await tocar(hermes, '#b-cam');
  if (!mc3.mic) await tocar(hermes, '#b-mic');
  await dormir(3000);
  chequeo('Clara ve a Hermes una sola vez', (await veces(clara, 'Hermes')) === 1, `veces: ${await veces(clara, 'Hermes')}; Hermes al volver: ${JSON.stringify(mc3)}`);
  { const v = await ve(clara, 'Hermes'); chequeo('Clara ve a Hermes cuando vuelve', v.ok, v); }
  { const a = await oye(clara, 5000); chequeo('Clara oye a Hermes cuando vuelve', a.pistas > 0 && Math.max(0, ...a.picos) > 0.01, a); }
  await captura(clara, 'celu-despues-de-recargar-hermes');

  // 13. Nora sigue afuera; Clara sale
  chequeo('Nora sigue sin entrar', !(await nora.page.evaluate(() => !!S.sid)));
  await tocar(clara, '#b-salir');
  const finC = await clara.page.waitForFunction(() => !document.querySelector('#fin').hidden, { timeout: 15e3 }).then(() => true, () => false);
  await dormir(2500);
  const txt = await clara.page.evaluate(() => document.querySelector('#fin')?.innerText || '');
  chequeo('Clara sale y ve la pantalla final', finC, txt.replace(/\s+/g, ' ').slice(0, 160));
  await captura(clara, 'celu-salida');
  await dormir(4000);
  chequeo('Hermes deja de ver a Clara', (await veces(hermes, 'Clara')) === 0);
}

let fallo = null;
try { await principal(); } catch (e) { fallo = e; log('ERROR: ' + e.stack); chequeo('la prueba llegó al final', false, e.message.slice(0, 200)); }
for (const p of Object.values(P)) { try { p.err = await p.page.evaluate(() => window.__err || []); } catch { p.err = []; } }
let srv = {}; try { srv = await estado(); } catch {}
const ok = checks.filter((c) => c.ok).length;
let md = `## Sala del evento (copia): prueba del 12/12\n\n${ok} de ${checks.length} bien${fallo ? ' · se cortó: ' + fallo.message : ''}\n\n| | Paso | Detalle |\n|---|---|---|\n`;
md += checks.map((c) => `| ${c.ok ? '✅' : '❌'} | ${c.paso} | ${c.detalle.replace(/\|/g, '/').slice(0, 400)} |`).join('\n') + '\n\n### Consola y errores de cada uno\n\n';
for (const p of Object.values(P)) {
  md += `**${p.clave}**: ${p.consola.length} errores de consola, ${p.http.length} respuestas ≥ 400, ${p.err.length} errores de la sala\n`;
  for (const x of [...new Set(p.consola)].slice(0, 12)) md += `- ${x.replace(/\|/g, '/')}\n`;
  for (const x of [...new Set(p.http)].slice(0, 12)) md += `- HTTP ${x}\n`;
  for (const x of p.err.slice(0, 10)) md += `- sala: ${JSON.stringify(x)}\n`;
  md += '\n';
}
md += `**Servidor (grabaciones y errores de /api/sala)**:\n` + (srv.api || []).map((x) => `- ${x.m} ${x.ruta} → ${x.status}${x.enviado ? ` (${(x.enviado / 1048576).toFixed(2)} MB)` : ''} ${x.resp && x.status >= 400 ? x.resp : ''}`).join('\n') + `\n\nCorreos encolados en la copia: ${srv.correo ?? '-'}\n`;
writeFileSync(`${OUT}/resumen.md`, md);
writeFileSync(`${OUT}/datos.json`, JSON.stringify({ checks, gente: Object.values(P).map(({ browser, page, ...x }) => x), servidor: srv }, null, 1));
console.log(md);
for (const p of Object.values(P)) await p.browser.close().catch(() => {});
process.exit(checks.every((c) => c.ok) ? 0 : 1);
