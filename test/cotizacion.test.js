import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { extraerCotizacion } from '../src/cotizacion.js';
import { leerPdf } from '../src/pdf.js';

const resumen = (r) => r.filas.map((f) => [f.tipo, f.nombre, f.precio, f.requiere]);

test('lee módulos, funciones, dependencias escritas, cliente y plazo', () => {
  const r = extraerCotizacion('Cliente: Ferretería Sol\nPlazo: 10 semanas\n1. Inventario ..... $4.000.000\n- Alertas de stock\n2. Facturación $3.500.000 (requiere: Inventario)\nTotal $7.500.000');
  assert.deepEqual(resumen(r), [['modulo', 'Inventario', 4000000, []], ['funcion', 'Alertas de stock', null, [0]], ['modulo', 'Facturación', 3500000, [0]]]);
  assert.equal(r.cliente, 'Ferretería Sol');
  assert.deepEqual(r.plazo, { valor: 10, unidad: 'semanas' });
  assert.ok(!r.avisos.some((a) => /suma/.test(a)));
});

test('acepta las formas comunes de escribir pesos', () => {
  for (const m of ['$5.000.000', '5.000.000 COP', "$ 5'000.000", '5 millones', '5,000,000', '$5000000', '$5.000.000,00']) {
    assert.equal(extraerCotizacion(`App ${m}`).filas[0]?.precio, 5000000, m);
  }
});

test('avisa de lo que no cuadra y no lo esconde', () => {
  const r = extraerCotizacion('Tienda $5.000.000\nApp $4.000.000\nDescuento $500.000\nSubtotal $8.000.000\nIVA 19% $1.520.000\nTotal $9.520.000\nNIT 900.123.456-7\nTel 3001234567');
  assert.equal(r.filas.length, 2);
  assert.match(r.avisos.join(' '), /\$9\.000\.000.*\$8\.000\.000/);
  assert.match(r.avisos.join(' '), /Descuento.*IVA/);
  assert.equal(r.cliente, null);
  assert.equal(r.plazo.valor, null);
});

test('rechaza textos vacíos o enormes y tolera basura', () => {
  assert.throws(() => extraerCotizacion(' '), /vacío/);
  assert.throws(() => extraerCotizacion('a'.repeat(60001)), /largo/);
  assert.deepEqual(extraerCotizacion('hola\n<script>x</script>\n{{total}}').filas, []);
});

test('lee una tabla de un PDF real', async () => {
  const b = await readFile(new URL('../ejemplos/cotizaciones/ferreteria.pdf', import.meta.url));
  const r = extraerCotizacion((await leerPdf(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))).texto);
  assert.equal(r.cliente, 'Ferretería El Tornillo');
  assert.deepEqual(r.filas.filter((f) => f.tipo === 'modulo').map((f) => [f.nombre, f.precio]),
    [['Inventario en línea', 4000000], ['Facturación electrónica', 3500000], ['Reportes para gerencia', 1500000]]);
  await assert.rejects(leerPdf(new TextEncoder().encode('no soy pdf').buffer), /no es un PDF/);
});
