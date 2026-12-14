# Despliegue

## Requisitos

- Cuenta de AWS con acceso a Bedrock (modelo `us.amazon.nova-lite-v1:0`) en us-east-2.
- AWS CLI v2 y AWS SAM CLI.
- Python 3.13 o superior y Node.js 22 o superior.
- Perfil de AWS configurado, por ejemplo `aws login --profile preb` (o `aws configure sso`).

```bash
export AWS_PROFILE=preb      # PowerShell: $env:AWS_PROFILE = "preb"
aws sts get-caller-identity  # confirma la cuenta
```

## 1. Backend con SAM

```bash
cd backend
sam build
sam deploy --guided --stack-name preb --region us-east-2 --capabilities CAPABILITY_IAM
```

En la cuenta de la demo la tabla de platos se llama `Preb-platos` (con P mayúscula). Al actualizar ese stack pasa siempre los parámetros; si no, `TablaPlatos` vuelve al valor por defecto `preb-platos` y la API se queda sin platos:

```bash
sam deploy --stack-name preb --region us-east-2 --capabilities CAPABILITY_IAM \
  --parameter-overrides TablaPlatos=Preb-platos ModeloBedrock=us.amazon.nova-lite-v1:0 OrigenPortal='*'
```

Parámetros: `TablaPlatos=preb-platos`, `ModeloBedrock=us.amazon.nova-lite-v1:0` y `OrigenPortal` con el dominio de Amplify (usa `*` mientras no lo tengas). Los *Outputs* entregan `UrlApi`, `IdClaveDemo`, `IdClaveGratis`, `CognitoUserPoolId` y `CognitoClientId`.

Valor de la clave del portal (no lo guardes en el repositorio):

```bash
aws apigateway get-api-key --api-key <IdClaveDemo> --include-value --query value --output text
```

## 2. Carga de datos

```bash
cd backend
python scripts/cargar_demo.py --region us-east-2 --perfil preb
python ml/entrenar.py --perfil preb      # opcional: predicciones del modelo (ver modelo.md)
python ml/sembrar_ventas.py --perfil preb --dias 42   # opcional: ventas simuladas para la página Estadísticas (no pisa ventas reales)
```

Usuario de prueba del portal (Cognito no permite registrarse solo):

```bash
aws cognito-idp admin-create-user --user-pool-id <CognitoUserPoolId> --username correo@ejemplo.com
```

## 3. Portal en Amplify

Variables de entorno (salen de los Outputs): `VITE_API_URL`, `VITE_API_KEY`, `VITE_COGNITO_USER_POOL_ID`, `VITE_COGNITO_CLIENT_ID`. Sin ellas el portal corre en modo demo ([ADR 0004](decisiones/0004-modo-demo-sin-backend.md)).

**Con GitHub:** Amplify, Crear aplicación, este repositorio y la rama. [`amplify.yml`](../amplify.yml) ya apunta a `portal/` (`appRoot: portal`).

**Manual con zip:** compila y comprime con Python. `Compress-Archive` de Windows guarda las rutas con `\` y Amplify rompe la estructura.

```bash
cd portal
npm ci && npm run build
python - <<'PY'
import pathlib, zipfile
dist = pathlib.Path("dist")
with zipfile.ZipFile("dist.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for f in dist.rglob("*"):
        if f.is_file():
            z.write(f, f.relative_to(dist).as_posix())   # rutas con /
PY
```

Sube `dist.zip` en Amplify, Implementación manual. Las variables `VITE_*` se incorporan al compilar, así que define las variables en tu terminal antes de `npm run build`.

Por último, vuelve a ejecutar `sam deploy` con `OrigenPortal` igual al dominio de Amplify para cerrar CORS.

## Eliminar todo

`sam delete --stack-name preb --region us-east-2`. Las tablas `preb-platos` (fuera del stack), la cubeta `sagemaker-preb-<cuenta>-us-east-2` y el rol `preb-sagemaker` se borran aparte.
