// Reglas que el código impone a lo que llega de afuera: la persona, el cliente o la IA.
import { cambiarFicha, marcadores, revisar, validarElemento } from '../../src/nucleo.js';
import { ErrorApi, esObjeto } from './http.js';

const ID = /^[a-z0-9][a-z0-9_-]{0,39}$/i;
const MAX = { modulos: 40, funciones: 60, datos: 20, cambios: 50 };
const TIPO = { modulos: 'modulo', funciones: 'funcion' };
const propio = (o, k) => (esObjeto(o) && Object.hasOwn(o, k) ? o[k] : undefined);
const texto = (v, max) =>
  typeof v === 'string' && v.trim() !== '' && v.length <= max && !/\{\{|\}\}|\p{Cc}/u.test(v);
const lista = (v, max) => v === undefined || (Array.isArray(v) && v.length <= max);

function limpiarElemento(ref, e) {
  if (!esObjeto(e)) throw new Error(`Elemento inválido: ${ref}`);
  const limpio = Object.fromEntries(['nombre', 'precio', 'requiere', 'alias']
    .filter((k) => e[k] !== undefined).map((k) => [k, e[k]]));
  if (e.precio === null) throw new Error(`Falta el precio de ${ref}`);
  validarElemento(ref, limpio);
  if (!texto(e.nombre, 80)) throw new Error(`Nombre inválido en ${ref}`);
  if (e.precio > 1e12) throw new Error(`Precio inválido en ${ref}`);
  if (!lista(e.requiere, 10)) throw new Error(`Demasiadas dependencias en ${ref}`);
  if (!lista(e.alias, 5) || e.alias?.some((a) => !texto(a, 80))) throw new Error(`Alias inválido en ${ref}`);
  return limpio;
}

/** Devuelve una copia con solo los campos conocidos. `cliente` y `plazo` siempre existen, aunque estén por definir. */
export function validarFicha(ficha) {
  if (!esObjeto(ficha)) throw new Error('La ficha debe ser un objeto');
  const grupo = (nombre) => {
    const origen = ficha[nombre] ?? {};
    if (!esObjeto(origen) || Object.keys(origen).length > MAX[nombre]) throw new Error(`Grupo inválido: ${nombre}`);
    return Object.entries(origen).map(([id, v]) => {
      if (!ID.test(id) || id === 'total') throw new Error(`Identificador inválido en ${nombre}`);
      return [id, v];
    });
  };
  const datos = { cliente: { valor: null }, plazo: { valor: null, unidad: 'semanas' } };
  for (const [id, d] of grupo('datos')) {
    const valor = d?.valor ?? null;
    if (valor !== null && !texto(valor, 200) && !(Number.isSafeInteger(valor) && valor >= 0)) throw new Error(`Valor inválido en ${id}`);
    if (d?.unidad !== undefined && !texto(d.unidad, 20)) throw new Error(`Unidad inválida en ${id}`);
    datos[id] = d?.unidad === undefined ? { valor } : { valor, unidad: d.unidad };
  }
  const elementos = (nombre) =>
    Object.fromEntries(grupo(nombre).map(([id, e]) => [id, limpiarElemento(`${TIPO[nombre]}.${id}`, e)]));
  return { datos, modulos: elementos('modulos'), funciones: elementos('funciones') };
}

/** Ejecuta una validación y convierte sus errores propios en 422; uno inesperado sigue su curso y termina en 500. */
export function o422(fn) {
  try {
    return fn();
  } catch (e) {
    if (e.constructor !== Error) throw e;
    throw new ErrorApi(422, 'datos_invalidos', e.message);
  }
}

export function aplicarCambios(ficha, cambios) {
  if (!Array.isArray(cambios) || cambios.length > MAX.cambios || !cambios.every(esObjeto)) {
    throw new Error(`"cambios" debe ser una lista de hasta ${MAX.cambios} objetos`);
  }
  for (const c of cambios) {
    if (['agregar', 'editar'].includes(c.tipo) && !esObjeto(c.valor)) throw new Error('Falta "valor" en un cambio');
  }
  return validarFicha(cambiarFicha(ficha, cambios));
}

// ---- Cifras que sí aparecen en un texto ----
export const normalizar = (t) => t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim();
const LETRAS = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, quince: 15, veinte: 20, treinta: 30, cien: 100 };
const CIFRA = new RegExp(`(?<![\\p{L}\\p{N}.,])(\\d(?:[\\d.,]*\\d)?|${Object.keys(LETRAS).join('|')})(?:\\s*(millones|millon|mil|k)(?!\\p{L}))?(?!\\p{L}|\\p{N}|[.,]\\p{N}|\\s*%)`, 'gu');

/**
 * Números escritos en el texto ("3.000.000", "3,5 millones", "diez"). Lo que no reconoce se pregunta, no se adivina.
 * Con `dinero` ignora palabras sueltas: "un módulo" no significa que cueste 1.
 */
