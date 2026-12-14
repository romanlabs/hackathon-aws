import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { MODO, obtenerEstadisticas } from '../lib/api'
import { fechaLarga, parseFecha, pesos } from '../lib/plan'
import type { DiaEstadistica, Estadisticas as Datos, Plato } from '../lib/types'

const RANGOS = [7, 30, 90] as const
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const corta = (f: string) => { const d = parseFecha(f); return `${d.getDate()} ${MESES[d.getMonth()]}` }
const miles = (n: number) => n.toLocaleString('es-CO')

// Ancho real del contenedor: el SVG se dibuja a escala 1:1 para que el texto no se deforme.
function useAncho<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null)
  const [ancho, setAncho] = useState(0)
  useLayoutEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setAncho(Math.floor(e.contentRect.width)))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, ancho]
}

// Marca de eje "limpia": 0, 100, 200… (o 50 en 50 si es poco).
function techo(max: number): { tope: number; paso: number } {
  if (max <= 0) return { tope: 10, paso: 5 }
  const crudo = max / 4
  const mag = 10 ** Math.floor(Math.log10(crudo))
  const paso = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= crudo) ?? 10 * mag
  return { tope: Math.ceil(max / paso) * paso, paso }
}

// Columna con extremo redondeado de 4 px y base recta.
function columna(x: number, y: number, w: number, h: number): string {
  if (h <= 0) return ''
  const r = Math.min(4, w / 2, h)
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
}

function VentasPorDia({ dias }: { dias: DiaEstadistica[] }) {
  const [ref, ancho] = useAncho<HTMLDivElement>()
  const [foco, setFoco] = useState<number | null>(null)
  const alto = 240, izq = 44, der = 8, arriba = 12, abajo = 26
  const W = Math.max(ancho, 280), plotW = W - izq - der, plotH = alto - arriba - abajo
  const { tope, paso } = techo(Math.max(...dias.map((d) => Math.max(d.porciones, d.pronostico)), 1))
  const banda = plotW / Math.max(dias.length, 1)
  const barW = Math.max(2, Math.min(24, banda - 2))
  const y = (v: number) => arriba + plotH - (v / tope) * plotH
  const cx = (i: number) => izq + banda * i + banda / 2
  const linea = dias.map((d, i) => `${i ? 'L' : 'M'}${cx(i).toFixed(1)},${y(d.pronostico).toFixed(1)}`).join('')
  const cadaCuanto = Math.ceil(dias.length / Math.max(2, Math.floor(plotW / 64)))
  const d = foco !== null ? dias[foco] : null
  const diff = d ? d.porciones - d.pronostico : 0

  return (
    <div ref={ref} className="grafica" onPointerLeave={() => setFoco(null)}>
      <div className="leyenda" aria-hidden="true">
        <span><i className="muestra m-barra" />Vendido</span>
        <span><i className="muestra m-linea" />Pronóstico del modelo</span>
        <span><i className="muestra m-raro" />Día raro</span>
      </div>
      {ancho > 0 && (
        <svg width={W} height={alto} role="img" aria-label={`Porciones vendidas y pronosticadas por día, del ${corta(dias[0].fecha)} al ${corta(dias[dias.length - 1].fecha)}`}>
          {Array.from({ length: Math.round(tope / paso) + 1 }, (_, k) => k * paso).map((v) => (
            <g key={v}>
              <line x1={izq} x2={W - der} y1={y(v)} y2={y(v)} className="rejilla" />
              <text x={izq - 8} y={y(v)} className="eje" textAnchor="end" dominantBaseline="middle">{miles(v)}</text>
            </g>
          ))}
          {foco !== null && <rect x={izq + banda * foco} y={arriba} width={banda} height={plotH} className="foco" />}
          {dias.map((dd, i) => (
            <path key={dd.fecha} d={columna(cx(i) - barW / 2, y(dd.porciones), barW, plotH + arriba - y(dd.porciones))}
              className={dd.dia_raro ? 'serie-raro' : 'serie-1'} />
          ))}
          <path d={linea} className="serie-2-linea" />
          {foco !== null && <circle cx={cx(foco)} cy={y(dias[foco].pronostico)} r={4.5} className="serie-2-punto" />}
          {dias.map((dd, i) => i % cadaCuanto === 0 && (
            <text key={dd.fecha} x={cx(i)} y={alto - 8} className="eje" textAnchor="middle">{corta(dd.fecha)}</text>
          ))}
          {/* Zonas de hover más anchas que la barra */}
          {dias.map((dd, i) => (
            <rect key={dd.fecha} x={izq + banda * i} y={arriba} width={banda} height={plotH} fill="transparent"
              onPointerEnter={() => setFoco(i)} onPointerDown={() => setFoco(i)} />
          ))}
        </svg>
      )}
      {d && foco !== null && (
        <div className="tooltip" style={{ left: Math.min(Math.max(cx(foco), 90), W - 90) }}>
          <b>{fechaLarga(d.fecha)}</b>
          <span><i className="muestra m-barra" />Vendido <b className="num">{miles(d.porciones)}</b></span>
          <span><i className="muestra m-linea" />Pronóstico <b className="num">{miles(d.pronostico)}</b></span>
          <span className="tenue">{diff === 0 ? 'Exacto' : `${diff > 0 ? '+' : '−'}${miles(Math.abs(diff))} frente al pronóstico`} · {pesos(d.ingresos)}</span>
          {(d.lluvia || d.dia_raro) && <span className="tenue">{[d.lluvia && 'Llovió', d.dia_raro && `Día raro: ${d.dia_raro.toLowerCase()}`].filter(Boolean).join(' · ')}</span>}
        </div>
      )}
    </div>
  )
}

