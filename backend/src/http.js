import { createHash, timingSafeEqual } from 'node:crypto';

export class ErrorApi extends Error {
  constructor(estado, codigo, mensaje, detalles) {
    super(mensaje);
    Object.assign(this, { estado, codigo, detalles });
  }
}

export const LIMITE_CUERPO = 64 * 1024;
export const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const hashDe = (token) => createHash('sha256').update(token).digest('hex');

export function leerCuerpo(evento, limite = LIMITE_CUERPO) {
  const crudo = evento.body ?? '';
  const bytes = Buffer.byteLength(crudo, evento.isBase64Encoded ? 'base64' : 'utf8');
  if (bytes > limite) throw new ErrorApi(413, 'cuerpo_muy_grande', `El cuerpo supera el límite de ${limite} bytes`);
  let datos;
  try {
    datos = JSON.parse(evento.isBase64Encoded ? Buffer.from(crudo, 'base64').toString('utf8') : crudo);
  } catch {
    throw new ErrorApi(400, 'json_invalido', 'El cuerpo no es JSON válido');
  }
  if (!esObjeto(datos)) throw new ErrorApi(400, 'json_invalido', 'El cuerpo debe ser un objeto JSON');
  return datos;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Devuelve el proyecto si el token corresponde. Un token errado y un proyecto inexistente responden igual. */
export async function autorizar(evento, almacen) {
  const token = /^Bearer ([\w-]{20,100})$/.exec(evento.headers?.authorization ?? '')?.[1];
  if (!token) throw new ErrorApi(401, 'sin_token', 'Falta el encabezado Authorization: Bearer <token del proyecto>');
  const id = evento.pathParameters?.id ?? '';
  const proyecto = UUID.test(id) ? await almacen.leer(id) : undefined;
  const esperado = Buffer.from(proyecto?.tokenHash ?? hashDe(''), 'hex');
  if (!timingSafeEqual(Buffer.from(hashDe(token), 'hex'), esperado) || !proyecto) {
    throw new ErrorApi(404, 'no_encontrado', 'El proyecto no existe o el token no corresponde');
  }
  return proyecto;
}

export async function cobrarCuota(almacen) {
  if (!await almacen.consumirCuota()) {
    throw new ErrorApi(429, 'cuota_diaria', 'La demo llegó a su límite diario de uso de IA. Intenta mañana');
  }
}

/** Convierte {ruta: async (evento) => [estado, cuerpo]} en un manejador de API Gateway (HTTP API, formato 2.0). */
export const manejar = (rutas) => async (evento) => {
  const solicitud = evento.requestContext?.requestId;
  const responder = (statusCode, cuerpo) => ({
    statusCode,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    body: JSON.stringify(cuerpo),
  });
  try {
    const ruta = Object.hasOwn(rutas, evento.routeKey) && rutas[evento.routeKey];
    if (!ruta) throw new ErrorApi(404, 'ruta_desconocida', 'La ruta no existe');
    return responder(...await ruta(evento));
  } catch (e) {
    const conocido = e instanceof ErrorApi;
    if (!conocido) console.error(JSON.stringify({ solicitud, ruta: evento.routeKey, error: e.name, mensaje: e.message }));
    const { estado, codigo, message: mensaje, detalles } = conocido
      ? e : { estado: 500, codigo: 'error_interno', message: 'Ocurrió un error. Intenta de nuevo' };
    return responder(estado, { error: { codigo, mensaje, detalles, solicitud } });
  }
};
