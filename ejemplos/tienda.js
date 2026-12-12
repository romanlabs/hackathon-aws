// Proyecto ficticio para pruebas y demo.
export const ficha = {
  datos: {
    cliente: { valor: 'Café La Montaña' },
    plazo: { valor: 8, unidad: 'semanas' },
    revisiones: { valor: null, unidad: 'rondas' },
  },
  modulos: {
    tienda: { nombre: 'tienda en línea', precio: 7000000 },
    app: { nombre: 'app móvil', precio: 5000000, alias: ['aplicación móvil'] },
  },
  funciones: {
    catalogo: { nombre: 'catálogo de productos', requiere: ['modulo.tienda'] },
    push: { nombre: 'notificaciones push', requiere: ['modulo.app'] },
    campanas: { nombre: 'campañas automáticas', requiere: ['funcion.push'] },
  },
};

export const secciones = [
  { id: 'p-presentacion', documento: 'propuesta', titulo: 'Presentación', plantilla: 'Gracias por considerar nuestro equipo para este proyecto.' },
  { id: 'p-solucion', documento: 'propuesta', titulo: 'Solución', depende: ['modulos'], plantilla: 'Construiremos {{modulo.tienda}} y {{modulo.app}} para {{cliente}}.' },
  { id: 'p-inversion', documento: 'propuesta', titulo: 'Inversión', plantilla: 'La inversión total es de {{total}}.' },
  { id: 'p-plazo', documento: 'propuesta', titulo: 'Tiempo', plantilla: 'La entrega se hará en {{plazo}}.' },
  { id: 'a-incluye', documento: 'alcance', titulo: 'Qué incluye', depende: ['modulos', 'funciones'], plantilla: 'Incluye {{funcion.catalogo}}, {{funcion.push}} y {{funcion.campanas}}.' },
  { id: 'a-plazo', documento: 'alcance', titulo: 'Plazo', plantilla: 'El trabajo dura {{plazo}} desde la firma.' },
  { id: 'a-cambios', documento: 'alcance', titulo: 'Revisiones', plantilla: 'Revisiones incluidas: {{revisiones}}.' },
];

export const pagos = { nombre: 'pagos con tarjeta', precio: 3000000, requiere: ['modulo.tienda'] };
