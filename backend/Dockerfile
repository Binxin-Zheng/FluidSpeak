FROM python:3.11-slim
WORKDIR /app
COPY --from=ghcr.io/astral-sh/uv:0.7.20 /uv /uvx /bin/
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PATH="/app/.venv/bin:$PATH"
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-cache --no-dev
COPY app ./app
COPY assets ./assets
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
