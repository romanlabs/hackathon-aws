# Seguridad

## Claves de API

- Toda la API exige `x-api-key`. API Gateway la valida antes de invocar la Lambda.
- Cada clave pertenece a un restaurante: tabla `preb-clientes` (`api_key_id` a `restaurante_id`). Una clave sin registro cae en el restaurante de la demo (`rest-001`); para clientes reales hay que registrar su clave.
- La clave del portal queda visible en el navegador (variables `VITE_*` se incluyen en el empaquetado). Por eso es una clave de demo en el plan Pro, con topes. No es un mecanismo de identidad de usuarios.
- Nunca subas claves ni archivos `.env`: el `.gitignore` los excluye (solo se versiona `.env.example`). Si una clave se filtra, desactívala en API Gateway y crea otra.

## Planes de uso

| Plan | Cuota | Tasa |
| --- | --- | --- |
| `preb-gratis` | 1.000 solicitudes al mes | 5 por segundo, ráfaga 10 |
| `preb-pro` | 50.000 solicitudes al mes | 50 por segundo, ráfaga 100 |

Al superarlos, API Gateway responde 429, lo que limita también el gasto en Bedrock.

## IAM mínimo de la Lambda

Definido en `backend/template.yaml`:

- Lectura de `preb-platos`, `preb-inventario`, `preb-predicciones` y `preb-clientes`.
- `dynamodb:UpdateItem` solo en `preb-inventario` y `PutItem`/`BatchWriteItem` solo en `preb-ventas`. No puede borrar.
- `bedrock:InvokeModel` sobre modelos fundacionales y perfiles de inferencia.

El rol `preb-sagemaker` (creado por `entrenar.py`) usa `AmazonSageMakerFullAccess`, que es amplio. Conviene reemplazarlo por una política acotada a la cubeta del proyecto antes de producción.

## Validación de Bedrock

La IA nunca decide cantidades ([ADR 0001](decisiones/0001-codigo-calcula-ia-redacta.md)). `redactar.py` exige que cada número del texto redactado exista en la acción original, que la estructura JSON coincida (mismas `ref`, mismo orden) y que `que` y `por_que` tengan largo razonable. Si falla, reintenta una vez y deja la plantilla. En el chat, el contexto es solo el plan y el inventario del restaurante. Errores de Bedrock responden 503 sin exponer el detalle.

## Datos de entrada

El cuerpo se valida (tipos, rangos y máximo de 200 ítems) y los errores internos devuelven `Error interno` sin trazas. CORS se cierra al dominio de Amplify con el parámetro `OrigenPortal`. Cognito solo permite que el administrador cree usuarios.

Para reportar una vulnerabilidad, mira [SECURITY.md](../SECURITY.md).
