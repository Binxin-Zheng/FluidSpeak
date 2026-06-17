from collections import defaultdict
from typing import Awaitable, Callable, Any


class EventBus:
    """Tiny in-process async event bus. Useful later for metrics/report modules."""

    def __init__(self):
        self._handlers: dict[str, list[Callable[[dict[str, Any]], Awaitable[None]]]] = defaultdict(list)

    def subscribe(self, event_type: str, handler: Callable[[dict[str, Any]], Awaitable[None]]) -> None:
        self._handlers[event_type].append(handler)

    async def publish(self, event: dict[str, Any]) -> None:
        for handler in self._handlers.get(event.get("type", ""), []):
            await handler(event)
