// Extrae el texto de un PDF dentro del navegador: el archivo no se envía a ningún servidor.
const MB = 1024 * 1024;
const LIMITES = { bytes: 10 * MB, paginas: 30 };

async function cargar() {
  if (typeof window === 'undefined') return import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdfjs = await import('/vendor/pdfjs/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.mjs';
  return pdfjs;
}

/** Une en una sola línea los trozos que están a la misma altura: así una fila de tabla conserva su precio. */
function lineas(items) {
  const filas = [];
  for (const it of items) {
    if (!it.str?.trim()) continue;
    const [x, y, alto] = [it.transform[4], it.transform[5], it.height || 10];
    const fila = filas.find((f) => Math.abs(f.y - y) < alto * 0.5);
    if (fila) fila.trozos.push([x, it.str, it.width]);
    else filas.push({ y, trozos: [[x, it.str, it.width]] });
  }
  return filas.sort((a, b) => b.y - a.y).map((f) => {
    let fin = null;
    return f.trozos.sort((a, b) => a[0] - b[0]).map(([x, s, ancho]) => {
      const espacio = fin !== null && x - fin > 1 ? ' ' : '';
      fin = x + ancho;
      return espacio + s;
    }).join('');
  });
}

export async function leerPdf(datos) {
  if (datos.byteLength > LIMITES.bytes) throw new Error('El PDF pesa más de 10 MB.');
  const inicio = new TextDecoder('latin1').decode(new Uint8Array(datos, 0, Math.min(1024, datos.byteLength)));
  if (!inicio.includes('%PDF-')) throw new Error('El archivo no es un PDF.');
  const { getDocument } = await cargar();
  const tarea = getDocument({ data: new Uint8Array(datos), isEvalSupported: false, verbosity: 0 });
  try {
    const pdf = await tarea.promise;
    if (pdf.numPages > LIMITES.paginas) throw new Error(`El PDF tiene más de ${LIMITES.paginas} páginas.`);
    const texto = [];
    for (let i = 1; i <= pdf.numPages; i++) texto.push(...lineas((await (await pdf.getPage(i)).getTextContent()).items));
    if (!texto.join('').trim()) throw new Error('El PDF no tiene texto: parece escaneado. Copia y pega la cotización.');
    return { texto: texto.join('\n'), paginas: pdf.numPages };
  } catch (error) {
    if (error.name === 'PasswordException') throw new Error('El PDF tiene contraseña. Guarda una copia sin ella.');
    if (error.name === 'InvalidPDFException') throw new Error('El PDF está dañado.');
    throw error;
  } finally {
    await tarea.destroy();
  }
}
