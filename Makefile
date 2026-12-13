# Tareas del proyecto. En Windows usa Git Bash o scripts/tareas.sh.
.PHONY: help test build deploy portal-dev

help:
	@echo "make test       pruebas del backend (sin AWS) y tipos del portal"
	@echo "make build      compila el portal (portal/dist) y construye SAM (backend/.aws-sam)"
	@echo "make deploy     sam deploy del stack preb en us-east-2 (necesita credenciales)"
	@echo "make portal-dev servidor de desarrollo del portal"

test:
	python backend/tests/test_plan.py
	python backend/tests/test_app.py
	cd portal && npx tsc -b

build:
	cd portal && npm ci && npm run build
	cd backend && sam build

deploy:
	cd backend && sam build && sam deploy --stack-name preb --region us-east-2 --capabilities CAPABILITY_IAM $(PERFIL)

portal-dev:
	cd portal && npm run dev
