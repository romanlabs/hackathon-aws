import { useEffect, useLayoutEffect, useRef } from 'react'

// Cierra con clic afuera o Escape; devuelve el foco al botón que lo abrió.
export function usePopover(abierto: boolean, cerrar: () => void) {
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: PointerEvent) => { if (caja.current && !caja.current.contains(e.target as Node)) cerrar() }
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { cerrar(); (caja.current?.querySelector('[data-disparador]') as HTMLElement | null)?.focus() }
    }
    document.addEventListener('pointerdown', fuera)
    document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('pointerdown', fuera); document.removeEventListener('keydown', tecla) }
  }, [abierto, cerrar])
  // Si el panel se sale por la derecha, se alinea al borde derecho del botón.
  useLayoutEffect(() => {
    if (!abierto || !caja.current) return
    const panel = caja.current.querySelector('.menu-emergente, .calendario') as HTMLElement | null
    if (!panel) return
    panel.classList.remove('a-la-derecha')
    if (panel.getBoundingClientRect().right > window.innerWidth - 12) panel.classList.add('a-la-derecha')
  }, [abierto])
  return caja
}
