# Evaluation Portal & LMS

Evaluation portal for structured teaching-scheme submission, CO–PO mapping,
HOD review, and read-only access to approved course documents.
The normative API contract is [docs/openapi.yaml](./docs/openapi.yaml); current
behavioral assumptions and unresolved decisions are tracked in
[docs/ASSUMPTIONS.md](./docs/ASSUMPTIONS.md) and [docs/GAPS.md](./docs/GAPS.md).

## Requirements

- Node.js 20 or later
- pnpm 9
- MySQL 8+ (or Docker Desktop for the included MySQL service)

## Local setup

1. Copy `backend/.env.example` to `backend/.env`, set `JWT_SECRET` to a random
   value of at least 32 characters, and set `DATABASE_URL` and
   `SHADOW_DATABASE_URL` to your MySQL credentials. The shadow URL must point
   to a separate, empty schema (for example, `evaluation_portal_shadow`) that
   the database user can access; this avoids granting database-wide create/drop
   privileges just for local migrations.
2. Start MySQL from the repository root if you are using Docker:

   ```sh
   docker compose up -d mysql
   ```

3. Install workspace dependencies and generate Prisma Client:

   ```sh
   pnpm install
   pnpm db:generate
   pnpm db:migrate
   pnpm db:seed
   ```

4. Start the API:

   ```sh
   pnpm dev:backend
   ```

The API listens at `http://localhost:5000`; health check:
`GET http://localhost:5000/api/health`. Versioned endpoints use
`http://localhost:5000/api/v1`.

## Seed accounts

| Role | Email | Password |
|---|---|---|
| ADMIN | `admin@evalportal.edu` | `Admin@123` |
| HOD | `hod.cs@evalportal.edu` | `Hod@123` |
| FACULTY | `faculty1.cs@evalportal.edu` | `Faculty@123` |
| STUDENT | `student1.cs@evalportal.edu` | `Student@123` |

These are local-development credentials only. Change them or use environment
overrides before exposing a deployment.

Students are created by an administrator and granted course access through
course enrollments. They can read only approved scheme versions and published
documents for those enrollments.

The demo seed is intended only for a new, empty development database. It no
longer deletes existing records: rerunning it after the demo admin account is
created is a no-op, and it refuses to run against other non-empty databases.
Do not use the documented demo credentials outside local development.

## Backend commands

Run from the repository root:

```sh
pnpm dev:backend
pnpm build:backend
pnpm test:backend
pnpm db:generate
pnpm db:migrate
pnpm db:seed
```

`pnpm db:migrate` creates/applies local development migrations;
`pnpm --dir backend prisma:deploy` applies checked-in migrations in a deployed
environment.

## API conventions

- API prefix: `/api/v1`.
- Authentication: `Authorization: Bearer <accessToken>`.
- `GET /api/v1/auth/me` is the authoritative source of role and department.
- Paginated lists use `page` (1-based) and `pageSize` (1-100).
- Errors have `{ code, message, fieldErrors? }`.
- Files are stored outside the static web root and downloaded through
  authenticated API routes.
- Teaching-scheme entries, practical experiments, course/program outcomes,
  CO–PO mappings, and Bloom distribution are stored as relational records.
- Admins manage institute-wide academic setup. HODs manage setup within their
  department and review faculty submissions; HOD remarks are immutable.
- Faculty submit teaching schemes and supporting documents for their assigned
  courses. Student access is read-only and requires enrollment; schemes must be
  approved and library documents published before students can read them.
- Scheme content includes course outcomes, unit topics, assessment components,
  practical experiments, Bloom distribution, learning resources, and
  normalized CO–PO mappings. Every mapping must reference outcomes belonging
  to the current scheme/program and academic year.
- Academic setup and document-library endpoints are documented in
  [docs/API.md](./docs/API.md); the ER diagram is in
  [docs/er-diagram.md](./docs/er-diagram.md).
