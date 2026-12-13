# PreB · copiloto de demanda para restaurantes

Proyecto del equipo Coffee para el hackathon "AWS desde Cero" de Código Facilito y AWS (11 al 14 de diciembre de 2026), reto **Copilotos inteligentes**.

**Demo en línea:** https://main.d2nng3y4qx2dan.amplifyapp.com

PreB le dice al dueño de un restaurante pequeño, cada noche, **qué comprar, cuánto preparar y qué promocionar mañana**. Así compra lo justo y bota menos comida.

- **Pronóstico de demanda:** un modelo XGBoost entrenado en Amazon SageMaker predice cuántas porciones de cada plato se van a vender.
- **Plan del día:** el código lo calcula con `pronóstico × receta − inventario`. Las cantidades nunca las inventa la IA.
- **Redacción:** Amazon Bedrock (Nova Lite) escribe las recomendaciones y responde el chat en español sencillo. Si escribe un número que no está en el plan, el texto se descarta y se usa la plantilla.
- **Simulador "¿Y si…?":** lluvia, festivo y quincena recalculan el plan en vivo.
- **API para terceros:** un POS, una app de domicilios o un bot de WhatsApp pueden pedir el pronóstico con una clave de API, en plan Gratis o Pro.

## Arquitectura

![Arquitectura de PreB en AWS](docs/arquitectura.svg)

| Servicio | Para qué |
| --- | --- |
| AWS Amplify | Aloja el portal (React + Vite) |
| Amazon API Gateway | API REST `/v1` con claves de API y planes de uso |
| AWS Lambda | Calcula el plan (Python 3.13, arm64) |
| Amazon DynamoDB | Platos, inventario, ventas, predicciones y clientes |
| Amazon SageMaker | Entrena el XGBoost y predice por lotes (Batch Transform) |
| Amazon S3 | Historial de ventas y modelos |
| Amazon Bedrock | Redacta acciones y chat; los números se validan contra el plan |
| Amazon Cognito | Usuarios del portal (opcional) |

## Estructura

- `portal/`: portal web. Sin `VITE_API_URL` funciona en modo demo y calcula el plan en el navegador.
- `backend/`: plantilla SAM, Lambda y pruebas. Ver [backend/README.md](backend/README.md).
- `backend/ml/entrenar.py`: genera el historial, entrena en SageMaker y carga las predicciones.
- `docs/datos.md`: esquema de tablas y contrato de datos.
