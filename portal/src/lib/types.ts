// Contrato de datos de PreB. Es el mismo que usa la API (docs/openapi.yaml)
// y el backend (backend/src/preb/plan.py).

export type Unidad = 'g' | 'ml' | 'und'

export interface Ingrediente {
  id: string
  nombre: string
  unidad: Unidad
  stock: number // en la unidad del ingrediente
  vence_en_dias: number // días que le quedan antes de dañarse
  costo: number // pesos por kg, por litro o por unidad
  compra_minima: number // se compra en múltiplos de esto (g, ml o und)
}

export interface LineaReceta {
  ingrediente_id: string
  cantidad: number // por porción, en la unidad del ingrediente
}

// Cuánto cambia la venta del plato en cada situación (1 = no cambia).
export interface Efectos {
  lluvia: number
  festivo: number
  quincena: number
  fin_de_semana: number
}

export interface Plato {
  id: string
  nombre: string
  categoria: 'Plato fuerte' | 'Sopa' | 'Bebida' | 'Postre' | 'Rápida'
  precio: number // pesos
  base: number // porciones en un jueves normal
  efectos: Efectos
  receta: LineaReceta[]
}

export interface Escenario {
  fecha: string // AAAA-MM-DD
  lluvia: boolean
  festivo: boolean
  quincena: boolean
}

export interface Pronostico {
  plato_id: string
  unidades: number
  minimo: number
  maximo: number
  normal: number // lo que se vendería ese día de la semana sin lluvia, festivo ni quincena
  motivos: string[]
}

export interface Compra {
  ingrediente_id: string
  necesita: number
  tiene: number
  comprar: number
  costo: number
}

export interface Sobrante {
  ingrediente_id: string
  sobra: number
  vence_en_dias: number
  plato_sugerido: string | null
}

export type TipoAccion = 'comprar' | 'preparar' | 'promocionar' | 'alerta'

export interface Accion {
  tipo: TipoAccion
  ref: string // id del ingrediente o del plato al que se refiere
  que: string
  cuanto: string
  por_que: string
}

export interface Plan {
  escenario: Escenario
  pronostico: Pronostico[]
  compras: Compra[]
  sobrantes: Sobrante[]
  acciones: Accion[] // máximo 5
  totales: {
    porciones: number
    ingresos: number
    costo_compras: number
  }
  redactado_por: 'plantilla' | 'bedrock'
}

export interface MensajeChat {
  rol: 'usuario' | 'copiloto'
  texto: string
}
