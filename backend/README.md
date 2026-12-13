# Backend de PreB

API Gateway (`/v1`, clave de API y planes Gratis y Pro) → Lambda `preb-api` (Python 3.13, arm64) → DynamoDB + Bedrock.
Cognito para el inicio de sesión del portal. Todo está en `template.yaml` (AWS SAM, stack `preb`, región us-east-2).

## Estructura

```text
backend/
├── template.yaml          Infraestructura (SAM). No lo muevas: el despliegue depende de esta ruta
├── src/preb/              Código de la Lambda (CodeUri: src/)
│   ├── app.py             Rutas, validación y errores
│   ├── plan.py            Cálculo del plan (igual a portal/src/lib/plan.ts)
│   ├── datos.py           Acceso a DynamoDB
│   └── redactar.py        Bedrock: redacta y valida que no invente números
├── ml/entrenar.py         Datos simulados, XGBoost en SageMaker y Batch Transform
├── scripts/cargar_demo.py Carga el restaurante demo en DynamoDB
├── seed/demo.json         Platos, recetas e inventario de la demo
└── tests/                 Pruebas sin AWS
```

## Probar sin AWS

Desde la raíz del repositorio o desde `backend/`:

```bash
python backend/tests/test_plan.py   # el plan en Python da lo mismo que el del portal
python backend/tests/test_app.py    # rutas, validaciones y que Bedrock no invente números
```

`test_app.py` reemplaza `boto3` por objetos falsos: no necesita credenciales ni instalar paquetes.

## Desplegar

Requisitos y pasos completos en [../docs/despliegue.md](../docs/despliegue.md). Resumen:

```bash
cd backend
sam build
sam deploy --guided --stack-name preb --region us-east-2 --capabilities CAPABILITY_IAM
python scripts/cargar_demo.py --region us-east-2
python ml/entrenar.py --perfil preb      # opcional: predicciones del modelo
```

## Más información

- Rutas, parámetros y errores: [../docs/api.md](../docs/api.md)
- Esquema de las tablas: [../docs/datos.md](../docs/datos.md)
- Modelo y reentrenamiento: [../docs/modelo.md](../docs/modelo.md)
- Claves, planes de uso e IAM: [../docs/seguridad.md](../docs/seguridad.md)

La clave del portal queda visible en el navegador: es una clave de demo en el plan Pro, con topes. Para clientes reales, cada uno tiene su clave (tabla `preb-clientes`: `api_key_id` → `restaurante_id`).
