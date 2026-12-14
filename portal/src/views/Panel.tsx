import { useMemo, useState } from 'react'
import { RESTAURANTE } from '../data/demo'
import { cantidad, escenarioPorDefecto, fechaLarga, manana, pesos } from '../lib/plan'
import type { Accion, Escenario, Ingrediente, Plan, Plato } from '../lib/types'
import Calendario from '../components/Calendario'

const ETIQUETA: Record<Accion['tipo'], string> = {
  comprar: 'Comprar', preparar: 'Preparar', promocionar: 'Promocionar', alerta: 'Preparar menos',
}


// Glifos rellenos al estilo SF Symbols (fork.knife, chart.bar.fill, cart.fill)
const GLIFO = {
  porciones: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h1.4v6.2h1.1V2h1.4v6.2H11V2h1.4v7.3a2.6 2.6 0 0 1-2 2.5V22H8.6V11.8a2.6 2.6 0 0 1-2-2.5V2z" /><path d="M18.4 2v20h-1.9v-7.6h-2.1V8.6C14.4 4.6 16 2.6 18.4 2z" /></svg>,
  ventas: <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="12" width="4.6" height="9" rx="1.4" /><rect x="9.7" y="7" width="4.6" height="14" rx="1.4" /><rect x="16.4" y="3" width="4.6" height="18" rx="1.4" /></svg>,
  compras: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1.6 3.2h2.9l.5 2.6h16.2l-1.8 8.4a2.1 2.1 0 0 1-2 1.7H8.7a2.1 2.1 0 0 1-2-1.7z" /><circle cx="9.3" cy="19.6" r="1.8" /><circle cx="17" cy="19.6" r="1.8" /></svg>,
}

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
      <span className={d > 0 ? 'delta-sube' : 'delta-baja'}>{d > 0 ? '↑' : '↓'}</span> {d > 0 ? '+' : '−'}{formato(Math.abs(d))} frente al escenario anterior
    </div>
  )
}

