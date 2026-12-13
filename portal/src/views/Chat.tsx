import { useEffect, useRef, useState } from 'react'
import { MODO, preguntar } from '../lib/api'
import { fechaLarga } from '../lib/plan'
import type { Ingrediente, MensajeChat, Plan, Plato } from '../lib/types'

const SUGERENCIAS = [
  '¿Qué hago con la ahuyama que me sobra?',
  '¿Qué tengo que comprar?',
  '¿Cuánto pollo asado preparo?',
  '¿Qué se me va a dañar?',
]

interface Props {
  plan: Plan
  platos: Plato[]
  inventario: Ingrediente[]
  mensajes: MensajeChat[]
  setMensajes: (f: (m: MensajeChat[]) => MensajeChat[]) => void
}

export default function Chat({ plan, platos, inventario, mensajes, setMensajes }: Props) {
  const [texto, setTexto] = useState('')
  const [pensando, setPensando] = useState(false)
  const fin = useRef<HTMLDivElement>(null)
  useEffect(() => { fin.current?.scrollIntoView({ behavior: 'smooth' }) }, [mensajes, pensando])

  const enviar = async (t: string) => {
    const pregunta = t.trim()
    if (!pregunta || pensando) return
    const historial: MensajeChat[] = [...mensajes, { rol: 'usuario', texto: pregunta }]
    setMensajes(() => historial)
    setTexto('')
    setPensando(true)
    try {
      const r = await preguntar(historial, plan.escenario, plan, platos, inventario)
      setMensajes((m) => [...m, { rol: 'copiloto', texto: r }])
    } catch (e) {
      setMensajes((m) => [...m, { rol: 'copiloto', texto: `No pude responder: ${(e as Error).message}` }])
    } finally {
      setPensando(false)
    }
  }

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Chat con el copiloto</h1>
          <p>Pregunta en palabras normales sobre el plan del {fechaLarga(plan.escenario.fecha)}.</p>
        </div>
        <span className="aviso">{MODO === 'api' ? 'Responde Amazon Bedrock con los números del plan' : 'Modo demo: respuestas armadas con los números del plan'}</span>
      </div>
      <section className="tarjeta chat">
        <div className="mensajes" aria-live="polite">
          {mensajes.length === 0 && (
            <p className="suave">Ejemplo: “¿qué hago con el pollo que me sobró?”. El copiloto no inventa cantidades: usa las del plan.</p>
          )}
          {mensajes.map((m, i) => <div key={i} className={`burbuja ${m.rol}`}>{m.texto}</div>)}
          {pensando && <div className="burbuja copiloto suave">Pensando…</div>}
          <div ref={fin} />
        </div>
        <div className="sugerencias">
          {SUGERENCIAS.map((s) => <button key={s} onClick={() => enviar(s)}>{s}</button>)}
        </div>
        <form className="entrada" onSubmit={(e) => { e.preventDefault(); void enviar(texto) }}>
          <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escribe tu pregunta…" aria-label="Pregunta" />
          <button className="boton" disabled={pensando || !texto.trim()}>Enviar</button>
        </form>
      </section>
    </>
  )
}
