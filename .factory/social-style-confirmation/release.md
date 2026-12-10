# Release receipt

Authorized continuation of the social-generation feature and regression fixes.

Rollback baseline: main `0d4a7b06cecc129bd732a946323d606d49c0ea26`; Railway web `bcb6c96a-4397-43fa-b448-b60b071ea336`, worker `efd982d5-472c-4126-8dd2-ae47e8d66ab6`, model-proxy `6f5ff315-00d5-435c-a8bd-0ff404c3abce` all SUCCESS at that SHA before this release.

No migration or configuration change. Deliver matching web and worker from the tested source through the main-branch Railway auto-deploy. Confirm new deployment success, runtime source hashes, public health and a live read-only UI check; no customer generation or publishing in release verification.
