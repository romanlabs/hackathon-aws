// Cliente de la API de PreB. Si no hay VITE_API_URL, el portal funciona en modo demo:
// calcula el plan en el navegador con los datos simulados, con la misma lógica que el backend.
import { INGREDIENTES, PLATOS } from '../data/demo'
import {
  APRENDIZAJE_MAX_DIAS, ajusteAprendido, cantidad, calcularPlan, efectosPromedio, escenarioPorDefecto, fechaLarga,
  hoyColombia, pesos, porciones, pronosticar, razonVenta, slug,
} from './plan'
import { estadisticasDemo } from './estadisticas'
import type { Aprendido, Escenario, Estadisticas, Ingrediente, IngredienteNuevo, MensajeChat, Plan, Plato, PlatoNuevo, Propuesta, Venta } from './types'

const URL_API = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '')
const CLAVE = import.meta.env.VITE_API_KEY as string | undefined

export const MODO: 'api' | 'demo' = URL_API ? 'api' : 'demo'
export const API_URL = URL_API ?? 'https://<id>.execute-api.us-east-2.amazonaws.com/v1'
export const API_KEY = CLAVE ?? ''

const TIEMPO_MAX_MS = 25000

async function llamar<T>(ruta: string, init?: RequestInit): Promise<T> {
  const control = new AbortController()
  const reloj = setTimeout(() => control.abort(), TIEMPO_MAX_MS)
  try {
    const r = await fetch(`${URL_API}${ruta}`, {
      ...init,
      signal: control.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': CLAVE ?? '', ...(init?.headers ?? {}) },
    })
    if (!r.ok) {
      const texto = await r.text()
      let detalle = texto
      try { detalle = (JSON.parse(texto) as { error?: string; message?: string }).error ?? (JSON.parse(texto) as { message?: string }).message ?? texto } catch { /* no era JSON */ }
      throw new Error(`La API respondió ${r.status}: ${detalle.slice(0, 300)}`)
    }
    return (await r.json()) as T
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('La API tardó demasiado en responder. Intenta de nuevo.')
    if (e instanceof TypeError) throw new Error('No se pudo conectar con la API. Revisa tu conexión.')
    throw e
  } finally {
    clearTimeout(reloj)
  }
}

function qs(e: Escenario): string {
  const p = new URLSearchParams({ date: e.fecha })
  p.set('lluvia', String(e.lluvia))
  p.set('festivo', String(e.festivo))
  p.set('quincena', String(e.quincena))
  return p.toString()
}

// Inventario, platos y ventas en memoria para el modo demo (se pierden al recargar).
let inventarioDemo: Ingrediente[] = INGREDIENTES.map((i) => ({ ...i }))
let platosDemo: Plato[] = PLATOS
const ventasDemo = new Map<string, number>() // "fecha#plato_id" -> unidades

export async function obtenerPlatos(): Promise<Plato[]> {
  if (MODO === 'demo') return platosDemo
  return (await llamar<{ dishes: Plato[] }>('/dishes')).dishes
}

export interface ResultadoVentas {
  guardadas: number
  aprendizaje: Aprendido[]
  dia_raro?: string
}

