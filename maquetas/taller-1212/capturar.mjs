// Saca una imagen de cada maqueta (.phone, 390×844 a 2x) → out/1-pasos.png … (corre en GitHub Actions, nunca en la Mac).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const dir = new URL('.', import.meta.url).pathname;
mkdirSync(dir + 'out', { recursive: true });
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1900, height: 1000 }, deviceScaleFactor: 2 });
await p.goto('file://' + dir + 'index.html', { waitUntil: 'networkidle' });
await p.evaluate(() => document.fonts.ready);
await p.waitForTimeout(800);
const nombres = ['1-pasos', '2-rueda', '3-la-sala', '4-calendario'];
const fonos = await p.$$('.phone');
for (let i = 0; i < fonos.length; i++) await fonos[i].screenshot({ path: `${dir}out/${nombres[i]}.png` });
// 29/11: cómo lee cada uno sus cartas (leer.html), 4 propuestas
await p.goto('file://' + dir + 'leer.html', { waitUntil: 'networkidle' });
await p.evaluate(() => document.fonts.ready);
await p.waitForTimeout(800);
const leer = ['leer-1-la-carta', 'leer-2-mail', 'leer-3-palos', 'leer-4-escribir'];
const fonos2 = await p.$$('.phone');
for (let i = 0; i < fonos2.length; i++) await fonos2[i].screenshot({ path: `${dir}out/${leer[i]}.png` });
// 29/11: lo que eligió (leer2.html): cómo se abre, la carta con lo que escribe cada uno, el mail de después
await p.goto('file://' + dir + 'leer2.html', { waitUntil: 'networkidle' });
await p.evaluate(() => document.fonts.ready);
await p.waitForTimeout(800);
const leer2 = ['leer2-1-como-se-abre', 'leer2-2-la-carta-y-escribe', 'leer2-3-mail'];
const fonos3 = await p.$$('.phone');
for (let i = 0; i < fonos3.length; i++) await fonos3[i].screenshot({ path: dir + 'out/' + leer2[i] + '.png' });
const rotas = await p.evaluate(() => [...document.images].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.src));
console.log('imagenes rotas:', rotas.length, rotas.slice(0, 5));
await b.close();
