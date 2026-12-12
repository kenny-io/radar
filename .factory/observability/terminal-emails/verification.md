# Verification

Based on `e3797ab5`. Independent QA ran 118 checks in 11 files with an isolated PostgreSQL 15 database and mocked email transport. The checks exercised automatic worker recovery, finite terminal jobs, publishing transitions, fallback success, alert delivery retries and suppression. Manual editor generation passed both targeted checks.

The full Node 22 suite without a configured test database passed 4,713 tests and skipped 883. The image golden snapshot differed on untouched main with the same expected and actual raster hashes. The real-cover suite also requires a database during teardown.

All 57 real-cover checks and their teardown passed when rerun against the isolated database. No production email was generated during verification.

A real worker using a disposable database logged two refused claims, recovered a job on attempt two, and created zero recoverable alert rows. A separate job generated exactly one mocked send after its third attempt had committed a failed row. A legacy alert completed as skipped.
