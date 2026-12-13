# Datos de PreB en DynamoDB

Este es el contrato entre la parte de datos y modelo (Sergio) y la API y el portal (Román).
La API lee estas tablas tal cual. Los números van como Number de DynamoDB.

| Tabla | Clave de partición | Clave de ordenación | Quién escribe |
|---|---|---|---|
| `preb-platos` (ya existe; en la demo se llama `Preb-platos`) | `restaurante_id` | `plato_id` | carga inicial (`backend/scripts/cargar_demo.py`) y `POST /v1/dishes` |
| `preb-inventario` | `restaurante_id` | `ingrediente_id` | carga inicial, `PUT /v1/inventory` y los ingredientes nuevos de `POST /v1/dishes` |
| `preb-predicciones` | `restaurante_id` | `sk` = `AAAA-MM-DD#plato_id` | predicción nocturna de SageMaker |
| `preb-ventas` | `restaurante_id` | `sk` = `AAAA-MM-DD#plato_id` | `POST /v1/sales` |
| `preb-clientes` | `api_key_id` | — | a mano: qué restaurante corresponde a cada clave de API |

## preb-platos

```json
{
  "restaurante_id": "rest-001", "plato_id": "pollo-asado",
  "nombre": "Pollo asado", "categoria": "Plato fuerte", "precio": 24000, "base": 26,
  "efectos": { "lluvia": 1.05, "festivo": 1.35, "quincena": 1.2, "fin_de_semana": 1.35 },
  "receta": [ { "ingrediente_id": "pollo", "cantidad": 400 }, { "ingrediente_id": "papa", "cantidad": 200 } ]
}
```

- `base`: porciones en un jueves normal. Se usa si no hay predicción del modelo para esa fecha.
- `efectos`: cuánto multiplica la venta cada situación (1 = no cambia). Con ellos funciona el simulador
  "¿Y si llueve / es festivo / es quincena?". Lo ideal es que salgan del modelo, por ejemplo la diferencia
  promedio de ventas con y sin lluvia en los datos simulados.
- `receta.cantidad`: por porción, en la unidad del ingrediente (g, ml o und).
- El registro de prueba de Explore AWS (sin `receta`) se ignora.

Platos creados con `POST /v1/dishes` traen además:

```json
{ "venta_estimada": 12, "creado": "2026-12-13", "dias_venta": ["2026-12-13", "2026-12-14"] }
```

- `venta_estimada`: porciones de un jueves normal que estima el dueño. Se copia en `base`.
- `dias_venta`: *string set* con las fechas que tienen ventas registradas (`POST /v1/sales` las agrega con `ADD`;
  repetir un día no cuenta doble). La API lo entrega como `dias_con_venta` (número).
- Con menos de 14 fechas en `dias_venta`, el pronóstico ignora `preb-predicciones` y usa `base`. Los platos sin
  `venta_estimada` (los de la demo) no cambian.
- `efectos`: el promedio de los platos de la misma categoría al momento de crearlo.

## preb-inventario

```json
{ "restaurante_id": "rest-001", "ingrediente_id": "pollo", "nombre": "Pollo", "unidad": "g",
  "stock": 9000, "vence_en_dias": 2, "costo": 14000, "compra_minima": 1000 }
```

`costo` en pesos por kg, por litro o por unidad, según `unidad`.

## preb-predicciones (la escribe el proceso nocturno)

```json
{ "restaurante_id": "rest-001", "sk": "2026-12-14#pollo-asado", "plato_id": "pollo-asado",
  "fecha": "2026-12-14", "unidades": 27, "expira": 1797000000 }
```

- `unidades`: predicción de SageMaker para ese día **sin** el efecto de lluvia, festivo y quincena que
  se simula en la API. Si el modelo ya incluye el clima real del día, guardar igual la predicción y
  llamar a la API con `lluvia=false`: el simulador multiplica encima de este valor.
- `expira` (opcional): marca de tiempo Unix para que DynamoDB borre la predicción sola.

Si no hay predicciones para una fecha, la API usa `base × factor del día` y sigue funcionando.

## Cálculo del plan

Lo hace el código, no la IA (`backend/src/preb/plan.py`, igual a `portal/src/lib/plan.ts`):

1. Porciones por plato = predicción × efectos del escenario.
2. Necesidad por ingrediente = Σ porciones × cantidad de la receta.
3. Comprar = necesidad × 1,1 − inventario, redondeado a la compra mínima.
4. Sobrante = inventario − necesidad, si vence en 2 días o menos y alcanza para 3 porciones o más:
   se sugiere el plato que más lo usa como plato del día.
5. Máximo 5 acciones. Bedrock solo reescribe el texto; si escribe un número que no está en el plan,
   se descarta y queda el texto de plantilla.
