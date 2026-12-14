import { useEffect, useRef, useState } from 'react'
import { MODO, preguntar } from '../lib/api'
import { fechaLarga } from '../lib/plan'
import type { Ingrediente, MensajeChat, Plan, Plato, Propuesta } from '../lib/types'

const SUGERENCIAS = [
  '¿Qué tengo que comprar?',
  'Llegaron 5 kg de pollo',
  '¿Y si llueve?',
  '¿Cuánto gano con la bandeja paisa?',
  '¿Qué se me va a dañar?',
]

const ETIQUETA: Record<Propuesta['tipo'], string> = { inventario: 'Inventario', ventas: 'Ventas', escenario: 'Simulador' }

interface Props {
  plan: Plan
  platos: Plato[]
  inventario: Ingrediente[]
  mensajes: MensajeChat[]
  setMensajes: (f: (m: MensajeChat[]) => MensajeChat[]) => void
  aplicar: (p: Propuesta) => Promise<void>
}

export default function Chat({ plan, platos, inventario, mensajes, setMensajes, aplicar }: Props) {
  const [texto, setTexto] = useState('')
  const [pensando, setPensando] = useState(false)
  const fin = useRef<HTMLDivElement>(null)
  useEffect(() => { fin.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }, [mensajes, pensando])

  const enviar = async (t: string) => {
    const pregunta = t.trim()
    if (!pregunta || pensando) return
    const historial: MensajeChat[] = [...mensajes, { rol: 'usuario', texto: pregunta }]
    setMensajes(() => historial)
    setTexto('')
    setPensando(true)
    try {
      const r = await preguntar(historial, plan.escenario, plan, platos, inventario)
      setMensajes((m) => [...m, { rol: 'copiloto', texto: r.texto, propuestas: r.propuestas.length ? r.propuestas : undefined }])
    } catch (e) {
      setMensajes((m) => [...m, { rol: 'copiloto', texto: `No pude responder: ${(e as Error).message}` }])
    } finally {
      setPensando(false)
    }
  }

  const marcar = (i: number, j: number, estado: string) =>
    setMensajes((ms) => ms.map((m, k) => (k !== i || !m.propuestas ? m : { ...m, propuestas: m.propuestas.map((p, l) => (l === j ? { ...p, estado } : p)) })))

  const confirmar = async (i: number, j: number, p: Propuesta) => {
    marcar(i, j, 'guardando')
    try {
      await aplicar(p)
      marcar(i, j, 'confirmada')
    } catch (e) {
      marcar(i, j, `No se pudo: ${(e as Error).message}`)
    }
  }

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Chat con el copiloto</h1>
          <p>Pregunta sobre el plan del {fechaLarga(plan.escenario.fecha)} o cuéntale lo que pasó. Si hay que cambiar algo, te lo propone y tú confirmas.</p>
        </div>
        <span className="aviso">{MODO === 'api' ? 'Responde Amazon Bedrock con los números del plan' : 'Modo demo: respuestas armadas con los números del plan'}</span>
      </div>
      <section className="tarjeta chat">
        <div className="mensajes" role="log" aria-live="polite" aria-label="Conversación">
          {mensajes.length === 0 && (
            <div className="vacio"><b>Pregúntale al copiloto</b>Por ejemplo: “¿qué hago con el pollo que me sobró?” o “hoy vendí 30 bandejas”. No inventa cantidades: usa las del plan, y nada se guarda sin que confirmes.</div>
          )}
          {mensajes.map((m, i) => (
            <div key={i} className={`turno ${m.rol}`}>
              <div className={`burbuja ${m.rol}${m.texto.startsWith('No pude responder') ? ' error-chat' : ''}`}>{m.texto}</div>
              {m.propuestas?.map((p, j) => {
                const hecho = p.estado === 'confirmada' || p.estado === 'descartada'
                return (
                  <div key={j} className={`propuesta${hecho ? ' cerrada' : ''}`}>
                    <span className="tipo">{ETIQUETA[p.tipo]}</span>
                    <p>{p.texto}</p>
                    {p.estado === 'confirmada' ? (
                      <span className="chip verde">{p.tipo === 'escenario' ? 'Abierto en el panel' : 'Guardado'}</span>
                    ) : p.estado === 'descartada' ? (
                      <span className="chip">Descartado</span>
                    ) : (
                      <div className="fila">
                        <button className="boton" disabled={p.estado === 'guardando'} onClick={() => void confirmar(i, j, p)}>
                          {p.estado === 'guardando' ? 'Guardando…' : p.tipo === 'escenario' ? 'Ver plan' : 'Confirmar'}
                        </button>
                        <button className="boton secundario" disabled={p.estado === 'guardando'} onClick={() => marcar(i, j, 'descartada')}>Descartar</button>
                        {p.estado && p.estado !== 'guardando' && <span className="chip rojo">{p.estado}</span>}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          ))}
          {pensando && <div className="burbuja copiloto" role="status"><span className="escribiendo" aria-label="El copiloto está escribiendo"><i /><i /><i /></span></div>}
          <div ref={fin} />
        </div>
        <div className="sugerencias">
          {SUGERENCIAS.map((s) => <button key={s} disabled={pensando} onClick={() => enviar(s)}>{s}</button>)}
        </div>
        <form className="entrada" onSubmit={(e) => { e.preventDefault(); void enviar(texto) }}>
          <input value={texto} autoComplete="off" enterKeyHint="send" onChange={(e) => setTexto(e.target.value)} placeholder="Escribe tu pregunta…" aria-label="Pregunta" />
          <button className="enviar" disabled={pensando || !texto.trim()} aria-label="Enviar">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5.5M6 11l6-6 6 6" /></svg>
          </button>
        </form>
      </section>
    </>
  )
}
