"""A small reporting service with an API, scheduled jobs, and a background loop."""
import asyncio

import httpx
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI
from sqlalchemy import create_engine, text

from .tasks import send_digest

app = FastAPI()
scheduler = AsyncIOScheduler()
engine = create_engine("postgresql://localhost/reports")


@app.get("/reports")
def list_reports():
    with engine.connect() as connection:
        return connection.execute(text("select * from reports")).all()


@app.post("/digest")
def request_digest():
    send_digest.delay()


@scheduler.scheduled_job("interval", minutes=5)
def refresh_rates():
    """Keep the exchange rates used in reports up to date."""
    rates = httpx.get("https://api.exchange-rates.io/latest").json()
    with engine.begin() as connection:
        connection.execute(text("insert into rates values (:rates)"), {"rates": rates})


def delete_old_reports():
    """Remove reports older than 90 days."""
    with engine.begin() as connection:
        connection.execute(text("delete from reports where created_at < now() - interval '90 days'"))


scheduler.add_job(delete_old_reports, "cron", hour=3, minute=30)


@app.on_event("startup")
async def start():
    scheduler.start()
    asyncio.create_task(watch_status())


async def watch_status():
    while True:
        httpx.get("https://status.partner.io/health")
        await asyncio.sleep(30)
