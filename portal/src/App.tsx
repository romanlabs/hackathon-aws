import type React from 'react'
import { useCallback, useEffect, useState } from 'react'
import { RESTAURANTE } from './data/demo'
import { MODO, guardarInventario, obtenerInventario, obtenerPlan, obtenerPlatos } from './lib/api'
import { escenarioPorDefecto, manana } from './lib/plan'
import type { Escenario, Ingrediente, MensajeChat, Plan, Plato } from './lib/types'
import Panel from './views/Panel'
import Inventario from './views/Inventario'
import Chat from './views/Chat'
import Desarrolladores from './views/Desarrolladores'

type Vista = 'panel' | 'inventario' | 'chat' | 'dev'

// Glifos de barra lateral al estilo SF Symbols, tintados con el color de acento (como en macOS)
const t = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
const GLIFO: Record<Vista, React.ReactNode> = {
  panel: <svg viewBox="0 0 24 24" {...t}><rect x="3.5" y="3.5" width="7" height="7" rx="2" /><rect x="13.5" y="3.5" width="7" height="7" rx="2" /><rect x="3.5" y="13.5" width="7" height="7" rx="2" /><rect x="13.5" y="13.5" width="7" height="7" rx="2" /></svg>,
  inventario: <svg viewBox="0 0 24 24" {...t}><path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z" /><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9M7.8 5.3l8.5 4.5" /></svg>,
  chat: <svg viewBox="0 0 24 24" {...t}><path d="M12 4c4.7 0 8.5 3.1 8.5 7s-3.8 7-8.5 7c-.9 0-1.8-.1-2.6-.3L5 19.5l1.1-3.6C4.5 14.6 3.5 12.9 3.5 11c0-3.9 3.8-7 8.5-7z" /></svg>,
  dev: <svg viewBox="0 0 24 24" {...t}><path d="m8.5 7-5 5 5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15" /></svg>,
}

const VISTAS: { id: Vista; nombre: string; corto: string }[] = [
  { id: 'panel', nombre: 'Panel del día', corto: 'Hoy' },
  { id: 'inventario', nombre: 'Inventario y recetas', corto: 'Inventario' },
  { id: 'chat', nombre: 'Chat con el copiloto', corto: 'Copiloto' },
  { id: 'dev', nombre: 'Desarrolladores', corto: 'API' },
]

export default function App({ usuario, salir }: { usuario?: string; salir?: () => void }) {
  const [vista, setVista] = useState<Vista>('panel')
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
    obtenerPlan(escenario, platos, inventario)
      .then((p) => {
        if (!vigente) return
        setPlan((viejo) => { setAnterior(viejo); return p })
        setError(null)
      })
      .catch((e: Error) => vigente && setError(e.message))
    return () => { vigente = false }
  }, [escenario, platos, inventario])

  const guardar = useCallback(async (items: Ingrediente[]) => {
    await guardarInventario(items)
    setInventario(items)
  }, [])

  return (
    <div className="app">
      <nav className="lateral">
        <div className="marca"><b>PreB</b><span>copiloto de demanda</span></div>
        {VISTAS.map((v) => (
          <button key={v.id} className={vista === v.id ? 'activo' : ''} onPointerUp={() => window.scrollTo({ top: 0 })} aria-current={vista === v.id ? 'page' : undefined} onClick={() => setVista(v.id)}>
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
        {vista === 'inventario' && <Inventario platos={platos} inventario={inventario} guardar={guardar} plan={plan} />}
        {vista === 'chat' && !plan && !error && <p className="cargando" role="status">Preparando el plan del día…</p>}
        {vista === 'chat' && plan && (
          <Chat plan={plan} platos={platos} inventario={inventario} mensajes={mensajes} setMensajes={setMensajes} />
        )}
        {vista === 'dev' && <Desarrolladores />}
      </main>
    </div>
  )
}
