// Cálculo del plan del día. Las cantidades salen siempre de aquí (código), nunca de la IA:
// la IA solo redacta el texto a partir de estos números.
// El backend tiene la misma lógica en backend/src/preb/plan.py.
import type {
  Accion, Compra, Escenario, Ingrediente, Plan, Plato, Pronostico, Sobrante,
} from './types'

// Venta relativa por día de la semana (0 = domingo).
export const FACTOR_DIA = [1.0, 0.85, 0.9, 0.95, 1.0, 1.1, 1.0]
export const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre']

// Festivos de Colombia cercanos a la fecha del hackathon.
export const FESTIVOS = new Set(['2026-12-08', '2026-12-25', '2027-01-01', '2027-01-11'])

const MARGEN = 1.1 // se compra 10% por encima de lo pronosticado
const RANGO = 0.15 // el pronóstico tiene un error típico de ±15%
export const DIAS_PARA_MODELO = 14 // un plato nuevo usa su venta estimada hasta tener 14 días de ventas
export const MOTIVO_NUEVO = 'plato nuevo: venta estimada'

// Aprendizaje con el uso (igual que el backend, preb/plan.py): cada venta registrada se compara con lo pronosticado.
// Lo reciente pesa más; hay un ajuste general por plato y otro por día de la semana, encogido hacia el general.
export const APRENDIZAJE_PRIOR = 3
export const APRENDIZAJE_PRIOR_DIA = 2
export const APRENDIZAJE_MAX_DIAS = 56
const DECAIMIENTO = 0.97
export const MOTIVO_APRENDIDO = 'según tus ventas'

function diasEntre(a: string, b: string): number {
  return Math.round((parseFecha(b).getTime() - parseFecha(a).getTime()) / 86400000)
}

function peso(edad: number): number {
  let w = 1 // multiplicación repetida, igual que el backend: mismo número exacto
  for (let k = 0; k < edad; k++) w *= DECAIMIENTO
  return w
}

const acotar = (x: number) => Math.round(Math.min(2, Math.max(0.5, x)) * 100) / 100

export function ajusteAprendido(p: Pick<Plato, 'aprendizaje'>, fecha?: string): number {
  const a = p.aprendizaje ?? {}
  const fechas = Object.keys(a).sort().slice(-APRENDIZAJE_MAX_DIAS)
  if (!fechas.length) return 1
  const ultima = fechas[fechas.length - 1]
  const dia = fecha ? parseFecha(fecha).getDay() : null
  let suma = 0, pesos = 0, sumaD = 0, pesosD = 0
  for (const f of fechas) {
    const w = peso(diasEntre(f, ultima))
    suma += w * a[f]
    pesos += w
    if (dia !== null && parseFecha(f).getDay() === dia) {
      sumaD += w * a[f]
      pesosD += w
    }
  }
  const general = (suma + APRENDIZAJE_PRIOR) / (pesos + APRENDIZAJE_PRIOR)
  if (dia === null) return acotar(general)
  return acotar((sumaD + APRENDIZAJE_PRIOR_DIA * general) / (pesosD + APRENDIZAJE_PRIOR_DIA))
}

export function razonVenta(vendidas: number, pronosticadas: number): number | null {
  if (pronosticadas < 1) return null
  return Math.round(Math.min(4, Math.max(0.25, vendidas / pronosticadas)) * 1000) / 1000
}

export function esNuevo(p: Plato): boolean {
  return p.venta_estimada !== undefined && (p.dias_con_venta ?? 0) < DIAS_PARA_MODELO
}

export function parseFecha(fecha: string): Date {
  const [a, m, d] = fecha.split('-').map(Number)
  return new Date(a, m - 1, d)
}

export function aISO(f: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${f.getFullYear()}-${p(f.getMonth() + 1)}-${p(f.getDate())}`
}

// "Mañana" siempre en hora de Colombia (UTC-5, sin horario de verano), sin importar la zona del navegador.
// "Hoy" en hora de Colombia, para registrar las ventas del día.
export function hoyColombia(ahora = new Date()): string {
  const c = new Date(ahora.getTime() - 5 * 3600 * 1000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${c.getUTCFullYear()}-${p(c.getUTCMonth() + 1)}-${p(c.getUTCDate())}`
}

