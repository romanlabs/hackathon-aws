import type React from 'react'
import { useCallback, useEffect, useState } from 'react'
import { RESTAURANTE } from './data/demo'
import { MODO, crearIngrediente, crearPlato, guardarInventario, guardarVentas, obtenerInventario, obtenerPlan, obtenerPlatos, olvidarPlanes, planEnCache } from './lib/api'
import { escenarioPorDefecto, manana } from './lib/plan'
import type { Escenario, Ingrediente, IngredienteNuevo, MensajeChat, Plan, Plato, PlatoNuevo, Propuesta, Venta } from './lib/types'
import Panel from './views/Panel'
import Inventario from './views/Inventario'
import Ventas from './views/Ventas'
import Chat from './views/Chat'
import Estadisticas from './views/Estadisticas'
import Desarrolladores from './views/Desarrolladores'

type Vista = 'panel' | 'ventas' | 'stats' | 'inventario' | 'chat' | 'dev'

// Glifos de barra lateral al estilo SF Symbols, tintados con el color de acento (como en macOS)
const t = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
const GLIFO: Record<Vista, React.ReactNode> = {
  panel: <svg viewBox="0 0 24 24" {...t}><rect x="3.5" y="3.5" width="7" height="7" rx="2" /><rect x="13.5" y="3.5" width="7" height="7" rx="2" /><rect x="3.5" y="13.5" width="7" height="7" rx="2" /><rect x="13.5" y="13.5" width="7" height="7" rx="2" /></svg>,
  ventas: <svg viewBox="0 0 24 24" {...t}><path d="M6 3.5h12v17l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4z" /><path d="M9 8h6M9 11.5h6M9 15h3.5" /></svg>,
  stats: <svg viewBox="0 0 24 24" {...t}><rect x="4" y="12.5" width="4" height="8" rx="1.2" /><rect x="10" y="7.5" width="4" height="13" rx="1.2" /><rect x="16" y="3.5" width="4" height="17" rx="1.2" /></svg>,
  inventario: <svg viewBox="0 0 24 24" {...t}><path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z" /><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9M7.8 5.3l8.5 4.5" /></svg>,
  chat: <svg viewBox="0 0 24 24" {...t}><path d="M12 4c4.7 0 8.5 3.1 8.5 7s-3.8 7-8.5 7c-.9 0-1.8-.1-2.6-.3L5 19.5l1.1-3.6C4.5 14.6 3.5 12.9 3.5 11c0-3.9 3.8-7 8.5-7z" /></svg>,
  dev: <svg viewBox="0 0 24 24" {...t}><path d="m8.5 7-5 5 5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15" /></svg>,
}

const VISTAS: { id: Vista; nombre: string; corto: string }[] = [
  { id: 'panel', nombre: 'Panel del día', corto: 'Hoy' },
  { id: 'ventas', nombre: 'Ventas del día', corto: 'Ventas' },
  { id: 'stats', nombre: 'Estadísticas', corto: 'Datos' },
  { id: 'inventario', nombre: 'Inventario y recetas', corto: 'Inventario' },
  { id: 'chat', nombre: 'Chat con el copiloto', corto: 'Copiloto' },
  { id: 'dev', nombre: 'Desarrolladores', corto: 'API' },
]

// Cada vista tiene su dirección (#ventas, #estadisticas…): F5 deja en la misma pantalla y atrás/adelante funcionan.
const HASH: Record<Vista, string> = { panel: '', ventas: 'ventas', stats: 'estadisticas', inventario: 'inventario', chat: 'chat', dev: 'desarrolladores' }
const vistaDeHash = (): Vista => {
  const h = decodeURIComponent(location.hash.slice(1))
  return (Object.keys(HASH) as Vista[]).find((v) => HASH[v] === h) ?? 'panel'
}

