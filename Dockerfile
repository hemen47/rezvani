# Registry prefix for base images. Default is Docker Hub; if Docker Hub is
# blocked, build with e.g. --build-arg REGISTRY=hub.hamdocker.ir/library/
ARG REGISTRY=""

FROM ${REGISTRY}composer:2 AS composer_bin
FROM ${REGISTRY}node:24-bookworm-slim AS node_bin

# ---------------------------------------------------------------------------
# Base: PHP 8.5 + Apache with the extensions Laravel + PostgreSQL need
# ---------------------------------------------------------------------------
FROM ${REGISTRY}php:8.5-apache AS base

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libpq-dev libzip-dev libicu-dev unzip git postgresql-client \
    && docker-php-ext-install -j"$(nproc)" pdo_pgsql pgsql zip intl bcmath pcntl \
    && apt-get purge -y --auto-remove \
    && rm -rf /var/lib/apt/lists/*

COPY --from=composer_bin /usr/bin/composer /usr/bin/composer

ENV APACHE_DOCUMENT_ROOT=/var/www/html/public
RUN sed -ri 's!/var/www/html!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/sites-available/*.conf \
    && sed -ri 's!/var/www/!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/apache2.conf /etc/apache2/conf-available/*.conf \
    && a2enmod rewrite headers \
    && mv "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini"

COPY docker/php.ini "$PHP_INI_DIR/conf.d/zz-app.ini"

WORKDIR /var/www/html

# ---------------------------------------------------------------------------
# Vendor: composer dependencies (dev deps kept: seeders use Faker factories)
# ---------------------------------------------------------------------------
FROM base AS vendor

COPY composer.json composer.lock ./
RUN composer install --no-interaction --no-scripts --no-autoloader --prefer-dist

# ---------------------------------------------------------------------------
# Assets: Vite build (needs PHP for the Wayfinder plugin + Node)
# ---------------------------------------------------------------------------
FROM vendor AS assets

COPY --from=node_bin /usr/local/bin/node /usr/local/bin/node
COPY --from=node_bin /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
    && ln -s /usr/local/lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx

COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN cp .env.example .env \
    && composer dump-autoload --optimize \
    && php artisan key:generate --force \
    && npm run build

# ---------------------------------------------------------------------------
# Runtime
# ---------------------------------------------------------------------------
FROM vendor AS app

COPY . .
COPY --from=assets /var/www/html/public/build ./public/build

RUN composer dump-autoload --optimize \
    && rm -f .env public/hot \
    && mkdir -p storage/framework/cache storage/framework/sessions storage/framework/views storage/logs bootstrap/cache \
    && chown -R www-data:www-data storage bootstrap/cache

COPY docker/entrypoint.sh /usr/local/bin/entrypoint
RUN sed -i 's/\r$//' /usr/local/bin/entrypoint && chmod +x /usr/local/bin/entrypoint

EXPOSE 80
ENTRYPOINT ["entrypoint"]
CMD ["apache2-foreground"]
