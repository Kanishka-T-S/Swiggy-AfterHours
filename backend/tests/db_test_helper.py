
import unittest

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.database import engine, get_db
from app.main import app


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
