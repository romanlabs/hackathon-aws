import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aplicar, cambiarFicha, conflictos, planificar, renderizar, revisar } from '../src/nucleo.js';
import { ficha, pagos, secciones } from '../ejemplos/tienda.js';

const quitarApp = [{ tipo: 'quitar', ref: 'modulo.app' }];
const sinApp = [...quitarApp, { tipo: 'quitar', ref: 'funcion.push' }, { tipo: 'quitar', ref: 'funcion.campanas' }];
const prohibido = () => assert.fail('no debía llamar a la IA');

test('un cambio de valor actualiza ambos documentos sin llamar a la IA', async () => {
  const r = await aplicar(ficha, secciones, [{ tipo: 'dato', id: 'plazo', valor: 10 }], prohibido);
  assert.equal(r.llamadas, 0);
  assert.deepEqual(r.plan.actualizar, ['p-plazo', 'a-plazo']);
  const textos = r.secciones.map((s) => renderizar(s.plantilla, r.ficha)).join(' ');
  assert.equal(textos.match(/10 semanas/g).length, 2);
  assert.doesNotMatch(textos, /8 semanas/);
});

test('la ficha original no se modifica', () => {
  const antes = structuredClone(ficha);
  planificar(ficha, secciones, sinApp);
  assert.deepEqual(ficha, antes);
});

test('quitar un módulo revela conflictos en cadena y dónde aparecen', () => {
  const plan = planificar(ficha, secciones, quitarApp);
  assert.deepEqual(plan.conflictos.map((c) => c.ref), ['funcion.push', 'funcion.campanas']);
  assert.deepEqual(plan.conflictos[0].secciones, ['a-incluye']);
});

test('no se aplica un cambio con conflictos', async () => {
  await assert.rejects(aplicar(ficha, secciones, quitarApp, prohibido), (e) => e.conflictos.length === 2);
});

test('agregar algo que necesita un módulo ausente es un conflicto', () => {
  const nueva = cambiarFicha(ficha, [{ tipo: 'agregar', ref: 'funcion.gps', valor: { nombre: 'rastreo', requiere: ['modulo.mapas'] } }]);
  assert.deepEqual(conflictos(nueva), [{ ref: 'funcion.gps', nombre: 'rastreo', falta: ['modulo.mapas'] }]);
});

test('dependencias circulares terminan y no son conflicto por sí solas', () => {
  const f = { datos: {}, modulos: {}, funciones: { a: { nombre: 'a', requiere: ['funcion.b'] }, b: { nombre: 'b', requiere: ['funcion.a'] } } };
  assert.deepEqual(conflictos(f), []);
});

test('el total se calcula por código y avisa si el plazo no se confirmó', () => {
  const plan = planificar(ficha, secciones, [{ tipo: 'agregar', ref: 'modulo.pagos', valor: pagos }]);
  assert.equal(renderizar('{{total}}', plan.fichaNueva), '$15.000.000');
  assert.ok(plan.actualizar.includes('p-inversion'));
  assert.equal(plan.avisos.length, 1);
});

test('el revisor rechaza datos escritos por la IA', () => {
  for (const malo of ['Entrega en 8 semanas.', 'Entrega en ocho semanas.', 'Cuesta ８ millones.', 'Haremos la App Móvil.',
    'Una aplicación móvil moderna.', 'Vale {{precio}}.', 'Dura {{plazo}.', '  ']) {
    assert.notDeepEqual(revisar(malo, ficha), [], malo);
  }
  assert.deepEqual(revisar('Entrega en {{plazo}} para {{cliente}}.', ficha), []);
});

test('el revisor no confunde palabras que contienen un número o un nombre', () => {
  assert.deepEqual(revisar('Algunos meses antes, ningún día y las tiendas en líneas.', ficha), []);
});

test('el revisor detecta menciones a un módulo que se quitó', () => {
  const nueva = cambiarFicha(ficha, sinApp);
  assert.deepEqual(revisar('Incluye la app móvil.', nueva, ficha), ['nombre sin marcador: app móvil']);
});

test('reintenta con los problemas encontrados y luego se rinde', async () => {
  const vistos = [];
  const corrige = async ({ seccion, problemas }) => {
    if (seccion.id === 'a-incluye') return 'Incluye {{funcion.catalogo}}.';
    vistos.push(problemas);
    return problemas.length ? 'Haremos {{modulo.tienda}}.' : 'Haremos todo en 5 semanas.';
  };
  const r = await aplicar(ficha, secciones, sinApp, corrige);
  assert.equal(r.llamadas, 3);
  assert.deepEqual(vistos, [[], ['cifra escrita a mano: 5']]);
  await assert.rejects(aplicar(ficha, secciones, sinApp, async () => 'En 5 días.'), /no pasó la revisión/);
});

test('las secciones intactas conservan exactamente su texto', async () => {
  const r = await aplicar(ficha, secciones, sinApp, async () => 'Haremos {{modulo.tienda}}.');
  for (const id of r.plan.intactas) {
    assert.equal(r.secciones.find((s) => s.id === id), secciones.find((s) => s.id === id));
  }
});

test('un dato sin valor sale como Por definir', () => {
  assert.equal(renderizar('{{revisiones}}', ficha), 'Por definir');
});

test('rechaza cambios inválidos', () => {
  for (const c of [{ tipo: 'dato', id: 'nada', valor: 1 }, { tipo: 'dato', id: 'constructor', valor: 1 }, { tipo: 'quitar', ref: 'modulo.nada' },
    { tipo: 'agregar', ref: 'modulo.app', valor: pagos }, { tipo: 'agregar', ref: 'modulo.x', valor: { nombre: 'x', precio: NaN } },
    { tipo: 'quitar', ref: 'raro.x' }, { tipo: 'borrar' }]) {
    assert.throws(() => cambiarFicha(ficha, [c]), undefined, JSON.stringify(c));
  }
});
