import assert from 'node:assert/strict';
import { test } from 'node:test';
import { interpretar } from '../web/interprete.js';
import { catalogo, crearSecciones, ficha, redactar, secciones } from '../web/proyecto.js';
import { calcularOrden, dependientes, desempacar, elementosDe, empacar, hayCirculo, leerPrecio, nuevaRef } from '../web/modelo.js';
import { aplicar, planificar, revisar, total } from '../src/nucleo.js';

const leer = (t) => interpretar(t, ficha, catalogo).cambios.map((c) => `${c.tipo} ${c.ref ?? c.valor}`);

test('entiende los pedidos de la demo', () => {
  assert.deepEqual(leer('Quitemos la app y agreguemos pagos'), ['quitar modulo.app', 'agregar modulo.pagos']);
  assert.deepEqual(leer('Que sean diez semanas'), ['dato 10']);
  assert.deepEqual(leer('quitemos el panel y la app'), ['quitar modulo.panel', 'quitar modulo.app']);
  assert.deepEqual(leer('agreguemos pagos con tarjeta, domicilios'), ['agregar modulo.pagos', 'agregar modulo.domicilios']);
});

test('no adivina cuando no hay un cambio claro', () => {
  for (const t of ['', 'hola', 'no quitemos la app', 'agreguemos la tienda', '8 semanas', '0 semanas']) assert.deepEqual(leer(t), [], t);
});

test('el pedido principal rompe tres promesas y baja el total a 10 millones', () => {
  const plan = planificar(ficha, secciones, interpretar('Quitemos la app y agreguemos pagos', ficha, catalogo).cambios);
  assert.equal(total(ficha), 12000000);
  assert.equal(total(plan.fichaNueva), 10000000);
  assert.equal(plan.conflictos.length, 3);
});

test('el redactor simulado pasa la revisión incluso sin elementos', async () => {
  for (const s of secciones) assert.deepEqual(revisar(s.plantilla, ficha), []);
  const todo = [...Object.keys(ficha.modulos).map((i) => `modulo.${i}`), ...Object.keys(ficha.funciones).map((i) => `funcion.${i}`)];
  await aplicar(ficha, secciones, todo.map((ref) => ({ tipo: 'quitar', ref })), redactar);
});

const propia = {
  datos: { cliente: { valor: 'Clínica Sol' }, plazo: { valor: 12, unidad: 'semanas' } },
  modulos: {
    citas: { nombre: 'Agenda de citas', precio: 4000000 },
    historia: { nombre: 'Historia clínica', precio: 7000000, requiere: ['modulo.citas'], alias: ['expediente'] },
    usuarios: { nombre: 'Usuarios y roles', precio: 1500000 },
    pse: { nombre: 'Pagos por PSE', precio: 900000 },
    tarjeta: { nombre: 'Pagos con tarjeta', precio: 800000 },
  },
  funciones: { aviso: { nombre: 'Recordatorios', requiere: ['modulo.citas'] } },
};
const precios = (t, f = propia) => interpretar(t, f).cambios.map((c) => [c.ref, c.valor?.precio ?? c.tipo]);

test('cambia precios dichos de varias formas', () => {
  const casos = {
    'sube la app a 6 millones': [['modulo.app', 6000000]],
    'cambia el precio del panel a 2.500.000': [['modulo.panel', 2500000]],
    'Pongamos la tienda en $ 5.500.000, gracias': [['modulo.tienda', 5500000]],
    'baja la app en 500 mil': [['modulo.app', 4500000]],
    'sube la app 10%': [['modulo.app', 5500000]],
    'sube la app de 5 a 6,5 millones': [['modulo.app', 6500000]],
    'sube la app a seis millones y medio': [['modulo.app', 6500000]],
    'sube la app a 6 millones y el panel a 3 millones': [['modulo.app', 6000000], ['modulo.panel', 3000000]],
  };
  for (const [t, esperado] of Object.entries(casos)) assert.deepEqual(precios(t, ficha), esperado, t);
});

test('funciona con los nombres y alias de cualquier proyecto', () => {
  assert.deepEqual(precios('quitemos la agenda y bajemos el expediente a 6 millones'), [['modulo.citas', 'quitar'], ['modulo.historia', 6000000]]);
  assert.deepEqual(precios('sube usuarios y roles a 2 millones'), [['modulo.usuarios', 2000000]]);
  assert.deepEqual(precios('quita los pagos por PSE'), [['modulo.pse', 'quitar']]);
  assert.deepEqual(precios('ya no necesitamos el recordatorio'), [['funcion.aviso', 'quitar']]);
  assert.deepEqual(interpretar('dos semanas más', propia).cambios, [{ tipo: 'dato', id: 'plazo', valor: 14 }]);
  assert.deepEqual(precios('agreguemos domicilios'), []);
});

