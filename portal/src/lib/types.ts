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
  // Solo platos creados con POST /dishes: hasta 14 días de ventas su pronóstico es la venta estimada.
  venta_estimada?: number
  dias_con_venta?: number
  creado?: string // AAAA-MM-DD
  // Aprendizaje con el uso: {fecha: vendido / pronosticado}. Corrige el pronóstico del plato.
  aprendizaje?: Record<string, number>
}

// Lo que PreB aprendió al registrar ventas (respuesta de POST /sales).
export interface Aprendido {
  plato_id: string
  vendidas: number
  pronostico: number
  ajuste: number
  dias: number
}

export const CATEGORIAS: Plato['categoria'][] = ['Plato fuerte', 'Sopa', 'Bebida', 'Postre', 'Rápida']

// Cuerpo de POST /dishes: cada línea usa un ingrediente del inventario o crea uno nuevo.
export interface IngredienteNuevo {
  nombre: string
  unidad: Unidad
  costo: number
  compra_minima: number
  stock: number
  vence_en_dias: number
}

export type LineaNueva = { ingrediente_id: string; cantidad: number } | { nuevo: IngredienteNuevo; cantidad: number }

export interface PlatoNuevo {
  nombre: string
  categoria: Plato['categoria']
  precio: number
  venta_estimada: number
  receta: LineaNueva[]
}

export interface Venta {
  plato_id: string
  unidades: number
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
  propuestas?: Propuesta[]
}

// Cambio que propone el copiloto. El antes y el después los calcula la API; el dueño confirma.
export type Propuesta = { texto: string; estado?: 'confirmada' | 'descartada' | 'guardando' | string } & (
  | { tipo: 'inventario'; datos: { id: string; antes: number; stock: number } }
  | { tipo: 'ventas'; datos: { fecha: string; lluvia: boolean; dia_raro?: string | null; items: Venta[] } }
  | { tipo: 'escenario'; datos: Escenario }
)

// GET /stats: lo que llega por POST /sales (del portal o de un sistema de caja), resumido.
export interface DiaEstadistica {
  fecha: string
  porciones: number
  ingresos: number
  pronostico: number // lo que esperaba el modelo, sin el ajuste aprendido
  lluvia: boolean
  dia_raro: string | null
}

export interface Estadisticas {
  desde: string
  hasta: string
  simulado: boolean
  totales: { porciones: number; ingresos: number; dias_con_ventas: number; promedio_diario: number }
  precision: { acierto_pct: number; dias: number } | null
  dias: DiaEstadistica[]
  platos: { plato_id: string; nombre: string; porciones: number; ingresos: number }[]
  semana: { dia: string; promedio: number | null }[]
}
