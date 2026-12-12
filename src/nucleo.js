// Núcleo de Redacta: decide qué consecuencias tiene un cambio. No usa IA ni red.
//
// Ficha:   { datos: {id: {valor, unidad?}}, modulos: {id: {nombre, precio, requiere?, alias?}},
//            funciones: {id: {nombre, requiere?, alias?}} }
// Sección: { id, documento, titulo, plantilla, depende?: ['modulos' | 'funciones'] }

const MARCADOR = /\{\{\s*([\w.-]+)\s*\}\}/g;
const COLECCIONES = { modulo: 'modulos', funcion: 'funciones' };
const POR_DEFINIR = 'Por definir';

const NUMERO_EN_LETRAS =
  /(?<!\p{L})(un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|treinta|cien|mil)\s+(d[ií]as?|semanas?|mes(?:es)?|años?|horas?|pesos|millones|mill[oó]n|por ciento|rondas?)(?!\p{L})/iu;

const propio = (objeto, clave) =>
  objeto != null && Object.hasOwn(objeto, clave) ? objeto[clave] : undefined;

const dinero = (n) => `$${new Intl.NumberFormat('es-CO').format(n)}`;

export const total = (ficha) =>
  Object.values(ficha.modulos).reduce((suma, m) => suma + m.precio, 0);

export const marcadores = (texto) => [
  ...new Set([...texto.matchAll(MARCADOR)].map((m) => m[1])),
];

/** Valor visible de un marcador, o undefined si ya no existe en la ficha. */
export function valorDe(ficha, marcador) {
  if (marcador === 'total') return dinero(total(ficha));
  const [tipo, id, campo, ...resto] = marcador.split('.');
  if (id === undefined) {
    const dato = propio(ficha.datos, tipo);
    if (!dato) return undefined;
    if (dato.valor === null || dato.valor === undefined) return POR_DEFINIR;
    return dato.unidad ? `${dato.valor} ${dato.unidad}` : String(dato.valor);
  }
  const elemento = propio(ficha[propio(COLECCIONES, tipo)], id);
  if (!elemento || resto.length) return undefined;
  if (campo === undefined) return elemento.nombre;
  if (campo === 'precio' && tipo === 'modulo') return dinero(elemento.precio);
  return undefined;
}

export function renderizar(plantilla, ficha) {
  return plantilla.replace(MARCADOR, (_, marcador) => {
    const valor = valorDe(ficha, marcador);
    if (valor === undefined) throw new Error(`Marcador sin dato: ${marcador}`);
    return valor;
  });
}

const elementos = (ficha) => [
  ...Object.entries(ficha.modulos).map(([id, e]) => ({ ref: `modulo.${id}`, ...e })),
  ...Object.entries(ficha.funciones).map(([id, e]) => ({ ref: `funcion.${id}`, ...e })),
];