export function numerosEn(t, dinero = false) {
  return new Set([...normalizar(t).matchAll(CIFRA)]
    .filter(([, n, escala]) => !dinero || escala || /^\d/.test(n))
    .map(([, n, escala]) => {
      const conMiles = /^\d{1,3}([.,])\d{3}(\1\d{3})*$/.test(n);
      const base = LETRAS[n] ?? Number(conMiles ? n.replace(/[.,]/g, '') : n.replace(',', '.'));
      return Math.round(base * ({ mil: 1e3, k: 1e3, millon: 1e6, millones: 1e6 }[escala] ?? 1) * 100) / 100;
    }));
}

const citado = (cita, fuente) => typeof cita === 'string' && normalizar(cita) !== '' && normalizar(fuente).includes(normalizar(cita));
const preguntasDe = (v) => (Array.isArray(v) ? v : []).filter((p) => texto(p, 300)).slice(0, 10).map((t) => ({ texto: t }));

/**
 * Filtra lo que la IA entendió del mensaje. No aplica nada.
 * `problemas` obliga a reintentar; `preguntas` es lo que el cliente no dijo y la persona debe completar.
 */
export function depurarCambios(salida, ficha, mensaje) {
  const cambios = [], evidencia = [], problemas = [], vistos = new Set();
  if (!Array.isArray(salida?.cambios) || salida.cambios.length > 30 || !salida.cambios.every(esObjeto)) {
    return { problemas: ['la respuesta no trae una lista de cambios válida'] };
  }
  const preguntas = preguntasDe(salida.preguntas);
  const existe = (ref) => ['modulos', 'funciones'].some((g) => Object.keys(ficha[g]).some((id) => `${TIPO[g]}.${id}` === ref));
  const nuevos = new Set(salida.cambios.filter((c) => c.tipo === 'agregar').map((c) => c.ref));

  for (const { tipo, ref, cita, nombre, precio, valor, requiere = [], alias } of salida.cambios) {
    const fallo = (motivo) => problemas.push(`${String(ref).slice(0, 60)}: ${motivo}`);
    if (typeof ref !== 'string' || vistos.has(ref)) { fallo('referencia ausente o repetida'); continue; }
    vistos.add(ref);
    if (!citado(cita, mensaje)) { fallo('la cita no aparece textualmente en el mensaje'); continue; }
    const cifras = numerosEn(cita), montos = numerosEn(cita, true);
    const aceptar = (cambio) => { cambios.push(cambio); evidencia.push({ ref, cita }); };

    if (tipo === 'dato') {
      const dato = propio(ficha.datos, ref);
      if (!dato) { fallo('el dato no existe'); continue; }
      const respaldado = dato.unidad
        ? cifras.has(valor) && normalizar(cita).includes(normalizar(dato.unidad).slice(0, 3))
        : typeof valor === 'number' ? cifras.has(valor) : typeof valor === 'string' && citado(valor, mensaje);
      if (respaldado) aceptar({ tipo, id: ref, valor });
      else preguntas.push({ ref, campo: 'valor', texto: `¿Cuál es el nuevo valor de ${ref}${dato.unidad ? `, en ${dato.unidad}` : ''}?` });
    } else if (tipo === 'quitar') {
      if (existe(ref)) aceptar({ tipo, ref }); else fallo('no existe en la ficha');
    } else if (tipo === 'agregar') {
      if (existe(ref)) { fallo('ya existe en la ficha'); continue; }
      if (!Array.isArray(requiere) || requiere.some((r) => !existe(r) && !nuevos.has(r))) { fallo('depende de algo que no existe'); continue; }
      const nuevo = { nombre, ...(requiere.length && { requiere }), ...(alias?.length && { alias }) };
      const esModulo = ref.startsWith('modulo.');
      try {
        limpiarElemento(ref, esModulo ? { ...nuevo, precio: 0 } : nuevo);
      } catch (e) { fallo(e.message); continue; }
      if (!esModulo) aceptar({ tipo, ref, valor: nuevo });
      else if (montos.has(precio)) aceptar({ tipo, ref, valor: { ...nuevo, precio } });
      else {
        preguntas.push({ ref, campo: 'precio', texto: `¿Qué precio tiene ${nombre}? El cliente no lo indicó.`,
          propuesta: { tipo, ref, valor: nuevo }, cita });
      }
    } else if (tipo === 'editar') {
      if (!existe(ref)) { fallo('no existe en la ficha'); continue; }
      const cambio = {};
      if (nombre !== undefined && citado(nombre, mensaje)) cambio.nombre = nombre;
      if (montos.has(precio) && ref.startsWith('modulo.')) cambio.precio = precio;
      if (Object.keys(cambio).length) aceptar({ tipo, ref, valor: cambio });
      else preguntas.push({ ref, campo: 'precio', texto: `¿Cuál es el nuevo precio o nombre de ${ref}? El mensaje no lo dice con claridad.`, cita });
    } else fallo('tipo de cambio desconocido');
  }
  if (!problemas.length) {
    try { aplicarCambios(ficha, cambios); } catch (e) { problemas.push(e.message); }
  }
  return { cambios, preguntas, evidencia, problemas };
}

