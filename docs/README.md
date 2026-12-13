# Documentación de PreB

| Documento | Para qué sirve |
| --- | --- |
| [arquitectura.md](arquitectura.md) | Servicios de AWS, flujo de una solicitud, costos y límites |
| [api.md](api.md) | Endpoints, parámetros, respuestas y errores de la API `/v1` |
| [modelo.md](modelo.md) | Datos simulados, rasgos, entrenamiento en SageMaker, métricas y cómo reentrenar |
| [datos.md](datos.md) | Esquema de las tablas de DynamoDB y cálculo del plan |
| [despliegue.md](despliegue.md) | Requisitos, SAM, carga de datos y Amplify |
| [seguridad.md](seguridad.md) | Claves de API, planes de uso, IAM mínimo y validación de Bedrock |
| [decisiones/](decisiones/) | Registros de decisiones de arquitectura (ADR) |

Otros documentos: [README principal](../README.md), [backend](../backend/README.md), [portal](../portal/README.md),
[CONTRIBUTING](../CONTRIBUTING.md), [SECURITY](../SECURITY.md) y [CHANGELOG](../CHANGELOG.md).

## Decisiones de arquitectura

- [0001: el código calcula y la IA solo redacta](decisiones/0001-codigo-calcula-ia-redacta.md)
- [0002: SageMaker por lotes en vez de un endpoint en tiempo real](decisiones/0002-sagemaker-por-lotes.md)
- [0003: AWS SAM como infraestructura como código](decisiones/0003-aws-sam.md)
- [0004: modo demo sin backend](decisiones/0004-modo-demo-sin-backend.md)