export default function Panel({ plan, anterior, platos, inventario, escenario, setEscenario }: Props) {
  const [hechas, setHechas] = useState<Set<string>>(new Set())
  const marca = (k: string) => setHechas((h) => { const n = new Set(h); if (n.has(k)) n.delete(k); else n.add(k); return n })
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

  if (!plan) return <p className="cargando-vista" role="status" aria-live="polite">Calculando el plan de mañana…</p>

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
          <button className="boton gris" onClick={() => window.print()}>
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M7 8.5V4h10v4.5" /><rect x="3.5" y="8.5" width="17" height="8" rx="2.5" /><path d="M7 14h10v6H7z" />
            </svg>
            Imprimir lista de compras
          </button>
        </div>
      </div>

      <div className="simulador no-imprimir" role="group" aria-label="Simular escenario">
        <span className="titulo">¿Y si…?</span>
        <Calendario aria-label="Día a simular" value={escenario.fecha} onChange={(f) => setEscenario(escenarioPorDefecto(f))} />
        <button className="interruptor" role="switch" aria-checked={escenario.lluvia} onClick={() => cambia('lluvia')}>
          llueve<span className="pista" aria-hidden="true" />
        </button>
        <button className="interruptor" role="switch" aria-checked={escenario.festivo} onClick={() => cambia('festivo')}>
          es festivo<span className="pista" aria-hidden="true" />
        </button>
        <button className="interruptor" role="switch" aria-checked={escenario.quincena} onClick={() => cambia('quincena')}>
          es quincena<span className="pista" aria-hidden="true" />
        </button>
        <button className="restablecer" onClick={() => setEscenario(escenarioPorDefecto(manana()))}>Restablecer</button>
      </div>

      <div className="resumen no-imprimir">
        <div className="metrica naranja">
          <div className="metrica-cab">{GLIFO.porciones}Porciones</div>
          <div className="metrica-valor num">{plan.totales.porciones}<span className="unidad">porciones</span></div>
          <Delta ahora={plan.totales.porciones} antes={anterior?.totales.porciones} formato={(n) => `${n} ${n === 1 ? 'porción' : 'porciones'}`} />
        </div>
        <div className="metrica verde">
          <div className="metrica-cab">{GLIFO.ventas}Ventas esperadas</div>
          <div className="metrica-valor num">{pesos(plan.totales.ingresos)}<span className="unidad">COP</span></div>
          <Delta ahora={plan.totales.ingresos} antes={anterior?.totales.ingresos} formato={pesos} />
        </div>
        <div className="metrica azul">
          <div className="metrica-cab">{GLIFO.compras}Compras<span>para hoy</span></div>
          <div className="metrica-valor num">{pesos(plan.totales.costo_compras)}<span className="unidad">COP</span></div>
          <Delta ahora={plan.totales.costo_compras} antes={anterior?.totales.costo_compras} formato={pesos} />
        </div>
      </div>

      <div className="rejilla dos">
        <section className="no-imprimir">
          <h2 className="cab-seccion">Mañana, haz esto</h2>
          <div className="tarjeta lista acciones">
            {plan.acciones.length === 0 && <div className="vacio"><b>Todo en orden</b>El inventario alcanza y nada se va a dañar.</div>}
            {plan.acciones.map((a) => {
              const k = a.que + a.cuanto
              const hecha = hechas.has(k)
              return (
                <div key={k} className={`accion ${a.tipo} ${hecha ? 'hecha' : ''} ${anterior && !accionesAntes.has(k) ? 'nueva' : ''}`}>
                  <button className="anillo" role="checkbox" aria-checked={hecha} aria-label={`Marcar como hecha: ${a.que}`} onClick={() => marca(k)} />
                  <div className="texto">
                    <div className="que">{a.que}</div>
                    <div className="por"><span className="tipo">{ETIQUETA[a.tipo]}</span> · {a.por_que}</div>
                  </div>
                  <div className="cuanto num">{a.cuanto}</div>
                </div>
              )
            })}
          </div>
          <p className="pie-seccion">
            Las cantidades las calcula PreB (pronóstico × receta − inventario).{' '}
            {plan.redactado_por === 'bedrock' ? 'El texto lo redacta Amazon Bedrock.' : 'Texto de plantilla (modo demo).'}
          </p>
        </section>

        <section>
          <h2 className="cab-seccion">Lista de compras</h2>
          <div className="tarjeta lista">
          {plan.compras.length === 0 ? (
            <div className="vacio"><b>No hace falta comprar nada</b>Lo que tienes cubre la demanda de mañana.</div>
          ) : (
            <table className="mt">
              <thead><tr><th>Ingrediente</th><th className="der">Comprar</th><th className="der">Costo</th></tr></thead>
              <tbody>
                {plan.compras.map((c) => {
                  const i = ingPorId.get(c.ingrediente_id)
                  return (
                    <tr key={c.ingrediente_id}>
                      <td>{i?.nombre ?? c.ingrediente_id}<div className="motivos">tienes {i && cantidad(c.tiene, i.unidad)}, necesitas {i && cantidad(c.necesita, i.unidad)}</div></td>
                      <td className="der num"><b>{i && cantidad(c.comprar, i.unidad)}</b></td>
                      <td className="der num">{pesos(c.costo)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          {plan.sobrantes.length > 0 && (
            <>
              <h3 className="sub-lista no-imprimir">Por aprovechar antes de que se dañe</h3>
              <table className="no-imprimir">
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
          </div>
        </section>
      </div>

      <section className="no-imprimir bloque">
        <h2 className="cab-seccion">Pronóstico por plato</h2>
        <div className="tarjeta lista">
        <table>
          <thead>
            <tr><th>Plato</th><th className="mov-no" style={{ width: '32%' }}><span className="sr-only">Volumen</span></th><th className="der">Porciones</th><th className="der">Rango</th><th className="mov-no">Por qué</th></tr>
          </thead>
          <tbody>
            {pronostico.map((p) => {
              const antes = antesPorPlato.get(p.plato_id)
              const d = antes === undefined ? 0 : p.unidades - antes
              return (
                <tr key={p.plato_id}>
                  <td>{platoPorId.get(p.plato_id)?.nombre ?? p.plato_id}</td>
                  <td className="mov-no"><div className="barra" aria-hidden="true"><div style={{ width: `${(p.unidades / maxUnidades) * 100}%` }} /></div></td>
                  <td className="der num">
                    <b>{p.unidades}</b>{' '}
                    {d !== 0 && <span className={d > 0 ? 'delta-sube' : 'delta-baja'}>{d > 0 ? `+${d}` : d}</span>}
                  </td>
                  <td className="der num suave">{p.minimo}–{p.maximo}</td>
                  <td className="motivos mov-no">{p.motivos.filter((m) => m !== 'modelo SageMaker').join(' · ') || '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        </div>
        <p className="pie-seccion">
          {plan.pronostico.some((p) => p.motivos.includes('modelo SageMaker'))
            ? 'Venta normal de cada plato pronosticada por un modelo XGBoost entrenado en Amazon SageMaker; el simulador aplica encima lluvia, festivo y quincena. '
            : 'Pronóstico base por día de la semana (modo demo). '}
          Rango esperado de ±15%.
        </p>
      </section>
      <p className="pie-seccion no-imprimir">Datos simulados para la demo del hackathon: un año de ventas inventadas con patrones de quincena, fin de semana, festivos y lluvia.</p>
    </>
  )
}