function PorDiaSemana({ semana }: { semana: Datos['semana'] }) {
  const [ref, ancho] = useAncho<HTMLDivElement>()
  const [foco, setFoco] = useState<number | null>(null)
  const alto = 200, izq = 8, der = 8, arriba = 22, abajo = 26
  const W = Math.max(ancho, 240), plotW = W - izq - der, plotH = alto - arriba - abajo
  const valores = semana.map((s) => s.promedio ?? 0)
  const max = Math.max(...valores, 1)
  const banda = plotW / 7, barW = Math.min(24, banda - 2)
  const y = (v: number) => arriba + plotH - (v / max) * plotH * 0.92
  const conDatos = semana.filter((s) => s.promedio !== null)
  const mejor = conDatos.length ? semana.indexOf(conDatos.reduce((a, b) => ((b.promedio ?? 0) > (a.promedio ?? 0) ? b : a))) : -1
  const peor = conDatos.length > 1 ? semana.indexOf(conDatos.reduce((a, b) => ((b.promedio ?? 0) < (a.promedio ?? 0) ? b : a))) : -1
  return (
    <div ref={ref} className="grafica" onPointerLeave={() => setFoco(null)}>
      {ancho > 0 && (
        <svg width={W} height={alto} role="img" aria-label="Promedio de porciones vendidas por día de la semana">
          <line x1={izq} x2={W - der} y1={arriba + plotH} y2={arriba + plotH} className="rejilla" />
          {semana.map((s, i) => {
            const x = izq + banda * i + (banda - barW) / 2
            const v = s.promedio ?? 0
            return (
              <g key={s.dia}>
                {foco === i && <rect x={izq + banda * i} y={arriba} width={banda} height={plotH} className="foco" />}
                <path d={columna(x, y(v), barW, arriba + plotH - y(v))} className="serie-1" />
                {(i === mejor || i === peor) && s.promedio !== null && (
                  <text x={x + barW / 2} y={y(v) - 6} className="valor" textAnchor="middle">{miles(s.promedio)}</text>
                )}
                <text x={x + barW / 2} y={alto - 8} className="eje" textAnchor="middle">{s.dia.slice(0, 3)}</text>
                <rect x={izq + banda * i} y={arriba} width={banda} height={plotH} fill="transparent"
                  onPointerEnter={() => setFoco(i)} onPointerDown={() => setFoco(i)} />
              </g>
            )
          })}
        </svg>
      )}
      {foco !== null && (
        <div className="tooltip" style={{ left: Math.min(Math.max(izq + banda * foco + banda / 2, 80), W - 80) }}>
          <b>Los {semana[foco].dia}</b>
          <span>{semana[foco].promedio === null ? 'Sin ventas registradas' : <>Promedio <b className="num">{miles(semana[foco].promedio!)}</b> porciones</>}</span>
        </div>
      )}
    </div>
  )
}