/** Ficha PROPUESTA a partir de la cotización. Sin `fuente` (PDF) el código no puede comprobar la cita y lo dice. */
export function depurarLectura(salida, fuente) {
  const problemas = [], origenes = {}, preguntas = preguntasDe(salida?.preguntas);
  const propuesta = { datos: {}, modulos: {}, funciones: {} };
  if (!Array.isArray(salida?.modulos) || !Array.isArray(salida?.funciones)) return { problemas: ['faltan módulos o funciones'] };

  const origen = (ref, cita) => {
    if (typeof cita !== 'string' || (fuente !== null && !citado(cita, fuente))) { problemas.push(`${ref}: la cita no aparece textualmente en la cotización`); return false; }
    origenes[ref] = { cita: cita.slice(0, 500), verificada: fuente !== null };
    return true;
  };
  const { cliente, plazo } = salida;
  const hayCliente = texto(cliente?.valor, 200) && origen('cliente', cliente.cita);
  propuesta.datos.cliente = { valor: hayCliente ? cliente.valor : null };
  const unidad = texto(plazo?.unidad, 20) ? plazo.unidad : 'semanas';
  const hayPlazo = Number.isSafeInteger(plazo?.valor) && origen('plazo', plazo.cita)
    && numerosEn(plazo.cita).has(plazo.valor) && normalizar(plazo.cita).includes(normalizar(unidad).slice(0, 3));
  propuesta.datos.plazo = { valor: hayPlazo ? plazo.valor : null, unidad };
  if (!hayCliente) preguntas.push({ ref: 'cliente', campo: 'valor', texto: '¿Cómo se llama el cliente?' });
  if (!hayPlazo) preguntas.push({ ref: 'plazo', campo: 'valor', texto: '¿Cuál es el plazo de entrega?' });

  const refs = new Set(['modulos', 'funciones'].flatMap((g) => salida[g].map((e) => `${TIPO[g]}.${e?.id}`)));
  for (const grupo of ['modulos', 'funciones']) {
    for (const e of salida[grupo]) {
      const ref = `${TIPO[grupo]}.${e?.id}`;
      if (propio(propuesta[grupo], e?.id)) { problemas.push(`${ref}: repetido`); continue; }
      if (!origen(ref, e?.cita)) continue;
      const pedidas = Array.isArray(e.requiere) ? e.requiere : [];
      const requiere = pedidas.filter((r) => refs.has(r) && r !== ref);
      const limpio = { nombre: e.nombre, ...(requiere.length && { requiere }), ...(e.alias?.length && { alias: e.alias }) };
      const esModulo = grupo === 'modulos';
      try {
        limpiarElemento(ref, esModulo ? { ...limpio, precio: 0 } : limpio);
      } catch (error) { problemas.push(error.message); continue; }
      if (esModulo) {
        limpio.precio = Number.isSafeInteger(e.precio) && e.precio >= 0 && numerosEn(e.cita, true).has(e.precio) ? e.precio : null;
        if (limpio.precio === null) preguntas.push({ ref, campo: 'precio', texto: `¿Qué precio tiene ${e.nombre}? La cotización no lo indica con claridad.` });
      }
      propuesta[grupo][e.id] = limpio;
    }
  }
  if (!problemas.length) {
    // Con un precio provisional solo para comprobar el resto de la ficha; nunca se guarda.
    const prueba = structuredClone(propuesta);
    for (const m of Object.values(prueba.modulos)) m.precio ??= 0;
    try { validarFicha(prueba); } catch (e) { problemas.push(e.message); }
  }
  return { propuesta, preguntas, origenes, problemas };
}

/** Revisor del núcleo más una regla de documento: lo acordado no puede quedar sin mencionar. */
export function revisarSeccion(seccion, plantilla, ficha, fichaAnterior) {
  if (typeof plantilla !== 'string') return ['la IA no entregó un texto'];
  const usados = marcadores(plantilla);
  const faltan = (seccion.depende ?? []).flatMap((g) => Object.keys(ficha[g]).map((id) => `${TIPO[g]}.${id}`))
    .filter((ref) => !usados.includes(ref));
  return [
    ...revisar(plantilla, ficha, fichaAnterior),
    ...(plantilla.length > 6000 ? ['texto demasiado largo'] : []),
    ...faltan.map((ref) => `falta mencionar {{${ref}}}`),
  ];
}
