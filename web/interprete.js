// Intérprete de PRUEBA, por reglas. En la versión final lo reemplaza Amazon Bedrock.
// Trabaja con los nombres y alias de la ficha. Si algo es ambiguo no adivina: lo dice en `avisos`.
import { dinero, elementosDe } from './modelo.js';

const NUMEROS = { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, quince: 15, veinte: 20, treinta: 30 };
const EN_LETRAS = Object.keys(NUMEROS).join('|');

const QUITAR = /\b(quit\w*|saqu\w*|saca\w*|elimin\w*|cancel\w*|borr\w*|retir\w*|sin|ya no)\b/;
const AGREGAR = /\b(agreg\w*|anad\w*|sum\w*|inclu\w*|quier\w*|queremos|necesit\w*|pon\w*)\b/;
const SUBIR = /\b(sub[aeio]\w*|aument\w*|increment\w*)\b/;
const BAJAR = /\b(baj\w*|reduc\w*|reduz\w*|rebaj\w*|descuent\w*|descont\w*)\b/;
const FIJAR = /\b(cambi\w*|corrig\w*|correg\w*|ajust\w*|actualiz\w*|dej[aeo]\w*|pon\w*|precio|val[eg]\w*|cuest\w*|cost\w*|cobr\w*)\b/;

const VACIAS = new Set(('a al ante con de del desde el en entre es esa ese eso esta este esto hasta la las le les lo los mas me mejor mi '
  + 'muy nos nuestra nuestro o para pero por porfa porfavor que se si sin sobre su sus te tambien tu un una unas uno unos y ya ahora entonces '
  + 'favor gracias hola saludos buenas buenos dias tardes proyecto propuesta modulo modulos funcion funciones nuevo nueva nuevos nuevas '
  + 'precio valor costo todo toda cliente queremos quiero quisiera quisieramos podemos pueden puede vamos va ir hacer haga agregar incluir').split(' '));

// Conserva la longitud para poder recuperar el texto original con los mismos índices.
const aplanar = (t) => t.split('').map((c) => c.normalize('NFD')[0].toLowerCase()[0]).join('');
const palabras = (t) => (t.match(/[a-z0-9]+/g) ?? []).filter((p) => !VACIAS.has(p));
const igual = (a, b) => a === b || [[a, b], [b, a]].some(([x, y]) => x.length > 2 && (`${x}s` === y || `${x}es` === y));

const MONTO = new RegExp(`(\\$\\s*)?(?<![\\w.,])(?:(\\d[\\d.,]*\\d|\\d)|(medio|${EN_LETRAS}))(?:\\s*(millones|millon|mil|%|por ciento)(?![a-z0-9])(\\s+y medio)?)?(?![\\w%])`, 'g');

/** Montos escritos en el texto: {i, fin, valor, porcentaje} o {dudoso}. */
function montosDe(t) {
  const lista = [];
  for (const m of t.matchAll(MONTO)) {
    const [entero, pesos, cifras, letras, unidad, ymedio] = m;
    if (letras && !/^mill?on|^millones|^mil$/.test(unidad ?? '')) continue;
    if (/^\s*(semanas?|dias?|meses|mes|anos?|horas?|rondas?|personas?|usuarios?|sedes?)\b/.test(t.slice(m.index + entero.length))) continue;
    const base = { i: m.index, fin: m.index + entero.length };
    const previo = t.slice(0, m.index).match(/\b(a|en|por|de|hasta)\s*$/)?.[1] ?? null;
    let valor;
    if (letras) valor = letras === 'medio' ? 0.5 : NUMEROS[letras];
    else if (/^\d{1,3}(\.\d{3})+$/.test(cifras)) valor = Number(cifras.replaceAll('.', ''));
    else if (/^\d+$/.test(cifras)) valor = Number(cifras);
    else if (unidad && /^\d+[.,]\d{1,2}$/.test(cifras)) valor = Number(cifras.replace(',', '.'));
    if (unidad === '%' || unidad === 'por ciento') { lista.push({ ...base, previo, porcentaje: valor, dudoso: valor === undefined }); continue; }
    if (unidad?.startsWith('mill')) valor = (valor + (ymedio ? 0.5 : 0)) * 1e6;
    else if (unidad === 'mil') valor *= 1e3;
    if (valor !== undefined) valor = Math.round(valor);
    // "a 6" no dice si son pesos o millones.
    lista.push({ ...base, previo, valor, dudoso: !Number.isSafeInteger(valor) || (!unidad && !pesos && valor < 1000) });
  }
  return lista;
}

