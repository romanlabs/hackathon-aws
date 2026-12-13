# Backend de PreB

API Gateway (`/v1`, clave de API y planes Gratis y Pro) → Lambda `preb-api` (Python) → DynamoDB + Bedrock.
Cognito para el inicio de sesión del portal. Todo está en `template.yaml` (AWS SAM).

## Probar sin AWS

```bash
python tests/test_plan.py   # el plan en Python da lo mismo que el del portal
python tests/test_app.py    # rutas, validaciones y que Bedrock no invente números
```

## Desplegar (región us-east-2)

Necesita AWS CLI y SAM CLI con credenciales del proyecto PreB.

```bash
cd backend
sam build
sam deploy --guided --stack-name preb --region us-east-2 --capabilities CAPABILITY_IAM
# Parámetros: TablaPlatos=preb-platos, ModeloBedrock=us.amazon.nova-lite-v1:0,
# OrigenPortal=https://main.<id>.amplifyapp.com (o * mientras tanto)
python scripts/cargar_demo.py --region us-east-2   # restaurante de la demo en DynamoDB
```

Valor de la clave del portal:

```bash
aws apigateway get-api-key --api-key <IdClaveDemo> --include-value --query value --output text
```

Usuario de prueba del portal (Cognito no permite registrarse solo):

```bash
aws cognito-idp admin-create-user --user-pool-id <CognitoUserPoolId> --username correo@ejemplo.com
```

## Portal en Amplify

1. Amplify → Crear aplicación → GitHub → este repositorio y rama. `amplify.yml` ya apunta a `portal/`.
2. Variables de entorno: `VITE_API_URL`, `VITE_API_KEY`, `VITE_COGNITO_USER_POOL_ID`, `VITE_COGNITO_CLIENT_ID`
   (salen de los Outputs de `sam deploy`). Sin ellas el portal corre en modo demo.
3. Volver a desplegar el stack con `OrigenPortal` = dominio de Amplify para cerrar CORS.

## Notas

- La clave del portal queda visible en el navegador: es una clave de demo en el plan Pro, con topes.
  Para clientes reales, cada uno tiene su clave (tabla `preb-clientes`: `api_key_id` → `restaurante_id`).
- Esquema de las tablas: `docs/datos.md`.
