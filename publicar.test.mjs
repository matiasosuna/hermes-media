import test from 'node:test';
import assert from 'node:assert/strict';
import { pideHistoria, siguiente, seguirCadena, pideMetricas, horaNY, buscarDuplicadoIG, desdeRepost, parametrosContenedor } from './publicar.mjs';

const h = (fecha, extra = {}) => ({ instagram: { publicado: fecha && { fecha }, ...extra } });
const ahora = Date.parse('2026-10-24T14:00:00Z');

test('historia: reel recién publicado la pide', () => assert.equal(pideHistoria(h('2026-10-24T13:01:00Z'), ahora), true));
test('historia: sin publicar no', () => assert.equal(pideHistoria(h(null), ahora), false));
test('historia: ya hecha no se repite', () => assert.equal(pideHistoria(h('2026-10-24T13:01:00Z', { historia: { id: 'x' } }), ahora), false));
test('historia: reels de antes del arranque no', () => assert.equal(pideHistoria(h('2026-10-23T23:03:00Z'), ahora), false));
test('historia: más de 12 h después no', () => assert.equal(pideHistoria(h('2026-10-24T13:01:00Z'), Date.parse('2026-10-25T02:00:00Z')), false));

test('siguiente: sin v2 no publica aunque esté vencido', () => {
  const cal = { requiere_v2: true, separacion_minima_horas: 9, items: [{ id: '25-x', cuando: '2026-10-24T00:00:00Z', instagram: {} }] };
  assert.equal(siguiente(cal, 'instagram', ahora).item, null);
});

const m = (fecha, extra = {}) => ({ instagram: { publicado: { id: '1', fecha }, ...extra } });
test('métricas 48 h: antes de las 48 h no', () => assert.equal(pideMetricas(m('2026-11-12T17:00:00Z'), Date.parse('2026-11-14T16:00:00Z')), false));
test('métricas 48 h: entre 48 y 72 h sí', () => assert.equal(pideMetricas(m('2026-11-12T17:00:00Z'), Date.parse('2026-11-14T17:10:00Z')), true));
test('métricas 48 h: una sola vez', () => assert.equal(pideMetricas(m('2026-11-12T17:00:00Z', { metricas_48h: {} }), Date.parse('2026-11-14T17:10:00Z')), false));
test('métricas 48 h: viejos (más de 72 h) no, no son comparables', () => assert.equal(pideMetricas(m('2026-11-01T17:00:00Z'), Date.parse('2026-11-14T17:10:00Z')), false));
test('hora NY del post', () => assert.equal(horaNY('2026-11-12T17:03:00Z'), 'Thu 12:03'));

// Republicar un reel como trial (Matías, 24/11/2026): misma primera línea que el original
const original = { id: 'o1', caption: 'Most people think X. It isn\'t.\nviejo', timestamp: '2026-11-03T17:00:00+0000' };
const repost = { id: 'trial-x', cuando: '2026-11-25T21:00:00-05:00', instagram: { caption: 'Most people think X. It isn\'t.\nnuevo', trial: 'MANUAL', repost_de: 'x' } };
test('repost: el original no cuenta como ya publicado', () => assert.equal(buscarDuplicadoIG([original], repost.instagram.caption, desdeRepost(repost)), null));
test('repost: el trial ya salido sí cuenta', () => {
  const salido = { id: 't1', caption: repost.instagram.caption, timestamp: '2026-11-26T02:05:00+0000' };
  assert.equal(buscarDuplicadoIG([salido, original], repost.instagram.caption, desdeRepost(repost))?.id, 't1');
});
test('sin repost: igual que antes', () => assert.equal(buscarDuplicadoIG([original], original.caption, desdeRepost({ instagram: {} }))?.id, 'o1'));
test('repost: contenedor de trial, sin share_to_feed', () => {
  const p = parametrosContenedor({ archivo: 'x.mp4', ...repost }, 'a/b');
  assert.equal(p.trial_params, '{"graduation_strategy":"MANUAL"}');
  assert.equal(p.share_to_feed, undefined);
});

test('trial: no corre la espera del reel principal', () => {
  const cal = { separacion_minima_horas: 9, requiere_v2: true, items: [
    { id: 't', cuando: '2026-11-25T14:00:00Z', v2: {}, instagram: { trial: 'MANUAL', publicado: { fecha: '2026-11-25T14:10:00Z' } } },
    { id: 'r', cuando: '2026-11-25T17:00:00Z', v2: {}, instagram: {} } ] };
  assert.equal(siguiente(cal, 'instagram', Date.parse('2026-11-25T17:05:00Z')).item?.id, 'r');
});

test('trial: sale a su hora aunque el reel haya salido hace menos de 9 h (reel 15:00 NY, trial 21:00 NY)', () => {
  const cal = { separacion_minima_horas: 9, requiere_v2: true, items: [
    { id: 'r', cuando: '2026-11-30T15:00:00-05:00', v2: {}, instagram: { publicado: { fecha: '2026-11-30T20:09:00Z' } } },
    { id: 't', cuando: '2026-11-30T21:00:00-05:00', v2: {}, instagram: { trial: 'MANUAL' } },
    { id: 'r2', cuando: '2026-12-01T15:00:00-05:00', v2: {}, instagram: {} } ] };
  assert.equal(siguiente(cal, 'instagram', Date.parse('2026-12-01T02:05:00Z')).item?.id, 't');
});
test('reel: sigue esperando las 9 h desde el reel anterior', () => {
  const cal = { separacion_minima_horas: 9, requiere_v2: true, items: [
    { id: 'r', cuando: '2026-11-30T15:00:00-05:00', v2: {}, instagram: { publicado: { fecha: '2026-11-30T20:09:00Z' } } },
    { id: 'r2', cuando: '2026-11-30T16:00:00-05:00', v2: {}, instagram: {} } ] };
  assert.equal(siguiente(cal, 'instagram', Date.parse('2026-11-30T21:05:00Z')).item, null);
});

