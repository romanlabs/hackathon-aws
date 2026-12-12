// Documentos base. Las secciones con `depende` las redacta la IA; el resto son plantillas fijas.
export const seccionesBase = () => [
  { id: 'p-solucion', documento: 'Propuesta', titulo: 'Solución', depende: ['modulos'], plantilla: '' },
  { id: 'p-inversion', documento: 'Propuesta', titulo: 'Inversión', plantilla: 'La inversión total es de {{total}}.' },
  { id: 'p-plazo', documento: 'Propuesta', titulo: 'Entrega', plantilla: 'Plazo de entrega del proyecto: {{plazo}}.' },
  { id: 'a-incluye', documento: 'Alcance', titulo: 'Qué incluye', depende: ['funciones'], plantilla: '' },
  { id: 'a-plazo', documento: 'Alcance', titulo: 'Duración', plantilla: 'Duración del trabajo desde la firma: {{plazo}}.' },
  { id: 'a-soporte', documento: 'Alcance', titulo: 'Comunicación', plantilla: 'Cada avance se presenta antes de continuar con el siguiente.' },
];

/** Secciones que hay que redactar: las que el núcleo marca y las que aún no tienen texto. */
export const porRedactar = (secciones, plan) =>
  secciones.filter((s) => !s.plantilla || plan.reescribir.includes(s.id));
