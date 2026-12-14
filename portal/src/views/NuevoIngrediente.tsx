import { useState } from 'react'
import type { Ingrediente, IngredienteNuevo, Unidad } from '../lib/types'
import Selector from '../components/Selector'

interface Props {
  crear: (n: IngredienteNuevo) => Promise<Ingrediente>
  cerrar: () => void
}

const num = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(',', '.')))
const grande = (u: Unidad) => (u === 'g' ? 'kg' : u === 'ml' ? 'L' : 'und')
const costoPor = (u: Unidad) => (u === 'g' ? 'kg' : u === 'ml' ? 'litro' : 'unidad')
// Se escribe en kg, L o unidades, como en la tabla; se guarda en g, ml o und.
const factor = (u: Unidad) => (u === 'und' ? 1 : 1000)

export default function NuevoIngrediente({ crear, cerrar }: Props) {
  const [nombre, setNombre] = useState('')
  const [unidad, setUnidad] = useState<Unidad>('g')
  const [costo, setCosto] = useState('')
  const [stock, setStock] = useState('0')
  const [minima, setMinima] = useState('1')
  const [vence, setVence] = useState('7')
  const [estado, setEstado] = useState<'' | 'guardando' | string>('')
  const [creado, setCreado] = useState<string | null>(null)

  const errores: string[] = []
  if (!nombre.trim()) errores.push('el nombre')
  if (!(num(costo) >= 0)) errores.push('el costo')
  if (!(num(stock) >= 0)) errores.push('lo que tienes')
  if (!(num(minima) > 0)) errores.push('de a cuánto se compra')
  if (!(num(vence) >= 0)) errores.push('los días que dura')

  const onCrear = async () => {
    setEstado('guardando')
    try {
      const i = await crear({
        nombre: nombre.trim(), unidad, costo: Math.round(num(costo)),
        stock: Math.round(num(stock) * factor(unidad)), compra_minima: Math.round(num(minima) * factor(unidad)) || 1,
        vence_en_dias: Math.round(num(vence)),
      })
      setCreado(i.nombre)
      setEstado('')
      setNombre(''); setCosto(''); setStock('0')
    } catch (e) {
      setEstado((e as Error).message)
    }
  }

  return (
    <div className="formulario mt" role="group" aria-label="Nuevo ingrediente">
      <div className="campos">
        <label>Nombre<input className="celda" value={nombre} maxLength={80} autoFocus onChange={(e) => { setNombre(e.target.value); setCreado(null) }} placeholder="Aguacate" /></label>
        <label>Se mide en
          <Selector value={unidad} onChange={(v) => setUnidad(v as Unidad)}
            opciones={[{ value: 'g', label: 'kilos' }, { value: 'ml', label: 'litros' }, { value: 'und', label: 'unidades' }]} />
        </label>
        <label>Costo por {costoPor(unidad)} ($)<input className="celda num" inputMode="numeric" value={costo} onChange={(e) => setCosto(e.target.value)} placeholder="8000" /></label>
        <label>Tienes ({grande(unidad)})<input className="celda num" inputMode="decimal" value={stock} onChange={(e) => setStock(e.target.value)} /></label>
        <label>Se compra de a ({grande(unidad)})<input className="celda num" inputMode="decimal" value={minima} onChange={(e) => setMinima(e.target.value)} /></label>
        <label>Dura (días)<input className="celda num" inputMode="numeric" value={vence} onChange={(e) => setVence(e.target.value)} /></label>
      </div>
      <p className="peq suave">Para que PreB lo pida en la lista de compras, úsalo en la receta de algún plato.</p>
      <div className="fila acciones-tarjeta" role="status" aria-live="polite">
        <button className="boton" disabled={errores.length > 0 || estado === 'guardando'} onClick={onCrear}>
          {estado === 'guardando' ? 'Agregando…' : 'Agregar ingrediente'}
        </button>
        <button className="boton secundario" onClick={cerrar}>Cerrar</button>
        {creado && !estado && <span className="chip verde">{creado} agregado al inventario</span>}
        {estado && estado !== 'guardando' && <span className="chip rojo">No se pudo agregar: {estado}</span>}
        {errores.length > 0 && !estado && !creado && nombre && <span className="peq suave">Falta {errores.slice(0, 3).join(', ')}</span>}
      </div>
    </div>
  )
}
