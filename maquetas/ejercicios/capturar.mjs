// Saca una imagen de cada propuesta (.slide: título + celular 390×844, a 2x) → out/1-casos.png … (corre en GitHub Actions, nunca en la Mac).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const dir = new URL('.', import.meta.url).pathname;
mkdirSync(dir + 'out', { recursive: true });
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1900, height: 1100 }, deviceScaleFactor: 2 });
await p.goto('file://' + dir + (process.argv[2] || 'index.html'), { waitUntil: 'networkidle' });
await p.evaluate(() => document.fonts.ready);
await p.waitForTimeout(800);
const nombres = process.argv[3] ? process.argv[3].split(',') : ['1-casos', '2-examen-al-instante', '3-tu-mazo-crece', '4-hermes-de-consultante'];
const s = await p.$$('.slide');
for (let i = 0; i < s.length; i++) await s[i].screenshot({ path: `${dir}out/${nombres[i]}.png` });
const rotas = await p.evaluate(() => [...document.images].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.src));
const alto = await p.evaluate(() => [...document.querySelectorAll('.phone .in')].map((el) => el.getBoundingClientRect().bottom - el.closest('.phone').getBoundingClientRect().top));
console.log('imagenes rotas:', rotas.length, rotas.slice(0, 5));
console.log('alto del contenido (max 780 con la barra):', alto.map(Math.round));
await b.close();
