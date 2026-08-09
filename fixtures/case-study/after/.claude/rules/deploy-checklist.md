---
paths:
  - "**/*deploy*"
---

# Deploy checklist (on-demand — loads only for deploy-shaped work)

Predates this case study's fix; unrelated to the CLAUDE.md/MEMORY.md cleanup
below and unchanged by it. Kept as a path-scoped rule already, which is why
it never shows up in the resident totals.

- Confirm the target environment before running any deploy command; the
  staging and production aliases differ only by one flag and have been
  mixed up before.
- Run the test suite locally first. A red CI run after a deploy already
  started is a rollback, not a retry.
- Verify the health check endpoint returns 200 within sixty seconds of the
  deploy completing, not just that the deploy command exited zero.
- Tag the release in git after a successful production deploy, before
  moving on to the next task.
