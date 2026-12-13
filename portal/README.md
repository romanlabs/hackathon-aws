# Portal de PreB

Aplicación web en React 19 + TypeScript + Vite para el dueño del restaurante: panel con el plan del día, simulador "¿Y si…?", inventario, chat con el copiloto y una vista para desarrolladores con la documentación de la API.

**Demo:** https://main.d2nng3y4qx2dan.amplifyapp.com

## Desarrollo local

```bash
npm ci
npm run dev        # http://localhost:5173
```

Sin `VITE_API_URL` corre en **modo demo**: datos simulados y el plan calculado en el navegador (`src/lib/plan.ts`).

## Conectarlo a la API real

Copia `.env.example` a `.env.local` y llena los valores que salen del despliegue (Outputs de `sam deploy`, ver [../docs/despliegue.md](../docs/despliegue.md)):

| Variable | Qué es |
| --- | --- |
| `VITE_API_URL` | URL de la API (`https://ybkubiroqk.execute-api.us-east-2.amazonaws.com/v1`) |
| `VITE_API_KEY` | Clave de API (nunca la subas al repositorio) |
| `VITE_COGNITO_USER_POOL_ID`, `VITE_COGNITO_CLIENT_ID` | Inicio de sesión; sin ellos no pide login |

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npx tsc -b` | Revisa los tipos |
| `npm run build` | Revisa tipos y compila a `dist/` |
| `npm run lint` | Oxlint |
| `npm run preview` | Sirve `dist/` localmente |

## Estructura

```text
portal/
├── public/            openapi.yaml, arquitectura.svg, favicon
└── src/
    ├── views/         Panel, Inventario, Chat y Desarrolladores
    ├── lib/           api.ts (cliente y modo demo), plan.ts (cálculo), types.ts
    └── data/demo.ts   Restaurante simulado
```

## Amplify

[`../amplify.yml`](../amplify.yml) usa `appRoot: portal`, así que esta carpeta no debe moverse ni renombrarse. Las variables `VITE_*` se definen en la consola de Amplify.