// «Que espere» (4/12/2026): la 8 de espadas no tenía video el 2/12 y salieron la 9 y la 10 antes
import { correrCola, masUnDia, mensajeCola } from './publicar.mjs';
const NY = (d) => `2026-12-${d}T15:00:00-05:00`;
const colaDe = (...ids) => ({ items: ids.map(([id, d]) => ({ id, cuando: NY(d), instagram: {} })) });
const agendada = (id, d, extra = {}) => ({ id, cuando: NY(d), v2: { motor: 'v6' }, instagram: { ...extra } });
const salio = (id, d) => agendada(id, d, { publicado: { fecha: `2026-12-${d}T20:05:00Z` } });

test('cola: la que falta pasa al día siguiente y las de atrás se corren un día', () => {
  const cal = { requiere_v2: true, items: [salio('56', '01'), agendada('58', '03')] };
  const cola = colaDe(['56', '01'], ['57', '02'], ['58', '03'], ['59', '04'], ['60', '05']);
  const m = correrCola(cal, cola, Date.parse('2026-12-02T20:15:00Z'));
  assert.deepEqual(cola.items.map((c) => c.cuando.slice(8, 10)), ['01', '03', '04', '05', '06']);
  assert.equal(cal.items.find((i) => i.id === '58').cuando, NY('04'));
  assert.equal(m.length, 4);
  assert.equal(mensajeCola(m), 'Cola corrida: 57 no salió el 2026-12-02 y va el 2026-12-03; detrás, 58 al 12-04, 59 al 12-05, 60 al 12-06');
  assert.equal(siguiente(cal, 'instagram', Date.parse('2026-12-03T20:10:00Z')).item, null);   // la 9 ya no sale el 3
});
test('cola: antes de su hora no se mueve nada', () => {
  const cola = colaDe(['57', '02'], ['58', '03']);
  assert.deepEqual(correrCola({ requiere_v2: true, items: [agendada('58', '03')] }, cola, Date.parse('2026-12-02T19:55:00Z')), []);
});
test('cola: una agendada a su hora no cuenta como que falta', () => {
  const cola = colaDe(['57', '02'], ['58', '03']);
  assert.deepEqual(correrCola({ requiere_v2: true, items: [agendada('57', '02'), agendada('58', '03')] }, cola, Date.parse('2026-12-02T20:20:00Z')), []);
});
test('cola: donde ya había un hueco, ahí para', () => {
  const cola = colaDe(['57', '02'], ['58', '05'], ['59', '06']);
  correrCola({ requiere_v2: true, items: [] }, cola, Date.parse('2026-12-02T20:15:00Z'));
  assert.deepEqual(cola.items.map((c) => c.cuando.slice(8, 10)), ['03', '05', '06']);
});
test('cola: si el publicador estuvo parado, la agendada vencida tampoco sale antes que la que falta', () => {
  const cal = { requiere_v2: true, items: [agendada('58', '03')] };
  const cola = colaDe(['57', '02'], ['58', '03'], ['59', '04']);
  correrCola(cal, cola, Date.parse('2026-12-03T20:30:00Z'));
  assert.deepEqual(cola.items.map((c) => c.cuando.slice(8, 10)), ['04', '05', '06']);
  assert.equal(siguiente(cal, 'instagram', Date.parse('2026-12-03T20:40:00Z')).item, null);
});
test('cola: dos que faltan siguen en orden', () => {
  const cola = colaDe(['57', '02'], ['58', '03'], ['59', '04']);
  correrCola({ requiere_v2: true, items: [agendada('59', '04')] }, cola, Date.parse('2026-12-03T21:00:00Z'));
  assert.deepEqual(cola.items.map((c) => c.cuando.slice(8, 10)), ['04', '05', '06']);
});
test('masUnDia: horario de verano de NY y fin de año', () => {
  assert.equal(masUnDia('2027-03-13T15:00:00-05:00'), '2027-03-14T15:00:00-04:00');
  assert.equal(masUnDia('2026-10-31T15:00:00-04:00'), '2026-11-01T15:00:00-05:00');
  assert.equal(masUnDia('2026-12-31T15:00:00-05:00'), '2027-01-01T15:00:00-05:00');
});

// Pausa salvo trials (Matías, 16/12/2026)
test('pausado + trials_activos: sale el trial, no el reel principal', () => {
  const cal = { pausado: true, trials_activos: true, separacion_minima_horas: 9, items: [
    { id: 'r', cuando: '2026-12-16T15:00:00-05:00', v2: {}, instagram: {} },
    { id: 't', cuando: '2026-12-16T21:00:00-05:00', v2: {}, instagram: { trial: 'MANUAL' } }] };
  assert.equal(siguiente(cal, 'instagram', Date.parse('2026-12-16T20:30:00Z')).item, null);
  assert.equal(siguiente(cal, 'instagram', Date.parse('2026-12-17T02:05:00Z')).item?.id, 't');
  assert.equal(seguirCadena(cal), true);
  cal.items[1].instagram.publicado = { fecha: '2026-12-17T02:06:00Z' };
  assert.equal(seguirCadena(cal), false);
});
test('pausado sin trials_activos: no sale nada', () => {
  const cal = { pausado: true, items: [{ id: 't', cuando: '2026-12-16T21:00:00-05:00', v2: {}, instagram: { trial: 'MANUAL' } }] };
  assert.equal(siguiente(cal, 'instagram', Date.parse('2026-12-17T02:05:00Z')).item, null);
  assert.equal(seguirCadena(cal), false);
});
