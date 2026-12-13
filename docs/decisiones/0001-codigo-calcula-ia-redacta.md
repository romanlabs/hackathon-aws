# 0001. El código calcula y la IA solo redacta

- Estado: aceptada
- Fecha: 2026-12-12

## Contexto

Un restaurante compra y prepara según las cantidades del plan. Un modelo de lenguaje puede escribir bien, pero puede inventar o alterar números, y un error de 10 kg de pollo cuesta dinero.

## Decisión

Las cantidades salen siempre de código determinista: `pronóstico × receta − inventario` (`backend/src/preb/plan.py`, con la misma lógica en `portal/src/lib/plan.ts`). Amazon Bedrock solo reescribe el texto de las acciones y responde el chat con el plan como contexto. Todo número del texto de la IA debe existir en la acción original; si no, se reintenta una vez y se usa la plantilla.

## Consecuencias

- El plan es reproducible y se prueba sin AWS (`backend/tests`).
- Si Bedrock falla o se pasa de límite, el producto sigue funcionando con texto de plantilla.
- El texto puede sonar menos libre, porque se descartan respuestas con cifras nuevas.
- Python y TypeScript deben mantenerse iguales; `test_plan.py` compara casos compartidos.
