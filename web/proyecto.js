// Proyecto de ejemplo (ficticio) y redactor simulado.
// El catálogo solo lo usa el intérprete en el ejemplo, para poner precio a lo que aún no está en el proyecto.
import { revisar } from '../src/nucleo.js';

export const catalogo = {
  'modulo.tienda': { nombre: 'tienda en línea', precio: 5000000 },
  'modulo.app': { nombre: 'app móvil', precio: 5000000, alias: ['aplicación móvil'] },
  'modulo.panel': { nombre: 'panel de control', precio: 2000000 },
  'modulo.pagos': { nombre: 'pagos con tarjeta', precio: 3000000, requiere: ['modulo.tienda'] },
  'modulo.domicilios': { nombre: 'domicilios', precio: 2500000, requiere: ['modulo.tienda'], alias: ['envíos'] },
  'funcion.catalogo': { nombre: 'catálogo de productos', requiere: ['modulo.tienda'] },
  'funcion.push': { nombre: 'notificaciones push', requiere: ['modulo.app'] },
  'funcion.campanas': { nombre: 'campañas automáticas', requiere: ['funcion.push'] },
  'funcion.mapa': { nombre: 'mapa de sedes', requiere: ['modulo.app'] },
  'funcion.reportes': { nombre: 'reportes de ventas', requiere: ['modulo.panel'] },
};

const iniciales = ['modulo.tienda', 'modulo.app', 'modulo.panel', 'funcion.catalogo', 'funcion.push',
  'funcion.campanas', 'funcion.mapa', 'funcion.reportes'];

const grupo = (tipo) => Object.fromEntries(iniciales.filter((r) => r.startsWith(`${tipo}.`))
  .map((r) => [r.split('.')[1], structuredClone(catalogo[r])]));

export const ficha = {
  datos: { cliente: { valor: 'Café La Montaña' }, plazo: { valor: 8, unidad: 'semanas' } },
  modulos: grupo('modulo'),
  funciones: grupo('funcion'),
};

const lista = (refs) => {
  const m = refs.map((r) => `{{${r}}}`);
  return m.length < 2 ? m.join('') : `${m.slice(0, -1).join(', ')} y ${m.at(-1)}`;
};

// Redactor SIMULADO: arma frases fijas con marcadores. En la versión final lo reemplaza Amazon Bedrock.
// Si el revisor rechaza la frase (por ejemplo, un módulo se llama "trabajo"), deja solo los marcadores.
export async function redactar({ seccion, ficha: f, problemas = [] }) {
  const modulos = Object.keys(f.modulos).map((id) => `modulo.${id}`);
  const funciones = Object.keys(f.funciones).map((id) => `funcion.${id}`);
  const solucion = seccion.id === 'p-solucion';
  const refs = solucion ? modulos : funciones;
  if (problemas.length) return refs.length ? `${lista(refs)}.` : 'Por definir.';
  if (solucion) return refs.length ? `Para {{cliente}} construiremos ${lista(refs)}.` : 'Aún no hay módulos acordados con {{cliente}}.';
  return refs.length ? `El trabajo incluye ${lista(refs)}.` : 'No hay funciones detalladas. El alcance es el de los módulos de la propuesta.';
}

// `tabla` pide mostrar el precio de cada módulo; esas cifras salen de la ficha, no del redactor.
const base = [
  { id: 'p-solucion', documento: 'Propuesta', titulo: 'Solución', depende: ['modulos'] },
  { id: 'p-inversion', documento: 'Propuesta', titulo: 'Inversión', plantilla: 'La inversión total es de {{total}}.', tabla: true },
  { id: 'p-plazo', documento: 'Propuesta', titulo: 'Entrega', plantilla: 'Entregaremos el proyecto en {{plazo}}.' },
  { id: 'a-incluye', documento: 'Alcance', titulo: 'Qué incluye', depende: ['funciones'] },
  { id: 'a-plazo', documento: 'Alcance', titulo: 'Duración', plantilla: 'El trabajo dura {{plazo}} desde la firma.' },
  { id: 'a-soporte', documento: 'Alcance', titulo: 'Comunicación', plantilla: 'Cada avance se presenta antes de continuar con el siguiente.' },
];

/** Secciones con las plantillas ya guardadas ({id: texto}); undefined si falta alguna. */
export const seccionesDesde = (plantillas) => {
  const s = base.map((b) => ({ ...b, plantilla: b.plantilla ?? plantillas?.[b.id] }));
  return s.every((x) => typeof x.plantilla === 'string') ? s : undefined;
};

/** Secciones iniciales de cualquier proyecto. */
export async function crearSecciones(f) {
  return Promise.all(base.map(async (s) => {
    if (s.plantilla) return s;
    let plantilla = await redactar({ seccion: s, ficha: f });
    const problemas = revisar(plantilla, f);
    if (problemas.length) plantilla = await redactar({ seccion: s, ficha: f, problemas });
    return { ...s, plantilla };
  }));
}

export const secciones = await crearSecciones(ficha);
