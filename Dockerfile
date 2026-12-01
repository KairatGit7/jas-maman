FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --uid 10001 --no-create-home portal \
    && install -d -m 0700 -o portal -g portal /data/uploads

COPY alembic.ini ./
COPY migrations/ migrations/
COPY app/ app/
COPY Jas-Maman-demo-win-x64/site/ Jas-Maman-demo-win-x64/site/

USER portal
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "app.main:create_portal_app", "--factory", "--host", "0.0.0.0", "--port", "8000"]
