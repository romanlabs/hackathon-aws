# Cómo contribuir

## Flujo de trabajo

1. Crea una rama desde `main`: `feature/<tema>` (por ejemplo `feature/chat-historial`). Para arreglos, `fix/<tema>`.
2. Haz commits pequeños y abre un Pull Request hacia `main`.
3. El PR debe pasar la CI (pruebas del backend y compilación del portal) y tener al menos una revisión del otro integrante.
4. No se hace push directo a `main`.

## Commits

En español, en presente o infinitivo, con un prefijo corto:

```text
Portal: agrega el historial al chat
Backend: valida fechas inexistentes en /forecast
Docs: explica el reentrenamiento del modelo
```

Prefijos usados: `Portal`, `Backend`, `ML`, `Docs`, `CI`, `Infra`. Una idea por commit.

## Pruebas

```bash
python backend/tests/test_plan.py     # el plan en Python da lo mismo que el del portal
python backend/tests/test_app.py      # rutas, validaciones y Bedrock simulado
cd portal && npm ci && npx tsc -b && npm run build
```

O todo junto: `make test` y `make build`. No necesitan credenciales de AWS.

Si cambias el cálculo del plan, hazlo en `backend/src/preb/plan.py` **y** en `portal/src/lib/plan.ts`, y regenera `backend/tests/casos_plan.json`.

## Estilo

- Código, comentarios y mensajes de usuario en español de Colombia.
- Respeta `.editorconfig` (LF, UTF-8, 4 espacios en Python y 2 en el resto).
- Sin secretos: claves, `.env` y credenciales nunca se suben. Ver [SECURITY.md](SECURITY.md).
- No muevas `portal/`, `backend/src/`, `backend/template.yaml` ni `backend/seed/` sin actualizar Amplify y SAM.
