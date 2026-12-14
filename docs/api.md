# API de PreB

Base: `https://ybkubiroqk.execute-api.us-east-2.amazonaws.com/v1`

Contrato formal (OpenAPI 3): [`portal/public/openapi.yaml`](../portal/public/openapi.yaml). El portal lo muestra en la vista de desarrolladores.

## Autenticación

Todas las rutas exigen el encabezado `x-api-key`. Pídele la clave a quien administra el stack (ver [seguridad.md](seguridad.md)); nunca la subas al repositorio.

```bash
curl -H "x-api-key: $PREB_API_KEY" \
  "https://ybkubiroqk.execute-api.us-east-2.amazonaws.com/v1/forecast?date=2026-12-14&lluvia=true"
```

## Parámetros de escenario

Los usan `GET /forecast` y `GET /recommendations`.

| Parámetro | Tipo | Por defecto |
| --- | --- | --- |
| `date` | `AAAA-MM-DD` | mañana, hora de Colombia |
| `lluvia` | booleano | `false` |
| `festivo` | booleano | según el calendario de Colombia |
| `quincena` | booleano | `true` los días 14, 15, 16, 29, 30, 31 y 1 |

Se aceptan como verdadero `1`, `true`, `si`, `sí` y `yes`; cualquier otro valor es falso.

## Endpoints

| Método y ruta | Qué hace | Respuesta |
| --- | --- | --- |
| `GET /forecast` | Pronóstico por plato | `200 {escenario, forecast[]}` |
| `GET /recommendations` | Plan del día: pronóstico, compras, sobrantes, hasta 5 acciones y totales. `redactar=false` omite Bedrock | `200` plan; `redactado_por` es `plantilla` o `bedrock` |
| `POST /chat` | Pregunta libre o algo que pasó. Cuerpo: `{message, history?, scenario?}` | `200 {answer, propuestas}` |
| `GET /inventory` | Inventario actual | `200 {inventory[]}` |
| `PUT /inventory` | Actualiza existencias. Cuerpo: `{items: [{id, stock, vence_en_dias}]}` | `200 {actualizados}` |
| `GET /dishes` | Platos con recetas y efectos | `200 {dishes[]}` |
| `POST /dishes` | Crea un plato. Cuerpo: `{nombre, categoria?, precio, venta_estimada, receta: [{ingrediente_id, cantidad} \| {nuevo: {nombre, unidad, costo, compra_minima?, stock?, vence_en_dias?}, cantidad}]}` | `201 {dish, ingredientes_nuevos[]}` |
| `POST /inventory` | Agrega un ingrediente. Cuerpo: `{nombre, unidad: g\|ml\|und, costo, stock?, compra_minima?, vence_en_dias?}`; `costo` es por kg, litro o unidad | `201 {ingredient}` |
| `GET /stats?days=30` | Estadísticas de los últimos 7 a 90 días: totales, vendido vs. pronosticado por día, platos más vendidos, promedio por día de la semana y acierto del pronóstico | `200 {totales, precision, dias, platos, semana, simulado}` |
| `POST /sales` | Guarda las ventas de un día y aprende de ellas. Cuerpo: `{date, items: [{plato_id, unidades}], lluvia?, dia_raro?}` | `201 {guardadas, aprendizaje}` |

Cada elemento de `forecast` trae `plato_id`, `unidades`, `minimo`, `maximo`, `normal` y `motivos`. Cada acción trae `tipo` (`comprar`, `preparar`, `promocionar` o `alerta`), `ref`, `que`, `cuanto` y `por_que`.

Reglas de validación:

- `PUT /inventory`: `items` no vacío, máximo 200; `id` texto, `stock` y `vence_en_dias` números mayores o iguales a 0.
- `POST /sales`: `date` obligatoria y no futura (hora de Colombia); `items` no vacío, máximo 200; `plato_id` debe existir; `unidades` entero entre 0 y 100000. Volver a enviar el mismo día y plato reemplaza el valor.
- `POST /dishes`: `nombre` de 1 a 80 caracteres (el `id` es el nombre sin tildes ni espacios: `Ajiaco santafereño` → `ajiaco-santafereno`); `categoria` una de `Plato fuerte`, `Sopa`, `Bebida`, `Postre`, `Rápida` (por defecto `Plato fuerte`); `precio` y `venta_estimada` números ≥ 0; `receta` de 1 a 30 líneas con `cantidad` > 0 por porción, en la unidad del ingrediente. Cada `ingrediente_id` debe existir en el inventario; un ingrediente `nuevo` necesita `nombre`, `unidad` (`g`, `ml` o `und`) y `costo`, y se crea en el inventario en la misma operación (con `stock` 0 si no se envía). Plato e ingredientes nuevos se guardan juntos o no se guarda nada.

