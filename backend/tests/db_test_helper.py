
from datetime import date, datetime
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import IST
from app.database import engine, get_db
from app.main import app


def patch_collection_clock(target_date: date, hour: int = 8):
    """Context manager patching collection_service.datetime.now to target_date IST."""

    class _FixedDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(
                target_date.year,
                target_date.month,
                target_date.day,
                hour,
                0,
                tzinfo=tz or IST,
            )

    return patch("app.services.collection_service.datetime", _FixedDateTime)


class DatabaseTestCase(unittest.TestCase):
    """Base test case that isolates each test inside a rolled-back PostgreSQL transaction."""

    def setUp(self) -> None:
        self.connection = engine.connect()
        self.transaction = self.connection.begin()

        self.db = Session(
            bind=self.connection,
            join_transaction_mode="create_savepoint",
            autoflush=False,
            autocommit=False,
        )

        def _override_get_db():
            try:
                yield self.db
            finally:
                pass

        app.dependency_overrides[get_db] = _override_get_db
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.pop(get_db, None)

        try:
            self.client.close()
        finally:
            try:
                self.db.close()
            finally:
                try:
                    if self.transaction.is_active:
                        self.transaction.rollback()
                finally:
                    self.connection.close()
                    engine.dispose()
