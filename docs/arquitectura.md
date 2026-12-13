# Arquitectura

![Arquitectura de PreB en AWS](arquitectura.svg)

Todo corre en la región **us-east-2** (Ohio). La infraestructura está en [`backend/template.yaml`](../backend/template.yaml) (stack SAM `preb`).

## Flujo de una solicitud

1. El dueño abre el portal (React + Vite) alojado en **AWS Amplify** e inicia sesión con **Amazon Cognito** (si está configurado).
2. El portal llama a `https://ybkubiroqk.execute-api.us-east-2.amazonaws.com/v1/...` con el encabezado `x-api-key`.
3. **API Gateway** valida la clave, aplica el plan de uso (Gratis o Pro) y reenvía a la Lambda `preb-api`.
4. La Lambda identifica el restaurante de la clave (tabla `preb-clientes`; sin registro usa el de la demo, `rest-001`).
5. Lee platos, inventario y la predicción del día en **DynamoDB**.
6. `plan.py` calcula pronóstico, compras y sobrantes: `pronóstico × receta − inventario`.
7. Si se pide redacción, **Amazon Bedrock** (`us.amazon.nova-lite-v1:0`) reescribe el texto de las acciones. Cada número del texto se compara con el plan; si hay uno nuevo, se reintenta una vez y luego queda la plantilla.
8. La respuesta vuelve en JSON al portal.

Aparte, de forma programada o manual, `backend/ml/entrenar.py` genera el historial, entrena el modelo en **SageMaker**, predice por lotes y escribe en `preb-predicciones` (ver [modelo.md](modelo.md)).

## Por qué cada servicio

| Servicio | Razón |
| --- | --- |
| AWS Amplify | Despliegue del portal estático sin servidores propios |
| Amazon API Gateway | Claves de API y planes de uso con topes por cliente sin escribir código |
| AWS Lambda | Carga baja e irregular: se paga solo por uso (Python 3.13, arm64) |
| Amazon DynamoDB | Acceso por restaurante y fecha, modo bajo demanda, TTL para predicciones |
| Amazon SageMaker | Entrenar y predecir con XGBoost integrado sin administrar servidores |
| Amazon S3 | Datos de entrenamiento, artefactos del modelo y entradas y salidas del lote |
| Amazon Bedrock | Redactar en español sencillo y responder el chat |
| Amazon Cognito | Usuarios del portal; solo el administrador crea cuentas |

## Costos y límites

- **Modelo de costos:** todo se paga por uso (DynamoDB bajo demanda, Lambda, API Gateway, Bedrock por tokens). SageMaker solo cobra mientras corre el entrenamiento (`ml.m5.xlarge`) y el lote (`ml.m5.large`); no hay endpoint encendido. No se midió un costo mensual, consulta la calculadora de precios de AWS antes de abrirlo a clientes.
- **Plan Gratis:** 1.000 solicitudes al mes, 5 por segundo (ráfaga 10).
- **Plan Pro:** 50.000 solicitudes al mes, 50 por segundo (ráfaga 100).
- **Lambda:** tiempo máximo 29 s (el máximo de API Gateway REST), 512 MB.
- **Entrada:** máximo 200 ítems en `PUT /inventory` y en `POST /sales`.
- **Predicciones:** se calculan para 60 días desde mañana y expiran a los 90 días (TTL). Pasado ese horizonte la API usa `base × factor del día`.
- **Caché de redacción:** hasta 200 entradas en memoria por instancia de Lambda.