export default function App({ usuario, salir }: { usuario?: string; salir?: () => void }) {
  const [vista, setVistaEstado] = useState<Vista>(vistaDeHash)
  useEffect(() => {
    const alCambiar = () => setVistaEstado(vistaDeHash())
    window.addEventListener('hashchange', alCambiar)
    return () => window.removeEventListener('hashchange', alCambiar)
  }, [])
  const setVista = useCallback((v: Vista) => {
    if (v === vistaDeHash()) return
    if (HASH[v]) location.hash = HASH[v]
    else history.pushState(null, '', location.pathname + location.search)
    setVistaEstado(v)
  }, [])
  // Barra lateral plegable (como sidebar.left en macOS); se recuerda entre visitas.
  const [plegada, setPlegada] = useState(() => localStorage.getItem('preb-lateral') === 'plegada')
  useEffect(() => { localStorage.setItem('preb-lateral', plegada ? 'plegada' : 'abierta') }, [plegada])
  const [platos, setPlatos] = useState<Plato[]>([])
  const [inventario, setInventario] = useState<Ingrediente[]>([])
  const [escenario, setEscenario] = useState<Escenario>(() => escenarioPorDefecto(manana()))
  const [plan, setPlan] = useState<Plan | null>(null)
  const [anterior, setAnterior] = useState<Plan | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [mensajes, setMensajes] = useState<MensajeChat[]>([])

  useEffect(() => {
    Promise.all([obtenerPlatos(), obtenerInventario()])
      .then(([p, i]) => { setPlatos(p); setInventario(i) })
      .catch((e: Error) => setError(e.message))
  }, [])

  useEffect(() => {
    if (!platos.length) return
    let vigente = true
    const mostrar = (p: Plan) => { setPlan((viejo) => { setAnterior(viejo); return p }); setError(null) }
    const listo = MODO === 'api' ? planEnCache(escenario) : undefined
    if (listo) {
      mostrar(listo)
      return
    }
    // Fase 1 (API): los números sin redactar llegan rápido. Fase 2: el texto de Bedrock reemplaza las frases.
    let numeros = false
    if (MODO === 'api') {
      obtenerPlan(escenario, platos, inventario, false)
        .then((p) => { if (vigente && !numeros) { numeros = true; mostrar(p) } })
        .catch(() => { /* la fase 2 informa el error */ })
    }
    obtenerPlan(escenario, platos, inventario)
      .then((p) => {
        if (!vigente) return
        if (numeros) { setPlan(p); setError(null) } else { numeros = true; mostrar(p) }
      })
      .catch((e: Error) => vigente && !numeros && setError(e.message))
    return () => { vigente = false }
  }, [escenario, platos, inventario])

  const guardar = useCallback(async (items: Ingrediente[]) => {
    await guardarInventario(items)
    olvidarPlanes()
    setInventario(items)
  }, [])

  // Al crear un plato o registrar ventas se recargan platos e inventario: el plan de mañana se recalcula solo.
  const recargar = useCallback(async () => {
    const [p, i] = await Promise.all([obtenerPlatos(), obtenerInventario()])
    olvidarPlanes()
    setPlatos(p)
    setInventario(i)
  }, [])

  const nuevoPlato = useCallback(async (p: PlatoNuevo) => {
    const creado = await crearPlato(p)
    await recargar()
    return creado
  }, [recargar])

  const nuevoIngrediente = useCallback(async (n: IngredienteNuevo) => {
    const creado = await crearIngrediente(n)
    await recargar()
    return creado
  }, [recargar])

  // Las ventas enseñan a PreB: cambian el ajuste de cada plato, así que se recargan y el plan se recalcula.
  const ventas = useCallback(async (fecha: string, items: Venta[], lluvia: boolean, diaRaro: string | null = null) => {
    const r = await guardarVentas(fecha, items, lluvia, diaRaro)
    if (r.aprendizaje.length || diaRaro || platos.some((p) => p.venta_estimada !== undefined)) await recargar()
    return r
  }, [platos, recargar])

  // Cambios que propone el copiloto: se guardan con los mismos caminos (y validaciones) que las pantallas.
  const aplicar = useCallback(async (p: Propuesta) => {
    if (p.tipo === 'inventario') {
      await guardar(inventario.map((i) => (i.id === p.datos.id ? { ...i, stock: p.datos.stock } : i)))
    } else if (p.tipo === 'ventas') {
      await ventas(p.datos.fecha, p.datos.items, p.datos.lluvia, p.datos.dia_raro ?? null)
    } else {
      setEscenario(p.datos)
      setVista('panel')
      window.scrollTo({ top: 0 })
    }
  }, [inventario, guardar, ventas])

  return (
    <div className={plegada ? 'app plegada' : 'app'}>
      <nav className="lateral">
        <div className="marca">
          <div className="marca-texto"><b>PreB</b><span>copiloto de demanda</span></div>
          <button className="plegar" onClick={() => setPlegada((v) => !v)} aria-expanded={!plegada}
            aria-label={plegada ? 'Mostrar la barra lateral' : 'Ocultar la barra lateral'} title={plegada ? 'Mostrar la barra lateral' : 'Ocultar la barra lateral'}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              {[5.5, 12, 18.5].flatMap((y) => [5.5, 12, 18.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2" />))}
            </svg>
          </button>
        </div>
        {VISTAS.map((v) => (
          <button key={v.id} title={plegada ? v.nombre : undefined} className={vista === v.id ? 'activo' : ''} onPointerUp={() => window.scrollTo({ top: 0 })} aria-current={vista === v.id ? 'page' : undefined} onClick={() => setVista(v.id)}>
            <span className="glifo" aria-hidden="true">{GLIFO[v.id]}</span>
            <span className="nombre-largo">{v.nombre}</span>
            <span className="nombre-corto" aria-hidden="true">{v.corto}</span>
          </button>
        ))}
        <div className="pie">
          <div><b>{RESTAURANTE.nombre}</b></div>
          <div>{MODO === 'demo' ? 'Modo demo · datos simulados' : 'Conectado a la API'}</div>
          {usuario && <div>{usuario}</div>}
          {salir && <button onClick={salir}>Cerrar sesión</button>}
        </div>
      </nav>
      <main>
        {error && <div className="error" role="alert">No se pudo cargar: {error}</div>}
        {vista === 'panel' && (
          <Panel plan={plan} anterior={anterior} platos={platos} inventario={inventario}
            escenario={escenario} setEscenario={setEscenario} />
        )}
        {vista === 'ventas' && <Ventas platos={platos} guardar={ventas} />}
        {vista === 'stats' && <Estadisticas platos={platos} />}
        {vista === 'inventario' && <Inventario platos={platos} inventario={inventario} guardar={guardar} crearPlato={nuevoPlato} crearIngrediente={nuevoIngrediente} plan={plan} />}
        {vista === 'chat' && !plan && !error && <p className="cargando" role="status">Preparando el plan del día…</p>}
        {vista === 'chat' && plan && (
          <Chat plan={plan} platos={platos} inventario={inventario} mensajes={mensajes} setMensajes={setMensajes} aplicar={aplicar} />
        )}
        {vista === 'dev' && <Desarrolladores />}
      </main>
    </div>
  )
}
