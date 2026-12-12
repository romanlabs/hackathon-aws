// Lee una cotización en texto, por reglas y sin IA. No decide nada: propone filas para que una persona las revise.

const MONTO = /(?:\$\s*)?(?<![\d.,'’-])(?:(\d{1,3}(?:[.,'’]\d{3})+)(?:,\d{2})?|(\d{5,9})|(\d{1,3}(?:[.,]\d{1,2})?)\s*(millones|mill[oó]n|mil)(?!\p{L}))(?![\d-])/giu;
const NO_ES_MODULO = /\b(sub\s?total|total|iva|impuestos?|retenci[oó]n|descuento|anticipo|abono|cuota|saldo|forma de pago)\b/i;
const IGNORAR = /\b(nit|c\.?c\.?|tel[eé]fono|tel|cel(?:ular)?|fecha|v[aá]lid[ao]|cotizaci[oó]n\s*(?:n|#))\b/i;
const VINETA = /^\s*(?:[-*•·▪◦–]|\d{1,2}[.)](?=\s))\s*/;
const MAXIMO = 60000;

const limpio = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const pesos = (n) => `$${new Intl.NumberFormat('es-CO').format(n)}`;

function montos(linea) {
  return [...linea.matchAll(MONTO)].map((m) => ({
    i: m.index,
    valor: m[1] ? Number(m[1].replace(/[.,'’]/g, '')) : m[2] ? Number(m[2])
      : Math.round(Number(m[3].replace(',', '.')) * (/^mil$/i.test(m[4]) ? 1e3 : 1e6)),
  }));
}

/** Devuelve { cliente, plazo: {valor, unidad}, filas: [{tipo, nombre, precio, requiere: [índices]}], avisos }. */
export function extraerCotizacion(texto) {
  const t = String(texto ?? '').replace(/\0/g, '');
  if (!t.trim()) throw new Error('El texto está vacío.');
  if (t.length > MAXIMO) throw new Error('El texto es demasiado largo. Pega solo la parte de la cotización con los precios.');

  const filas = [];
  const avisos = [];
  const escritos = {};
  const ajustes = [];
  const pendientes = [];
  let cliente = null;
  let plazo = { valor: null, unidad: 'semanas' };
  let modulo = -1;

  for (const cruda of t.split(/\r?\n/)) {
    const linea = cruda.replace(/\s+/g, ' ').trim();
    if (!linea) continue;

    const paraQuien = linea.match(/^(?:cliente|señores|preparad[ao] para|para)\s*:\s*(.+)$/i);
    if (paraQuien) { cliente ??= paraQuien[1].slice(0, 80); continue; }

    const tiempo = /\b(plazo|entrega|duraci[oó]n|tiempo)\b/i.test(linea) && linea.match(/(\d{1,3})\s*(semanas?|d[ií]as?|mes(?:es)?)\b/i);
    if (tiempo) {
      const u = limpio(tiempo[2]);
      if (plazo.valor === null) plazo = { valor: Number(tiempo[1]), unidad: u.startsWith('sem') ? 'semanas' : u.startsWith('dia') ? 'días' : 'meses' };
      else avisos.push('Hay más de un plazo en el texto. Se usó el primero.');
      continue;
    }
    if (IGNORAR.test(linea)) continue;

    const valores = montos(linea);
    if (NO_ES_MODULO.test(linea)) {
      const valor = valores.at(-1)?.valor;
      if (valor === undefined) continue;
      if (/sub\s?total/i.test(linea)) escritos.subtotal = valor;
      else if (/\btotal\b/i.test(linea)) escritos.total = valor;
      else ajustes.push(`${linea.slice(0, 60)}`);
      continue;
    }

    const conVineta = VINETA.test(linea);
    const sinVineta = linea.replace(VINETA, '');
    const necesita = sinVineta.match(/\(?\b(?:requiere|necesita|depende de)\b:?\s*([^)$]+?)\)?(?=\s*(?:[$.:–-]|\d|$))/i);
    const base = necesita ? sinVineta.replace(necesita[0], ' ') : sinVineta;
    const enBase = montos(base);
    const nombre = (enBase.length ? base.slice(0, enBase[0].i) : base)
      .replace(/[\s.:;|$·_–-]+$/u, '').replace(/\s+/g, ' ').slice(0, 80).trim();
    if (!/\p{L}{2}/u.test(nombre)) continue;

    if (enBase.length) {
      if (enBase.length > 1) avisos.push(`“${nombre}” tiene varios valores en la línea. Se usó el último: ${pesos(enBase.at(-1).valor)}.`);
      modulo = filas.push({ tipo: 'modulo', nombre, precio: enBase.at(-1).valor, requiere: [] }) - 1;
    } else if (conVineta && modulo >= 0) {
      filas.push({ tipo: 'funcion', nombre, precio: null, requiere: [modulo] });
    } else continue;
    if (necesita) pendientes.push([filas.length - 1, necesita[1].trim()]);
  }

  for (const [i, nombre] of pendientes) {
    const j = filas.findIndex((f, k) => k !== i && limpio(f.nombre) === limpio(nombre));
    if (j < 0) avisos.push(`“${filas[i].nombre}” dice que necesita “${nombre}”, pero no está en la cotización.`);
    else if (!filas[i].requiere.includes(j)) filas[i].requiere.push(j);
  }

  const nombres = filas.map((f) => limpio(f.nombre));
  const repetidos = [...new Set(filas.filter((f, i) => nombres.indexOf(nombres[i]) !== i).map((f) => f.nombre))];
  if (repetidos.length) avisos.push(`Hay nombres repetidos: ${repetidos.join(', ')}. Cámbialos para poder distinguirlos.`);

  const modulos = filas.filter((f) => f.tipo === 'modulo');
  if (!modulos.length) avisos.push('No encontré líneas con precio. Agrégalas a mano.');
  const suma = modulos.reduce((s, f) => s + f.precio, 0);
  const escrito = escritos.subtotal ?? escritos.total;
  if (modulos.length && escrito !== undefined && escrito !== suma) {
    avisos.push(`La suma de los módulos es ${pesos(suma)}, pero el documento dice ${pesos(escrito)}.`);
  }
  if (ajustes.length) avisos.push(`Estas líneas no entran en el total: ${ajustes.join('; ')}.`);
  if (!cliente) avisos.push('No encontré el nombre del cliente.');
  if (plazo.valor === null) avisos.push('No encontré el plazo.');
  if (filas.length > 1) avisos.push('Revisa de qué depende cada elemento: el documento casi nunca lo dice.');
  return { cliente, plazo, filas, avisos };
}