function PlatosTop({ platos }: { platos: Datos['platos'] }) {
  const top = platos.slice(0, 8)
  const max = Math.max(...top.map((p) => p.porciones), 1)
  return (
    <ul className="barras-h" aria-label="Platos más vendidos">
      {top.map((p) => (
        <li key={p.plato_id} title={`${p.nombre}: ${miles(p.porciones)} porciones · ${pesos(p.ingresos)}`}>
          <span className="nombre">{p.nombre}<small>{pesos(p.ingresos)}</small></span>
          <span className="pista-barra">
            <span className="barra-h" style={{ width: `${(p.porciones / max) * 100}%` }} />
            <span className="valor num">{miles(p.porciones)}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

export default function Estadisticas({ platos }: { platos: Plato[] }) {
  const [dias, setDias] = useState<(typeof RANGOS)[number]>(30)
  const [datos, setDatos] = useState<Datos | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!platos.length) return
    let vigente = true
    setError(null)
    obtenerEstadisticas(dias, platos)
      .then((d) => vigente && setDatos(d))
      .catch((e: Error) => vigente && setError(e.message))
    return () => { vigente = false }
  }, [dias, platos])

  const mejorPlato = datos?.platos[0]
  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Estadísticas</h1>
          <p>Todo lo que se registra en Ventas del día o llega por la API desde tu sistema de caja o facturación.</p>
        </div>
        <div className="segmentado" role="radiogroup" aria-label="Periodo">
          {RANGOS.map((r) => (
            <button key={r} role="radio" aria-checked={dias === r} className={dias === r ? 'activo' : ''} onClick={() => setDias(r)}>
              {r} días
            </button>
          ))}
        </div>
      </div>

      {error && <div className="error" role="alert">No se pudieron cargar las estadísticas: {error}</div>}
      {!datos && !error && <p className="cargando" role="status">Cargando estadísticas…</p>}
      {datos && datos.dias.length === 0 && (
        <section className="tarjeta"><div className="vacio"><b>Aún no hay ventas en este periodo</b>Regístralas en Ventas del día o conecta tu sistema de caja a <code>POST /v1/sales</code>.</div></section>
      )}

      {datos && datos.dias.length > 0 && (
        <>
          {datos.simulado && (
            <p className="aviso-datos">Datos simulados para la demo: {MODO === 'api' ? 'ventas generadas con los patrones del modelo' : 'modo demo sin API'}. Las ventas reales que registres aparecen aquí igual.</p>
          )}
          <div className="resumen">
            <div className="metrica azul">
              <div className="metrica-cab">Porciones vendidas<span>{dias} días</span></div>
              <div className="metrica-valor num">{miles(datos.totales.porciones)}</div>
              <div className="delta">{miles(datos.totales.promedio_diario)} al día en promedio</div>
            </div>
            <div className="metrica verde">
              <div className="metrica-cab">Ingresos<span>{dias} días</span></div>
              <div className="metrica-valor num">{pesos(datos.totales.ingresos)}<span className="unidad">COP</span></div>
              <div className="delta">{mejorPlato ? `El que más vende: ${mejorPlato.nombre.toLowerCase()}` : ''}</div>
            </div>
            <div className="metrica naranja">
              <div className="metrica-cab">Acierto del pronóstico<span>{datos.precision?.dias ?? 0} días</span></div>
              <div className="metrica-valor num">{datos.precision ? `${datos.precision.acierto_pct}%` : '—'}</div>
              <div className="delta">Modelo sin ajustes; los días raros no cuentan</div>
            </div>
          </div>

          <h2 className="cab-seccion">Vendido y pronosticado por día</h2>
          <section className="tarjeta">
            <VentasPorDia dias={datos.dias} />
            <details className="tabla-datos">
              <summary>Ver como tabla</summary>
              <table className="mt">
                <thead><tr><th>Día</th><th className="der">Vendido</th><th className="der">Pronóstico</th><th className="der">Ingresos</th><th>Nota</th></tr></thead>
                <tbody>
                  {[...datos.dias].reverse().map((d) => (
                    <tr key={d.fecha}>
                      <td>{fechaLarga(d.fecha)}</td><td className="der num">{miles(d.porciones)}</td><td className="der num">{miles(d.pronostico)}</td>
                      <td className="der num">{pesos(d.ingresos)}</td><td className="suave">{[d.lluvia && 'llovió', d.dia_raro].filter(Boolean).join(' · ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </section>
          <p className="pie-seccion">El pronóstico es el del modelo sin lo que PreB aprendió de tus ventas, para medirlo con honestidad.</p>

          <div className="dos-columnas">
            <div>
              <h2 className="cab-seccion">Tus días de la semana</h2>
              <section className="tarjeta"><PorDiaSemana semana={datos.semana} /></section>
              <p className="pie-seccion">Promedio de porciones por día, sin días raros. Así ves cuáles son tus días buenos y malos.</p>
            </div>
            <div>
              <h2 className="cab-seccion">Platos más vendidos</h2>
              <section className="tarjeta"><PlatosTop platos={datos.platos} /></section>
              <p className="pie-seccion">Porciones del periodo; debajo de cada plato, lo que dejó en ingresos.</p>
            </div>
          </div>
        </>
      )}
    </>
  )
}

