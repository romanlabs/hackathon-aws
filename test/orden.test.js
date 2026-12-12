import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cambiarFicha, ordenDeCambio, planificar } from '../src/nucleo.js';
import { ficha, pagos, secciones } from '../ejemplos/tienda.js';

const pedidos = [{ tipo: 'quitar', ref: 'modulo.app' }, { tipo: 'agregar', ref: 'modulo.pagos', valor: pagos }];
const finales = [...pedidos, { tipo: 'quitar', ref: 'funcion.push' }, { tipo: 'quitar', ref: 'funcion.campanas' },
  { tipo: 'dato', id: 'plazo', valor: 7 }];

test('la orden separa lo pedido de lo que sale por dependencia', () => {
  assert.deepEqual(ordenDeCambio(ficha, pedidos, finales), {
    retirados: [{ nombre: 'app móvil', valor: -5000000 }],
    arrastrados: [
      { nombre: 'notificaciones push', valor: null, depende: ['app móvil'] },
      { nombre: 'campañas automáticas', valor: null, depende: ['notificaciones push'] },
    ],
    agregados: [{ nombre: 'pagos con tarjeta', valor: 3000000 }],
    modificados: [],
    noIncluidos: [],
    total: { antes: 12000000, despues: 10000000, diferencia: -2000000 },
    datos: [{ id: 'plazo', antes: '8 semanas', despues: '7 semanas' }],
  });
});

test('no se emite una orden con conflictos', () => {
  assert.throws(() => ordenDeCambio(ficha, pedidos, pedidos), /conflictos/);
});

test('las diferencias de la orden siempre suman el cambio del total', () => {
  const quitaTienda = [{ tipo: 'quitar', ref: 'modulo.tienda' }, { tipo: 'agregar', ref: 'modulo.pagos', valor: pagos }];
  const o = ordenDeCambio(ficha, quitaTienda, [quitaTienda[0], { tipo: 'quitar', ref: 'funcion.catalogo' }]);
  const suma = [...o.retirados, ...o.arrastrados, ...o.agregados].reduce((s, l) => s + (l.valor ?? 0), 0);
  assert.equal(suma, o.total.diferencia);
  assert.deepEqual(o.noIncluidos, [{ nombre: 'pagos con tarjeta', depende: ['tienda en línea'] }]);
});

test('corregir un precio cambia el total sin reescribir secciones y queda en la orden', () => {
  const cambio = [{ tipo: 'editar', ref: 'modulo.app', valor: { precio: 6500000 } }];
  const plan = planificar(ficha, secciones, cambio);
  assert.deepEqual(plan.reescribir, []);
  assert.deepEqual(plan.actualizar, ['p-inversion']);
  const o = ordenDeCambio(ficha, cambio, cambio);
  assert.deepEqual(o.modificados, [{ nombre: 'app móvil', nombreAntes: 'app móvil', precioAntes: 5000000, precioDespues: 6500000, valor: 1500000 }]);
  assert.equal(o.total.diferencia, 1500000);
});

test('rechaza precios, nombres, referencias y dependencias inválidas', () => {
  const editar = (valor, ref = 'modulo.app') => () => cambiarFicha(ficha, [{ tipo: 'editar', ref, valor }]);
  for (const precio of [-1, NaN, Infinity, '500', null, 1.5]) assert.throws(editar({ precio }), /Precio/);
  assert.throws(editar({ nombre: '  ' }), /nombre/);
  assert.throws(editar({ requiere: ['modulo.app'] }), /Dependencia/);
  assert.throws(editar({ precio: 1 }, 'modulo.nada'), /No existe/);
  assert.throws(editar({ precio: 1 }, 'funcion.push'), /Precio/);
  assert.throws(() => cambiarFicha(ficha, [{ tipo: 'agregar', ref: 'modulo.__proto__', valor: pagos }]), /Referencia/);
});

test('editar una dependencia hacia algo inexistente es un conflicto', () => {
  const plan = planificar(ficha, secciones, [{ tipo: 'editar', ref: 'funcion.push', valor: { requiere: ['modulo.nube'] } }]);
  assert.deepEqual(plan.conflictos.map((c) => c.ref), ['funcion.push', 'funcion.campanas']);
});
