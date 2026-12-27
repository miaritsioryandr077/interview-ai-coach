"""Limiteur de débit en mémoire (fenêtre glissante) par utilisateur."""

import threading
import time
from collections import defaultdict, deque
from typing import Deque, Dict

from fastapi import HTTPException, status


class SlidingWindowRateLimiter:
    def __init__(self, limit: int, window_seconds: float) -> None:
        self.limit = limit
        self.window_seconds = window_seconds
        self._attempts: Dict[int, Deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check_and_record(self, user_id: int) -> None:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            attempts = self._attempts[user_id]
            while attempts and attempts[0] <= cutoff:
                attempts.popleft()
            if len(attempts) >= self.limit:
                retry_after = max(1, int(self.window_seconds - (now - attempts[0])))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=(
                        "Limite de 20 messages par minute atteinte pour cet "
                        "utilisateur. Veuillez patienter avant de réessayer."
                    ),
                    headers={"Retry-After": str(retry_after)},
                )
            attempts.append(now)

    def reset(self) -> None:
        with self._lock:
            self._attempts.clear()


message_rate_limiter = SlidingWindowRateLimiter(limit=20, window_seconds=60.0)