// lluvia: si llovió ese día. Así PreB no confunde "vendí más sopa porque llovió" con "vendo más sopa".
// diaRaro: motivo de un día fuera de lo normal (paro, partido…). Las ventas se guardan, pero no enseñan.
export async function guardarVentas(fecha: string, items: Venta[], lluvia = false, diaRaro: string | null = null): Promise<ResultadoVentas> {
  if (MODO === 'demo') {
    if (fecha > hoyColombia()) throw new Error('No se pueden registrar ventas de una fecha futura')
    for (const v of items) {
      if (!platosDemo.some((p) => p.id === v.plato_id)) throw new Error(`El plato ${v.plato_id} no existe`)
    }
    // Mismo aprendizaje que el backend: lo vendido contra el pronóstico sin ajuste de ese día.
    const esc = { ...escenarioPorDefecto(fecha), lluvia }
    const pron = new Map(pronosticar(platosDemo, esc, false).map((p) => [p.plato_id, p.unidades]))
    const vendidas = new Map(items.map((v) => [v.plato_id, v.unidades]))
    const aprendizaje: Aprendido[] = []
    platosDemo = platosDemo.map((p) => {
      const u = vendidas.get(p.id)
      if (u === undefined) return p
      let nuevo = p
      // Mismo conteo que el backend: un día con ventas registradas, sin contar dos veces el mismo día.
      if (p.venta_estimada !== undefined && !ventasDemo.has(`${fecha}#${p.id}`)) {
        nuevo = { ...nuevo, dias_con_venta: (p.dias_con_venta ?? 0) + 1 }
      }
      if (diaRaro) {
        if (!p.aprendizaje || !(fecha in p.aprendizaje)) return nuevo
        const resto = Object.fromEntries(Object.entries(p.aprendizaje).filter(([f]) => f !== fecha))
        return { ...nuevo, aprendizaje: resto }
      }
      const razon = razonVenta(u, pron.get(p.id) ?? 0)
      if (razon === null) return nuevo
      const todo = { ...(p.aprendizaje ?? {}), [fecha]: razon }
      const apr = Object.fromEntries(Object.keys(todo).sort().slice(-APRENDIZAJE_MAX_DIAS).map((f) => [f, todo[f]]))
      aprendizaje.push({ plato_id: p.id, vendidas: u, pronostico: pron.get(p.id) ?? 0, ajuste: ajusteAprendido({ aprendizaje: apr }), dias: Object.keys(apr).length })
      return { ...nuevo, aprendizaje: apr }
    })
    for (const v of items) ventasDemo.set(`${fecha}#${v.plato_id}`, v.unidades)
    return { guardadas: items.length, aprendizaje, dia_raro: diaRaro ?? undefined }
  }
  const r = await llamar<Partial<ResultadoVentas>>('/sales', {
    method: 'POST', body: JSON.stringify({ date: fecha, items, lluvia, ...(diaRaro ? { dia_raro: diaRaro } : {}) }),
  })
  return { guardadas: r.guardadas ?? items.length, aprendizaje: r.aprendizaje ?? [], dia_raro: r.dia_raro }
}

// Ventas ya registradas en esta sesión (solo modo demo; la API no tiene GET /sales).
export function ventasGuardadasDemo(fecha: string): Map<string, number> {
  const m = new Map<string, number>()
  for (const [k, u] of ventasDemo) if (k.startsWith(`${fecha}#`)) m.set(k.slice(fecha.length + 1), u)
  return m
}

export async function crearPlato(nuevo: PlatoNuevo): Promise<Plato> {
  if (MODO === 'api') return (await llamar<{ dish: Plato }>('/dishes', { method: 'POST', body: JSON.stringify(nuevo) })).dish
  // Modo demo: las mismas reglas que valida el backend en POST /dishes.
  const id = slug(nuevo.nombre)
  if (!id) throw new Error('El nombre necesita letras o números')
  if (platosDemo.some((p) => p.id === id)) throw new Error(`Ya existe un plato con el id ${id}`)
  const receta = nuevo.receta.map((l) => {
    if ('nuevo' in l) {
      const ingId = slug(l.nuevo.nombre)
      if (!ingId) throw new Error('El ingrediente nuevo necesita letras o números en el nombre')
      if (inventarioDemo.some((i) => i.id === ingId)) throw new Error(`El ingrediente ${ingId} ya existe: elígelo de la lista`)
      inventarioDemo = [...inventarioDemo, { id: ingId, ...l.nuevo }]
      return { ingrediente_id: ingId, cantidad: l.cantidad }
    }
    return { ingrediente_id: l.ingrediente_id, cantidad: l.cantidad }
  })
  const plato: Plato = {
    id, nombre: nuevo.nombre.trim(), categoria: nuevo.categoria, precio: nuevo.precio,
    base: nuevo.venta_estimada, venta_estimada: nuevo.venta_estimada, dias_con_venta: 0, creado: hoyColombia(),
    efectos: efectosPromedio(platosDemo, nuevo.categoria), receta,
  }
  platosDemo = [...platosDemo, plato]
  return plato
}

// Estadísticas de los últimos días: ventas registradas en el portal o enviadas por un sistema de caja a POST /sales.
export async function obtenerEstadisticas(dias: number, platos: Plato[]): Promise<Estadisticas> {
  if (MODO === 'demo') return estadisticasDemo(platos, dias)
  return llamar<Estadisticas>(`/stats?days=${dias}`)
}

