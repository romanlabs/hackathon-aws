// El mapa: cada bloque se apoya en lo que necesita. Si quitas la base, lo de arriba cae.
import { crear } from './dom.js';
import { dinero } from './modelo.js';

const SEPARACION = 14; // entre construcciones
const ENTRE_FILAS = 26;

/** Reparte los elementos en filas de construcciones. Medidas en píxeles desde abajo. */
export function ubicar(elementos, ancho) {
  const estrecho = ancho < 560;
  const [minimo, maximo] = estrecho ? [104, 190] : [128, 236];
  const alto = (ref) => (ref.startsWith('modulo.') ? (estrecho ? 92 : 112) : (estrecho ? 100 : 94));
  const hijos = new Map([...elementos.keys()].map((r) => [r, []]));
  const raices = [];
  for (const [ref, e] of elementos) {
    const base = e.requiere?.find((r) => elementos.has(r));
    (base ? hijos.get(base) : raices).push(ref);
  }
  const hojas = (ref) => hijos.get(ref).reduce((n, h) => n + hojas(h), 0) || 1;
  const altura = (ref) => alto(ref) + Math.max(0, ...hijos.get(ref).map(altura));

  const filas = [];
  for (const ref of raices) {
    const n = hojas(ref);
    const fila = filas.at(-1);
    if (fila && (fila.n + n) * minimo + fila.refs.length * SEPARACION <= ancho) { fila.refs.push(ref); fila.n += n; }
    else filas.push({ refs: [ref], n });
  }
  const columna = Math.max(minimo, Math.min(maximo, ...filas.map((f) => (ancho - (f.refs.length - 1) * SEPARACION) / f.n)));
  const lugar = new Map();
  const suelos = [];
  const poner = (ref, x, y) => {
    lugar.set(ref, { x, y, ancho: hojas(ref) * columna, alto: alto(ref) });
    let cx = x;
    for (const h of hijos.get(ref)) { poner(h, cx, y + alto(ref)); cx += hojas(h) * columna; }
  };
  let y = 0;
  for (const fila of filas.toReversed()) {
    if (y) suelos.push(y);
    let x = 0;
    for (const ref of fila.refs) { poner(ref, x, y); x += hojas(ref) * columna + SEPARACION; }
    y += Math.max(...fila.refs.map(altura)) + ENTRE_FILAS;
  }
  return { lugar, suelos, alto: y, ancho: Math.max(0, ...filas.map((f) => f.n * columna + (f.refs.length - 1) * SEPARACION)) };
}

const DETALLE = { fuera: 'se quita', roto: 'se queda sin base', nuevo: 'nuevo' };

export function crearMapa(lienzo, alPulsar) {
  const nodos = new Map();
  let ultimo;

  function pintar(datos = ultimo) {
    if (!datos) return;
    ultimo = datos;
    const { elementos, estados = new Map(), antes = new Map(), bloqueado = false, elegido } = datos;
    const marco = lienzo.parentElement;
    const plano = ubicar(elementos, marco.clientWidth);
    lienzo.style.height = `${plano.alto}px`;
    lienzo.style.width = plano.ancho > marco.clientWidth + 1 ? `${plano.ancho}px` : '';
    for (const [ref, nodo] of nodos) if (!elementos.has(ref)) { nodo.remove(); nodos.delete(ref); }
    lienzo.querySelectorAll('.suelo, .vacio').forEach((s) => s.remove());
    for (const y of plano.suelos) {
      const s = crear('div', 'suelo');
      s.style.bottom = `${y - 3}px`;
      lienzo.append(s);
    }
    if (!elementos.size) lienzo.append(crear('p', 'vacio', 'Este proyecto está vacío. Agrega el primer módulo.'));

    let caidos = 0;
    for (const [ref, { x, y, ancho, alto }] of plano.lugar) {
      const e = elementos.get(ref);
      let nodo = nodos.get(ref);
      if (!nodo) {
        nodo = crear('button');
        nodo.type = 'button';
        nodo.addEventListener('click', () => alPulsar(ref));
        nodos.set(ref, nodo);
        lienzo.append(nodo);
      }
      const estado = estados.get(ref) ?? '';
      const tipo = ref.split('.')[0];
      nodo.className = ['bloque', tipo, estado, ref === elegido ? 'elegido' : ''].filter(Boolean).join(' ');
      Object.assign(nodo.style, { left: `${x}px`, bottom: `${y}px`, width: `${ancho - 3}px`, height: `${alto - 3}px` });
      nodo.style.setProperty('--giro', `${[-3.5, 4, -2.5][caidos % 3]}deg`);
      if (estado === 'roto') caidos++;
      nodo.disabled = bloqueado;

      const previo = antes.get(ref);
      const pie = crear('span', 'pie');
      if (e.precio !== undefined) {
        if (previo && previo.precio !== undefined && previo.precio !== e.precio) pie.append(crear('del', '', dinero(previo.precio)), ' ');
        pie.append(crear('span', 'precio', dinero(e.precio)));
      }
      if (DETALLE[estado]) pie.append(crear('span', 'detalle', DETALLE[estado]));
      const otros = (e.requiere ?? []).filter((r) => elementos.has(r)).slice(1).map((r) => elementos.get(r).nombre);
      if (otros.length && !estado) pie.append(crear('span', 'detalle', `también necesita ${otros.join(', ')}`));
      nodo.replaceChildren(crear('span', 'nombre', e.nombre), ...(pie.childNodes.length ? [pie] : []));
      const base = (e.requiere ?? []).map((r) => elementos.get(r)?.nombre).filter(Boolean);
      nodo.setAttribute('aria-label', [e.nombre, e.precio === undefined ? 'función' : `módulo, ${dinero(e.precio)}`,
        base.length ? `necesita ${base.join(' y ')}` : '', DETALLE[estado], bloqueado ? '' : 'editar'].filter(Boolean).join(', '));
    }
  }
  new ResizeObserver(() => pintar()).observe(lienzo.parentElement);
  return { pintar, enfocar: (ref) => nodos.get(ref)?.focus() };
}
