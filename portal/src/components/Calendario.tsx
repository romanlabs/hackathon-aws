import { useCallback, useState } from 'react'
import { usePopover } from './Popover'

interface Props {
  value: string // AAAA-MM-DD
  onChange: (v: string) => void
  max?: string
  min?: string
  'aria-label'?: string
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const DIAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
const SEMANA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const iso = (a: number, m: number, d: number) => `${a}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const partes = (f: string) => { const [a, m, d] = f.split('-').map(Number); return { a, m: m - 1, d } }
const hoyLocal = () => { const h = new Date(); return iso(h.getFullYear(), h.getMonth(), h.getDate()) }

// Selector de fecha como el calendario compacto de iOS (UIDatePicker .inline).
export default function Calendario({ value, onChange, max, min, ...rest }: Props) {
  const [abierto, setAbierto] = useState(false)
  const v = partes(value)
  const [vista, setVista] = useState({ a: v.a, m: v.m })
  const cerrar = useCallback(() => setAbierto(false), [])
  const caja = usePopover(abierto, cerrar)
  const hoy = hoyLocal()

  const abrir = () => { setVista({ a: v.a, m: v.m }); setAbierto((x) => !x) }
  const mover = (n: number) => setVista(({ a, m }) => { const t = new Date(a, m + n, 1); return { a: t.getFullYear(), m: t.getMonth() } })
  const primero = (new Date(vista.a, vista.m, 1).getDay() + 6) % 7 // lunes = 0
  const total = new Date(vista.a, vista.m + 1, 0).getDate()
  const fuera = (f: string) => (max !== undefined && f > max) || (min !== undefined && f < min)
  const elegir = (f: string) => { if (!fuera(f)) { onChange(f); setAbierto(false) } }
  const dia = new Date(v.a, v.m, v.d).getDay()
  const ultimoMes = max ? partes(max) : null
  const sinSiguiente = ultimoMes !== null && (vista.a > ultimoMes.a || (vista.a === ultimoMes.a && vista.m >= ultimoMes.m))

  return (
    <div className="desplegable" ref={caja}>
      <button type="button" className="celda selector fecha" data-disparador aria-haspopup="dialog" aria-expanded={abierto}
        aria-label={`${rest['aria-label'] ?? 'Fecha'}: ${v.d} de ${MESES[v.m]} de ${v.a}`} onClick={abrir}>
        <span>{SEMANA[dia]} {v.d} {CORTOS[v.m]} {v.a}</span>
      </button>
      {abierto && (
        <div className="calendario" role="dialog" aria-label={rest['aria-label'] ?? 'Elegir fecha'}>
          <div className="cal-cab">
            <b>{MESES[vista.m]} {vista.a}</b>
            <span>
              <button type="button" aria-label="Mes anterior" onClick={() => mover(-1)}><svg viewBox="0 0 16 16"><path d="M10 3 5 8l5 5" /></svg></button>
              <button type="button" aria-label="Mes siguiente" disabled={sinSiguiente} onClick={() => mover(1)}><svg viewBox="0 0 16 16"><path d="m6 3 5 5-5 5" /></svg></button>
            </span>
          </div>
          <div className="cal-rejilla" role="grid">
            {DIAS.map((d) => <span key={d} className="cal-dia-semana" aria-hidden="true">{d}</span>)}
            {Array.from({ length: primero }, (_, i) => <span key={`v${i}`} />)}
            {Array.from({ length: total }, (_, i) => {
              const f = iso(vista.a, vista.m, i + 1)
              const cls = ['cal-dia', f === value && 'elegido', f === hoy && 'hoy'].filter(Boolean).join(' ')
              return (
                <button key={f} type="button" className={cls} disabled={fuera(f)} aria-pressed={f === value}
                  aria-label={`${i + 1} de ${MESES[vista.m]}`} onClick={() => elegir(f)}>{i + 1}</button>
              )
            })}
          </div>
          {!fuera(hoy) && hoy !== value && (
            <button type="button" className="cal-hoy" onClick={() => elegir(hoy)}>Hoy</button>
          )}
        </div>
      )}
    </div>
  )
}
