# Backend & API Production Launch Audit Checklist

Use this checklist before deploying a backend service, REST/GraphQL API, or worker to production.

---

## 1. Auth, Access Control & Security (`BLOCKER`)

- **Server-Side Authn & Authz**: Verify authentication and resource ownership (prevent IDOR) on every protected route and mutation—never rely on client-side checks.
- **Input Validation**: Validate all request bodies, query params, headers, and webhook payloads with strict schemas at the boundary.
- **Secrets & Signing**: Never hardcode JWT secrets, API keys, or database credentials; load from environment/secret manager and enforce strong secret entropy.
- **CORS & Injection**: Configure an explicit CORS origin allowlist (never `*` with `credentials: true`), use parameterized SQL/ORM queries, and verify webhook signatures (e.g., Stripe, GitHub) using raw request bodies.

---

## 2. Rate Limiting & Abuse Protection (`BLOCKER` / `WARNING`)

- **Endpoint Rate Limits**: Apply rate limiting on authentication, password reset, OTP, AI/LLM, and public form endpoints.
- **Payload & Timeout Guards**: Enforce maximum request body size limits, sensible outbound HTTP timeouts, and bounded pagination limits (`limit`/`pageSize` caps).

---

## 3. Reliability, Health & Lifecycle (`BLOCKER` / `WARNING`)

- **Health & Readiness Endpoints**: Expose `/health` (liveness) and `/ready` (verifies database/cache connectivity) for load balancers and orchestrators.
- **Graceful Shutdown**: Handle `SIGTERM` and `SIGINT` to stop accepting new connections, drain in-flight requests, and close DB pools/queues cleanly.
- **Idempotency & Migrations**: Use idempotency keys for payment/webhook/mutation retries, and ship backward-compatible database migrations (expand-and-contract) with a tested rollback plan.

---

## 4. Observability & Data Hygiene (`WARNING` / `POLISH`)

- **Structured Logging**: Emit structured JSON logs with request/correlation IDs; redact PII, tokens, passwords, and `Authorization` headers.
- **Error Tracking & Alerts**: Wire unhandled exception tracking (Sentry/OpenTelemetry) and configure alerts for 5xx spikes and elevated latency.
- **Backups**: Enable automated database backups and verify a restore drill before launch.
