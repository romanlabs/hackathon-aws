// Importar una cotización: leer, revisar en una tabla y solo entonces crear el proyecto.
import { extraerCotizacion } from '/src/cotizacion.js';
import { boton, campo, crear } from './dom.js';
import { UNIDADES, dinero, hayCirculo, leerPlazo, leerPrecio, limpiar, nuevaRef, validarFicha } from './modelo.js';

const EJEMPLO = `Cliente: Ferretería El Tornillo
Plazo de entrega: 10 semanas

1. Inventario en línea $4.000.000
- Alertas de poco stock
- Código de barras
2. Facturación electrónica $3.500.000 (requiere: Inventario en línea)
- Envío de facturas por correo
3. Reportes para gerencia $1.500.000

Total: $9.000.000`;

const selector = (opciones, valor, etiqueta) => {
  const s = crear('select', '', ...opciones.map(([v, texto]) => Object.assign(crear('option', '', texto), { value: v })));
  s.value = valor;
  s.setAttribute('aria-label', etiqueta);
  return s;
};

export function abrirImportacion(dialogo, crearProyecto) {
  const titulo = (t) => Object.assign(crear('h2', '', t), { id: 'importacion-titulo' });
  const cerrar = () => dialogo.close();

  function pedir() {
    const texto = Object.assign(crear('textarea'), { id: 'cotizacion', rows: 12, placeholder: 'Pega aquí la cotización' });
    const archivo = Object.assign(crear('input'), { type: 'file', accept: 'application/pdf,.pdf', id: 'archivo' });
    const error = crear('p', 'error');
    error.setAttribute('role', 'alert');
    const leer = (t) => { try { revisar(extraerCotizacion(t)); } catch (e) { error.textContent = e.message; } };
    archivo.addEventListener('change', async () => {
      const [f] = archivo.files;
      if (!f) return;
      error.textContent = 'Leyendo el PDF…';
      try {
        const { leerPdf } = await import('/src/pdf.js');
        leer((await leerPdf(await f.arrayBuffer())).texto);
      } catch (e) { error.textContent = e.message; archivo.value = ''; }
    });
    dialogo.replaceChildren(titulo('Importar una cotización'),
      crear('p', '', 'El archivo se lee en tu navegador y no se envía a ningún lado. Antes de crear el proyecto vas a revisar cada dato.'),
      Object.assign(crear('label', '', 'Elige un PDF'), { htmlFor: 'archivo' }), archivo,
      Object.assign(crear('label', '', 'O pega el texto'), { htmlFor: 'cotizacion' }), texto, error,
      crear('div', 'acciones', boton('Leer cotización', () => leer(texto.value), 'principal'),
        boton('Usar un ejemplo', () => { texto.value = EJEMPLO; texto.focus(); }), boton('Cancelar', cerrar)));
    texto.focus();
  }

  function revisar({ cliente, plazo, filas, avisos }) {
    const c = campo('Cliente', { value: cliente ?? '', maxLength: 80 });
    const p = campo('Plazo', { value: plazo.valor ?? '', inputMode: 'numeric' }, 'corto');
    const unidad = selector(UNIDADES.map((u) => [u, u]), plazo.unidad, 'Unidad del plazo');
    const cuerpo = crear('tbody');
    const total = crear('strong');
    const error = crear('p', 'error');
    error.setAttribute('role', 'alert');
    let serie = 0;
    let lista = [];

    const refrescar = () => {
      for (const f of lista) {
        const elegido = f.depende.value;
        f.depende.replaceChildren(...[['', 'nada'], ...lista.filter((o) => o !== f).map((o) => [o.id, o.nombre.value.trim() || 'sin nombre'])]
          .map(([v, t]) => Object.assign(crear('option', '', t), { value: v })));
        f.depende.value = lista.some((o) => o.id === elegido && o !== f) ? elegido : '';
        f.precio.disabled = f.tipo.value === 'funcion';
      }
      total.textContent = dinero(lista.reduce((s, f) => s + (f.tipo.value === 'modulo' ? leerPrecio(f.precio.value).valor ?? 0 : 0), 0));
    };
    const agregar = ({ tipo = 'modulo', nombre = '', precio = null } = {}) => {
      const f = { id: String(++serie) };
      const texto = (valor, rotulo, modo) => {
        const e = Object.assign(crear('input'), { type: 'text', value: valor, maxLength: 80, autocomplete: 'off', inputMode: modo });
        e.setAttribute('aria-label', rotulo);
        e.addEventListener('input', refrescar);
        return e;
      };
      f.tipo = selector([['modulo', 'Módulo'], ['funcion', 'Función']], tipo, 'Tipo');
      f.tipo.addEventListener('change', refrescar);
      f.nombre = texto(nombre, 'Nombre', 'text');
      f.precio = texto(precio === null ? '' : dinero(precio).slice(1), 'Precio', 'numeric');
      f.depende = selector([['', 'nada']], '', 'Depende de');
      const celda = (nombreCol, hijo) => { const td = crear('td', '', hijo); td.dataset.col = nombreCol; return td; };
      f.fila = crear('tr', '', celda('Tipo', f.tipo), celda('Nombre', f.nombre), celda('Precio', f.precio), celda('Depende de', f.depende),
        celda('', boton('Quitar', () => { lista = lista.filter((o) => o !== f); f.fila.remove(); refrescar(); })));
      lista.push(f);
      cuerpo.append(f.fila);
      return f;
    };
    const creadas = filas.map(agregar);
    refrescar();
    // Una fila con varias dependencias conserva todas; la tabla muestra la primera.
    const extras = new Map();
    filas.forEach((f, i) => {
      if (f.requiere.length) creadas[i].depende.value = creadas[f.requiere[0]].id;
      if (f.requiere.length > 1) extras.set(creadas[i], f.requiere.slice(1).map((j) => creadas[j]));
    });

    const crearlo = async () => {
      error.textContent = '';
      try {
        if (!c.entrada.value.trim()) { c.error('Escribe el nombre del cliente.'); c.entrada.focus(); return; }
        const dias = p.entrada.value.trim() ? leerPlazo(p.entrada.value) : { valor: null };
        if (dias.error) { p.error(dias.error); p.entrada.focus(); return; }
        if (!lista.length) throw new Error('Agrega al menos un módulo.');
        const refs = new Map();
        const vistos = new Set();
        for (const f of lista) {
          const nombre = f.nombre.value.trim();
          const fallo = (m) => { f.nombre.focus(); return new Error(m); };
          if (!nombre) throw fallo('Hay una fila sin nombre.');
          if (vistos.has(limpiar(nombre))) throw fallo(`“${nombre}” está repetido.`);
          vistos.add(limpiar(nombre));
          refs.set(f.id, nuevaRef(f.tipo.value, nombre, new Set(refs.values())));
        }
        const ficha = { datos: { cliente: { valor: c.entrada.value.trim() }, plazo: { valor: dias.valor, unidad: unidad.value } }, modulos: {}, funciones: {} };
        const todos = new Map();
        for (const f of lista) {
          const ref = refs.get(f.id);
          const requiere = [...new Set([f.depende.value, ...(extras.get(f) ?? []).map((o) => o.id)].map((id) => refs.get(id)).filter((r) => r && r !== ref))];
          const e = { nombre: f.nombre.value.trim(), ...(requiere.length ? { requiere } : {}) };
          if (f.tipo.value === 'modulo') {
            const precio = leerPrecio(f.precio.value);
            if (precio.error) { f.precio.focus(); throw new Error(`${e.nombre}: ${precio.error}`); }
            e.precio = precio.valor;
          }
          ficha[f.tipo.value === 'modulo' ? 'modulos' : 'funciones'][ref.split('.')[1]] = e;
          todos.set(ref, e);
        }
        if (hayCirculo(todos)) throw new Error('Hay elementos que dependen uno del otro en círculo.');
        validarFicha(ficha);
        await crearProyecto(ficha);
        cerrar();
      } catch (e) { error.textContent = e.message; }
    };

    const tabla = crear('table', 'revision', crear('thead', '', crear('tr', '', ...['Tipo', 'Nombre', 'Precio', 'Depende de', ''].map((t) => crear('th', '', t)))), cuerpo);
    dialogo.replaceChildren(titulo('Revisa antes de crear el proyecto'),
      ...(avisos.length ? [crear('ul', 'avisos', ...avisos.map((a) => crear('li', '', a)))] : []),
      crear('div', 'datos', c.caja, p.caja, unidad), tabla,
      crear('div', 'acciones', boton('Agregar fila', () => { agregar().nombre.focus(); refrescar(); }), crear('span', 'suma', 'Total ', total)),
      crear('p', 'nota', 'Reemplaza el proyecto que tienes abierto.'), error,
      crear('div', 'acciones', boton('Crear proyecto', crearlo, 'principal'), boton('Volver', pedir), boton('Cancelar', cerrar)));
    c.entrada.focus();
    dialogo.scrollTop = 0;
  }

  dialogo.addEventListener('close', () => dialogo.replaceChildren(), { once: true });
  pedir();
  dialogo.showModal();
}