export async function obtenerInventario(): Promise<Ingrediente[]> {
  if (MODO === 'demo') return inventarioDemo.map((i) => ({ ...i }))
  return (await llamar<{ inventory: Ingrediente[] }>('/inventory')).inventory
}

// Un ingrediente suelto, sin plato: mismas reglas que POST /inventory.
export async function crearIngrediente(n: IngredienteNuevo): Promise<Ingrediente> {
  if (MODO === 'api') return (await llamar<{ ingredient: Ingrediente }>('/inventory', { method: 'POST', body: JSON.stringify(n) })).ingredient
  const id = slug(n.nombre)
  if (!id) throw new Error('El nombre necesita letras o números')
  if (inventarioDemo.some((i) => i.id === id)) throw new Error(`El ingrediente ${id} ya existe`)
  const ing: Ingrediente = { id, ...n, nombre: n.nombre.trim() }
  inventarioDemo = [...inventarioDemo, ing]
  return ing
}

export async function guardarInventario(items: Ingrediente[]): Promise<void> {
  if (MODO === 'demo') {
    inventarioDemo = items.map((i) => ({ ...i }))
    return
  }
  const limpio = (n: number) => (Number.isFinite(n) && n >= 0 ? n : 0)
  await llamar('/inventory', {
    method: 'PUT',
    body: JSON.stringify({
      items: items.map(({ id, stock, vence_en_dias, costo }) => ({ id, stock: limpio(stock), vence_en_dias: limpio(vence_en_dias), costo: limpio(costo) })),
    }),
  })
}

// Planes ya redactados por Bedrock, por escenario: volver a un interruptor ya probado es instantáneo.
const planesRedactados = new Map<string, Plan>()

// Los números salen de DynamoDB y SageMaker en ~0,3 s; la redacción de Bedrock tarda 2-4 s.
// Por eso el portal pide primero el plan sin redactar (redactar=false) y luego el redactado.
export function planEnCache(esc: Escenario): Plan | undefined {
  return planesRedactados.get(qs(esc))
}

export async function obtenerPlan(esc: Escenario, platos: Plato[], inv: Ingrediente[], redactar = true): Promise<Plan> {
  if (MODO === 'demo') return calcularPlan(platos, inv, esc)
  const clave = qs(esc)
  if (redactar && planesRedactados.has(clave)) return planesRedactados.get(clave)!
  const plan = await llamar<Plan>(`/recommendations?${clave}${redactar ? '' : '&redactar=false'}`)
  if (redactar) planesRedactados.set(clave, plan)
  return plan
}

// El inventario cambió: los planes guardados ya no sirven.
export function olvidarPlanes(): void {
  planesRedactados.clear()
}

export interface RespuestaChat {
  texto: string
  propuestas: Propuesta[]
}

// El copiloto responde y puede PROPONER cambios (inventario, ventas, escenario). Nada se guarda hasta que el dueño confirma.
export async function preguntar(historial: MensajeChat[], esc: Escenario, plan: Plan,
  platos: Plato[], inv: Ingrediente[]): Promise<RespuestaChat> {
  const ultima = historial[historial.length - 1].texto
  if (MODO === 'api') {
    try {
      const r = await llamar<{ answer: string; propuestas?: Propuesta[] }>('/chat', {
        method: 'POST',
        body: JSON.stringify({ message: ultima, history: historial.slice(-7).map(({ rol, texto }) => ({ rol, texto })), scenario: esc }),
      })
      if (typeof r.answer === 'string' && r.answer.trim()) {
        return { texto: r.answer, propuestas: Array.isArray(r.propuestas) ? r.propuestas : [] }
      }
    } catch (e) {
      // Si Bedrock no responde, se contesta con los números del plan que ya tenemos.
      return { texto: `${respuestaDemo(ultima, plan, platos, inv)}\n\n(El asistente de IA no respondió; esta respuesta sale directo del plan. ${(e as Error).message})`, propuestas: [] }
    }
  }
  return { texto: respuestaDemo(ultima, plan, platos, inv), propuestas: [] }
}

