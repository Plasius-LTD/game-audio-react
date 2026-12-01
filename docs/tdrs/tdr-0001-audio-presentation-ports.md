# TDR 0001: Audio Presentation Ports

Status: Accepted

Keep React independent of the browser adapter implementation using the existing
structural runtime port. Consume published core/spatial packages, add only an
optional snapshot reader, and retain old host factories. Diagnostic projection is
a pure whitelist; polling is effect-owned and bounded. Capability decisions come
from host remote evaluation, not environment variables or inferred grants. Native
resource deadlines remain in the web adapter. Validate denied/granted/revoked
access, provider rollback, System fallback/cooldown and lifecycle cleanup under
StrictMode; retain >=80% coverage and changed-source LCOV.
