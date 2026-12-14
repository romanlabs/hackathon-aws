import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { DIAS_PARA_MODELO, cantidad, esNuevo, pesos } from '../lib/plan'
import type { Ingrediente, IngredienteNuevo, Plan, Plato, PlatoNuevo } from '../lib/types'
import NuevoIngrediente from './NuevoIngrediente'
import NuevoPlato from './NuevoPlato'

interface Props {
  platos: Plato[]
  inventario: Ingrediente[]
  plan: Plan | null
  guardar: (items: Ingrediente[]) => Promise<void>
  crearPlato: (p: PlatoNuevo) => Promise<Plato>
  crearIngrediente: (n: IngredienteNuevo) => Promise<Ingrediente>
}

// En la tabla el stock se edita en kg, L o unidades; internamente se guarda en g, ml o und.
const factor = (u: Ingrediente['unidad']) => (u === 'und' ? 1 : 1000)
const nombreUnidad = (u: Ingrediente['unidad']) => (u === 'g' ? 'kg' : u === 'ml' ? 'L' : 'und')

export default function Inventario({ platos, inventario, plan, guardar, crearPlato, crearIngrediente }: Props) {
  const [items, setItems] = useState<Ingrediente[]>(inventario)
  const [estado, setEstado] = useState<'' | 'guardando' | 'guardado' | string>('')
  const [abierto, setAbierto] = useState<string | null>(null)
  const [formulario, setFormulario] = useState(false)
  const [formIngrediente, setFormIngrediente] = useState(false)
  // Si el inventario cambia por fuera (por ejemplo, un plato nuevo trae ingredientes nuevos),
  // se conservan las ediciones que aún no se guardaron.
  const previo = useRef(inventario)
  useEffect(() => {
    setItems((xs) => inventario.map((i) => {
      const viejo = previo.current.find((v) => v.id === i.id)
      const editado = xs.find((x) => x.id === i.id)
      return viejo && editado && JSON.stringify(viejo) !== JSON.stringify(editado)
        ? { ...i, stock: editado.stock, vence_en_dias: editado.vence_en_dias, costo: editado.costo } : i
    }))
    previo.current = inventario
  }, [inventario])

  const ingPorId = useMemo(() => new Map(inventario.map((i) => [i.id, i])), [inventario])
  const comprarPorId = useMemo(() => new Map((plan?.compras ?? []).map((c) => [c.ingrediente_id, c])), [plan])
  const sobraPorId = useMemo(() => new Map((plan?.sobrantes ?? []).map((s) => [s.ingrediente_id, s])), [plan])
  const cambiado = JSON.stringify(items) !== JSON.stringify(inventario)

  const editar = (id: string, campo: 'stock' | 'vence_en_dias' | 'costo', valor: string) => {
    const n = Number(valor.replace(',', '.'))
    if (valor.trim() === '' || Number.isNaN(n) || n < 0) return
    setItems((xs) => xs.map((x) => (x.id === id
      ? { ...x, [campo]: campo === 'stock' ? Math.round(n * factor(x.unidad)) : Math.round(n) }
      : x)))
  }

  const onGuardar = async () => {
    setEstado('guardando')
    try {
      await guardar(items)
      setEstado('guardado')
    } catch (e) {
      setEstado((e as Error).message)
    }
  }

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Inventario y recetas</h1>
          <p>Actualiza lo que tienes y lo que te cuesta cada cosa. El plan de mañana se recalcula al guardar.</p>
        </div>
      </div>

      <div className="rejilla dos">
        <section className="tarjeta">
          <div className="fila" style={{ justifyContent: 'space-between' }}>
            <h2>Ingredientes</h2>
            {!formIngrediente && <button className="boton-mas" aria-label="Nuevo ingrediente" title="Nuevo ingrediente" onClick={() => setFormIngrediente(true)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg></button>}
          </div>
          {formIngrediente && <NuevoIngrediente crear={crearIngrediente} cerrar={() => setFormIngrediente(false)} />}
          {items.length === 0 ? (
            <div className="vacio"><b>Tu inventario está vacío</b>Agrega ingredientes para que PreB calcule qué comprar.</div>
          ) : (
          <table className="mt apilada">
            <thead>
              <tr><th>Ingrediente</th><th className="der">Tienes</th><th className="der">Costo ($)</th><th className="der">Dura (días)</th><th>Mañana</th></tr>
            </thead>
            <tbody>
              {items.map((i) => {
                const c = comprarPorId.get(i.id)
                const s = sobraPorId.get(i.id)
                return (
                  <tr key={i.id}>
                    <td>{i.nombre}</td>
                    <td className="der" data-label="Tienes">
                      <span className="fila" style={{ gap: 8, flexWrap: 'nowrap' }}>
                      <input className="celda num" inputMode="decimal" aria-label={`Stock de ${i.nombre}`} style={{ width: 64 }}
                        key={`${i.id}-${i.stock}`}
                        defaultValue={String(+(i.stock / factor(i.unidad)).toFixed(2)).replace('.', ',')}
                        onBlur={(e) => editar(i.id, 'stock', e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
                      <span className="peq suave">{nombreUnidad(i.unidad)}</span>
                      </span>
                    </td>
                    <td className="der" data-label="Costo">
                      <span className="fila" style={{ gap: 8, flexWrap: 'nowrap' }}>
                      <input className="celda num" inputMode="numeric" aria-label={`Costo de ${i.nombre} por ${nombreUnidad(i.unidad) === 'und' ? 'unidad' : nombreUnidad(i.unidad)}`}
                        key={`${i.id}-c${i.costo}`} title={pesos(i.costo)}
                        defaultValue={i.costo} style={{ width: 76 }}
                        onBlur={(e) => editar(i.id, 'costo', e.target.value.replace(/[.$\s]/g, ''))}
                        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
                      <span className="peq suave">/{nombreUnidad(i.unidad)}</span>
                      </span>
                    </td>
                    <td className="der" data-label="Dura (días)">
                      <input className="celda num" inputMode="numeric" aria-label={`Días de vida de ${i.nombre}`}
                        key={`${i.id}-v${i.vence_en_dias}`}
                        defaultValue={i.vence_en_dias} style={{ width: 52 }}
                        onBlur={(e) => editar(i.id, 'vence_en_dias', e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
                    </td>
                    <td data-label="Mañana">
                      {c && <span className="chip naranja">comprar {cantidad(c.comprar, i.unidad)}</span>}
                      {s && <span className="chip rojo">sobra {cantidad(s.sobra, i.unidad)}</span>}
                      {!c && !s && <span className="chip verde">alcanza</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          )}
          {items.length > 0 && (
            <div className="fila acciones-tarjeta" role="status" aria-live="polite">
              <button className="boton" disabled={!cambiado || estado === 'guardando'} onClick={onGuardar}>
                {estado === 'guardando' ? 'Guardando…' : 'Guardar inventario'}
              </button>
              <button className="boton secundario" disabled={!cambiado} onClick={() => setItems(inventario)}>Descartar</button>
              {cambiado && estado !== 'guardando' && <span className="chip naranja">Cambios sin guardar</span>}
              {estado === 'guardado' && !cambiado && <span className="chip verde">Guardado</span>}
              {estado && !['guardando', 'guardado'].includes(estado) && <span className="chip rojo">No se pudo guardar: {estado}</span>}
            </div>
          )}
        </section>

        <section className="tarjeta">
          <div className="fila" style={{ justifyContent: 'space-between' }}>
            <h2>Recetas</h2>
            {!formulario && <button className="boton-mas" aria-label="Nuevo plato" title="Nuevo plato" onClick={() => setFormulario(true)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg></button>}
          </div>
          {formulario && <NuevoPlato inventario={inventario} crear={crearPlato} cerrar={() => setFormulario(false)} />}
          {platos.length === 0 ? (
            <div className="vacio"><b>Aún no hay platos</b>Cuando cargues tus recetas aparecerán aquí.</div>
          ) : (
            <table>
              <tbody>
                {platos.map((p) => (
                  <Fragment key={p.id}>
                    <tr>
                      <td colSpan={2}>
                        <button className="fila-receta" aria-expanded={abierto === p.id}
                          onClick={() => setAbierto(abierto === p.id ? null : p.id)}>
                          <span><span style={{ fontWeight: 500 }}>{p.nombre}</span><span className="motivos" style={{ display: 'block' }}>{p.categoria} · {pesos(p.precio)}{esNuevo(p) && ` · nuevo: ${p.dias_con_venta ?? 0} de ${DIAS_PARA_MODELO} días de ventas`}</span></span>
                          <span className="chevron" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                    {abierto === p.id && (
                      <tr>
                        <td colSpan={2} style={{ paddingBottom: 0 }}>
                          <div className="subtabla">
                            <table>
                              <tbody>
                                {p.receta.map((l) => {
                                  const i = ingPorId.get(l.ingrediente_id)
                                  return (
                                    <tr key={l.ingrediente_id}>
                                      <td className="peq">{i?.nombre ?? l.ingrediente_id}</td>
                                      <td className="der peq num">{i ? (i.unidad === 'und' ? `${String(l.cantidad).replace('.', ',')} und` : cantidad(l.cantidad, i.unidad)) : l.cantidad}</td>
                                    </tr>
                                  )
                                })}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
          <p className="pie-seccion" style={{ margin: '12px 0 0' }}>Cada receta lleva solo la cantidad por porción de cada ingrediente, no la preparación.</p>
        </section>
      </div>
    </>
  )
}
