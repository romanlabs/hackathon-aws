# 0004. Modo demo sin backend

- Estado: aceptada
- Fecha: 2026-12-12

## Contexto

Jurados y desarrolladores deben poder abrir el portal sin cuenta de AWS ni claves, y el portal debe poder desarrollarse sin conexión.

## Decisión

Si `VITE_API_URL` está vacío, el portal corre en modo demo: usa datos simulados (`portal/src/data/demo.ts`) y calcula el plan en el navegador con `portal/src/lib/plan.ts`, que replica `plan.py`. Con `VITE_API_URL` llama a la API real.

## Consecuencias

- `npm run dev` funciona sin configurar nada.
- La demo no usa Bedrock ni SageMaker, así que el texto es el de plantilla.
- La lógica del plan existe en dos lenguajes y hay que probar que den lo mismo (`backend/tests/casos_plan.json`).
