import { aplicar, cambiarFicha, ordenDeCambio, planificar, total, valorDe } from '/src/nucleo.js';
import { $, boton, campo, crear } from './dom.js';
import { pintarDocumentos, pintarOrden } from './documentos.js';
import { abrirImportacion } from './importar.js';
import { interpretar } from './interprete.js';
import { crearMapa } from './mapa.js';
import { calcularOrden, dependientes, desempacar, dinero, elementosDe, empacar, esVacia, leerPlazo, leerPrecio, nombreRepetido, nuevaRef } from './modelo.js';
import * as ejemplo from './proyecto.js';

const CLAVE = 'redacta';
const PEDIDO = 'Quitemos la app y agreguemos pagos';
const calma = matchMedia('(prefers-reduced-motion: reduce)');
const esperar = (ms) => new Promise((r) => setTimeout(r, calma.matches ? 0 : ms));
const inicio = () => ({ ficha: ejemplo.ficha, secciones: ejemplo.secciones, firmado: false, ejemplo: true, ordenes: [], pila: [] });

const guardado = (() => { try { return localStorage.getItem(CLAVE); } catch { return null; } })();
const recuperado = guardado && desempacar(guardado);
let estado = recuperado || inicio();
let pendiente = null; // { pedidos, mensaje, cambios, plan }
let ultimo = null;    // { plan, anterior } del cambio recién aplicado, para mostrar lo tachado
let vista = 'documentos';
let turno = 0;        // cancela animaciones viejas
let monto = total(estado.ficha);

const mapa = crearMapa($('lienzo'), (ref) => editar(ref));
const guardar = () => { try { localStorage.setItem(CLAVE, empacar(estado)); } catch { /* sin almacenamiento, sigue en memoria */ } };
const nombreDe = (ref, ...fichas) => fichas.map((f) => elementosDe(f).get(ref)?.nombre).find(Boolean) ?? ejemplo.catalogo[ref]?.nombre ?? ref;

async function pintarTotal(destino) {
  const mio = turno;
  const desde = monto;
  for (let i = 1; i <= 20 && mio === turno; i++) {
    monto = Math.round(desde + (destino - desde) * (i / 20));
    $('total').textContent = dinero(monto);
    if (desde === destino) break;
    await esperar(22);
  }
}

const avisar = (...textos) => $('avisos').replaceChildren(...textos.map((t) => crear('p', '', t)));

function panel(titulo, ...contenido) {
  $('panel').replaceChildren(...(titulo ? [crear('h2', '', titulo), ...contenido.filter(Boolean)] : []));
  $('panel').hidden = !titulo;
  document.querySelector('.suministro').hidden = Boolean(titulo || pendiente);
  if (titulo) $('panel').scrollIntoView({ block: 'nearest', behavior: calma.matches ? 'auto' : 'smooth' });
}

function pintarBarra() {
  $('cliente-valor').textContent = valorDe(estado.ficha, 'cliente');
  $('plazo-valor').textContent = valorDe(estado.ficha, 'plazo');
  $('firmado').checked = estado.firmado;
  $('firmado').disabled = estado.ordenes.some((o) => !o.anulada);
  $('deshacer').disabled = !estado.pila.length || Boolean(pendiente);
  for (const id of ['cliente', 'plazo']) $(id).disabled = Boolean(pendiente);
  $('honestidad').textContent = `${estado.ejemplo ? 'Proyecto de ejemplo con datos ficticios. ' : ''}Esta versión entiende el pedido con reglas y usa frases fijas; todavía no usa IA. Los totales los calcula el código.`;
}

function pintarPapeles(extra = {}) {
  const pestana = (id, texto) => {
    const b = boton(texto, () => { vista = id; pintarPapeles(extra); });
    b.setAttribute('aria-pressed', String(vista === id));
    return b;
  };
  $('vistas').replaceChildren(pestana('documentos', 'Propuesta y alcance'),
    ...estado.ordenes.map((o) => pestana(o.numero, `Orden ${o.numero}${o.anulada ? ', anulada' : ''}`)));
  if (vista === 'documentos') pintarDocumentos($('documento'), { ...estado, ...ultimo, ...extra });
  else {
    const o = estado.ordenes[vista - 1];
    pintarOrden($('documento'), o, calcularOrden(o));
  }
}

