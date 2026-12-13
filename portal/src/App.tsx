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

const VISTAS: { id: Vista; nombre: string }[] = [
  { id: 'panel', nombre: 'Panel del día' },
  { id: 'inventario', nombre: 'Inventario y recetas' },
  { id: 'chat', nombre: 'Chat con el copiloto' },
  { id: 'dev', nombre: 'Desarrolladores' },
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
          <button key={v.id} className={vista === v.id ? 'activo' : ''} onClick={() => setVista(v.id)}>
            {v.nombre}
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
        {error && <div className="error">No se pudo cargar: {error}</div>}
        {vista === 'panel' && (
          <Panel plan={plan} anterior={anterior} platos={platos} inventario={inventario}
            escenario={escenario} setEscenario={setEscenario} />
        )}
        {vista === 'inventario' && <Inventario platos={platos} inventario={inventario} guardar={guardar} plan={plan} />}
        {vista === 'chat' && plan && (
          <Chat plan={plan} platos={platos} inventario={inventario} mensajes={mensajes} setMensajes={setMensajes} />
        )}
        {vista === 'dev' && <Desarrolladores />}
      </main>
    </div>
  )
}
