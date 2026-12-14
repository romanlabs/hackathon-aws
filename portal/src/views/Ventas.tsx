import { useEffect, useState } from 'react'
import { MODO, ventasGuardadasDemo } from '../lib/api'
import { fechaLarga, hoyColombia, pesos } from '../lib/plan'
import type { Aprendido, Plato, Venta } from '../lib/types'

interface Props {
  platos: Plato[]
  guardar: (fecha: string, items: Venta[], lluvia: boolean, diaRaro: string | null) => Promise<{ aprendizaje: Aprendido[]; dia_raro?: string }>
}

const MOTIVOS_RARO = ['Paro o protesta', 'Partido o evento', 'Cerré temprano', 'Corte de luz o agua', 'Otro']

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
  const [llovio, setLlovio] = useState(false)
  const [raro, setRaro] = useState<string | null>(null)
  const [aprendido, setAprendido] = useState<Aprendido[]>([])
  useEffect(() => { const c = inicial(fecha); setCampos(c); setGuardado(c); setEstado(''); setAprendido([]); setRaro(null); setLlovio(false) }, [fecha])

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
      const r = await guardar(fecha, items, llovio, raro)
      setAprendido(r.aprendizaje)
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
          <p>Al cerrar, anota cuántas porciones vendiste de cada plato. Con eso PreB aprende cómo se vende en tu restaurante.</p>
        </div>
      </div>

      <section className="tarjeta">
        <div className="fila" style={{ justifyContent: 'space-between' }}>
          <h2>{fechaLarga(fecha)}</h2>
          <input type="date" className="celda" aria-label="Cambiar el día" value={fecha} max={hoy} style={{ width: 'auto', textAlign: 'left' }}
            onChange={(e) => e.target.value && setFecha(e.target.value)} />
        </div>

        <div className="como-fue" role="group" aria-label="Cómo fue el día">
          <div className="fila" style={{ gap: 8 }}>
            <button className="interruptor" role="switch" aria-checked={llovio} onClick={() => { setLlovio((v) => !v); setEstado('') }}>
              Llovió<span className="pista" aria-hidden="true" />
            </button>
            <button className="interruptor" role="switch" aria-checked={raro !== null} onClick={() => { setRaro((v) => (v === null ? MOTIVOS_RARO[0] : null)); setEstado('') }}>
              Pasó algo fuera de lo normal<span className="pista" aria-hidden="true" />
            </button>
            {raro !== null && (
              <select className="celda" aria-label="Qué pasó" value={raro} style={{ width: 'auto' }}
                onChange={(e) => { setRaro(e.target.value); setEstado('') }}>
                {MOTIVOS_RARO.map((m) => <option key={m}>{m}</option>)}
              </select>
            )}
          </div>
          <p className="peq suave">
            {raro !== null
              ? 'PreB guardará estas ventas, pero no aprenderá de ellas: algo así no se repite cada semana y dañaría el pronóstico.'
              : 'Si llovió, PreB lo tiene en cuenta al aprender. Marca lo fuera de lo normal (un paro, un partido, un corte de luz) para que no lo tome como costumbre.'}
          </p>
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

      {estado === 'guardado' && !cambiado && raro !== null && (
        <p className="pie-seccion">Ventas guardadas. PreB no aprendió de este día porque pasó algo fuera de lo normal ({raro.toLowerCase()}).</p>
      )}
      {estado === 'guardado' && aprendido.length > 0 && (
        <>
          <h2 className="cab-seccion">Lo que PreB aprendió</h2>
          <section className="tarjeta lista">
            <ul className="aprendido">
              {aprendido.map((a) => {
                const p = platos.find((x) => x.id === a.plato_id)
                const cambio = Math.round((a.ajuste - 1) * 100)
                return (
                  <li key={a.plato_id}>
                    <div className="texto">
                      <span className="que">{p?.nombre ?? a.plato_id}</span>
                      <span className="por">Vendiste {a.vendidas}, PreB esperaba {a.pronostico} · {a.dias} {a.dias === 1 ? 'día' : 'días'} de ventas</span>
                    </div>
                    <span className={cambio > 0 ? 'chip verde' : cambio < 0 ? 'chip naranja' : 'chip'}>
                      {cambio === 0 ? 'Sin cambio' : `${cambio > 0 ? '+' : '−'}${Math.abs(cambio)}% en adelante`}
                    </span>
                  </li>
                )
              })}
            </ul>
          </section>
          <p className="pie-seccion">Cada venta corrige el pronóstico de ese plato, más para el mismo día de la semana y más lo reciente. Un solo día mueve poco el pronóstico.</p>
        </>
      )}
    </>
  )
}