function reposo() {
  turno++;
  pendiente = null;
  panel();
  mapa.pintar({ elementos: elementosDe(estado.ficha) });
  pintarBarra();
  pintarPapeles();
  pintarTotal(total(estado.ficha));
}

/** Enseña las consecuencias en el mapa y los documentos, sin cambiar nada todavía. */
async function previsualizar(cambios, origen) {
  const mio = ++turno;
  const plan = planificar(estado.ficha, estado.secciones, cambios);
  pendiente = { ...origen, cambios, plan };
  ultimo = null;
  vista = 'documentos';
  panel();
  pintarBarra();
  const antes = elementosDe(estado.ficha);
  const elementos = new Map([...antes, ...elementosDe(plan.fichaNueva)]);
  const estados = new Map();
  const rotas = new Set();
  const cuadro = () => {
    mapa.pintar({ elementos, estados, antes, bloqueado: true });
    pintarPapeles({ plan, rotas });
  };
  for (const c of cambios) {
    if (c.tipo === 'agregar') estados.set(c.ref, 'nuevo');
    if (c.tipo === 'editar') estados.set(c.ref, 'editado');
    if (c.tipo === 'quitar') { estados.set(c.ref, 'fuera'); rotas.add(c.ref); }
  }
  cuadro();
  pintarTotal(total(plan.fichaNueva));
  for (const c of plan.conflictos) {
    await esperar(700);
    if (mio !== turno) return;
    estados.set(c.ref, 'roto');
    if (antes.has(c.ref)) rotas.add(c.ref);
    cuadro();
  }
  await esperar(plan.conflictos.length ? 450 : 150);
  if (mio === turno) decidir();
}

function decidir() {
  const { plan, cambios, pedidos, mensaje } = pendiente;
  const cancelar = boton('Cancelar el cambio', () => { avisar(); reposo(); });

  if (plan.conflictos.length) {
    const n = plan.conflictos.length;
    const lista = plan.conflictos.map((c) => crear('li', '', crear('strong', '', c.nombre),
      ` necesita ${c.falta.map((r) => nombreDe(r, plan.fichaNueva, estado.ficha)).join(' y ')}${c.secciones.length ? ', y tus documentos todavía lo prometen' : ''}.`));
    const quitar = boton('Quitar también lo afectado', () => {
      const rotos = new Set(plan.conflictos.map((c) => c.ref));
      const nuevos = new Set(cambios.filter((c) => c.tipo === 'agregar').map((c) => c.ref));
      const siguen = cambios.filter((c) => !(c.ref && c.tipo !== 'quitar' && rotos.has(c.ref)));
      for (const ref of rotos) if (!nuevos.has(ref)) siguen.push({ tipo: 'quitar', ref });
      if (siguen.length) previsualizar(siguen, { pedidos, mensaje });
      else { reposo(); avisar('No quedó ningún cambio por aplicar.'); }
    }, 'principal');
    panel(n === 1 ? 'Este cambio rompe una promesa' : `Este cambio rompe ${n} promesas`, crear('ul', 'rotos', ...lista), crear('div', 'acciones', quitar, cancelar));
    quitar.focus({ preventScroll: true });
    return;
  }

  const campos = [];
  let plazo;
  if (plan.avisos.length) {
    const { valor, unidad } = estado.ficha.datos.plazo;
    plazo = campo(`¿Cuál es el nuevo plazo, en ${unidad}?`, { value: valor ?? '', inputMode: 'numeric' }, 'corto');
    campos.push(plazo.caja);
  }
  const fuera = cambios.filter((c) => c.tipo === 'quitar' && c.ref.startsWith('modulo.'));
  let hecho;
  if (estado.firmado && fuera.length) {
    hecho = campo('¿Cuánto vale lo que ya se hizo de lo retirado?', { value: '0', inputMode: 'numeric' });
    campos.push(hecho.caja);
  }
  const diferencia = total(plan.fichaNueva) - total(estado.ficha);
  const seguir = boton(estado.firmado ? 'Crear orden de cambio' : 'Actualizar documentos', async () => {
    const finales = [...cambios];
    if (plazo && (plazo.entrada.value.trim() || estado.ficha.datos.plazo.valor !== null)) {
      const p = leerPlazo(plazo.entrada.value);
      if (p.error) { plazo.error(p.error); plazo.entrada.focus(); return; }
      if (p.valor !== estado.ficha.datos.plazo.valor) finales.push({ tipo: 'dato', id: 'plazo', valor: p.valor });
    }
    let yaHecho = 0;
    if (hecho) {
      const h = leerPrecio(hecho.entrada.value);
      const tope = fuera.reduce((s, c) => s + elementosDe(estado.ficha).get(c.ref).precio, 0);
      const error = h.error ?? (h.valor > tope ? `No puede superar ${dinero(tope)}, el valor de lo retirado.` : '');
      if (error) { hecho.error(error); hecho.entrada.focus(); return; }
      yaHecho = h.valor;
    }
    seguir.disabled = true;
    await confirmar(finales, { pedidos, mensaje, hecho: yaHecho });
  }, 'principal');
  panel(campos.length ? 'Nada queda roto. Falta un dato' : 'Nada queda roto',
    crear('p', '', diferencia === 0 ? 'El total no cambia.' : `El total ${diferencia > 0 ? 'sube' : 'baja'} ${dinero(Math.abs(diferencia))}.`),
    campos.length ? crear('div', 'datos', ...campos) : null, crear('div', 'acciones', seguir, cancelar));
  ((plazo ?? hecho)?.entrada ?? seguir).focus({ preventScroll: true });
}

