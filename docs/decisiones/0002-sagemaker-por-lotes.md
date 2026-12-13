# 0002. SageMaker por lotes en vez de un endpoint en tiempo real

- Estado: aceptada
- Fecha: 2026-12-12

## Contexto

El pronóstico de un plato para un día no cambia durante el día, y el restaurante lo consulta pocas veces. Un endpoint de SageMaker en tiempo real cobra mientras esté encendido, aunque nadie lo use.

## Decisión

Se entrena con un training job y se predice con **Batch Transform** los próximos 60 días. Las predicciones se guardan en DynamoDB (`preb-predicciones`) y la Lambda solo las lee. Los efectos de lluvia, festivo y quincena se aplican en la API, encima de la venta normal.

## Consecuencias

- Sin endpoint encendido: el costo es solo el de los jobs, y la API responde en milisegundos.
- El modelo no ve el clima real del día; las predicciones hay que regenerarlas (`entrenar.py`) al reentrenar o cuando se acabe el horizonte.
- Si más adelante se necesita predicción con datos del momento, habrá que añadir un endpoint serverless o en tiempo real.