const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const menciona = (texto, nombre) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${escapar(nombre)}(?![\\p{L}\\p{N}])`, 'iu').test(texto);

/**
 * Revisa lo que redactó la IA. Devuelve los problemas; vacío significa aprobado.
 * fichaAnterior permite detectar menciones a algo que se acaba de quitar.
 */
export function revisar(plantilla, ficha, fichaAnterior = ficha) {
  const problemas = marcadores(plantilla)
    .filter((m) => valorDe(ficha, m) === undefined)
    .map((m) => `marcador sin dato: ${m}`);
  const libre = plantilla.replace(MARCADOR, ' ');

  if (!plantilla.trim()) problemas.push('texto vacío');
  if (/\{\{|\}\}/.test(libre)) problemas.push('marcador mal escrito');
  const cifra = libre.match(/\p{N}[\p{N}.,]*/u);
  if (cifra) problemas.push(`cifra escrita a mano: ${cifra[0]}`);
  const enLetras = libre.match(NUMERO_EN_LETRAS);
  if (enLetras) problemas.push(`cifra escrita en letras: ${enLetras[0]}`);

  const vistos = new Set();
  for (const e of [...elementos(ficha), ...elementos(fichaAnterior)]) {
    for (const nombre of [e.nombre, ...(e.alias ?? [])]) {
      const clave = nombre.toLowerCase();
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      if (menciona(libre, nombre)) problemas.push(`nombre sin marcador: ${nombre}`);
    }
  }
  return problemas;
}

const REF = /^(modulo|funcion)\.[a-z0-9][a-z0-9_-]*$/i;

/** Revisa un módulo o función completo. Lanza un error legible si algo no es válido. */
export function validarElemento(ref, e) {
  if (typeof ref !== 'string' || !REF.test(ref)) throw new Error(`Referencia inválida: ${ref}`);
  if (typeof e?.nombre !== 'string' || !e.nombre.trim()) throw new Error(`Falta el nombre de ${ref}`);
  if (ref.startsWith('modulo.') ? !(Number.isSafeInteger(e.precio) && e.precio >= 0) : e.precio !== undefined) {
    throw new Error(`Precio inválido en ${ref}`);
  }
  if (e.requiere !== undefined && !(Array.isArray(e.requiere)
      && e.requiere.every((x) => typeof x === 'string' && REF.test(x) && x !== ref))) {
    throw new Error(`Dependencia inválida en ${ref}`);
  }
  if (e.alias !== undefined && !(Array.isArray(e.alias) && e.alias.every((x) => typeof x === 'string' && x.trim()))) {
    throw new Error(`Alias inválido en ${ref}`);
  }
}

/**
 * Aplica los cambios sobre una copia; la ficha original no se toca.
 *   {tipo:'dato', id, valor} | {tipo:'agregar', ref, valor} | {tipo:'quitar', ref}
 *   {tipo:'editar', ref, valor: {nombre?, precio?, requiere?, alias?}}
 */
export function cambiarFicha(ficha, cambios) {
  const nueva = structuredClone(ficha);
  for (const c of cambios) {
    if (c.tipo === 'dato') {
      const dato = propio(nueva.datos, c.id);
      if (!dato) throw new Error(`Dato desconocido: ${c.id}`);
      dato.valor = c.valor;
      continue;
    }
    if (!['agregar', 'quitar', 'editar'].includes(c.tipo)) {
      throw new Error(`Cambio desconocido: ${c.tipo}`);
    }
    if (typeof c.ref !== 'string' || !REF.test(c.ref)) throw new Error(`Referencia inválida: ${c.ref}`);
    const [tipo, id] = c.ref.split('.');
    const coleccion = nueva[COLECCIONES[tipo]];
    const existe = Object.hasOwn(coleccion, id);
    if (c.tipo === 'agregar' ? existe : !existe) {
      throw new Error(`${existe ? 'Ya existe' : 'No existe'}: ${c.ref}`);
    }
    if (c.tipo === 'quitar') {
      delete coleccion[id];
      continue;
    }
    const elemento = { ...(existe ? coleccion[id] : {}), ...structuredClone(c.valor) };
    validarElemento(c.ref, elemento);
    coleccion[id] = elemento;
  }
  return nueva;
}

/** Elementos que se quedaron sin algo que necesitan, también en cadena. */
export function conflictos(ficha) {
  const vivos = new Map(elementos(ficha).map((e) => [e.ref, e]));
  const rotos = [];
  for (let hubo = true; hubo; ) {
    hubo = false;
    for (const [ref, e] of vivos) {
      const falta = (e.requiere ?? []).filter((r) => !vivos.has(r));
      if (!falta.length) continue;
      rotos.push({ ref, nombre: e.nombre, falta });
      vivos.delete(ref);
      hubo = true;
    }
  }
  return rotos;
}

/** Vista previa: qué pasaría con cada sección, sin modificar nada. */
export function planificar(ficha, secciones, cambios) {
  const fichaNueva = cambiarFicha(ficha, cambios);
  const tocadas = new Set(
    cambios.filter((c) => c.tipo === 'agregar' || c.tipo === 'quitar').map((c) => COLECCIONES[c.ref.split('.')[0]]),
  );
  const rotos = conflictos(fichaNueva);
  const plan = { fichaNueva, reescribir: [], actualizar: [], intactas: [], conflictos: [], avisos: [] };

  for (const s of secciones) {
    const usados = marcadores(s.plantilla);
    const perdioDato = usados.some((m) => valorDe(fichaNueva, m) === undefined);
    const cambioSentido = (s.depende ?? []).some((d) => tocadas.has(d));
    if (perdioDato || cambioSentido) plan.reescribir.push(s.id);
    else if (usados.some((m) => valorDe(ficha, m) !== valorDe(fichaNueva, m))) plan.actualizar.push(s.id);
    else plan.intactas.push(s.id);
  }
  plan.conflictos = rotos.map((r) => ({
    ...r,
    secciones: secciones
      .filter((s) => marcadores(s.plantilla).some((m) => m === r.ref || m.startsWith(`${r.ref}.`)))
      .map((s) => s.id),
  }));
  if (tocadas.has('modulos') && Object.hasOwn(ficha.datos, 'plazo')
      && !cambios.some((c) => c.tipo === 'dato' && c.id === 'plazo')) {
    plan.avisos.push('Cambiaron los módulos, pero no el plazo. Confírmalo.');
  }
  return plan;
}

/**
 * Aplica un cambio. `redactar({seccion, ficha, problemas})` es la única parte con IA
 * y solo se llama para las secciones que cambian de sentido.
 */
export async function aplicar(ficha, secciones, cambios, redactar, { intentos = 3 } = {}) {
  const plan = planificar(ficha, secciones, cambios);
  if (plan.conflictos.length) {
    const error = new Error('Hay conflictos por resolver antes de aplicar el cambio');
    error.conflictos = plan.conflictos;
    throw error;
  }
  let llamadas = 0;
  const nuevas = await Promise.all(secciones.map(async (seccion) => {
    if (!plan.reescribir.includes(seccion.id)) return seccion;
    let problemas = [];
    for (let i = 0; i < intentos; i++) {
      llamadas++;
      const plantilla = await redactar({ seccion, ficha: plan.fichaNueva, problemas });
      problemas = revisar(plantilla, plan.fichaNueva, ficha);
      if (!problemas.length) return { ...seccion, plantilla };
    }
    throw new Error(`La sección ${seccion.id} no pasó la revisión: ${problemas.join('; ')}`);
  }));
  return { ficha: plan.fichaNueva, secciones: nuevas, plan, llamadas };
}

/**
 * Datos de la orden de cambio para un acuerdo ya firmado.
 * `pedidos` es lo que solicitó el cliente; `finales`, lo que se acordó tras resolver conflictos.
 */
export function ordenDeCambio(ficha, pedidos, finales) {
  const nueva = cambiarFicha(ficha, finales);
  const rotos = conflictos(nueva);
  if (rotos.length) throw new Error('No se puede emitir una orden con conflictos sin resolver');

  const antes = new Map(elementos(ficha).map((e) => [e.ref, e]));
  const despues = new Map(elementos(nueva).map((e) => [e.ref, e]));
  const nombrados = new Map([...antes, ...pedidos.filter((c) => c.tipo === 'agregar').map((c) => [c.ref, c.valor])]);
  const causas = new Map(conflictos(cambiarFicha(ficha, pedidos)).map((c) =>
    [c.ref, c.falta.map((r) => nombrados.get(r)?.nombre ?? r)]));
  const pedido = new Set(pedidos.filter((c) => c.tipo === 'quitar').map((c) => c.ref));
  const linea = (e, signo) => ({ nombre: e.nombre, valor: e.precio === undefined ? null : signo * e.precio });

  const salen = [...antes.values()].filter((e) => !despues.has(e.ref));
  const totales = { antes: total(ficha), despues: total(nueva) };
  return {
    retirados: salen.filter((e) => pedido.has(e.ref)).map((e) => linea(e, -1)),
    arrastrados: salen.filter((e) => !pedido.has(e.ref)).map((e) => ({ ...linea(e, -1), depende: causas.get(e.ref) ?? [] })),
    agregados: [...despues.values()].filter((e) => !antes.has(e.ref)).map((e) => linea(e, 1)),
    modificados: [...antes.values()].filter((e) => despues.has(e.ref))
      .map((e) => [e, despues.get(e.ref)])
      .filter(([a, d]) => a.nombre !== d.nombre || a.precio !== d.precio)
      .map(([a, d]) => ({
        nombre: d.nombre, nombreAntes: a.nombre,
        precioAntes: a.precio ?? null, precioDespues: d.precio ?? null,
        valor: a.precio === undefined ? null : d.precio - a.precio,
      })),
    noIncluidos: pedidos.filter((c) => c.tipo === 'agregar' && !despues.has(c.ref))
      .map((c) => ({ nombre: c.valor.nombre, depende: causas.get(c.ref) ?? [] })),
    total: { ...totales, diferencia: totales.despues - totales.antes },
    datos: Object.keys(ficha.datos)
      .filter((id) => valorDe(ficha, id) !== valorDe(nueva, id))
      .map((id) => ({ id, antes: valorDe(ficha, id), despues: valorDe(nueva, id) })),
  };
}
