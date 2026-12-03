"""JSON serializers for Kafka.

kafka-python 3 expects Serializer / Deserializer objects; plain lambdas still
work but print a DeprecationWarning on every start.
"""

from __future__ import annotations

import json
from typing import Any

from kafka.serializer import Deserializer, Serializer


class JsonSerializer(Serializer):
    def serialize(self, topic: str, headers: Any, data: Any) -> bytes:
        return json.dumps(data).encode("utf-8")


class JsonDeserializer(Deserializer):
    def deserialize(self, topic: str, headers: Any, data: bytes) -> Any:
        return json.loads(data.decode("utf-8"))
