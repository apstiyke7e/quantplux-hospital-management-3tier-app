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
- `DOCKERHUB_USERNAME`: optional; defaults to `apstiyke72`.
- `EC2_HOST`: the EC2 public DNS name or address.
- `EC2_SSH_KEY`: the private SSH key for the EC2 instance.
- `EC2_HOST_KEY`: the EC2 SSH host public key, either as `ssh-keyscan` output or
  as a `key-type public-key` pair (not a SHA256 fingerprint).
- `EC2_USERNAME`: optional SSH user; defaults to `ubuntu` (set `ec2-user` for
  Amazon Linux).
- `PROD_POSTGRES_PASSWORD`: at least 32 URL-safe characters. Generate one with
  `openssl rand -hex 32`.
- `PROD_JWT_SECRET`: at least 32 URL-safe characters. Generate one with
  `openssl rand -hex 32`.
- `PROD_ADMIN_EMAIL`, `PROD_ADMIN_PASSWORD`, `PROD_ADMIN_NAME`: optional
  administrator account values; the password must be at least 16 URL-safe
  characters (`openssl rand -hex 16`).

  Set `EC2_HOST` to the EC2 public DNS name or IPv4 address, without a username,
  port, or URL path (a leading `http://` or `https://` is stripped automatically).
  Set `EC2_HOST_KEY` from the exact instance host key and verify its fingerprint
  before saving it as a repository secret; the workflow binds the supplied key
  to `EC2_HOST` and keeps SSH host-key checking enabled. Refresh this secret if
  the EC2 instance is replaced or its SSH host keys rotate.

Published images:

- `apstiyke72/quantplux-hospital-management-cicd-app-api`
- `apstiyke72/quantplux-hospital-management-cicd-app-web`

The deploy job runs after the images are published from `main` (or a manual
workflow run on `main`), copies `docker-compose.prod.yml` to
`~/quantplux/docker-compose.yml`, writes `~/quantplux/.env` from the protected
GitHub secrets with mode `600`, pulls the commit-tagged images, and recreates
the services. No manual `.env` setup is required on EC2. Prepare the instance
with Docker Engine and a passwordless-sudo deployment user, and allow inbound
HTTP on port 80. The health-check step expects the app to be reachable at
`http://EC2_HOST/api/health`. The workflow installs the Docker Compose plugin
through `apt`, `dnf`, or `yum` if neither Compose v2 nor the `docker-compose`
CLI is already present.

Pull requests run unit, integration, authorization/isolation, Python dependency
audit, and frontend dependency audit jobs but do not publish or deploy. For
production, provide HTTPS termination, backups, and an explicit database
migration strategy before deploying.
