# Database

PostgreSQL 17.12 runs on 127.0.0.1:55436 with SCRAM password authentication, a private data directory under .runtime and no system service. Local setup uses the cluster's postgres database. Shared deployments should supply DATABASE_URL with a dedicated, least-privileged database and separate migration permissions. All application connections set the session timezone to UTC. Identifiers are random UUID hex strings.

```mermaid
erDiagram
 USERS ||--o{ SESSIONS : authenticates
 USERS ||--o{ TRUSTED_CONNECTIONS : requests
 USERS ||--o{ TRUSTED_CONNECTIONS : receives
 USERS ||--o{ ANALYSES : owns
 ANALYSES ||--o{ RESOURCE_METRICS : measures
 ANALYSES ||--o{ EMERGENCY_REQUESTS : links
 USERS ||--o{ EMERGENCY_REQUESTS : opens
 EMERGENCY_REQUESTS ||--o{ EMERGENCY_RECIPIENTS : snapshots
 TRUSTED_CONNECTIONS ||--o{ EMERGENCY_RECIPIENTS : authorizes
 EMERGENCY_REQUESTS ||--o{ VERIFICATION_RESPONSES : collects
 USERS ||--o{ VERIFICATION_RESPONSES : submits
 USERS ||--o{ NOTIFICATIONS : receives
 USERS ||--o{ AUDIT_EVENTS : generates
 USERS ||--o{ BENCHMARK_RUNS : measures
```

The initial Alembic revision creates all eleven tables, foreign-key indexes, score and response checks, and uniqueness constraints on canonical pairs, session hashes and request/member combinations. Request locks serialize votes. Removing a connection deletes its recipient snapshots. Reconnecting cannot restore that eligibility. Votes already cast form part of the original record. Account deletion cascades to that member's records. Generic notification entries use opaque reference IDs without a copy of the summary.

Run `python -m alembic upgrade head` from backend with the venv selected. Back up the data directory with PostgreSQL-aware tooling before major upgrades. Tests use a new schema for each suite, separate from demo records.

Revision 0cdd250d1912 adds the nullable analyses.acoustic JSON column for reviewed assessment metadata. Existing records retain their prior fields and a null acoustic assessment.
