from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_session
from app.service import OrderService

router = APIRouter(prefix="/orders")


@router.get("/{order_id}")
def read_order(order_id: int, session: Session = Depends(get_session)):
    return OrderService(session).find(order_id)


@router.post("")
def place_order(order: dict, session: Session = Depends(get_session)):
    return OrderService(session).place(order)


@router.get("/health/live")
def live():
    return {"ok": True}
