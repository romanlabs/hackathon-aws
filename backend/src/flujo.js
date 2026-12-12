// Pasos de Step Functions que leen y escriben el proyecto. No llaman a la IA.
import { cambiarFicha, planificar } from '../../src/nucleo.js';
import { porRedactar } from './secciones.js';
import { revisarSeccion } from './validar.js';

export const crearEstado = (almacen) => {
  const cargar = async ({ id, trabajo }) => {
    const p = await almacen.leer(id);
    if (p?.trabajo !== trabajo) throw new Error('El trabajo ya no es el vigente');
    return p;
  };
  const guardar = async (p, campos) => {
    if (!await almacen.actualizar(p.id, campos, { trabajo: p.trabajo, version: p.version })) throw new Error('El proyecto cambió durante el proceso');
    return { id: p.id, estado: campos.estado };
  };
  const pasos = {
    async validar(datos) {
      const p = await cargar(datos);
      const plan = planificar(p.ficha, p.secciones, p.pendientes);
      if (plan.conflictos.length) throw new Error('La ficha tiene conflictos');
      return { ficha: plan.fichaNueva, fichaAnterior: p.ficha, secciones: porRedactar(p.secciones, plan) };
    },
    async guardar(datos) {
      if (!datos.resultados.every((r) => r.aprobada)) throw new Error('Hay secciones rechazadas por el revisor');
      const p = await cargar(datos);
      const textos = new Map(datos.resultados.map((r) => [r.id, r.plantilla]));
      return guardar(p, {
        ficha: cambiarFicha(p.ficha, p.pendientes), version: p.version + 1, estado: 'listo', pendientes: [], fallos: [],
        secciones: p.secciones.map((s) => (textos.has(s.id) ? { ...s, plantilla: textos.get(s.id) } : s)),
      });
    },
    async guardarLectura(datos) {
      const p = await cargar(datos);
      const { propuesta, preguntas, origenes } = datos.lectura;
      return guardar(p, { propuesta, preguntas, origenes, estado: 'por_confirmar', version: p.version + 1 });
    },
    // La ficha y los textos vigentes no cambian: un fallo deja todo como estaba.
    async fallar(datos) {
      const p = await cargar(datos);
      const fallos = (datos.resultados ?? []).filter((r) => !r.aprobada).map(({ id, problemas }) => ({ id, problemas }));
      return guardar(p, { estado: 'error', fallos });
    },
  };
  return ({ paso, datos }) => pasos[paso](datos);
};

/** Revisor sin IA. Recibe un elemento del Map y decide si el texto pasa. */
export function revisarPaso({ seccion, ficha, fichaAnterior, plantilla, revision }) {
  const problemas = revisarSeccion(seccion, plantilla, ficha, fichaAnterior).slice(0, 20);
  return { id: seccion.id, plantilla, problemas, aprobada: !problemas.length, intento: revision.intento + 1 };
}
