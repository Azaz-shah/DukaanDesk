# Server

DukaanDesk Store POS SaaS API — NestJS + Prisma + PostgreSQL.
Phase 1 implements endpoints 1-20 of the backend plan: health, authentication,
stores/settings and staff users.

## Setup

```bash
cd Server
npm install

# PostgreSQL database and role (once):
#   CREATE ROLE dukaan_user LOGIN PASSWORD '...' CREATEDB;
#   CREATE DATABASE dukaandesk_db OWNER dukaan_user;
#   -- inside dukaandesk_db: ALTER SCHEMA public OWNER TO dukaan_user;

cp .env.example .env   # then fill DB_* and DATABASE_URL
npm run prisma:generate
npm run db:migrate     # creates the tables
npm run db:seed        # seeds the Starter and Growth plans
npm run start:dev
```

- API: http://localhost:5000/api/v1
- Swagger: http://localhost:5000/api/docs
- Health: GET http://localhost:5000/api/v1/health

Migrations live in `prisma/migrations`; `npm run db:deploy` applies them in
production. `config/db.js` is the older plain-`pg` pool and is not used by the
NestJS app.

## Conventions

- Every route is authenticated unless marked `@Public()`; the global guards are
  `JwtAuthGuard` and `RolesGuard`, and `tenant_id` always comes from the token.
- Success: `{ "data": ... }`; lists add `meta: { page, limit, total }`.
- Errors: `{ "error": { "code", "message", "details" } }`.
- Lists use `?page=1&limit=20` (max 100); unknown request fields are rejected.
- Passwords and PINs are hashed with Argon2id; refresh/reset tokens are stored
  hashed (SHA-256) only.
- Money is stored as integer minor units (BigInt, serialised as a string);
  quantities later use decimal strings.

## Endpoints in this phase

| # | Method | Path | Access |
|---|--------|------|--------|
| 1 | GET | /health | Public |
| 2 | POST | /auth/register | Public |
| 3 | POST | /auth/login | Public |
| 4 | POST | /auth/refresh | Public (refresh token) |
| 5 | POST | /auth/logout | User |
| 6 | GET | /auth/me | User |
| 7 | POST | /auth/change-password | User |
| 8 | POST | /auth/forgot-password | Public |
| 9 | POST | /auth/reset-password | Public |
| 10 | GET | /stores | All roles |
| 11 | POST | /stores | Owner |
| 12 | GET | /stores/:id | All roles |
| 13 | PATCH | /stores/:id | Owner |
| 14 | GET | /stores/:id/settings | All roles |
| 15 | PUT | /stores/:id/settings | Owner, Manager |
| 16 | GET | /users | Owner, Manager |
| 17 | POST | /users | Owner |
| 18 | GET | /users/:id | Owner, Manager |
| 19 | PATCH | /users/:id | Owner |
| 20 | PUT | /users/:id/credentials | Owner |

Store and user creation check the plan limits of the tenant's subscription.
Managers and cashiers only see stores assigned to them through `user_stores`.

## Password reset email

`MailService` logs the reset link while no transport is installed. Set
`SMTP_HOST` and wire a transport in `src/mail/mail.service.ts` to deliver mail.
Forgot-password always returns the same message, whether the address exists.