async function confirmar(cambios, { pedidos, mensaje = null, hecho = 0 }) {
  const anterior = { ficha: estado.ficha, secciones: estado.secciones };
  try {
    const orden = estado.firmado && !esVacia(ordenDeCambio(estado.ficha, pedidos, cambios));
    const r = await aplicar(estado.ficha, estado.secciones, cambios, ejemplo.redactar);
    estado = { ...estado, ficha: r.ficha, secciones: r.secciones, pila: [...estado.pila, anterior].slice(-20) };
    if (orden) {
      vista = estado.ordenes.length + 1;
      estado.ordenes = [...estado.ordenes, { numero: vista, fecha: new Date().toISOString(), mensaje, anulada: false, ...(hecho ? { hecho } : {}), ficha: anterior.ficha, pedidos, finales: cambios }];
      ultimo = null;
    } else {
      vista = 'documentos';
      ultimo = { plan: r.plan, anterior };
    }
    guardar();
    reposo();
    avisar(...(orden ? [] : ['Listo. En el documento está tachado lo que cambió.']));
    if (orden) {
      panel(`Orden de cambio n.º ${vista} lista para firmar`,
        crear('p', '', 'El acuerdo firmado no se toca: esta orden deja por escrito qué cambia, cuánto vale y cuándo se entrega.'),
        crear('div', 'acciones', boton('Imprimir o guardar en PDF', () => window.print(), 'principal'), boton('Seguir editando', reposo)));
    }
  } catch (error) {
    reposo();
    avisar(`No se pudo aplicar: ${error.message}`);
  }
}

