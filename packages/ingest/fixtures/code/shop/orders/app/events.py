import json

from kafka import KafkaProducer

producer = KafkaProducer(bootstrap_servers="kafka:9092")


def publish_placed(order: dict):
    producer.send("order-placed", json.dumps(order).encode())