// Factores de un plato sin historial: el promedio de su categoría (o de todos). Igual que en el backend.
export function efectosPromedio(platos: Plato[], categoria: Plato['categoria']): Plato['efectos'] {
  const enCat = platos.filter((p) => p.categoria === categoria)
  const grupo = enCat.length ? enCat : platos
  const prom = (k: keyof Plato['efectos']) =>
    grupo.length ? Math.round((grupo.reduce((s, p) => s + p.efectos[k], 0) / grupo.length) * 100) / 100 : 1
  return { lluvia: prom('lluvia'), festivo: prom('festivo'), quincena: prom('quincena'), fin_de_semana: prom('fin_de_semana') }
}

// Igual que _slug del backend: 'Ajiaco santafereño' -> 'ajiaco-santafereno'.
export function slug(texto: string): string {
  return texto.normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/g, '')
}

export function manana(hoy = new Date()): string {
  const c = new Date(hoy.getTime() - 5 * 3600 * 1000)
  c.setUTCDate(c.getUTCDate() + 1)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${c.getUTCFullYear()}-${p(c.getUTCMonth() + 1)}-${p(c.getUTCDate())}`
}

export function fechaLarga(fecha: string): string {
  const f = parseFecha(fecha)
  return `${DIAS[f.getDay()]} ${f.getDate()} de ${MESES[f.getMonth()]}`
}

// Días de pago en Colombia: alrededor del 15 y del 30.
export function esQuincena(fecha: string): boolean {
  const d = parseFecha(fecha).getDate()
  return [14, 15, 16, 29, 30, 31, 1].includes(d)
}

export function escenarioPorDefecto(fecha: string): Escenario {
  return { fecha, lluvia: false, festivo: FESTIVOS.has(fecha), quincena: esQuincena(fecha) }
}

function pct(f: number): string {
  const v = Math.round((f - 1) * 100)
  return `${v >= 0 ? '+' : '−'}${Math.abs(v)}%`
}

export function pronosticar(platos: Plato[], esc: Escenario, aprender = true): Pronostico[] {
  const dia = parseFecha(esc.fecha).getDay()
  const finde = dia === 0 || dia === 6
  return platos.map((p) => {
    // Plato nuevo: base = venta_estimada (lo guarda POST /dishes). El backend además ignora SageMaker para él.
    let normal = p.base * FACTOR_DIA[dia]
    const motivos: string[] = []
    if (esNuevo(p)) motivos.push(MOTIVO_NUEVO)
    if (FACTOR_DIA[dia] !== 1) motivos.push(`${DIAS[dia]} ${pct(FACTOR_DIA[dia])}`)
    if (finde) {
      normal *= p.efectos.fin_de_semana
      if (p.efectos.fin_de_semana !== 1) motivos.push(`fin de semana ${pct(p.efectos.fin_de_semana)}`)
    }
    const ajuste = aprender ? ajusteAprendido(p, esc.fecha) : 1
    if (ajuste !== 1) {
      normal *= ajuste
      motivos.push(`${MOTIVO_APRENDIDO} ${pct(ajuste)}`)
    }
    let f = 1
    const aplica = (activo: boolean, factor: number, nombre: string) => {
      if (!activo || factor === 1) return
      f *= factor
      motivos.push(`${nombre} ${pct(factor)}`)
    }
    aplica(esc.festivo, p.efectos.festivo, 'festivo')
    aplica(esc.quincena, p.efectos.quincena, 'quincena')
    aplica(esc.lluvia, p.efectos.lluvia, 'lluvia')
    const unidades = Math.round(normal * f)
    return {
      plato_id: p.id,
      unidades,
      minimo: Math.max(0, Math.floor(unidades * (1 - RANGO))),
      maximo: Math.ceil(unidades * (1 + RANGO)),
      normal: Math.round(normal),
      motivos,
    }
  })
}

export function porciones(n: number): string {
  return `${n} ${n === 1 ? 'porción' : 'porciones'}`
}

export function cantidad(valor: number, unidad: Ingrediente['unidad']): string {
  const n = (x: number, dec = 1) =>
    x.toLocaleString('es-CO', { maximumFractionDigits: dec, minimumFractionDigits: 0 })
  const grande = Math.round(valor) >= 1000 // 999,6 g se muestra como 1 kg, no como "1.000 g"
  if (unidad === 'g') return grande ? `${n(valor / 1000)} kg` : `${n(valor, 0)} g`
  if (unidad === 'ml') return grande ? `${n(valor / 1000)} L` : `${n(valor, 0)} ml`
  const u = Math.ceil(valor)
  return `${u} ${u === 1 ? 'unidad' : 'unidades'}`
}

export function pesos(v: number): string {
  return '$' + Math.round(v).toLocaleString('es-CO')
}

function costoDe(ing: Ingrediente, cant: number): number {
  return ing.unidad === 'und' ? cant * ing.costo : (cant / 1000) * ing.costo
}

function lista(nombres: string[]): string {
  if (nombres.length <= 1) return nombres.join('')
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
}

export function calcularPlan(platos: Plato[], ingredientes: Ingrediente[], esc: Escenario): Plan {
  const pronostico = pronosticar(platos, esc)
  const porPlato = new Map(pronostico.map((p) => [p.plato_id, p]))
  const ingPorId = new Map(ingredientes.map((i) => [i.id, i]))
  const platoPorId = new Map(platos.map((p) => [p.id, p]))

  // Necesidad por ingrediente = Σ porciones × cantidad por porción
  const necesidad = new Map<string, number>()
  const usadoPor = new Map<string, { plato: Plato; uso: number }[]>()
  for (const p of platos) {
    const u = porPlato.get(p.id)!.unidades
    for (const l of p.receta) {
      necesidad.set(l.ingrediente_id, (necesidad.get(l.ingrediente_id) ?? 0) + u * l.cantidad)
      const arr = usadoPor.get(l.ingrediente_id) ?? []
      arr.push({ plato: p, uso: u * l.cantidad })
      usadoPor.set(l.ingrediente_id, arr)
    }
  }

  const compras: Compra[] = []
  const sobrantes: Sobrante[] = []
  for (const ing of ingredientes) {
    const nec = necesidad.get(ing.id) ?? 0
    const falta = nec * MARGEN - ing.stock
    if (falta > 0) {
      const paso = ing.compra_minima > 0 ? ing.compra_minima : 1
      const comprar = Math.ceil(falta / paso) * paso
      compras.push({ ingrediente_id: ing.id, necesita: nec, tiene: ing.stock, comprar, costo: costoDe(ing, comprar) })
    } else if (ing.vence_en_dias <= 2 && ing.stock - nec > 0) {
      const sobra = ing.stock - nec
      // Plato que más aprovecha el ingrediente por porción
      const candidatos = platos
        .filter((p) => cantPor(p, ing.id) > 0)
        .sort((a, b) => cantPor(b, ing.id) - cantPor(a, ing.id))
      // Solo vale la pena promocionar si alcanza para al menos 3 porciones extra
      if (candidatos[0] && sobra / cantPor(candidatos[0], ing.id) >= 3) {
        sobrantes.push({
          ingrediente_id: ing.id, sobra, vence_en_dias: ing.vence_en_dias,
          plato_sugerido: candidatos[0]?.id ?? null,
        })
      }
    }
  }
  compras.sort((a, b) => b.costo - a.costo)
  sobrantes.sort((a, b) => costoDe(ingPorId.get(b.ingrediente_id)!, b.sobra) - costoDe(ingPorId.get(a.ingrediente_id)!, a.sobra))

  // ---- Acciones: máximo 5, en orden de importancia ----
  const dia = DIAS[parseFecha(esc.fecha).getDay()]
  const comprarAcc: Accion[] = compras.slice(0, 3).map((c) => {
    const ing = ingPorId.get(c.ingrediente_id)!
    const platosQueUsan = (usadoPor.get(ing.id) ?? []).sort((a, b) => b.uso - a.uso).slice(0, 3)
      .map((x) => x.plato.nombre.toLowerCase())
    return {
      tipo: 'comprar', ref: ing.id,
      que: `Compra ${ing.nombre.toLowerCase()}`,
      cuanto: `${cantidad(c.comprar, ing.unidad)} · ${pesos(c.costo)}`,
      por_que: `Para ${lista(platosQueUsan)} necesitas ${cantidad(c.necesita, ing.unidad)} y tienes ${cantidad(c.tiene, ing.unidad)}.`,
    }
  })
  const promoAcc: Accion[] = sobrantes.slice(0, 2).map((s) => {
    const ing = ingPorId.get(s.ingrediente_id)!
    const plato = s.plato_sugerido ? platoPorId.get(s.plato_sugerido)! : null
    const porcionesExtra = plato ? Math.floor(s.sobra / cantPor(plato, ing.id)) : 0
    const vence = s.vence_en_dias <= 0 ? 'se daña hoy' : s.vence_en_dias === 1 ? 'se daña mañana' : `se daña en ${s.vence_en_dias} días`
    return {
      tipo: 'promocionar', ref: plato?.id ?? ing.id,
      que: plato ? `Ofrece ${plato.nombre.toLowerCase()} como plato del día` : `Aprovecha ${ing.nombre.toLowerCase()}`,
      cuanto: plato ? `${porcionesExtra} ${porcionesExtra === 1 ? 'porción extra' : 'porciones extra'}` : cantidad(s.sobra, ing.unidad),
      por_que: `Te sobran ${cantidad(s.sobra, ing.unidad)} de ${ing.nombre.toLowerCase()} y ${vence}.`,
    }
  })
  const cambios = pronostico
    .filter((p) => p.normal > 0)
    .map((p) => ({ p, r: p.unidades / p.normal, plata: (p.unidades - p.normal) * platoPorId.get(p.plato_id)!.precio }))
    .sort((a, b) => b.plata - a.plata)
  const prepAcc: Accion[] = []
  const subida = cambios.find((c) => c.r >= 1.2)
  if (subida) {
    const plato = platoPorId.get(subida.p.plato_id)!
    prepAcc.push({
      tipo: 'preparar', ref: plato.id,
      que: `Prepara más ${plato.nombre.toLowerCase()}`,
      cuanto: porciones(subida.p.unidades),
      por_que: `Un ${dia} normal se venden ${subida.p.normal}; ${subida.p.motivos.filter((m) => !m.startsWith(dia) && m !== MOTIVO_NUEVO && !m.startsWith(MOTIVO_APRENDIDO)).join(', ')}.`,
    })
  }
  const bajada = [...cambios].reverse().find((c) => c.r <= 0.8)
  if (bajada) {
    const plato = platoPorId.get(bajada.p.plato_id)!
    prepAcc.push({
      tipo: 'alerta', ref: plato.id,
      que: `Prepara menos ${plato.nombre.toLowerCase()}`,
      cuanto: porciones(bajada.p.unidades),
      por_que: `Un ${dia} normal se venden ${bajada.p.normal}; ${bajada.p.motivos.filter((m) => !m.startsWith(dia) && m !== MOTIVO_NUEVO && !m.startsWith(MOTIVO_APRENDIDO)).join(', ')}.`,
    })
  }
  const orden = [comprarAcc[0], promoAcc[0], prepAcc[0], comprarAcc[1], prepAcc[1], promoAcc[1], comprarAcc[2]]
  const acciones = orden.filter(Boolean).slice(0, 5) as Accion[]

  return {
    escenario: esc,
    pronostico,
    compras,
    sobrantes,
    acciones,
    totales: {
      porciones: pronostico.reduce((s, p) => s + p.unidades, 0),
      ingresos: pronostico.reduce((s, p) => s + p.unidades * platoPorId.get(p.plato_id)!.precio, 0),
      costo_compras: compras.reduce((s, c) => s + c.costo, 0),
    },
    redactado_por: 'plantilla',
  }
}

function cantPor(p: Plato, ingId: string): number {
  return p.receta.find((l) => l.ingrediente_id === ingId)?.cantidad ?? 0
}