**Pronóstico de un plato nuevo.** Mientras tenga menos de 14 días con ventas registradas en `POST /sales`, su venta normal es `venta_estimada` (porciones de un jueves normal) × el factor del día de la semana, y encima se aplican lluvia, festivo y quincena con el promedio de los factores de su categoría. No se usa la predicción de SageMaker y el motivo dice `plato nuevo: venta estimada`.

**Aprendizaje con el uso.** Cada venta de `POST /sales` se compara con lo que PreB pronosticaba para ese día sin ajuste: el calendario de esa fecha, la predicción de SageMaker si existe y `lluvia` (opcional, `true` si llovió). La razón vendido/pronosticado se guarda por fecha en el plato (últimas 8 semanas). El pronóstico usa dos ajustes: uno general del plato y otro del día de la semana (los sábados con los sábados), los dos con más peso para lo reciente y encogidos hacia lo neutro para que un día aislado mueva poco. El resultado se aplica a la venta normal y se explica en `motivos` (`según tus ventas +15%`). La respuesta trae `aprendizaje: [{plato_id, vendidas, pronostico, ajuste, dias}]` (`ajuste` es el general); si el pronóstico de un plato era menor que 1 porción no hay con qué comparar y se omite. Con `dia_raro` (`true` o un motivo corto como `"Partido de Colombia"`) las ventas se guardan marcadas, pero ese día no enseña, y si ya había enseñado se quita.

**Conectar un sistema de caja o facturación.** Basta con que al cierre del día envíe lo vendido a `POST /sales` (`{date, items: [{plato_id, unidades}]}`). PreB aprende de esas ventas y `GET /stats` las resume, que es lo que muestra la página Estadísticas del portal. En `GET /stats`, `pronostico` de cada día es el del modelo sin el ajuste aprendido (con la lluvia registrada ese día), para medirlo con honestidad; `precision.acierto_pct` es `100 × (1 − Σ|vendido − pronóstico| / Σ pronóstico)` sin los días raros, y `simulado` es `true` si alguna venta del periodo es de los datos de la demo.

- `PUT /inventory` acepta también `costo` en cada item para actualizar el precio del proveedor.
- `POST /chat`: `message` obligatorio; el historial usa `{rol: "usuario" | "copiloto", texto}` y se toman los últimos mensajes.

**El chat propone, no guarda.** Bedrock ve el plan, el inventario, las recetas con costo y ganancia por porción, y lo aprendido de las ventas. Si el dueño cuenta algo que pasó ("llegaron 5 kg de pollo", "hoy vendí 30 bandejas, llovió") o pregunta "¿y si llueve?", Bedrock elige una herramienta (`ajustar_inventario`, `registrar_ventas` o `ver_escenario`) y la API devuelve `propuestas: [{tipo, texto, datos}]` con el antes y el después calculados por el código (`Pollo: 9 kg → 14 kg`). Nada se guarda hasta que el cliente las confirma con `PUT /inventory` o `POST /sales`, que validan otra vez. Reglas: una pregunta nunca produce cambios de datos, se descartan ingredientes o platos que no existen, unidades que no cuadran (kg de algo que se cuenta por unidad), inventarios negativos y fechas futuras, y hay máximo 3 propuestas. Cada número de `answer` debe estar en el contexto (también en kg o L); si Bedrock inventa uno se reintenta una vez y, si insiste, se quita esa frase.

## Errores

El cuerpo siempre es `{"error": "mensaje"}`.

| Código | Cuándo |
| --- | --- |
| 400 | `date` con formato o valor inválido o futura en ventas, cuerpo que no es JSON u objeto, `items` inválidos, plato que no existe, receta o ingrediente inválido, falta `message` o `date` |
| 403 | Falta `x-api-key` o no es válida (responde API Gateway) |
| 404 | Ruta inexistente, restaurante sin platos o ingrediente que no existe en `PUT /inventory` |
| 409 | `POST /dishes` con un plato o un ingrediente nuevo que ya existe |
| 429 | Se superó la cuota o la tasa del plan de uso (responde API Gateway) |
| 500 | `Error interno` (el detalle queda solo en los registros de CloudWatch) |
| 503 | `POST /chat` cuando Bedrock no está disponible o no responde |

`GET /recommendations` nunca falla por Bedrock: si no responde, devuelve el texto de plantilla.
