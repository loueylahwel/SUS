"""Settings, read from environment variables with local defaults."""

import os

KAFKA_BOOTSTRAP = os.getenv("SUS_KAFKA_BOOTSTRAP", "localhost:9092")
KAFKA_TOPIC = os.getenv("SUS_KAFKA_TOPIC", "engagements")
KAFKA_GROUP = os.getenv("SUS_KAFKA_GROUP", "sus-analysis")

HBASE_HOST = os.getenv("SUS_HBASE_HOST", "localhost")
HBASE_PORT = int(os.getenv("SUS_HBASE_PORT", "9090"))

METRICS_PORT = int(os.getenv("SUS_METRICS_PORT", "8000"))
