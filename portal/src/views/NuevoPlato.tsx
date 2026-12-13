import { useState } from 'react'
import { CATEGORIAS } from '../lib/types'
import type { Ingrediente, LineaNueva, Plato, PlatoNuevo, Unidad } from '../lib/types'

interface Props {
  inventario: Ingrediente[]
  crear: (p: PlatoNuevo) => Promise<Plato>
  cerrar: () => void
}

const NUEVO = '__nuevo__'

// Una línea del formulario: un ingrediente del inventario o uno nuevo, y la cantidad por porción.
// Las cantidades se escriben en g, ml o unidades, como en la receta.
interface Linea {
  ingrediente_id: string // id del inventario, NUEVO o '' sin elegir
  cantidad: string
  nombre: string
  unidad: Unidad
  costo: string
  compra_minima: string
  stock: string
}

const vacia = (): Linea => ({ ingrediente_id: '', cantidad: '', nombre: '', unidad: 'g', costo: '', compra_minima: '1000', stock: '0' })
const num = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(',', '.')))
const etiquetaUnidad = (u: Unidad) => (u === 'und' ? 'und' : u)
const costoPor = (u: Unidad) => (u === 'g' ? 'kg' : u === 'ml' ? 'litro' : 'unidad')

export default function NuevoPlato({ inventario, crear, cerrar }: Props) {
  const [nombre, setNombre] = useState('')
  const [categoria, setCategoria] = useState<Plato['categoria']>('Plato fuerte')
  const [precio, setPrecio] = useState('')
  const [estimada, setEstimada] = useState('')
  const [lineas, setLineas] = useState<Linea[]>([vacia()])
  const [estado, setEstado] = useState<'' | 'guardando' | string>('')
  const [creado, setCreado] = useState<string | null>(null)

  const cambia = (i: number, campo: keyof Linea, v: string) =>
    setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, [campo]: v } : l)))
  const unidadDe = (l: Linea): Unidad =>
    l.ingrediente_id === NUEVO ? l.unidad : inventario.find((x) => x.id === l.ingrediente_id)?.unidad ?? 'g'

  // Mismas reglas que valida POST /dishes; aquí solo para avisar antes de enviar.
  const errores: string[] = []
  if (!nombre.trim()) errores.push('el nombre')
  if (!(num(precio) >= 0)) errores.push('el precio')
  if (!(num(estimada) >= 0)) errores.push('la venta diaria estimada')
  lineas.forEach((l, i) => {
    if (!l.ingrediente_id) errores.push(`el ingrediente ${i + 1}`)
    if (!(num(l.cantidad) > 0)) errores.push(`la cantidad del ingrediente ${i + 1}`)
    if (l.ingrediente_id === NUEVO && (!l.nombre.trim() || !(num(l.costo) >= 0) || !(num(l.compra_minima) > 0) || !(num(l.stock) >= 0))) {
      errores.push(`los datos del ingrediente nuevo ${i + 1}`)
    }
  })
  const repetidos = lineas.filter((l, i) => l.ingrediente_id && l.ingrediente_id !== NUEVO
    && lineas.findIndex((x) => x.ingrediente_id === l.ingrediente_id) !== i)
  if (repetidos.length) errores.push('ingredientes repetidos')

  const onCrear = async () => {
    setEstado('guardando')
    const receta: LineaNueva[] = lineas.map((l) => (l.ingrediente_id === NUEVO
      ? { nuevo: { nombre: l.nombre.trim(), unidad: l.unidad, costo: num(l.costo), compra_minima: num(l.compra_minima), stock: num(l.stock), vence_en_dias: 99 }, cantidad: num(l.cantidad) }
      : { ingrediente_id: l.ingrediente_id, cantidad: num(l.cantidad) }))
    try {
      const p = await crear({ nombre: nombre.trim(), categoria, precio: num(precio), venta_estimada: num(estimada), receta })
      setCreado(p.nombre)
      setEstado('')
      setNombre(''); setPrecio(''); setEstimada(''); setLineas([vacia()])
    } catch (e) {
      setEstado((e as Error).message)
    }
  }

  return (
    <div className="formulario mt" role="group" aria-label="Nuevo plato">
      <div className="campos">
        <label>Nombre<input className="celda" value={nombre} maxLength={80} onChange={(e) => { setNombre(e.target.value); setCreado(null) }} placeholder="Ajiaco santafereño" /></label>
        <label>Categoría
          <select className="celda" value={categoria} onChange={(e) => setCategoria(e.target.value as Plato['categoria'])}>
            {CATEGORIAS.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label>Precio ($)<input className="celda num" inputMode="numeric" value={precio} onChange={(e) => setPrecio(e.target.value)} placeholder="22000" /></label>
        <label>Venta diaria estimada<input className="celda num" inputMode="numeric" value={estimada} onChange={(e) => setEstimada(e.target.value)} placeholder="12" /></label>
      </div>
      <p className="peq suave">Porciones en un jueves normal. Hasta tener 14 días de ventas, PreB pronostica con este número y le aplica el día, la lluvia, el festivo y la quincena como a los platos de su categoría.</p>

      <h3 className="peq">Ingredientes por porción</h3>
      {lineas.map((l, i) => (
        <div key={i} className="linea-receta">
          <div className="campos">
            <label>Ingrediente
              <select className="celda" value={l.ingrediente_id} onChange={(e) => cambia(i, 'ingrediente_id', e.target.value)}>
                <option value="">Elige…</option>
                {inventario.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
                <option value={NUEVO}>+ Ingrediente nuevo</option>
              </select>
            </label>
            <label>Cantidad ({etiquetaUnidad(unidadDe(l))})
              <input className="celda num" inputMode="decimal" value={l.cantidad} onChange={(e) => cambia(i, 'cantidad', e.target.value)} placeholder="250" />
            </label>
            {lineas.length > 1 && (
              <button className="boton secundario quitar" aria-label={`Quitar ingrediente ${i + 1}`}
                onClick={() => setLineas((ls) => ls.filter((_, j) => j !== i))}>Quitar</button>
            )}
          </div>
          {l.ingrediente_id === NUEVO && (
            <div className="campos subtabla">
              <label>Nombre<input className="celda" value={l.nombre} maxLength={80} onChange={(e) => cambia(i, 'nombre', e.target.value)} placeholder="Guascas" /></label>
              <label>Unidad
                <select className="celda" value={l.unidad} onChange={(e) => cambia(i, 'unidad', e.target.value)}>
                  <option value="g">gramos</option><option value="ml">mililitros</option><option value="und">unidades</option>
                </select>
              </label>
              <label>Costo por {costoPor(l.unidad)} ($)<input className="celda num" inputMode="numeric" value={l.costo} onChange={(e) => cambia(i, 'costo', e.target.value)} /></label>
              <label>Se compra de a ({etiquetaUnidad(l.unidad)})<input className="celda num" inputMode="decimal" value={l.compra_minima} onChange={(e) => cambia(i, 'compra_minima', e.target.value)} /></label>
              <label>Tienes ({etiquetaUnidad(l.unidad)})<input className="celda num" inputMode="decimal" value={l.stock} onChange={(e) => cambia(i, 'stock', e.target.value)} /></label>
            </div>
          )}
        </div>
      ))}
      <button className="boton secundario" onClick={() => setLineas((ls) => [...ls, vacia()])}>Agregar ingrediente</button>

      <div className="fila acciones-tarjeta" role="status" aria-live="polite">
        <button className="boton" disabled={errores.length > 0 || estado === 'guardando'} onClick={onCrear}>
          {estado === 'guardando' ? 'Creando…' : 'Crear plato'}
        </button>
        <button className="boton secundario" onClick={cerrar}>Cerrar</button>
        {creado && !estado && <span className="chip verde">{creado} creado: ya está en el Panel del día</span>}
        {estado && estado !== 'guardando' && <span className="chip rojo">No se pudo crear: {estado}</span>}
        {errores.length > 0 && !estado && !creado && <span className="peq suave">Falta {errores.slice(0, 3).join(', ')}</span>}
      </div>
    </div>
  )
}
