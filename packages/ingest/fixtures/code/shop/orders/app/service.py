from sqlalchemy import select
from sqlalchemy.orm import Session

from app.clients import charge
from app.events import publish_placed
from app.models import Order


class OrderService:
    def __init__(self, session: Session):
        self.session = session

    def find(self, order_id: int):
        return self.session.execute(select(Order).where(Order.id == order_id)).scalar_one()

    def place(self, order: dict):
        charge(order)
        self.session.add(Order(**order))
        self.session.commit()
        publish_placed(order)
