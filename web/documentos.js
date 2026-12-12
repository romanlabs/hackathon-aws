// Propuesta, alcance y orden de cambio en pantalla. Los datos salen de la ficha; nunca se usa innerHTML.
import { total, valorDe } from '/src/nucleo.js';
import { crear } from './dom.js';
import { conSigno, dinero } from './modelo.js';

function parrafo(plantilla, ficha, clase = '', rotas = new Set()) {
  const p = crear('p', clase);
  for (const trozo of plantilla.split(/(\{\{[\w.-]+\}\})/)) {
    const ref = trozo.match(/^\{\{(.+)\}\}$/)?.[1];
    if (!ref) p.append(trozo);
    else p.append(rotas.has(ref) ? crear('span', 'promesa-rota', valorDe(ficha, ref)) : valorDe(ficha, ref) ?? '');
  }
  return p;
}

function tablaPrecios(ficha, anterior, rotas) {
  const cuerpo = crear('tbody');
  const refs = new Set([...Object.keys(anterior?.modulos ?? {}), ...Object.keys(ficha.modulos)]);
  for (const id of refs) {
    const hoy = ficha.modulos[id];
    const ayer = anterior ? anterior.modulos[id] : hoy;
    const nombre = crear('th', '', rotas.has(`modulo.${id}`) ? crear('span', 'promesa-rota', hoy.nombre) : (hoy ?? ayer).nombre);
    nombre.scope = 'row';
    const precio = crear('td');
    if (hoy && ayer && hoy.precio !== ayer.precio) precio.append(crear('del', 'antes', dinero(ayer.precio)), ' ', crear('ins', '', dinero(hoy.precio)));
    else precio.append(dinero((hoy ?? ayer).precio));
    cuerpo.append(crear('tr', !hoy ? 'antes' : !ayer ? 'despues' : '', nombre, precio));
  }
  const rotulo = crear('th', '', 'Total');
  rotulo.scope = 'row';
  return crear('table', 'precios', cuerpo, crear('tfoot', '', crear('tr', '', rotulo, crear('td', '', dinero(total(ficha))))));
}

/** `plan` marca las secciones afectadas; `anterior` muestra el cambio ya aplicado; `rotas` son promesas en riesgo. */
export function pintarDocumentos(hoja, { ficha, secciones, plan, anterior, rotas = new Set() }) {
  const partes = [];
  let documento = '';
  for (const s of secciones) {
    if (s.documento !== documento) {
      documento = s.documento;
      partes.push(crear('h2', '', documento === 'Propuesta' ? `Propuesta para ${valorDe(ficha, 'cliente')}` : 'Alcance del trabajo'));
    }
    const titulo = crear('h3', '', s.titulo);
    if (plan?.reescribir.includes(s.id)) titulo.append(' ', crear('span', 'marca', anterior ? 'reescrita' : 'se reescribe'));
    else if (plan?.actualizar.includes(s.id)) titulo.append(' ', crear('span', 'marca', anterior ? 'dato actualizado' : 'cambia un dato'));
    partes.push(titulo);
    const previa = anterior?.secciones.find((a) => a.id === s.id);
    const nueva = parrafo(s.plantilla, ficha, '', rotas);
    const vieja = previa && parrafo(previa.plantilla, anterior.ficha, 'antes');
    if (vieja && vieja.textContent !== nueva.textContent) { partes.push(vieja); nueva.className = 'despues'; }
    partes.push(nueva);
    if (s.tabla && Object.keys({ ...anterior?.ficha.modulos, ...ficha.modulos }).length) partes.push(tablaPrecios(ficha, anterior?.ficha, rotas));
  }
  hoja.className = 'hoja';
  hoja.replaceChildren(...partes);
}

const NOMBRES_DATOS = { cliente: 'Cliente', plazo: 'Plazo' };

