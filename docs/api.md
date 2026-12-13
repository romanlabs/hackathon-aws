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
| `POST /chat` | Pregunta libre. Cuerpo: `{message, history?, scenario?}` | `200 {answer}` |
| `GET /inventory` | Inventario actual | `200 {inventory[]}` |
| `PUT /inventory` | Actualiza existencias. Cuerpo: `{items: [{id, stock, vence_en_dias}]}` | `200 {actualizados}` |
| `GET /dishes` | Platos con recetas y efectos | `200 {dishes[]}` |
| `POST /sales` | Guarda las ventas de un día. Cuerpo: `{date, items: [{plato_id, unidades}]}` | `201 {guardadas}` |

Cada elemento de `forecast` trae `plato_id`, `unidades`, `minimo`, `maximo`, `normal` y `motivos`. Cada acción trae `tipo` (`comprar`, `preparar`, `promocionar` o `alerta`), `ref`, `que`, `cuanto` y `por_que`.

Reglas de validación:

- `PUT /inventory`: `items` no vacío, máximo 200; `id` texto, `stock` y `vence_en_dias` números mayores o iguales a 0.
- `POST /sales`: `date` obligatoria; `items` no vacío, máximo 200; `unidades` entero entre 0 y 100000.
- `POST /chat`: `message` obligatorio; el historial usa `{rol: "usuario" | "copiloto", texto}` y se toman los últimos mensajes.

## Errores

El cuerpo siempre es `{"error": "mensaje"}`.

| Código | Cuándo |
| --- | --- |
| 400 | `date` con formato o valor inválido, cuerpo que no es JSON u objeto, `items` inválidos, falta `message` o `date` |
| 403 | Falta `x-api-key` o no es válida (responde API Gateway) |
| 404 | Ruta inexistente, restaurante sin platos o ingrediente que no existe en `PUT /inventory` |
| 429 | Se superó la cuota o la tasa del plan de uso (responde API Gateway) |
| 500 | `Error interno` (el detalle queda solo en los registros de CloudWatch) |
| 503 | `POST /chat` cuando Bedrock no está disponible o no responde |

`GET /recommendations` nunca falla por Bedrock: si no responde, devuelve el texto de plantilla.
