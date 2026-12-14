import { useCallback, useEffect, useRef, useState } from 'react'
import { usePopover } from './Popover'

export interface Opcion { value: string; label: string }

interface Props {
  value: string
  opciones: Opcion[]
  onChange: (v: string) => void
  'aria-label'?: string
  placeholder?: string
}

// Botón emergente como NSPopUpButton / UIMenu: muestra la opción elegida y abre una lista con ✓.
export default function Selector({ value, opciones, onChange, placeholder = 'Elige…', ...rest }: Props) {
  const [abierto, setAbierto] = useState(false)
  const [activa, setActiva] = useState(0)
  const cerrar = useCallback(() => setAbierto(false), [])
  const caja = usePopover(abierto, cerrar)
  const lista = useRef<HTMLUListElement>(null)
  const actual = opciones.find((o) => o.value === value)

  useEffect(() => {
    if (!abierto) return
    const i = Math.max(0, opciones.findIndex((o) => o.value === value))
    setActiva(i)
    requestAnimationFrame(() => {
      lista.current?.focus()
      ;(lista.current?.children[i] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' })
    })
  }, [abierto]) // eslint-disable-line react-hooks/exhaustive-deps

  const elegir = (v: string) => { onChange(v); setAbierto(false); (caja.current?.querySelector('[data-disparador]') as HTMLElement | null)?.focus() }
  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiva((i) => Math.min(opciones.length - 1, i + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActiva((i) => Math.max(0, i - 1)) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); elegir(opciones[activa].value) }
    else if (e.key === 'Tab') setAbierto(false)
  }
  useEffect(() => { (lista.current?.children[activa] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' }) }, [activa])

  return (
    <div className="desplegable" ref={caja}>
      <button type="button" className="celda selector" data-disparador aria-haspopup="listbox" aria-expanded={abierto}
        aria-label={rest['aria-label']} onClick={() => setAbierto((v) => !v)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAbierto(true) } }}>
        <span className={actual ? '' : 'suave'}>{actual?.label ?? placeholder}</span>
        <svg viewBox="0 0 12 16" aria-hidden="true"><path d="M3 6l3-3 3 3M3 10l3 3 3-3" /></svg>
      </button>
      {abierto && (
        <ul ref={lista} className="menu-emergente" role="listbox" tabIndex={-1} aria-label={rest['aria-label']}
          aria-activedescendant={`op-${activa}`} onKeyDown={teclas}>
          {opciones.map((o, i) => (
            <li key={o.value} id={`op-${i}`} role="option" aria-selected={o.value === value}
              className={i === activa ? 'activa' : ''} onPointerEnter={() => setActiva(i)} onClick={() => elegir(o.value)}>
              <svg className="check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>
              {o.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