const tapar = (t, i, fin, con = '') => t.slice(0, i) + con.repeat(fin - i) + t.slice(fin);
const listar = (nombres) => nombres.map((n) => `“${n}”`).join(' o ');

/**
 * Devuelve { cambios, avisos, nuevo? }. `nuevo` es el nombre de algo que piden agregar sin precio conocido.
 * `catalogo` trae elementos con precio que aún no están en la ficha.
 */
export function interpretar(mensaje, ficha, catalogo = {}) {
  const original = String(mensaje ?? '').normalize('NFC');
  const texto = aplanar(original);
  const vivos = elementosDe(ficha);
  const todos = new Map([...Object.entries(catalogo).filter(([r]) => !vivos.has(r)), ...vivos]);
  const cambios = new Map();
  const avisos = [];
  const avisar = (a) => { if (!avisos.includes(a)) avisos.push(a); };
  const proponer = (c) => {
    const clave = c.ref ?? c.id;
    const previo = cambios.get(clave);
    if (previo && JSON.stringify(previo) !== JSON.stringify(c)) {
      cambios.delete(clave);
      avisar('Hay dos pedidos distintos sobre lo mismo. Escribe solo uno.');
    } else cambios.set(clave, c);
  };
  let nuevo;

  // 1. Montos y nombres completos se tapan antes de partir en frases: pueden contener "y", puntos o comas.
  const montos = montosDe(texto);
  let tapado = montos.reduce((t, m) => tapar(t, m.i, m.fin), texto);
  const menciones = [];
  const nombres = [...todos].flatMap(([ref, e]) => [e.nombre, ...(e.alias ?? [])].map((n) => [aplanar(n.normalize('NFC')).trim(), ref]))
    .filter(([n]) => n).sort((a, b) => b[0].length - a[0].length);
  for (const [nombre] of nombres) {
    const refs = [...new Set(nombres.filter(([n]) => n === nombre).map(([, r]) => r))];
    for (let i = tapado.indexOf(nombre); i >= 0; i = tapado.indexOf(nombre, i + 1)) {
      const fin = i + nombre.length;
      if (/[a-z0-9]/.test(tapado[i - 1] ?? '') || /[a-z0-9]/.test(tapado[fin] ?? '')) continue;
      menciones.push({ i, fin, refs });
      tapado = tapar(tapado, i, fin, '');
    }
  }

  const frases = [];
  let inicio = 0;
  for (const s of [...tapado.matchAll(/[,.;:!?¿¡\n]|\b(?:y|e|pero|sino)\b/g), { index: tapado.length, 0: '' }]) {
    frases.push([inicio, s.index]);
    inicio = s.index + s[0].length;
  }

  /** Elementos nombrados en una frase, por nombre completo o por las palabras que mejor coinciden. */
  const nombrados = (i, fin, grupo) => {
    const refs = new Set();
    const usadas = new Set();
    for (const m of menciones.filter((x) => x.i >= i && x.fin <= fin)) {
      const aqui = m.refs.filter((r) => grupo.has(r));
      if (aqui.length === 1) refs.add(aqui[0]);
      else if (aqui.length) avisar(`Hay varios elementos llamados ${listar([grupo.get(aqui[0]).nombre])}. Cámbialo desde el mapa.`);
    }
    const sueltas = palabras(tapado.slice(i, fin));
    const puntos = new Map();
    for (const [ref, e] of grupo) {
      const suyas = palabras(aplanar([e.nombre, ...(e.alias ?? [])].join(' ')));
      const n = sueltas.filter((p) => suyas.some((s) => igual(s, p)));
      if (n.length) puntos.set(ref, n);
    }
    for (const p of sueltas) {
      const candidatos = [...puntos].filter(([, n]) => n.includes(p));
      if (!candidatos.length) continue;
      usadas.add(p);
      const mejor = Math.max(...candidatos.map(([, n]) => n.length));
      const finales = candidatos.filter(([, n]) => n.length === mejor).map(([r]) => r);
      if (finales.length === 1) refs.add(finales[0]);
      else if (!finales.some((r) => refs.has(r))) avisar(`“${p}” puede ser ${listar(finales.map((r) => grupo.get(r).nombre))}. Escribe el nombre completo.`);
    }
    return { refs: [...refs], ajenas: sueltas.filter((p) => !usadas.has(p)) };
  };

  let accion = null;
  for (const [i, fin] of frases) {
    const frase = tapado.slice(i, fin);
    const leida = original.slice(i, fin).trim();
    if (!leida) continue;
    const yaNo = /\bya no (quer\w*|quier\w*|necesit\w*|va\b|vamos|hace falta)/.test(frase);
    if (/\bno\b/.test(frase) && !yaNo) {
      accion = null;
      avisar(`Leí un “no” en “${leida}”, así que no propuse nada con esa parte.`);
      continue;
    }

    // 2. Plazo.
    const tiempo = frase.match(new RegExp(`\\b(\\d{1,3}|${EN_LETRAS})\\s+(semanas?|dias?|mes(?:es)?)(\\s+(?:mas|adicionales|extra|menos))?(?![a-z])`));
    if (tiempo) {
      const { valor: actual, unidad } = ficha.datos.plazo;
      const n = NUMEROS[tiempo[1]] ?? Number(tiempo[1]);
      if (aplanar(unidad).slice(0, 3) !== tiempo[2].slice(0, 3)) avisar(`El plazo del proyecto está en ${unidad}. Escríbelo en ${unidad}.`);
      else if (tiempo[3] && actual === null) avisar('El plazo aún no está definido. Escribe el plazo completo.');
      else {
        const valor = !tiempo[3] ? n : /menos/.test(tiempo[3]) ? actual - n : actual + n;
        if (valor > 0 && valor <= 500 && valor !== actual) proponer({ tipo: 'dato', id: 'plazo', valor });
        else if (valor === actual) avisar(`El plazo ya es de ${actual} ${unidad}.`);
        else avisar('Ese plazo no es posible.');
      }
    }

    // 3. Qué se pide. Una frase sin verbo hereda el de la anterior ("quitemos el panel y la app").
    const propios = montos.filter((m) => m.i >= i && m.fin <= fin);
    const verbo = yaNo || QUITAR.test(frase) ? 'quitar' : SUBIR.test(frase) ? 'subir' : BAJAR.test(frase) ? 'bajar'
      : FIJAR.test(frase) && (propios.length || !AGREGAR.test(frase)) ? 'fijar' : AGREGAR.test(frase) ? 'agregar' : null;
    if (tiempo && !propios.length && verbo !== 'quitar' && verbo !== 'agregar') { accion = verbo ?? accion; continue; }
    accion = verbo ?? accion;
    if (!accion) continue;

    if (accion === 'quitar') {
      const { refs, ajenas } = nombrados(i, fin, vivos);
      for (const ref of refs) proponer({ tipo: 'quitar', ref });
      if (!refs.length && verbo && ajenas.some((p) => !QUITAR.test(p))) avisar(`No encontré en el proyecto lo que pide “${leida}”.`);
      continue;
    }

    if (accion === 'agregar') {
      const ultimo = verbo ? [...frase.matchAll(new RegExp(AGREGAR.source, 'g'))].at(-1) : null;
      const desde = i + (ultimo ? ultimo.index + ultimo[0].length : 0);
      const ausentes = new Map([...todos].filter(([r]) => !vivos.has(r)));
      const exacta = nombrados(desde, fin, ausentes);
      if (exacta.refs.length && !exacta.ajenas.length) {
        for (const ref of exacta.refs) {
          const valor = structuredClone(catalogo[ref]);
          if (propios.length === 1 && exacta.refs.length === 1 && ref.startsWith('modulo.') && !propios[0].dudoso && propios[0].valor) valor.precio = propios[0].valor;
          proponer({ tipo: 'agregar', ref, valor });
        }
        continue;
      }
      const viva = nombrados(desde, fin, vivos);
      if (viva.refs.length && !viva.ajenas.length) {
        avisar(`${viva.refs.map((r) => `“${vivos.get(r).nombre}”`).join(' y ')} ya está en el proyecto.`);
        continue;
      }
      if (!verbo || tiempo) continue;
      const corte = propios[0] ? original.slice(desde, propios[0].i).replace(/\s+(a|en|por|de|hasta)\s*$/i, '') : original.slice(desde, fin);
      const nombre = corte.trim().replace(/^(?:(?:un|una|unos|unas|el|la|los|las|m[oó]dulo|funci[oó]n|nuev[oa]|de)\s+)+/i, '').slice(0, 80);
      if (!palabras(aplanar(nombre)).length) continue;
      if (propios.length === 1 && !propios[0].dudoso && propios[0].valor) {
        nuevo = { nombre, precio: propios[0].valor };
        avisar(`“${nombre}” es nuevo. Revisa el precio y de qué depende antes de agregarlo.`);
      } else {
        nuevo = { nombre };
        avisar(`“${nombre}” no está en el proyecto y no sé cuánto vale. Completa sus datos para agregarlo.`);
      }
      continue;
    }

    // 4. Precios.
    const { refs } = nombrados(i, fin, vivos);
    if (!refs.length) {
      if (propios.length) avisar(`No encontré a qué elemento del proyecto se refiere “${leida}”.`);
      continue;
    }
    if (refs.length > 1) { avisar(`“${leida}” nombra varios elementos. Escribe un precio para cada uno.`); continue; }
    const e = vivos.get(refs[0]);
    if (refs[0].startsWith('funcion.')) { avisar(`“${e.nombre}” es una función y no tiene precio propio. Cambia el precio de su módulo.`); continue; }
    const destino = propios.filter((m) => m.previo === 'a' || m.previo === 'hasta');
    const monto = propios.length === 1 ? propios[0]
      : destino.length === 1 && propios.every((m) => m === destino[0] || m.previo === 'de') ? destino[0] : null;
    if (!propios.length) { avisar(`Falta el nuevo precio de “${e.nombre}”.`); continue; }
    if (!monto) { avisar(`Hay varios precios para “${e.nombre}”. Escribe solo el nuevo.`); continue; }
    if (monto.dudoso) { avisar(`No es claro el precio de “${e.nombre}”. Escríbelo como 6 millones o 6.000.000.`); continue; }
    let precio;
    const signo = accion === 'bajar' ? -1 : 1;
    if (monto.porcentaje !== undefined) {
      if (accion === 'fijar' || monto.previo === 'a') { avisar(`No es claro qué hacer con el porcentaje de “${e.nombre}”. Escribe el precio final.`); continue; }
      precio = Math.round(e.precio * (1 + (signo * monto.porcentaje) / 100));
    } else if (accion === 'fijar' || monto.previo === 'a' || monto.previo === 'hasta') {
      precio = monto.valor;
      if (accion !== 'fijar' && (precio - e.precio) * signo < 0) {
        avisar(`“${e.nombre}” vale ${dinero(e.precio)}: llegar a ${dinero(precio)} no es ${accion}. Confirma el precio.`);
        continue;
      }
    } else if (monto.previo === 'en') precio = e.precio + signo * monto.valor;
    else { avisar(`¿${accion === 'subir' ? 'Subir' : 'Bajar'} “${e.nombre}” a ${dinero(monto.valor)} o en ${dinero(monto.valor)}? Escribe “a” o “en”.`); continue; }
    if (precio < 0) avisar(`“${e.nombre}” quedaría con un precio negativo.`);
    else if (precio === e.precio) avisar(`“${e.nombre}” ya vale ${dinero(precio)}.`);
    else proponer({ tipo: 'editar', ref: refs[0], valor: { precio } });
  }
  return { cambios: [...cambios.values()], avisos, ...(nuevo ? { nuevo } : {}) };
}
