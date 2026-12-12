// Rutas sin IA: crear, leer, previsualizar, aplicar y emitir órdenes. Todo lo calcula el núcleo.
import { randomBytes, randomUUID } from 'node:crypto';
import { conflictos, ordenDeCambio, planificar, renderizar, total } from '../../src/nucleo.js';
import { autorizar, cobrarCuota, ErrorApi, esObjeto, hashDe, leerCuerpo } from './http.js';
import { porRedactar, seccionesBase } from './secciones.js';
import { aplicarCambios, o422, validarFicha } from './validar.js';

const MAX_PDF = 3 * 1024 * 1024;
const MAX_TEXTO = 60_000;
const MAX_ORDENES = 20;
const VENCIDO = 10 * 60 * 1000; // el flujo dura máximo 6 minutos; pasado este tiempo se considera abandonado

const ocupado = (p) => ['leyendo', 'generando'].includes(p.estado) && Date.now() - p.desde < VENCIDO;

export const vista = (p) => ({
  id: p.id, version: p.version, estado: ocupado(p) || !['leyendo', 'generando'].includes(p.estado) ? p.estado : 'error',
  ficha: p.ficha, total: total(p.ficha),
  secciones: p.secciones.map(({ id, documento, titulo, plantilla }) =>
    ({ id, documento, titulo, plantilla, texto: plantilla ? renderizar(plantilla, p.ficha) : null })),
  propuesta: p.propuesta, preguntas: p.preguntas, origenes: p.origenes,
  cambiosPendientes: p.pendientes, fallos: p.fallos, ordenes: p.ordenes,
});

const resumen = (p, plan) => ({
  version: p.version, conflictos: plan.conflictos, avisos: plan.avisos,
  reescribir: porRedactar(p.secciones, plan).map((s) => s.id), actualizar: plan.actualizar, intactas: plan.intactas,
  total: { antes: total(p.ficha), despues: total(plan.fichaNueva) },
});

function sinConflictos(lista) {
  if (lista.length) throw new ErrorApi(409, 'conflictos_dependencias', 'Hay elementos que se quedan sin algo que necesitan', { conflictos: lista });
}

function exigirVersion(p, version) {
  if (!Number.isSafeInteger(version)) throw new ErrorApi(422, 'datos_invalidos', 'Falta "version" con la versión que estás editando');
  if (ocupado(p)) throw new ErrorApi(409, 'ocupado', 'El proyecto se está procesando. Espera a que termine');
  if (version !== p.version) desactualizado(p.version);
}
function desactualizado(versionActual) {
  throw new ErrorApi(409, 'version_desactualizada', 'Otra persona cambió el proyecto. Vuelve a leerlo antes de aplicar', { versionActual });
}
function exigirConfirmada(p) {
  if (!p.confirmada) throw new ErrorApi(409, 'ficha_sin_confirmar', 'Primero confirma la ficha con PATCH y el campo "ficha"');
}

function leerCotizacion(c) {
  if (esObjeto(c) && typeof c.texto === 'string' && c.pdfBase64 === undefined) {
    if (!c.texto.trim()) throw new ErrorApi(422, 'datos_invalidos', 'La cotización está vacía');
    if (c.texto.length > MAX_TEXTO) throw new ErrorApi(413, 'cuerpo_muy_grande', `La cotización supera ${MAX_TEXTO} caracteres`);
    return { contenido: Buffer.from(c.texto, 'utf8'), tipo: 'text/plain; charset=utf-8' };
  }
  if (esObjeto(c) && typeof c.pdfBase64 === 'string' && c.texto === undefined) {
    const contenido = Buffer.from(c.pdfBase64, 'base64');
    if (contenido.length > MAX_PDF) throw new ErrorApi(413, 'cuerpo_muy_grande', 'El PDF supera 3 MB');
    if (contenido.subarray(0, 5).toString('latin1') !== '%PDF-') throw new ErrorApi(422, 'datos_invalidos', 'El archivo no es un PDF');
    return { contenido, tipo: 'application/pdf' };
  }
  throw new ErrorApi(422, 'datos_invalidos', '"cotizacion" debe traer "texto" o "pdfBase64"');
}

