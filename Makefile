.PHONY: backend-install backend-test backend-run frontend-install frontend-build

backend-install:
	cd backend && python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements-dev.txt

backend-test:
	cd backend && . .venv/bin/activate && pytest -q

backend-run:
	cd backend && . .venv/bin/activate && ALLOW_DEV_AUTH=true uvicorn app.main:app --reload --port 8000

frontend-install:
	cd frontend && npm install

frontend-build:
	cd frontend && npm run build
