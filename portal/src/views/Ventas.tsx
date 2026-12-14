import { useEffect, useState } from 'react'
import { MODO, ventasGuardadasDemo } from '../lib/api'
import { fechaLarga, hoyColombia, pesos } from '../lib/plan'
import type { Plato, Venta } from '../lib/types'

interface Props {
  platos: Plato[]
  guardar: (fecha: string, items: Venta[]) => Promise<void>
}

// Unidades vendidas por plato: se escriben como texto para dejar vacío lo que no se vendió o no se sabe.
type Campos = Record<string, string>

const inicial = (fecha: string): Campos =>
  MODO === 'demo' ? Object.fromEntries([...ventasGuardadasDemo(fecha)].map(([id, u]) => [id, String(u)])) : {}

export default function Ventas({ platos, guardar }: Props) {
  const hoy = hoyColombia()
  const [fecha, setFecha] = useState(hoy)
  const [campos, setCampos] = useState<Campos>(() => inicial(hoy))
  const [guardado, setGuardado] = useState<Campos>(() => inicial(hoy))
  const [estado, setEstado] = useState<'' | 'guardando' | 'guardado' | string>('')
  useEffect(() => { const c = inicial(fecha); setCampos(c); setGuardado(c); setEstado('') }, [fecha])

  const valor = (s: string | undefined) => (s === undefined || s.trim() === '' ? null : Number(s))
  const invalidos = platos.filter((p) => {
    const v = valor(campos[p.id])
    return v !== null && (!Number.isInteger(v) || v < 0 || v > 100000)
  })
  const items: Venta[] = platos
    .map((p) => ({ plato_id: p.id, unidades: valor(campos[p.id]) }))
    .filter((v): v is Venta => v.unidades !== null)
  const cambiado = JSON.stringify(campos) !== JSON.stringify(guardado)
  const total = items.reduce((s, v) => s + v.unidades * (platos.find((p) => p.id === v.plato_id)?.precio ?? 0), 0)

  const onGuardar = async () => {
    setEstado('guardando')
    try {
      await guardar(fecha, items)
      setGuardado(campos)
      setEstado('guardado')
    } catch (e) {
      setEstado((e as Error).message)
    }
  }

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Ventas del día</h1>
          <p>Anota cuántas porciones vendiste de cada plato al cerrar. Con estas ventas PreB aprende tu restaurante.</p>
        </div>
      </div>

      <section className="tarjeta">
        <div className="fila" style={{ justifyContent: 'space-between' }}>
          <h2>{fechaLarga(fecha)}</h2>
          <label className="fila peq suave" style={{ gap: 8 }}>
            Fecha
            <input type="date" className="celda" value={fecha} max={hoy} style={{ width: 'auto', textAlign: 'left' }}
              onChange={(e) => e.target.value && setFecha(e.target.value)} />
          </label>
        </div>
        {platos.length === 0 ? (
          <div className="vacio"><b>Aún no hay platos</b>Crea tus platos en Inventario y recetas para registrar sus ventas.</div>
        ) : (
          <table className="mt apilada">
            <thead>
              <tr><th>Plato</th><th className="der">Porciones vendidas</th></tr>
            </thead>
            <tbody>
              {platos.map((p) => (
                <tr key={p.id}>
                  <td>{p.nombre}<div className="motivos">{p.categoria} · {pesos(p.precio)}</div></td>
                  <td className="der" data-label="Porciones vendidas">
                    <input className="celda num" inputMode="numeric" aria-label={`Porciones vendidas de ${p.nombre}`}
                      aria-invalid={invalidos.includes(p) || undefined} style={{ width: 88 }} placeholder="—"
                      value={campos[p.id] ?? ''}
                      onChange={(e) => { setCampos((c) => ({ ...c, [p.id]: e.target.value })); setEstado('') }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="fila acciones-tarjeta" role="status" aria-live="polite">
          <button className="boton" disabled={!items.length || !cambiado || invalidos.length > 0 || estado === 'guardando'} onClick={onGuardar}>
            {estado === 'guardando' ? 'Guardando…' : 'Guardar ventas'}
          </button>
          {estado === 'guardado' && !cambiado && <span className="chip verde">Guardadas {items.length} ventas · {pesos(total)}</span>}
          {invalidos.length > 0 && <span className="chip rojo">Usa números enteros: {invalidos.map((p) => p.nombre).join(', ')}</span>}
          {estado && !['guardando', 'guardado'].includes(estado) && <span className="chip rojo">No se pudo guardar: {estado}</span>}
          {!items.length && <span className="peq suave">Deja vacío lo que no sepas; escribe 0 si no se vendió.</span>}
          {cambiado && items.length > 0 && invalidos.length === 0 && estado !== 'guardando' && <span className="peq suave">Cambios sin guardar</span>}
        </div>
      </section>
    </>
  )
}
