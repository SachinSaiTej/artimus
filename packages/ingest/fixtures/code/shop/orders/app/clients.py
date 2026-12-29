import os

import httpx

PAYMENTS_URL = os.environ["PAYMENTS_URL"]


def charge(order: dict):
    httpx.post(f"{PAYMENTS_URL}/payments", json=order).raise_for_status()
