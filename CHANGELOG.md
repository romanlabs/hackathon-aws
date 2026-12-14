# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versionado semántico.

## [Sin publicar]

## [0.2.0] - 2026-12-14

### Agregado

- Pestaña "Ventas del día" en el portal para registrar las porciones vendidas por plato (`POST /v1/sales`).
- `POST /v1/dishes` y botón "Nuevo plato" en Inventario y recetas: nombre, categoría, precio, venta diaria estimada e ingredientes por porción, incluso ingredientes nuevos que se crean en el inventario en la misma operación.
- Un plato nuevo pronostica con su venta estimada (con los factores de día, lluvia, festivo y quincena promedio de su categoría) hasta tener 14 días de ventas.
- PreB aprende con el uso: cada venta registrada se compara con el pronóstico de ese día y ajusta el pronóstico futuro del plato (motivo "según tus ventas"). `POST /v1/sales` acepta `lluvia` y devuelve `aprendizaje`; la pestaña Ventas muestra lo que aprendió.
- Agregar ingredientes sueltos (`POST /v1/inventory` y botón Nuevo ingrediente) y editar su costo.
- Barra lateral plegable, "día raro" explicado como "Pasó algo fuera de lo normal" y pasada de diseño (sin etiquetas repetidas, ejemplos de la API en pestañas).
- Página Estadísticas y `GET /v1/stats`: vendido vs. pronosticado por día, promedio por día de la semana, platos más vendidos y acierto del pronóstico (7, 30 o 90 días). Lo que un sistema de caja envíe a `POST /v1/sales` se ve ahí.
- El aprendizaje distingue el día de la semana (los sábados con los sábados), da más peso a lo reciente (8 semanas) y permite marcar un "día raro" que no enseña.
- El chat propone cambios que el dueño confirma (inventario, ventas y escenario) con herramientas de Bedrock; ve recetas, costo y ganancia por porción y lo aprendido; y no deja pasar números inventados.
- Los interruptores del simulador muestran los números al instante y luego el texto de Bedrock.

### Cambiado

- "Guardar inventario" está debajo de la tabla de ingredientes, con aviso de cambios sin guardar. Antes estaba en el encabezado y no se veía en el celular.
- `POST /v1/sales` rechaza platos que no existen y fechas futuras.

## [0.1.0] - 2026-12-13

### Agregado

- Portal en React + Vite + TypeScript con panel, inventario, chat y vista para desarrolladores, alojado en AWS Amplify.
- Simulador "¿Y si…?" (lluvia, festivo y quincena) que recalcula el plan en vivo.
- Modo demo del portal sin backend.
- API REST `/v1` en API Gateway y Lambda (Python 3.13): `/forecast`, `/recommendations`, `/chat`, `/inventory`, `/dishes` y `/sales`.
- Claves de API y planes de uso Gratis (1.000 solicitudes al mes) y Pro (50.000).
- Tablas de DynamoDB, Cognito e infraestructura con AWS SAM (stack `preb`).
- Pronóstico con XGBoost 1.7-1 en SageMaker y predicción por lotes con Batch Transform (MAE de validación de 4,07 porciones).
- Redacción y chat con Amazon Bedrock (Nova Lite) con validación de que no invente números.
- Pruebas sin AWS del plan y de las rutas de la Lambda.
- Documentación: arquitectura, API, modelo, datos, despliegue, seguridad y decisiones (ADR).
- Archivos del repositorio: CONTRIBUTING, SECURITY, `.editorconfig`, `.gitattributes`, Makefile y CI en GitHub Actions.
