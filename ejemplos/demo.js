import { aplicar, planificar, renderizar } from '../src/nucleo.js';
import { ficha, pagos, secciones } from './tienda.js';

// Redactor SIMULADO: en la versión final este papel lo hace Amazon Bedrock.
const redactar = async ({ seccion }) => ({
  'p-solucion': 'Construiremos {{modulo.tienda}} con {{modulo.pagos}} para {{cliente}}.',
  'a-incluye': 'Incluye {{funcion.catalogo}} y {{modulo.pagos}}.',
})[seccion.id];

const mostrar = (titulo, plan) => {
  console.log(`\n${titulo}`);
  for (const k of ['reescribir', 'actualizar', 'intactas']) console.log(`  ${k}: ${plan[k].join(', ') || '-'}`);
  for (const c of plan.conflictos) console.log(`  CONFLICTO: "${c.nombre}" necesita ${c.falta.join(', ')} y aparece en ${c.secciones.join(', ') || 'ninguna sección'}`);
  for (const a of plan.avisos) console.log(`  AVISO: ${a}`);
};

console.log('(Datos ficticios y redactor simulado, sin IA)');
mostrar('1. El plazo pasa a 10 semanas', planificar(ficha, secciones, [{ tipo: 'dato', id: 'plazo', valor: 10 }]));

const pedido = [
  { tipo: 'quitar', ref: 'modulo.app' },
  { tipo: 'agregar', ref: 'modulo.pagos', valor: pagos },
];
mostrar('2. "Quitemos la app y agreguemos pagos"', planificar(ficha, secciones, pedido));

const resuelto = [...pedido,
  { tipo: 'quitar', ref: 'funcion.push' },
  { tipo: 'quitar', ref: 'funcion.campanas' },
  { tipo: 'dato', id: 'plazo', valor: 7 }];
const r = await aplicar(ficha, secciones, resuelto, redactar);
mostrar('3. Conflictos resueltos y plazo confirmado', r.plan);
console.log(`  secciones redactadas de nuevo: ${r.llamadas} de ${secciones.length}\n`);
for (const s of r.secciones) console.log(`  [${s.documento}] ${s.titulo}: ${renderizar(s.plantilla, r.ficha)}`);
