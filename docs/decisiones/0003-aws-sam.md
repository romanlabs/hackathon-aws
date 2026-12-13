# 0003. AWS SAM como infraestructura como código

- Estado: aceptada
- Fecha: 2026-12-12

## Contexto

El equipo necesita crear y reproducir API Gateway, Lambda, DynamoDB y Cognito rápido, sin hacerlo a mano en la consola.

## Decisión

Usar AWS SAM (`backend/template.yaml`). Es CloudFormation con atajos para Lambda y API Gateway, y `sam build` y `sam deploy` cubren el ciclo completo. `CodeUri: src/` mantiene el código de la función en `backend/src/`.

## Consecuencias

- Un solo comando recrea el stack `preb` en otra cuenta.
- La tabla `preb-platos` es un parámetro porque ya existía antes del stack.
- Las rutas `backend/template.yaml` y `backend/src/` no se deben mover sin actualizar el despliegue.
- Quedó fuera del stack: el rol de SageMaker y la cubeta de S3 (los crea `entrenar.py`) y la app de Amplify.