// ---- Respuestas del chat en modo demo (sin Bedrock): usan solo los números del plan ----
function normalizar(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

// Palabra completa (con plural simple): evita que "sal" coincida con "salida".
function tienePalabra(q: string, palabra: string): boolean {
  const p = palabra.replace(/[^a-z0-9]/g, '')
  return p.length > 0 && new RegExp(`\\b${p}(s|es)?\\b`).test(q)
}

function respuestaDemo(pregunta: string, plan: Plan, platos: Plato[], inv: Ingrediente[]): string {
  const q = normalizar(pregunta)
  const ing = inv.find((i) => tienePalabra(q, normalizar(i.nombre).split(' ')[0]) || tienePalabra(q, normalizar(i.id)))
  const dia = fechaLarga(plan.escenario.fecha)

  if (ing) {
    const compra = plan.compras.find((c) => c.ingrediente_id === ing.id)
    const sob = plan.sobrantes.find((s) => s.ingrediente_id === ing.id)
    const usan = platos.filter((p) => p.receta.some((l) => l.ingrediente_id === ing.id))
    if (compra) {
      return `Para el ${dia} te falta ${ing.nombre.toLowerCase()}: necesitas ${cantidad(compra.necesita, ing.unidad)} y tienes ${cantidad(compra.tiene, ing.unidad)}. Compra ${cantidad(compra.comprar, ing.unidad)} (unos ${pesos(compra.costo)}).`
    }
    if (sob) {
      const plato = platos.find((p) => p.id === sob.plato_sugerido)
      return `Te sobran ${cantidad(sob.sobra, ing.unidad)} de ${ing.nombre.toLowerCase()} y se daña${sob.vence_en_dias <= 1 ? ' mañana' : ` en ${sob.vence_en_dias} días`}. ${plato ? `Sácalo como ${plato.nombre.toLowerCase()} del día, con un precio de promoción.` : 'Úsalo en el menú del día.'}`
    }
    return `Con lo que tienes de ${ing.nombre.toLowerCase()} (${cantidad(ing.stock, ing.unidad)}) alcanza para el ${dia}. Lo usan ${usan.map((p) => p.nombre.toLowerCase()).join(', ') || 'ningún plato'}.`
  }
  if (q.includes('compr')) {
    if (!plan.compras.length) return `Para el ${dia} no necesitas comprar nada: el inventario alcanza.`
    return `Para el ${dia} compra: ${plan.compras.map((c) => {
      const i = inv.find((x) => x.id === c.ingrediente_id)!
      return `${cantidad(c.comprar, i.unidad)} de ${i.nombre.toLowerCase()}`
    }).join(', ')}. Total aproximado: ${pesos(plan.totales.costo_compras)}.`
  }
  if (q.includes('sobr') || /\bdan/.test(q) || q.includes('venc') || q.includes('promo')) {
    if (!plan.sobrantes.length) return `No hay ingredientes a punto de dañarse que sobren para el ${dia}.`
    return plan.sobrantes.map((s) => {
      const i = inv.find((x) => x.id === s.ingrediente_id)!
      const p = platos.find((x) => x.id === s.plato_sugerido)
      return `Sobran ${cantidad(s.sobra, i.unidad)} de ${i.nombre.toLowerCase()}${p ? `: promociona ${p.nombre.toLowerCase()}` : ''}.`
    }).join(' ')
  }
  const plato = platos.find((p) => tienePalabra(q, normalizar(p.nombre).split(' ')[0]))
  if (plato || q.includes('prepar') || q.includes('cuant')) {
    const lista = plato ? plan.pronostico.filter((p) => p.plato_id === plato.id) : [...plan.pronostico].sort((a, b) => b.unidades - a.unidades).slice(0, 5)
    return `Para el ${dia}: ${lista.map((p) => {
      const pl = platos.find((x) => x.id === p.plato_id)!
      return `${pl.nombre.toLowerCase()} ${porciones(p.unidades)} (entre ${p.minimo} y ${p.maximo})`
    }).join('; ')}.`
  }
  if (q.includes('llu') || q.includes('festiv') || q.includes('quincen')) {
    return 'Usa los interruptores de "¿Y si…?" en el Panel del día: el plan se recalcula al instante con lluvia, festivo o quincena.'
  }
  return `Puedo responder sobre compras, sobrantes, cuánto preparar o un ingrediente (por ejemplo: "¿qué hago con el pollo?"). Para el ${dia} se esperan ${porciones(plan.totales.porciones)}.`
}
