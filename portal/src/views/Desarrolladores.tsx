import { useState } from 'react'
import { API_KEY, API_URL, MODO } from '../lib/api'
import { hoyColombia, manana } from '../lib/plan'

const ENDPOINTS = [
  ['GET', '/forecast', 'Porciones por plato para una fecha; acepta lluvia, festivo y quincena para simular'],
  ['GET', '/recommendations', 'Plan del día: compras, preparación, sobrantes y hasta 5 acciones'],
  ['POST', '/chat', 'Pregunta libre al copiloto; propone cambios que tú confirmas'],
  ['GET · PUT', '/inventory', 'Consultar el inventario y actualizar existencias y costos'],
  ['POST', '/inventory', 'Agregar un ingrediente: nombre, unidad, costo, existencias'],
  ['GET', '/dishes', 'Platos y recetas (gramos por porción)'],
  ['POST', '/dishes', 'Crear un plato: nombre, precio, ingredientes con gramos por porción y venta diaria estimada'],
  ['POST', '/sales', 'Registrar las ventas del día (desde tu caja o facturación): PreB aprende de ellas'],
  ['GET', '/stats', 'Estadísticas de 7 a 90 días: vendido vs. pronosticado, días de la semana y platos más vendidos'],
]

const PLANES = [
  { id: 'Gratis', precio: '0 USD', items: ['1.000 solicitudes al mes', '5 solicitudes por segundo', 'Pronóstico y recomendaciones'] },
  { id: 'Pro', precio: 'por definir', items: ['50.000 solicitudes al mes', '50 solicitudes por segundo', 'Chat con el copiloto'] },
]

const EJEMPLOS = ['Plan del día', 'Ventas', 'Nuevo plato', 'JavaScript', 'Python'] as const

export default function Desarrolladores() {
  const [ejemplo, setEjemplo] = useState<(typeof EJEMPLOS)[number]>('Plan del día')
  const [ver, setVer] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const copiar = () => {
    navigator.clipboard.writeText(API_KEY).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1800) }).catch(() => {})
  }
  const clave = API_KEY || 'TU_CLAVE_DE_API'
  const oculta = API_KEY ? API_KEY.slice(0, 4) + '•'.repeat(16) + API_KEY.slice(-4) : 'sin clave (modo demo)'
  const fecha = manana()
  const curl = `curl "${API_URL}/recommendations?date=${fecha}&lluvia=true" \\\n  -H "x-api-key: ${ver ? clave : 'TU_CLAVE_DE_API'}"`
  const ventas = `curl -X POST "${API_URL}/sales" \\\n  -H "x-api-key: TU_CLAVE_DE_API" -H "content-type: application/json" \\\n  -d '{"date": "${hoyColombia()}", "items": [{"plato_id": "pollo-asado", "unidades": 28}]}'`
  const plato = `curl -X POST "${API_URL}/dishes" \\\n  -H "x-api-key: TU_CLAVE_DE_API" -H "content-type: application/json" \\\n  -d '{"nombre": "Ajiaco", "categoria": "Sopa", "precio": 22000, "venta_estimada": 12,
       "receta": [{"ingrediente_id": "papa", "cantidad": 250},
                  {"nuevo": {"nombre": "Guascas", "unidad": "g", "costo": 30000}, "cantidad": 2}]}'`
  const js = `const r = await fetch(
  "${API_URL}/forecast?date=${fecha}",
  { headers: { "x-api-key": process.env.PREB_API_KEY } }
);
const { forecast } = await r.json();
// [{ plato_id: "pollo-asado", unidades: 31, minimo: 26, maximo: 36, ... }]`
  const py = `import os, requests
r = requests.get(
    "${API_URL}/recommendations",
    params={"date": "${fecha}", "festivo": "true"},
    headers={"x-api-key": os.environ["PREB_API_KEY"]},
)
for accion in r.json()["acciones"]:
    print(accion["que"], "→", accion["cuanto"])`

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Desarrolladores</h1>
          <p>Agrega el pronóstico de PreB a tu POS, app de domicilios o bot de WhatsApp.</p>
        </div>
        <a className="boton secundario" href="/openapi.yaml" download>Descargar OpenAPI</a>
      </div>

      <div className="rejilla dos">
        <section className="tarjeta">
          <h2>Tu clave de API</h2>
          <div className="fila mt">
            <span className="clave">{ver && API_KEY ? API_KEY : oculta}</span>
            {API_KEY && <button className="boton secundario" onClick={() => setVer(!ver)}>{ver ? 'Ocultar' : 'Mostrar'}</button>}
            {API_KEY && <button className="boton secundario" onClick={copiar}>{copiado ? 'Copiada' : 'Copiar'}</button>}
          </div>
          <p className="peq suave">Va en el encabezado <code>x-api-key</code> de cada solicitud. Base: <code>{API_URL}</code>{MODO === 'demo' && ' (aún sin desplegar)'}</p>
          <h3 className="mt" style={{ marginTop: 24 }}>Endpoints</h3>
          <table className="apilada">
            <tbody>
              {ENDPOINTS.map(([m, r, d]) => (
                <tr key={m + r}><td><span className="chip">{m}</span></td><td><code className="ruta">{r}</code></td><td className="peq suave">{d}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="tarjeta">
          <h2>Plan de uso</h2>
          <div className="planes mt">
            {PLANES.map((p, i) => (
              <div key={p.id} className={`plan-uso ${i === 0 ? 'actual' : ''}`}>
                <b>{p.id}</b> <span className="peq suave">{p.precio}</span>
                {i === 0 && <span className="chip verde" style={{ marginLeft: 6 }}>tu plan</span>}
                <ul>{p.items.map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
            ))}
          </div>
          <p className="peq suave">Los topes por cliente los aplica Amazon API Gateway con planes de uso.</p>
        </section>
      </div>

      <section className="tarjeta mt seccion-ejemplos">
        <div className="fila" style={{ justifyContent: 'space-between' }}>
          <h2>Ejemplos</h2>
          <div className="segmentado" role="tablist" aria-label="Ejemplo">
            {EJEMPLOS.map((e) => (
              <button key={e} role="tab" aria-selected={ejemplo === e} className={ejemplo === e ? 'activo' : ''} onClick={() => setEjemplo(e)}>{e}</button>
            ))}
          </div>
        </div>
        <pre className="codigo mt" tabIndex={0} role="tabpanel" aria-label={ejemplo}><code>{{ 'Plan del día': curl, Ventas: ventas, 'Nuevo plato': plato, JavaScript: js, Python: py }[ejemplo]}</code></pre>
      </section>
    </>
  )
}
