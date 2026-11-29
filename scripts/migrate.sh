#!/bin/sh
set -eu

# Production migration entrypoint. Startup and manual deployment must use this
# script so schema changes are checked in, auditable, and fail closed.
BASELINE_MIGRATION="202611260001_phase1_security_tenant"
MODE="${1:-${MAP_DATABASE_MIGRATION_MODE:-deploy}}"
DATABASE_URL_VALUE="${MAP_DATABASE_URL:-${DATABASE_URL:-}}"

if [ -z "${DATABASE_URL_VALUE}" ]; then
  echo "ERROR: MAP_DATABASE_URL is required before running database migrations." >&2
  exit 1
fi
if ! command -v npx >/dev/null 2>&1; then
  echo "ERROR: npx is required to apply Prisma migrations." >&2
  exit 1
fi

# prisma.config.ts reads either variable; keep a single value for the CLI.
export DATABASE_URL="${DATABASE_URL_VALUE}"

case "${MODE}" in
  deploy)
    ;;
  baseline)
    if [ "${MAP_DATABASE_BASELINE_CONFIRMED:-}" != "true" ]; then
      echo "ERROR: baseline mode requires MAP_DATABASE_BASELINE_CONFIRMED=true." >&2
      echo "Take a database backup and confirm the existing schema matches ${BASELINE_MIGRATION} first." >&2
      exit 1
    fi
    echo "Marking ${BASELINE_MIGRATION} as already applied to the existing database..."
    npx prisma migrate resolve --applied "${BASELINE_MIGRATION}"
    ;;
  *)
    echo "ERROR: unknown migration mode '${MODE}'. Use 'deploy' or 'baseline'." >&2
    exit 1
    ;;
esac

echo "Applying checked-in Prisma migrations..."
npx prisma migrate deploy
echo "Database migrations are up to date."