/** Formulario para corregir un elemento, o crear uno nuevo si `ref` es un tipo ('modulo' | 'funcion'). */
function editar(ref, previo = {}) {
  if (pendiente) return;
  const todos = elementosDe(estado.ficha);
  const nuevo = !todos.has(ref);
  const tipo = ref.split('.')[0];
  const e = nuevo ? previo : todos.get(ref);
  mapa.pintar({ elementos: todos, elegido: ref });
  avisar();

  const nombre = campo('Nombre', { value: e.nombre ?? '', maxLength: 80 });
  const precio = tipo === 'modulo' ? campo('Precio en pesos', { value: e.precio === undefined ? '' : dinero(e.precio).slice(1), inputMode: 'numeric' }) : null;
  const propios = nuevo ? new Set() : dependientes(todos, ref);
  const casillas = [...todos].filter(([r]) => !propios.has(r)).map(([r, x]) => {
    const casilla = Object.assign(crear('input'), { type: 'checkbox', value: r, checked: Boolean(e.requiere?.includes(r)) });
    return { casilla, caja: crear('label', 'opcion', casilla, x.nombre) };
  });
  const apoyo = casillas.length ? crear('fieldset', '', crear('legend', '', '¿Qué necesita para funcionar?'), crear('div', 'opciones', ...casillas.map((c) => c.caja))) : null;
  const cerrar = () => { reposo(); if (!nuevo) mapa.enfocar(ref); };

  const acciones = crear('div', 'acciones', crear('button', 'principal', nuevo ? 'Agregar' : 'Guardar'), boton('Cancelar', cerrar));
  if (!nuevo) {
    acciones.append(boton(`Quitar ${tipo === 'modulo' ? 'módulo' : 'función'}`, () => {
      const cambios = [{ tipo: 'quitar', ref }];
      previsualizar(cambios, { pedidos: cambios, mensaje: null });
    }, 'peligro'));
  }
  const formulario = crear('form', '', crear('div', 'datos', nombre.caja, precio?.caja), apoyo, acciones);
  formulario.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const valor = { nombre: nombre.entrada.value.trim().replace(/\s+/g, ' ') };
    const error = !valor.nombre ? 'Escribe el nombre.' : nombreRepetido(todos, valor.nombre, ref) ? 'Ya hay un elemento con ese nombre.' : '';
    if (error) { nombre.error(error); nombre.entrada.focus(); return; }
    if (precio) {
      const p = leerPrecio(precio.entrada.value);
      if (p.error) { precio.error(p.error); precio.entrada.focus(); return; }
      valor.precio = p.valor;
    }
    const requiere = casillas.filter((c) => c.casilla.checked).map((c) => c.casilla.value);
    if (nuevo) {
      const cambios = [{ tipo: 'agregar', ref: nuevaRef(tipo, valor.nombre, new Set(todos.keys())), valor: { ...valor, ...(requiere.length ? { requiere } : {}) } }];
      previsualizar(cambios, { pedidos: cambios, mensaje: previo.mensaje ?? null });
      return;
    }
    const distinto = {};
    if (valor.nombre !== e.nombre) distinto.nombre = valor.nombre;
    if (precio && valor.precio !== e.precio) distinto.precio = valor.precio;
    if (requiere.toSorted().join() !== (e.requiere ?? []).toSorted().join()) distinto.requiere = requiere;
    if (!Object.keys(distinto).length) { cerrar(); return; }
    const cambios = [{ tipo: 'editar', ref, valor: distinto }];
    // Corregir antes de la firma no necesita pasos extra; con acuerdo firmado sale una orden.
    if (estado.firmado && (distinto.nombre || distinto.precio !== undefined)) previsualizar(cambios, { pedidos: cambios, mensaje: null });
    else confirmar(cambios, { pedidos: cambios });
  });
  panel(nuevo ? `Agregar ${tipo === 'modulo' ? 'un módulo' : 'una función'}` : `Corregir ${e.nombre}`, formulario);
  const foco = previo.nombre ? precio ?? nombre : nuevo ? nombre : precio ?? nombre;
  foco.entrada.focus();
  foco.entrada.select();
}

