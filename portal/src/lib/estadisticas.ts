// Estadísticas en modo demo (sin API): la misma forma y las mismas cuentas que GET /stats del backend,
// sobre ventas simuladas que salen del pronóstico con ruido. En modo API los datos vienen de DynamoDB.
import { DIAS, aISO, escenarioPorDefecto, hoyColombia, parseFecha, pronosticar } from './plan'
import type { Estadisticas, Plato } from './types'

function azar(semilla: number): () => number {
  let a = semilla >>> 0 // mulberry32: el mismo resultado en cada recarga
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function estadisticasDemo(platos: Plato[], dias: number): Estadisticas {
  const hoy = parseFecha(hoyColombia())
  const fecha = (n: number) => { const d = new Date(hoy); d.setDate(d.getDate() - n); return aISO(d) }
  const r = azar(7)
  const salidaDias: Estadisticas['dias'] = []
  const porPlato = new Map<string, { porciones: number; ingresos: number }>()
  const semana = Array.from({ length: 7 }, () => [0, 0])
  let errorAbs = 0, base = 0
  for (let n = dias - 1; n >= 1; n--) {
    const f = fecha(n)
    const lluvia = r() < 0.3
    const raro = r() < 0.03 ? 'Partido o evento' : null
    const pron = pronosticar(platos, { ...escenarioPorDefecto(f), lluvia }, false)
    let porciones = 0, ingresos = 0, esperado = 0
    for (const p of pron) {
      const plato = platos.find((x) => x.id === p.plato_id)!
      const factor = raro ? 0.55 : 1 + (r() - 0.5) * 0.36
      const u = Math.max(0, Math.round(p.unidades * factor))
      porciones += u
      ingresos += u * plato.precio
      esperado += p.unidades
      if (!raro) errorAbs += Math.abs(u - p.unidades)
      const acc = porPlato.get(p.plato_id) ?? { porciones: 0, ingresos: 0 }
      porPlato.set(p.plato_id, { porciones: acc.porciones + u, ingresos: acc.ingresos + u * plato.precio })
    }
    if (!raro) { base += esperado; semana[parseFecha(f).getDay()][0] += porciones; semana[parseFecha(f).getDay()][1] += 1 }
    salidaDias.push({ fecha: f, porciones, ingresos: Math.round(ingresos), pronostico: esperado, lluvia, dia_raro: raro })
  }
  const totalP = salidaDias.reduce((s, d) => s + d.porciones, 0)
  return {
    desde: fecha(dias - 1), hasta: fecha(0), simulado: true,
    totales: { porciones: totalP, ingresos: salidaDias.reduce((s, d) => s + d.ingresos, 0), dias_con_ventas: salidaDias.length,
      promedio_diario: salidaDias.length ? Math.round(totalP / salidaDias.length) : 0 },
    precision: base ? { acierto_pct: Math.max(0, Math.round((1 - errorAbs / base) * 100)), dias: salidaDias.filter((d) => !d.dia_raro).length } : null,
    dias: salidaDias,
    platos: [...porPlato].map(([id, v]) => ({ plato_id: id, nombre: platos.find((p) => p.id === id)!.nombre, porciones: v.porciones, ingresos: Math.round(v.ingresos) }))
      .sort((a, b) => b.porciones - a.porciones || a.plato_id.localeCompare(b.plato_id)),
    semana: [1, 2, 3, 4, 5, 6, 0].map((i) => ({ dia: DIAS[i], promedio: semana[i][1] ? Math.round(semana[i][0] / semana[i][1]) : null })),
  }
}