export function pintarOrden(hoja, orden, o) {
  const lineas = (titulo, lista, nota) => {
    if (!lista.length) return [];
    return [crear('h3', '', titulo), crear('ul', 'lineas', ...lista.map((l) => crear('li', '',
      crear('span', '', l.nombre, l.depende?.length ? crear('small', '', ` ${nota} ${l.depende.join(', ')}`) : null),
      l.valor != null ? crear('span', 'monto', conSigno(l.valor)) : crear('span', 'monto', 'sin costo propio'))))];
  };
  const modificados = o.modificados.map((m) => {
    const cambioPrecio = m.valor !== null && m.valor !== 0;
    const detalle = [m.nombre !== m.nombreAntes ? `antes se llamaba ${m.nombreAntes}` : '',
      cambioPrecio ? `de ${dinero(m.precioAntes)} a ${dinero(m.precioDespues)}` : ''].filter(Boolean).join('; ');
    return crear('li', '', crear('span', '', m.nombre, crear('small', '', ` ${detalle}`)),
      crear('span', 'monto', cambioPrecio ? conSigno(m.valor) : 'mismo precio'));
  });
  const cliente = valorDe(o.vigente, 'cliente');
  const fila = (a, b, clase) => crear('div', clase, crear('dt', '', a), crear('dd', '', b));
  const datos = o.datos.filter((d) => d.id !== 'plazo').map((d) => fila(NOMBRES_DATOS[d.id] ?? d.id, `${d.despues} (antes ${d.antes})`));
  const plazo = o.datos.find((d) => d.id === 'plazo');
  hoja.className = 'hoja orden';
  hoja.replaceChildren(
    ...(orden.anulada ? [crear('p', 'anulada', 'Orden anulada. No la envíes a firmar.')] : []),
    crear('h2', '', `Orden de cambio n.º ${orden.numero}`),
    crear('p', '', `${cliente}, ${new Intl.DateTimeFormat('es-CO', { dateStyle: 'long' }).format(new Date(orden.fecha))}`),
    crear('p', 'acuerdo', 'Acuerdo que modifica: ', crear('span', 'espacio')),
    crear('h3', '', orden.mensaje ? 'Lo que pidió el cliente' : 'Origen'),
    crear('p', '', orden.mensaje ? `“${orden.mensaje}”` : 'Ajuste propuesto por el proveedor.'),
    ...lineas('Se retira', o.retirados), ...lineas('También se retira', o.arrastrados, 'porque necesita'),
    ...(modificados.length ? [crear('h3', '', 'Se modifica'), crear('ul', 'lineas', ...modificados)] : []),
    ...lineas('Se agrega', o.agregados), ...lineas('No se incluye', o.noIncluidos, 'porque necesita'),
    crear('dl', '', ...datos,
      fila('Plazo', plazo ? `${plazo.despues} (antes ${plazo.antes})` : `${valorDe(o.vigente, 'plazo')}, sin cambio`),
      fila('Total anterior', dinero(o.total.antes)),
      fila('Diferencia', o.total.diferencia ? conSigno(o.total.diferencia) : 'sin cambio'),
      fila('Nuevo total', dinero(o.total.despues), 'final'),
      ...(o.retirados.length + o.arrastrados.length ? [fila('Trabajo ya hecho de lo retirado', orden.hecho ? dinero(orden.hecho) : 'ninguno')] : []),
      ...(orden.hecho ? [fila('Total con ese trabajo', dinero(o.total.despues + orden.hecho), 'final')] : [])),
    crear('p', '', 'El IVA, la forma de pago y todo lo demás siguen como en el acuerdo firmado. Este cambio rige cuando firmen ambas partes.'),
    crear('div', 'firmas', crear('span', '', cliente, crear('small', '', 'Cliente. Nombre, documento, cargo y fecha')), crear('span', '', 'Proveedor', crear('small', '', 'Nombre, documento, cargo y fecha'))),
    crear('p', 'legal', 'Modelo de referencia. No es asesoría legal.'));
}