function editarDato(id) {
  reposo();
  avisar();
  const dato = estado.ficha.datos[id];
  const c = id === 'cliente' ? campo('Nombre del cliente', { value: dato.valor ?? '', maxLength: 80 })
    : campo(`Plazo en ${dato.unidad}`, { value: dato.valor ?? '', inputMode: 'numeric' }, 'corto');
  const formulario = crear('form', '', crear('div', 'datos', c.caja),
    crear('div', 'acciones', crear('button', 'principal', 'Guardar'), boton('Cancelar', reposo)));
  formulario.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const texto = c.entrada.value.trim();
    const r = id === 'plazo' ? leerPlazo(texto) : texto ? { valor: texto } : { error: 'Escribe el nombre del cliente.' };
    if (r.error) { c.error(r.error); c.entrada.focus(); return; }
    if (r.valor === dato.valor) { reposo(); return; }
    const cambios = [{ tipo: 'dato', id, valor: r.valor }];
    if (estado.firmado) previsualizar(cambios, { pedidos: cambios, mensaje: null });
    else confirmar(cambios, { pedidos: cambios });
  });
  panel(id === 'cliente' ? 'Corregir el cliente' : 'Corregir el plazo', formulario);
  c.entrada.focus();
  c.entrada.select();
}

$('pedido').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const mensaje = $('mensaje').value.trim();
  ultimo = null;
  reposo();
  const { cambios, avisos, nuevo } = interpretar(mensaje, estado.ficha, estado.ejemplo ? ejemplo.catalogo : {});
  if (cambios.length) previsualizar(cambios, { pedidos: cambios, mensaje });
  else if (nuevo) editar('modulo', { ...nuevo, mensaje });
  avisar(...(avisos.length || cambios.length ? avisos : ['No encontré un cambio. Prueba con “quitemos el panel”, “sube la app a 6 millones” o “10 semanas”.']));
});

$('firmado').addEventListener('change', () => {
  estado.firmado = $('firmado').checked;
  guardar();
  if (pendiente && !$('panel').hidden) decidir();
});
$('cliente').addEventListener('click', () => editarDato('cliente'));
$('plazo').addEventListener('click', () => editarDato('plazo'));
$('nuevo-modulo').addEventListener('click', () => editar('modulo'));
$('nueva-funcion').addEventListener('click', () => editar('funcion'));
$('imprimir').addEventListener('click', () => window.print());

$('deshacer').addEventListener('click', () => {
  const previo = estado.pila.at(-1);
  // Si ese cambio produjo una orden, la orden se anula pero no desaparece del historial.
  const orden = estado.ordenes.findLast((o) => !o.anulada);
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const suya = orden && igual(orden.ficha, previo.ficha) && igual(cambiarFicha(orden.ficha, orden.finales), estado.ficha);
  estado = { ...estado, ...previo, pila: estado.pila.slice(0, -1),
    ordenes: suya ? estado.ordenes.map((o) => (o === orden ? { ...o, anulada: true } : o)) : estado.ordenes };
  ultimo = null;
  vista = 'documentos';
  guardar();
  reposo();
  avisar(suya ? `Cambio deshecho. La orden ${orden.numero} quedó anulada.` : 'Cambio deshecho.');
});

function abrirProyecto(nuevo, mensaje) {
  estado = nuevo;
  ultimo = null;
  vista = 'documentos';
  guardar();
  $('mensaje').value = mensaje;
  avisar();
  reposo();
}

$('importar').addEventListener('click', () => abrirImportacion($('importacion'), async (ficha) => {
  abrirProyecto({ ficha, secciones: await ejemplo.crearSecciones(ficha), firmado: false, ejemplo: false, ordenes: [], pila: [] }, '');
  avisar('Proyecto creado. Escribe qué pidió el cliente o pulsa un bloque para corregirlo.');
}));

$('reiniciar').addEventListener('click', () => {
  const abrir = () => abrirProyecto(inicio(), PEDIDO);
  if (estado.ejemplo) { abrir(); return; }
  reposo();
  panel('¿Abrir el ejemplo?', crear('p', '', `Se borra el proyecto de ${valorDe(estado.ficha, 'cliente')} y sus órdenes. No se puede recuperar.`),
    crear('div', 'acciones', boton('Conservar mi proyecto', reposo, 'principal'), boton('Borrar y abrir el ejemplo', abrir, 'peligro')));
});

$('mensaje').value = estado.ejemplo ? PEDIDO : '';
reposo();
if (guardado && !recuperado) avisar('Lo guardado estaba dañado. Se abrió el ejemplo.');
