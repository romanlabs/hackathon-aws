// Cliente de la API de PreB. Si no hay VITE_API_URL, el portal funciona en modo demo:
// calcula el plan en el navegador con los datos simulados, con la misma lógica que el backend.
import { INGREDIENTES, PLATOS } from '../data/demo'
import { cantidad, calcularPlan, fechaLarga, pesos } from './plan'
import type { Escenario, Ingrediente, MensajeChat, Plan, Plato } from './types'

const URL_API = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '')
const CLAVE = import.meta.env.VITE_API_KEY as string | undefined

export const MODO: 'api' | 'demo' = URL_API ? 'api' : 'demo'
export const API_URL = URL_API ?? 'https://<id>.execute-api.us-east-2.amazonaws.com/v1'
export const API_KEY = CLAVE ?? ''

async function llamar<T>(ruta: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${URL_API}${ruta}`, {
    ...init,
    headers: { 'content-type': 'application/json', 'x-api-key': CLAVE ?? '', ...(init?.headers ?? {}) },
  })
  if (!r.ok) throw new Error(`La API respondió ${r.status}: ${await r.text()}`)
  return r.json() as Promise<T>
}

function qs(e: Escenario): string {
  const p = new URLSearchParams({ date: e.fecha })
  p.set('lluvia', String(e.lluvia))
  p.set('festivo', String(e.festivo))
  p.set('quincena', String(e.quincena))
  return p.toString()
}

// Inventario en memoria para el modo demo (se pierde al recargar).
let inventarioDemo: Ingrediente[] = INGREDIENTES.map((i) => ({ ...i }))

export async function obtenerPlatos(): Promise<Plato[]> {
  if (MODO === 'demo') return PLATOS
  return (await llamar<{ dishes: Plato[] }>('/dishes')).dishes
}

export async function obtenerInventario(): Promise<Ingrediente[]> {
  if (MODO === 'demo') return inventarioDemo.map((i) => ({ ...i }))
  return (await llamar<{ inventory: Ingrediente[] }>('/inventory')).inventory
}

export async function guardarInventario(items: Ingrediente[]): Promise<void> {
  if (MODO === 'demo') {
    inventarioDemo = items.map((i) => ({ ...i }))
    return
  }
  await llamar('/inventory', {
    method: 'PUT',
    body: JSON.stringify({ items: items.map(({ id, stock, vence_en_dias }) => ({ id, stock, vence_en_dias })) }),
  })
}

export async function obtenerPlan(esc: Escenario, platos: Plato[], inv: Ingrediente[]): Promise<Plan> {
  if (MODO === 'demo') return calcularPlan(platos, inv, esc)
  return llamar<Plan>(`/recommendations?${qs(esc)}`)
}

export async function preguntar(historial: MensajeChat[], esc: Escenario, plan: Plan,
  platos: Plato[], inv: Ingrediente[]): Promise<string> {
  if (MODO === 'api') {
    const r = await llamar<{ answer: string }>('/chat', {
      method: 'POST',
      body: JSON.stringify({ message: historial[historial.length - 1].texto, history: historial.slice(-6), scenario: esc }),
    })
    return r.answer
  }
  return respuestaDemo(historial[historial.length - 1].texto, plan, platos, inv)
}

// ---- Respuestas del chat en modo demo (sin Bedrock): usan solo los números del plan ----
function normalizar(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

function respuestaDemo(pregunta: string, plan: Plan, platos: Plato[], inv: Ingrediente[]): string {
  const q = normalizar(pregunta)
  const ing = inv.find((i) => q.includes(normalizar(i.nombre).split(' ')[0]) || q.includes(i.id))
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
  if (q.includes('sobr') || q.includes('dan') || q.includes('venc') || q.includes('promo')) {
    if (!plan.sobrantes.length) return `No hay ingredientes a punto de dañarse que sobren para el ${dia}.`
    return plan.sobrantes.map((s) => {
      const i = inv.find((x) => x.id === s.ingrediente_id)!
      const p = platos.find((x) => x.id === s.plato_sugerido)
      return `Sobran ${cantidad(s.sobra, i.unidad)} de ${i.nombre.toLowerCase()}${p ? `: promociona ${p.nombre.toLowerCase()}` : ''}.`
    }).join(' ')
  }
  const plato = platos.find((p) => q.includes(normalizar(p.nombre).split(' ')[0]))
  if (plato || q.includes('prepar') || q.includes('cuant')) {
    const lista = plato ? plan.pronostico.filter((p) => p.plato_id === plato.id) : [...plan.pronostico].sort((a, b) => b.unidades - a.unidades).slice(0, 5)
    return `Para el ${dia}: ${lista.map((p) => {
      const pl = platos.find((x) => x.id === p.plato_id)!
      return `${pl.nombre.toLowerCase()} ${p.unidades} porciones (entre ${p.minimo} y ${p.maximo})`
    }).join('; ')}.`
  }
  if (q.includes('llu') || q.includes('festiv') || q.includes('quincen')) {
    return 'Usa los interruptores de "¿Y si…?" en el Panel del día: el plan se recalcula al instante con lluvia, festivo o quincena.'
  }
  return `Puedo responder sobre compras, sobrantes, cuánto preparar o un ingrediente (por ejemplo: "¿qué hago con el pollo?"). Mañana, ${dia}, se esperan ${plan.totales.porciones} porciones.`
}
