// Servidor local solo para desarrollo. Publica web/, src/ y el lector de PDF.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';

const TIPOS = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.pdf': 'application/pdf' };
const RAICES = [['/src/', '../src/'], ['/vendor/pdfjs/', '../node_modules/pdfjs-dist/build/'], ['/', './']];
const puerto = Number(process.env.PORT) || 4173;

createServer(async (req, res) => {
  const ruta = new URL(req.url, 'http://localhost').pathname.replace(/\/$/, '/index.html');
  const [prefijo, carpeta] = RAICES.find(([p]) => ruta.startsWith(p));
  const tipo = TIPOS[extname(ruta)];
  const base = new URL(carpeta, import.meta.url);
  const archivo = new URL(`./${ruta.slice(prefijo.length)}`, base);
  if (!tipo || /%2f|%5c/i.test(ruta) || !archivo.href.startsWith(base.href)) return res.writeHead(404).end('No existe');
  try {
    const cuerpo = await readFile(archivo);
    res.writeHead(200, { 'Content-Type': `${tipo}; charset=utf-8`, 'Cache-Control': 'no-store' }).end(cuerpo);
  } catch {
    res.writeHead(404).end('No existe');
  }
}).listen(puerto, '127.0.0.1', () => console.log(`Abre http://localhost:${puerto}`));
