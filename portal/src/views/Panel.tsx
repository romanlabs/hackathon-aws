import { useMemo } from 'react'
import { RESTAURANTE } from '../data/demo'
import { cantidad, escenarioPorDefecto, fechaLarga, manana, pesos } from '../lib/plan'
import type { Accion, Escenario, Ingrediente, Plan, Plato } from '../lib/types'

const ICONO: Record<Accion['tipo'], string> = { comprar: '🛒', preparar: '🍲', promocionar: '⭐', alerta: '!' }

interface Props {
  plan: Plan | null
  anterior: Plan | null
  platos: Plato[]
  inventario: Ingrediente[]
  escenario: Escenario
  setEscenario: (e: Escenario) => void
}

function Delta({ ahora, antes, formato }: { ahora: number; antes?: number; formato: (n: number) => string }) {
  if (antes === undefined || antes === ahora) return <div className="delta">&nbsp;</div>
  const d = ahora - antes
  return (
    <div className="delta">
      <span className={d > 0 ? 'delta-sube' : 'delta-baja'}>{d > 0 ? '▲' : '▼'} {formato(Math.abs(d))}</span> frente al escenario anterior
    </div>
  )
}

export default function Panel({ plan, anterior, platos, inventario, escenario, setEscenario }: Props) {
  const platoPorId = useMemo(() => new Map(platos.map((p) => [p.id, p])), [platos])
  const ingPorId = useMemo(() => new Map(inventario.map((i) => [i.id, i])), [inventario])
  const antesPorPlato = useMemo(
    () => new Map((anterior?.pronostico ?? []).map((p) => [p.plato_id, p.unidades])),
    [anterior],
  )
  const accionesAntes = useMemo(
    () => new Set((anterior?.acciones ?? []).map((a) => a.que + a.cuanto)),
    [anterior],
  )

  if (!plan) return <p className="suave">Calculando el plan…</p>

  const maxUnidades = Math.max(...plan.pronostico.map((p) => p.unidades), 1)
  const cambia = (k: 'lluvia' | 'festivo' | 'quincena') => setEscenario({ ...escenario, [k]: !escenario[k] })
  const pronostico = [...plan.pronostico].sort((a, b) => b.unidades - a.unidades)

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Mañana, {fechaLarga(plan.escenario.fecha)}</h1>
          <p>{RESTAURANTE.nombre} · {RESTAURANTE.ciudad}. Qué comprar, cuánto preparar y qué promocionar.</p>
        </div>
        <div className="fila no-imprimir">
          <button className="boton secundario" onClick={() => window.print()}>Imprimir lista de compras</button>
        </div>
      </div>

      <div className="simulador" role="group" aria-label="Simular escenario">
        <span className="titulo">¿Y si…?</span>
        <input type="date" value={escenario.fecha} aria-label="Fecha"
          onChange={(e) => e.target.value && setEscenario(escenarioPorDefecto(e.target.value))} />
        <button className="interruptor" aria-pressed={escenario.lluvia} onClick={() => cambia('lluvia')}>
          <span className="punto" />llueve
        </button>
        <button className="interruptor" aria-pressed={escenario.festivo} onClick={() => cambia('festivo')}>
          <span className="punto" />es festivo
        </button>
        <button className="interruptor" aria-pressed={escenario.quincena} onClick={() => cambia('quincena')}>
          <span className="punto" />es quincena
        </button>
        <button className="restablecer" onClick={() => setEscenario(escenarioPorDefecto(manana()))}>restablecer</button>
      </div>

      <div className="kpis">
        <div className="tarjeta kpi">
          <div className="etiqueta">Porciones esperadas</div>
          <div className="valor num">{plan.totales.porciones}</div>
          <Delta ahora={plan.totales.porciones} antes={anterior?.totales.porciones} formato={(n) => `${n} porciones`} />
        </div>
        <div className="tarjeta kpi">
          <div className="etiqueta">Ventas esperadas</div>
          <div className="valor num">{pesos(plan.totales.ingresos)}</div>
          <Delta ahora={plan.totales.ingresos} antes={anterior?.totales.ingresos} formato={pesos} />
        </div>
        <div className="tarjeta kpi">
          <div className="etiqueta">Compras para mañana</div>
          <div className="valor num">{pesos(plan.totales.costo_compras)}</div>
          <Delta ahora={plan.totales.costo_compras} antes={anterior?.totales.costo_compras} formato={pesos} />
        </div>
      </div>

      <div className="rejilla dos">
        <section className="tarjeta">
          <h2>Mañana, haz esto</h2>
          <div className="acciones">
            {plan.acciones.length === 0 && <p className="suave">Todo en orden: el inventario alcanza y nada se va a dañar.</p>}
            {plan.acciones.map((a) => (
              <div key={a.que + a.cuanto}
                className={`accion ${a.tipo} ${anterior && !accionesAntes.has(a.que + a.cuanto) ? 'nueva' : ''}`}>
                <div className="icono" aria-hidden>{ICONO[a.tipo]}</div>
                <div>
                  <div className="que">{a.que}</div>
                  <div className="por">{a.por_que}</div>
                </div>
                <div className="cuanto num">{a.cuanto}</div>
              </div>
            ))}
          </div>
          <div className="firma">
            Las cantidades las calcula PreB (pronóstico × receta − inventario).{' '}
            {plan.redactado_por === 'bedrock' ? 'El texto lo redacta Amazon Bedrock.' : 'Texto de plantilla (modo demo).'}
          </div>
        </section>

        <section className="tarjeta">
          <h2>Lista de compras</h2>
          {plan.compras.length === 0 ? (
            <p className="suave mt">No hace falta comprar nada.</p>
          ) : (
            <table className="mt">
              <thead><tr><th>Ingrediente</th><th className="der">Comprar</th><th className="der">Costo</th></tr></thead>
              <tbody>
                {plan.compras.map((c) => {
                  const i = ingPorId.get(c.ingrediente_id)
                  return (
                    <tr key={c.ingrediente_id}>
                      <td>{i?.nombre ?? c.ingrediente_id}<div className="motivos">tienes {i && cantidad(c.tiene, i.unidad)}, necesitas {i && cantidad(c.necesita, i.unidad)}</div></td>
                      <td className="der num">{i && cantidad(c.comprar, i.unidad)}</td>
                      <td className="der num">{pesos(c.costo)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          {plan.sobrantes.length > 0 && (
            <>
              <h3 className="mt">Por aprovechar antes de que se dañe</h3>
              <table>
                <tbody>
                  {plan.sobrantes.map((s) => {
                    const i = ingPorId.get(s.ingrediente_id)
                    const p = s.plato_sugerido ? platoPorId.get(s.plato_sugerido) : null
                    return (
                      <tr key={s.ingrediente_id}>
                        <td>{i?.nombre}<div className="motivos">{p ? `en ${p.nombre.toLowerCase()}` : ''}</div></td>
                        <td className="der num">{i && cantidad(s.sobra, i.unidad)}</td>
                        <td className="der"><span className={`chip ${s.vence_en_dias <= 1 ? 'rojo' : 'naranja'}`}>
                          {s.vence_en_dias <= 1 ? 'vence mañana' : `vence en ${s.vence_en_dias} días`}</span></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </>
          )}
        </section>
      </div>

      <section className="tarjeta mt">
        <div className="fila separa">
          <h2>Pronóstico por plato</h2>
          <span className="peq suave">Modelo XGBoost en Amazon SageMaker · rango de ±15%</span>
        </div>
        <table className="mt">
          <thead>
            <tr><th>Plato</th><th style={{ width: '32%' }}></th><th className="der">Porciones</th><th className="der">Rango</th><th>Por qué</th></tr>
          </thead>
          <tbody>
            {pronostico.map((p) => {
              const antes = antesPorPlato.get(p.plato_id)
              const d = antes === undefined ? 0 : p.unidades - antes
              return (
                <tr key={p.plato_id}>
                  <td>{platoPorId.get(p.plato_id)?.nombre ?? p.plato_id}</td>
                  <td><div className="barra"><div style={{ width: `${(p.unidades / maxUnidades) * 100}%` }} /></div></td>
                  <td className="der num">
                    <b>{p.unidades}</b>{' '}
                    {d !== 0 && <span className={d > 0 ? 'delta-sube' : 'delta-baja'}>{d > 0 ? `+${d}` : d}</span>}
                  </td>
                  <td className="der num suave">{p.minimo}–{p.maximo}</td>
                  <td className="motivos">{p.motivos.join(' · ') || 'día normal'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
      <p className="peq suave mt">Datos simulados para la demo del hackathon: un año de ventas inventadas con patrones de quincena, fin de semana, festivos y lluvia.</p>
    </>
  )
}
