import httpx
from celery import Celery
from celery.schedules import crontab

celery = Celery("reports", broker="amqp://localhost")
celery.conf.beat_schedule = {
    "morning-digest": {"task": "reports.tasks.send_digest", "schedule": crontab(hour=8, minute=0, day_of_week="mon-fri")},
}


@celery.task
def send_digest():
    httpx.post("https://api.mail-vendor.io/send")