test('si es ambiguo lo dice y no propone nada', () => {
  const casos = {
    'quitemos los pagos': /Pagos por PSE.*Pagos con tarjeta/,
    'sube la agenda a 6': /No es claro/,
    'sube la agenda 1 millón': /a.*o en/,
    'sube la agenda a 3 millones': /no es subir/,
    'sube los recordatorios a 2 millones': /función/,
    'cambia el precio de la agenda': /Falta el nuevo precio/,
    'quita el chat': /No encontré/,
    'sube todo a 3 millones': /No encontré/,
    'que sean 3 meses': /semanas/,
    'quita la agenda, sube la agenda a 9 millones': /dos pedidos/,
  };
  for (const [t, aviso] of Object.entries(casos)) {
    const r = interpretar(t, propia);
    assert.deepEqual(r.cambios, [], t);
    assert.match(r.avisos.join(' '), aviso, t);
  }
});

test('lo nuevo sin precio conocido se entrega para completarlo', () => {
  assert.deepEqual(interpretar('agreguemos un módulo de Facturación electrónica', propia).nuevo, { nombre: 'Facturación electrónica' });
  assert.deepEqual(interpretar('agrega chat interno por 3 millones', propia).nuevo, { nombre: 'chat interno', precio: 3000000 });
});

test('lee precios colombianos y explica los errores', () => {
  for (const t of ['5000000', '5.000.000', '$ 5.000.000', '$5.000.000']) assert.deepEqual(leerPrecio(t), { valor: 5000000 });
  assert.deepEqual(leerPrecio('0'), { valor: 0 });
  const malos = { '-5': /negativo/, '$ -5': /negativo/, '5,5': /decimales/, '5.50': /decimales/, 'cinco': /solo números/, '': /Escribe/, '5,000,000': /puntos/, '5.00.000': /puntos/, '9999999999999999': /alto/ };
  for (const [t, e] of Object.entries(malos)) assert.match(leerPrecio(t).error ?? '', e, t);
});

test('crea referencias válidas y detecta círculos', () => {
  assert.equal(nuevaRef('modulo', 'Facturación electrónica', new Set()), 'modulo.facturacion-electronica');
  assert.equal(nuevaRef('modulo', '¡!', new Set(['modulo.elemento'])), 'modulo.elemento-2');
  assert.deepEqual([...dependientes(elementosDe(ficha), 'modulo.app')].sort(), ['funcion.campanas', 'funcion.mapa', 'funcion.push', 'modulo.app']);
  const a = { nombre: 'a', requiere: ['funcion.b'] };
  assert.ok(hayCirculo(new Map([['funcion.a', a], ['funcion.b', { nombre: 'b', requiere: ['funcion.a'] }]])));
  assert.ok(!hayCirculo(elementosDe(ficha)));
});

test('lo guardado se recupera igual y lo dañado se descarta', () => {
  const pedidos = [{ tipo: 'editar', ref: 'modulo.app', valor: { precio: 6000000 } }];
  const orden = { numero: 1, fecha: '2026-12-12T10:00:00.000Z', mensaje: null, anulada: false, ficha, pedidos, finales: pedidos };
  const estado = { ficha, secciones, firmado: true, ejemplo: true, ordenes: [orden], pila: [{ ficha, secciones }] };
  const texto = empacar(estado);
  assert.deepEqual(desempacar(texto), estado);
  assert.equal(calcularOrden(orden).modificados[0].valor, 1000000);
  const malo = (f) => { const g = JSON.parse(texto); f(g); return desempacar(JSON.stringify(g)); };
  assert.equal(desempacar('{roto'), null);
  assert.equal(desempacar('null'), null);
  assert.equal(malo((g) => { g.ficha.modulos.app.precio = -1; }), null);
  assert.equal(malo((g) => { delete g.ficha.modulos.tienda; }), null);
  assert.equal(malo((g) => { g.plantillas['a-incluye'] = 'En 3 días'; }), null);
  assert.equal(malo((g) => { g.ordenes[0].finales = [{ tipo: 'quitar', ref: 'modulo.app' }]; }), null);
  assert.equal(malo((g) => { g.ficha.datos.plazo.valor = 'ocho'; }), null);
});

test('el redactor funciona aunque un módulo se llame como una palabra suya', async () => {
  const f = { ...propia, funciones: { t: { nombre: 'trabajo' } } };
  for (const s of await crearSecciones(f)) if (s.depende) assert.deepEqual(revisar(s.plantilla, f), [], s.id);
  const estado = { ficha: f, secciones: await crearSecciones(f), firmado: false, ejemplo: false, ordenes: [], pila: [] };
  assert.deepEqual(desempacar(empacar(estado)), estado);
});
