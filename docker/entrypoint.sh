#!/bin/sh
set -e

cd /var/www/html

if [ -z "$APP_KEY" ]; then
    echo "[entrypoint] ERROR: APP_KEY is not set. Generate one with:"
    echo "  docker compose run --rm app php artisan key:generate --show"
    exit 1
fi

echo "[entrypoint] Waiting for database ${DB_HOST}:${DB_PORT}..."
tries=0
until pg_isready -h "$DB_HOST" -p "${DB_PORT:-5432}" -U "$DB_USERNAME" >/dev/null 2>&1; do
    tries=$((tries + 1))
    if [ "$tries" -ge 60 ]; then
        echo "[entrypoint] Database not reachable after 60s, giving up."
        exit 1
    fi
    sleep 1
done

php artisan migrate --force

# Seed only when the database is empty (no facilities yet), or when forced.
if [ "${SEED_ON_START:-auto}" = "always" ]; then
    php artisan db:seed --force
elif [ "${SEED_ON_START:-auto}" = "auto" ]; then
    count=$(php artisan tinker --execute 'echo \App\Models\Facility::query()->count();' 2>/dev/null | tail -n 1)
    if [ "$count" = "0" ]; then
        echo "[entrypoint] Empty database detected, seeding..."
        php artisan db:seed --force
    fi
fi

php artisan optimize:clear >/dev/null
php artisan optimize

chown -R www-data:www-data storage bootstrap/cache

exec "$@"
