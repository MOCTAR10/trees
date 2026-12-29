# Build context: src/er-server (patched), plus this folder as "ours". See docker-compose.yml.
FROM ghcr.io/astral-sh/uv:0.14.0 AS uv

FROM ghcr.io/osgeo/gdal:ubuntu-small-3.12.1
ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_INSTALL_DIR=/opt/python \
    UV_PROJECT_ENVIRONMENT=/opt/venv
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        build-essential gfortran libjpeg-dev libkrb5-dev liblapack-dev libmagic1 libopenblas-dev \
        libpq-dev libssl-dev libtiff-dev netbase \
    && rm -rf /var/lib/apt/lists/*
COPY --from=uv /uv /usr/local/bin/uv

WORKDIR /build
COPY pyproject.toml uv.lock ./
COPY dependencies ./dependencies
# --frozen: the versions of uv.lock, the published pyproject.toml no longer lists them
RUN uv sync --frozen --no-default-groups --no-install-project --no-cache --python 3.10
ENV PATH=/opt/venv/bin:$PATH

RUN useradd --system --uid 10001 --create-home earthranger \
    && install -d -o earthranger -g earthranger /var/lib/earthranger/media
WORKDIR /app/das
COPY docs /app/docs
COPY das /app/das
COPY --from=ours local_settings_docker.py single_site.py /app/das/das_server/
COPY --from=ours bootstrap.py /app/bootstrap.py
# This image keeps GDAL elsewhere than EarthRanger's default
ENV DJANGO_SETTINGS_MODULE=das_server.local_settings_docker \
    GDAL_LIBRARY_PATH=/usr/lib/x86_64-linux-gnu/libgdal.so \
    STATIC_ROOT=/app/static
# Placeholder values: this step needs neither the database nor real secrets
RUN SECRET_KEY=build FQDN=localhost DB_PASSWORD=build TENANT_ID=build \
    DJANGO_SETTINGS_MODULE=das_server.local_settings_nodb python manage.py collectstatic --no-input > /dev/null
USER earthranger
