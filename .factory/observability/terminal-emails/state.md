# Delivery

Base `e3797ab5`. Architecture reviewed worker, domain, request and transport boundaries. The core engineer owns queue and delivery behavior. The domain engineer owns finite job registrations and terminal workflow transitions. PM owns manual editor operations, integration and release. Independent QA verifies retry and final-failure behavior against PostgreSQL.