/** `iniciar({tarea, id, trabajo})` lanza Step Functions; `guardarArchivo(id, contenido, tipo)` escribe en S3. */
export function rutasApi({ almacen, iniciar, guardarArchivo }) {
  // Solo escribe si nadie tocó el proyecto desde que se leyó.
  const actualizar = async (p, campos) => {
    const { version, estado, trabajo, numOrdenes } = p;
    if (!await almacen.actualizar(p.id, campos, { version, estado, trabajo, numOrdenes })) desactualizado();
    return { ...p, ...campos };
  };
  const lanzar = async (p, tarea) => {
    try {
      await iniciar({ tarea, id: p.id, trabajo: p.trabajo });
    } catch (e) {
      console.error(JSON.stringify({ id: p.id, error: e.name, mensaje: e.message }));
      await almacen.actualizar(p.id, { estado: 'error' }, { trabajo: p.trabajo });
      throw new ErrorApi(503, 'flujo_no_disponible', 'No se pudo iniciar el proceso. Intenta de nuevo');
    }
  };

  return {
    'POST /v1/projects': async (evento) => {
      const cuerpo = leerCuerpo(evento, Math.ceil(MAX_PDF * 4 / 3) + 1024);
      if ((cuerpo.ficha === undefined) === (cuerpo.cotizacion === undefined)) {
        throw new ErrorApi(422, 'datos_invalidos', 'Envía "ficha" o "cotizacion", una de las dos');
      }
      const archivo = cuerpo.cotizacion === undefined ? null : leerCotizacion(cuerpo.cotizacion);
      const ficha = o422(() => validarFicha(archivo ? {} : cuerpo.ficha));
      sinConflictos(conflictos(ficha));
      await cobrarCuota(almacen);

      const token = randomBytes(32).toString('base64url');
      const p = {
        id: randomUUID(), tokenHash: hashDe(token), version: 1, estado: archivo ? 'leyendo' : 'generando',
        trabajo: randomUUID(), desde: Date.now(), confirmada: !archivo, ficha, secciones: seccionesBase(),
        pendientes: [], preguntas: [], propuesta: null, origenes: {}, fallos: [], ordenes: [], numOrdenes: 0,
      };
      if (archivo) await guardarArchivo(p.id, archivo.contenido, archivo.tipo);
      await almacen.crear(p);
      await lanzar(p, archivo ? 'leer' : 'redactar');
      return [202, { ...vista(p), token }];
    },

    'GET /v1/projects/{id}': async (evento) => [200, vista(await autorizar(evento, almacen))],

    'POST /v1/projects/{id}/preview': async (evento) => {
      const p = await autorizar(evento, almacen);
      const { cambios } = leerCuerpo(evento);
      exigirConfirmada(p);
      o422(() => aplicarCambios(p.ficha, cambios));
      return [200, resumen(p, planificar(p.ficha, p.secciones, cambios))];
    },

    'PATCH /v1/projects/{id}': async (evento) => {
      const p = await autorizar(evento, almacen);
      const cuerpo = leerCuerpo(evento);
      exigirVersion(p, cuerpo.version);
      const nuevoTrabajo = { estado: 'generando', trabajo: randomUUID(), desde: Date.now(), fallos: [] };

      if (cuerpo.ficha !== undefined) { // la persona confirma la ficha leída de la cotización
        if (p.confirmada) throw new ErrorApi(409, 'ficha_confirmada', 'La ficha ya está confirmada. Usa "cambios"');
        const ficha = o422(() => validarFicha(cuerpo.ficha));
        sinConflictos(conflictos(ficha));
        await cobrarCuota(almacen);
        const n = await actualizar(p, { ...nuevoTrabajo, ficha, confirmada: true, version: p.version + 1, propuesta: null, preguntas: [] });
        await lanzar(n, 'redactar');
        return [202, vista(n)];
      }

      exigirConfirmada(p);
      const { cambios } = cuerpo;
      const ficha = o422(() => aplicarCambios(p.ficha, cambios));
      const plan = planificar(p.ficha, p.secciones, cambios);
      sinConflictos(plan.conflictos);
      if (!porRedactar(p.secciones, plan).length) { // cambio simple: cero llamadas a la IA
        if (!cambios.length) throw new ErrorApi(422, 'datos_invalidos', 'No hay cambios para aplicar');
        const n = await actualizar(p, { ficha, version: p.version + 1, estado: 'listo', pendientes: [], fallos: [] });
        return [200, vista(n)];
      }
      await cobrarCuota(almacen);
      const n = await actualizar(p, { ...nuevoTrabajo, pendientes: cambios });
      await lanzar(n, 'redactar');
      return [202, vista(n)];
    },

    // Emite la orden sobre la versión vigente. No modifica la ficha: el acuerdo firmado no se reescribe.
    'POST /v1/projects/{id}/orders': async (evento) => {
      const p = await autorizar(evento, almacen);
      const { version, pedidos, finales } = leerCuerpo(evento);
      exigirVersion(p, version);
      exigirConfirmada(p);
      if (p.numOrdenes >= MAX_ORDENES) throw new ErrorApi(409, 'limite_ordenes', `Un proyecto admite ${MAX_ORDENES} órdenes`);
      o422(() => aplicarCambios(p.ficha, pedidos));
      const nueva = o422(() => aplicarCambios(p.ficha, finales));
      if (!finales.length) throw new ErrorApi(422, 'datos_invalidos', 'La orden no tiene cambios');
      sinConflictos(conflictos(nueva));
      const orden = { numero: p.numOrdenes + 1, fecha: new Date().toISOString(), version, ...ordenDeCambio(p.ficha, pedidos, finales) };
      await actualizar(p, { ordenes: [...p.ordenes, orden], numOrdenes: orden.numero });
      return [201, orden];
    },
  };
}
