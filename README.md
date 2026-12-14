# PreB · copiloto de demanda para restaurantes

[![CI](https://github.com/romanlabs/hackathon-aws/actions/workflows/ci.yml/badge.svg)](https://github.com/romanlabs/hackathon-aws/actions/workflows/ci.yml)
![Región AWS](https://img.shields.io/badge/AWS-us--east--2-orange)
![Python](https://img.shields.io/badge/Python-3.13-blue)
![React](https://img.shields.io/badge/React-19-61dafb)
![Versión](https://img.shields.io/badge/versi%C3%B3n-0.2.0-green)

Proyecto del equipo **Coffee** para el hackathon "AWS desde Cero" de Código Facilito y AWS (11 al 14 de diciembre de 2026), reto **Copilotos inteligentes**.

**Demo en línea:** https://main.d2nng3y4qx2dan.amplifyapp.com

PreB le dice al dueño de un restaurante pequeño, cada noche, **qué comprar, cuánto preparar y qué promocionar mañana**. Así compra lo justo y bota menos comida.

- **Pronóstico de demanda:** un modelo XGBoost entrenado en Amazon SageMaker predice cuántas porciones de cada plato se van a vender (MAE de validación: 4,07 porciones sobre datos simulados).
- **Plan del día:** el código lo calcula con `pronóstico × receta − inventario`. Las cantidades nunca las inventa la IA.
- **Redacción y chat:** Amazon Bedrock (Nova Lite) escribe las recomendaciones en español sencillo. En el chat también propone cambios ("llegaron 5 kg de pollo", "hoy vendí 30 bandejas") que el dueño confirma antes de guardar. Si escribe un número que no está en los datos, la frase se descarta.
- **Aprende con el uso:** cada venta que registra el dueño (o su sistema de caja por la API) se compara con lo pronosticado y corrige el pronóstico de ese plato, por día de la semana y con más peso para lo reciente ("según tus ventas +15%"). Los días fuera de lo normal (paro, partido, corte de luz) se marcan y no enseñan. Así se adapta a cada restaurante aunque el modelo se haya entrenado con datos simulados.
- **Simulador "¿Y si…?":** lluvia, festivo y quincena recalculan el plan en vivo.
- **Inventario y recetas:** existencias, costos editables, ingredientes y platos nuevos; un plato nuevo pronostica con su venta estimada hasta tener 14 días de ventas.
- **Estadísticas:** gráficas de lo vendido frente a lo pronosticado, tus días buenos y malos de la semana, los platos más vendidos y el acierto del pronóstico. Si un sistema de caja o facturación envía sus ventas a la API, todo se ve aquí.
- **API para terceros:** un POS, una app de domicilios o un bot de WhatsApp pueden pedir el pronóstico y enviar las ventas del día con una clave de API, en plan Gratis o Pro.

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

Detalle en [docs/arquitectura.md](docs/arquitectura.md).

## Inicio rápido

Portal en modo demo (no necesita AWS):

```bash
cd portal
npm ci
npm run dev
```

Pruebas del backend (tampoco necesitan AWS):

```bash
python backend/tests/test_plan.py
python backend/tests/test_app.py
```

Con `make` (o `scripts/tareas.sh`): `make test`, `make build`, `make deploy`. Ver [CONTRIBUTING.md](CONTRIBUTING.md).

Para conectar el portal a la API real, copia `portal/.env.example` a `portal/.env.local` y llena los valores. Pasos de despliegue en [docs/despliegue.md](docs/despliegue.md).

## Estructura

```text
.
├── .github/              CI, plantillas de PR e issues
├── amplify.yml           Compilación del portal en Amplify (appRoot: portal)
├── backend/
│   ├── src/preb/         Lambda: app.py (rutas), plan.py (cálculo), datos.py, redactar.py
│   ├── ml/entrenar.py    Datos simulados, entrenamiento en SageMaker y Batch Transform
│   ├── ml/sembrar_ventas.py  Ventas simuladas de las últimas semanas para Estadísticas
│   ├── scripts/          cargar_demo.py (restaurante demo en DynamoDB)
│   ├── seed/demo.json    Platos, recetas e inventario de la demo
│   ├── tests/            Pruebas sin AWS
│   └── template.yaml     Infraestructura (AWS SAM)
├── docs/                 Arquitectura, API, modelo, despliegue, seguridad y ADR
├── portal/               React + Vite + TypeScript
│   └── src/              views/, lib/ (api.ts, plan.ts), data/ (demo)
├── scripts/              tareas.sh: pruebas, build y despliegue
├── CHANGELOG.md · CONTRIBUTING.md · SECURITY.md
└── Makefile
```

## Documentación

[Índice de docs](docs/README.md) · [API](docs/api.md) · [Modelo](docs/modelo.md) · [Datos](docs/datos.md) · [Despliegue](docs/despliegue.md) · [Seguridad](docs/seguridad.md)

## API

Base `https://ybkubiroqk.execute-api.us-east-2.amazonaws.com/v1` (requiere el encabezado `x-api-key`). Rutas: `/forecast`, `/recommendations`, `/chat`, `/inventory`, `/dishes` y `/sales`. Ver [docs/api.md](docs/api.md).

## Equipo

Equipo **Coffee**: Román y Sergio.

## Licencia

[MIT](LICENSE) © 2026 Román Bolaños y Sergio Majé.
