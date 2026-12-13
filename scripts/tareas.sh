#!/usr/bin/env bash
# Tareas del proyecto sin make:  scripts/tareas.sh test | build | deploy [perfil]
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
cd "$RAIZ"

case "${1:-}" in
  test)
    python backend/tests/test_plan.py
    python backend/tests/test_app.py
    (cd portal && npx tsc -b)
    ;;
  build)
    (cd portal && npm ci && npm run build)
    (cd backend && sam build)
    ;;
  deploy)
    # Necesita credenciales de AWS. Perfil opcional: scripts/tareas.sh deploy preb
    PERFIL=()
    [ -n "${2:-}" ] && PERFIL=(--profile "$2")
    (cd backend && sam build && sam deploy --stack-name preb --region us-east-2 \
      --capabilities CAPABILITY_IAM "${PERFIL[@]}")
    ;;
  *)
    echo "Uso: scripts/tareas.sh test | build | deploy [perfil]"
    exit 1
    ;;
esac
