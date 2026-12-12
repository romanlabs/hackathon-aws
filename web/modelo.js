// Reglas de la interfaz sin pantalla: precios escritos, dependencias posibles y validación de lo guardado.
import { cambiarFicha, conflictos, ordenDeCambio, revisar, validarElemento } from '../src/nucleo.js';
import { seccionesDesde } from './proyecto.js';

export const dinero = (n) => `$${new Intl.NumberFormat('es-CO').format(n)}`;
export const conSigno = (n) => `${n < 0 ? '−' : '+'}${dinero(Math.abs(n))}`;
export const PLAZO_MAXIMO = 500;
export const UNIDADES = ['semanas', 'días', 'meses'];
const PRECIO_MAXIMO = 1e12;

/** Lee un precio en pesos colombianos. Devuelve {valor} o {error} con qué corregir. */
export function leerPrecio(texto) {
  const t = String(texto ?? '').trim().replace(/^\$\s*/, '');
  if (!t) return { error: 'Escribe el precio. Por ejemplo: 5.000.000' };
  if (/^[-−]/.test(t) || /^\$?\s*[-−]/.test(String(texto).trim())) return { error: 'El precio no puede ser negativo.' };
  if (/[^\d.,\s]/.test(t) || /\d\s+\d/.test(t)) return { error: 'Escribe solo números. Por ejemplo: 5.000.000' };
  if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(t)) {
    return { error: /^\d{1,3}(,\d{3})+$/.test(t) ? 'Separa los miles con puntos, no con comas.'
      : /^[\d.]*[.,]\d{1,2}$/.test(t) ? 'Usa pesos enteros, sin decimales.' : 'Revisa los puntos. Por ejemplo: 5.000.000' };
  }
  const valor = Number(t.replaceAll('.', ''));
  return valor <= PRECIO_MAXIMO ? { valor } : { error: 'Ese precio es demasiado alto. Revisa los ceros.' };
}

export function leerPlazo(texto) {
  const t = String(texto ?? '').trim();
  const valor = Number(t);
  return /^\d+$/.test(t) && valor >= 1 && valor <= PLAZO_MAXIMO ? { valor }
    : { error: `Escribe un número entero entre 1 y ${PLAZO_MAXIMO}.` };
}

export const elementosDe = (f) => new Map([
  ...Object.entries(f.modulos).map(([id, e]) => [`modulo.${id}`, e]),
  ...Object.entries(f.funciones).map(([id, e]) => [`funcion.${id}`, e]),
]);

export const limpiar = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ');

/** Referencia libre para un elemento nuevo, a partir de su nombre. */
export function nuevaRef(tipo, nombre, ocupadas) {
  const raiz = limpiar(nombre).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'elemento';
  let ref = `${tipo}.${raiz}`;
  for (let i = 2; ocupadas.has(ref); i++) ref = `${tipo}.${raiz}-${i}`;
  return ref;
}

/** Todo lo que se apoya en `ref`, directa o indirectamente, incluido él mismo. */
export function dependientes(elementos, ref) {
  const lista = new Set([ref]);
  for (const r of lista) for (const [otra, e] of elementos) if (e.requiere?.includes(r)) lista.add(otra);
  return lista;
}

/** El núcleo no ve los círculos (A necesita B y B necesita A), así que se rechazan aquí. */
export const hayCirculo = (elementos) => [...elementos].some(([ref, e]) =>
  (e.requiere ?? []).some((r) => dependientes(elementos, ref).has(r)));

export function nombreRepetido(elementos, nombre, propia) {
  return [...elementos].some(([ref, e]) => ref !== propia && limpiar(e.nombre) === limpiar(nombre));
}

/** Revisa una ficha completa. Lanza un error legible. */
export function validarFicha(f) {
  const { cliente, plazo } = f.datos;
  if (typeof cliente.valor !== 'string' || !cliente.valor.trim()) throw new Error('Falta el cliente.');
  if (!UNIDADES.includes(plazo.unidad) || (plazo.valor !== null && leerPlazo(plazo.valor).error)) throw new Error('El plazo no es válido.');
  const elementos = elementosDe(f);
  for (const [ref, e] of elementos) validarElemento(ref, e);
  if (hayCirculo(elementos)) throw new Error('Hay elementos que dependen uno del otro en círculo.');
  if (conflictos(f).length) throw new Error('Hay elementos que dependen de algo que no existe.');
}

export const esVacia = (o) => !['retirados', 'arrastrados', 'agregados', 'modificados', 'noIncluidos', 'datos'].some((k) => o[k].length);

/** Una orden guardada conserva sus entradas; los montos se recalculan siempre con el núcleo. */
export const calcularOrden = (o) => ({
  ...ordenDeCambio(o.ficha, o.pedidos, o.finales), vigente: cambiarFicha(o.ficha, o.finales),
});

const seguro = (f) => ({ ficha: f.ficha, plantillas: Object.fromEntries(f.secciones.map((s) => [s.id, s.plantilla])) });
export const empacar = (e) => JSON.stringify({ version: 1, ...seguro(e), firmado: e.firmado, ejemplo: e.ejemplo,
  ordenes: e.ordenes, pila: e.pila.map(seguro) });

/** Devuelve el estado guardado o null si está dañado. */
export function desempacar(texto) {
  try {
    const g = JSON.parse(texto);
    if (g?.version !== 1 || !Array.isArray(g.ordenes) || !Array.isArray(g.pila)) return null;
    const abrir = ({ ficha, plantillas }) => {
      validarFicha(ficha);
      const secciones = seccionesDesde(plantillas);
      // Un nombre puesto después puede coincidir con una palabra del texto; eso no es un daño.
      const dañada = (s) => revisar(s.plantilla, ficha).some((p) => !p.startsWith('nombre sin marcador'));
      if (!secciones || secciones.some(dañada)) throw new Error('Secciones dañadas');
      return { ficha, secciones };
    };
    const ordenes = g.ordenes.map((o, i) => {
      validarFicha(o.ficha);
      if (o.numero !== i + 1 || Number.isNaN(Date.parse(o.fecha)) || (o.mensaje !== null && typeof o.mensaje !== 'string')) throw new Error('Orden dañada');
      validarFicha(calcularOrden(o).vigente);
      return { numero: o.numero, fecha: o.fecha, mensaje: o.mensaje, anulada: o.anulada === true, ...(Number.isSafeInteger(o.hecho) && o.hecho > 0 ? { hecho: o.hecho } : {}), ficha: o.ficha, pedidos: o.pedidos, finales: o.finales };
    });
    return { ...abrir(g), firmado: g.firmado === true, ejemplo: g.ejemplo === true, ordenes, pila: g.pila.slice(-20).map(abrir) };
  } catch {
    return null;
  }
}
