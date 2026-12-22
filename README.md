# Quantplux Hospital Management

A three-tier hospital appointment booking app: a React patient portal, a Python
FastAPI REST API, and PostgreSQL. Docker Compose runs the complete stack.

## Features

- Patient and doctor registration, login, and role-aware dashboards.
- Doctor profiles with specialty and name/bio search.
- Appointment booking, rescheduling, cancellation, and visit history.
- Admin overview of registered patients, doctors, nurses, and appointments.
- JWT authentication, hashed passwords, appointment ownership checks, and
  doctor-slot conflict protection.
- GitHub Actions frontend build/API test workflow and Docker Hub publishing.

The app seeds six sample doctor profiles at first startup. Doctor and patient
accounts are created through the registration flow. Admin accounts are only
created when `ADMIN_EMAIL` and `ADMIN_PASSWORD` are configured before the first
API startup.

## Run with Docker Compose

1. Copy `.env.example` to `.env` and replace the database password and JWT
   secret with strong values. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` if you
   want an administrator account. Keep URL-reserved characters out of the
   database password unless they are URL-encoded.
2. Start the three services:

   ```sh
   docker compose up --build
   ```

3. Open [http://localhost:8080](http://localhost:8080). The REST API and
   OpenAPI docs are available at [http://localhost:8080/api/health](http://localhost:8080/api/health)
   and [http://localhost:8080/docs](http://localhost:8080/docs).

PostgreSQL data persists in the `postgres_data` volume. Stop the stack with
`docker compose down`; `docker compose down -v` also removes the database data.

## Local development

- Frontend: `cd frontend`, `npm ci`, `npm run dev` (Vite on port 5173; proxies
  `/api` requests to `http://localhost:8000`).
- API: install `backend/requirements.txt`, set `DATABASE_URL` and `JWT_SECRET`,
  then run `uvicorn app.main:app --reload --app-dir backend`.
- API tests: `cd backend` then `python -m pytest -q`.

## Docker Hub CI/CD

The workflow in `.github/workflows/ci-cd.yml` builds the frontend, tests the
API, then publishes the API and web images on pushes to `main` and manual
workflow runs. Configure these repository Actions secrets:

- `DOCKERHUB_TOKEN`: a Docker Hub access token with write permission.
- `OCKERHUB_USERNAMED`: optional; defaults to `apstiyke72`.

Published images:

- `apstiyke72/quantplux-hospital-management-cicd-app-api`
- `apstiyke72/quantplux-hospital-management-cicd-app-web`

Pull requests run validation but do not publish images. For production, provide
strong database/JWT secrets, HTTPS termination, backups, and an explicit
database migration strategy before deploying.
