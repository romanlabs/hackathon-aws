// Mensaje del cliente -> cambios PROPUESTOS. Esta función no tiene permiso para modificar proyectos.
import { autorizar, cobrarCuota, ErrorApi, leerCuerpo } from './http.js';

const PLAZO_MS = 25_000; // API Gateway (HTTP API) corta a los 30 segundos

export const rutasInterpretar = ({ almacen, ia }) => ({
  'POST /v1/projects/{id}/interpret': async (evento) => {
    const p = await autorizar(evento, almacen);
    const { mensaje } = leerCuerpo(evento);
    if (typeof mensaje !== 'string' || !mensaje.trim() || mensaje.length > 4000) {
      throw new ErrorApi(422, 'datos_invalidos', '"mensaje" debe ser un texto de hasta 4000 caracteres');
    }
    if (!p.confirmada) throw new ErrorApi(409, 'ficha_sin_confirmar', 'Primero confirma la ficha del proyecto');
    await cobrarCuota(almacen);
    const signal = AbortSignal.timeout(PLAZO_MS);
    try {
      const { cambios, preguntas, evidencia } = await ia.interpretar(mensaje, p.ficha, signal);
      return [200, { version: p.version, aplicado: false, cambios, preguntas, evidencia }];
    } catch (e) {
      if (e instanceof ErrorApi) throw e;
      console.error(JSON.stringify({ id: p.id, error: e.name, mensaje: e.message }));
      if (signal.aborted) throw new ErrorApi(504, 'ia_lenta', 'La IA tardó demasiado. Intenta de nuevo');
      if (e.name === 'ThrottlingException') throw new ErrorApi(503, 'ia_ocupada', 'La IA está ocupada. Intenta en un momento');
      throw new ErrorApi(502, 'ia_no_disponible', 'No se pudo consultar la IA');
    }
  },
});
