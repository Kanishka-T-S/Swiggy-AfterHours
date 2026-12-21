from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
import threading
import unittest
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.core.security import create_access_token, hash_password
from app.database import SessionLocal
from app.main import app
from app.models.meal import Meal
from app.models.meal_plan import MealPlan
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.vendor import Vendor


class TestSubscriptionConcurrency(unittest.TestCase):
    """Real multi-connection PostgreSQL concurrency test for subscription creation."""

    def setUp(self) -> None:
        app.dependency_overrides.clear()
        self.suffix = uuid.uuid4().hex[:8].upper()
        self.vendor_id: int | None = None
        self.plan_id: int | None = None
        self.student_id: int | None = None

        with SessionLocal() as db:
            vendor = Vendor(
                name=f"Concurrency Kitchen {self.suffix}",
                contact_person="Test Chef",
                email=f"conc-vendor-{self.suffix.lower()}@campus.edu",
                phone="9999999999",
                food_category="Multi-Cuisine",
                password_hash=hash_password("VendorPass123"),
                is_active=True,
            )
            db.add(vendor)
            db.flush()
            self.vendor_id = vendor.id

            meal = Meal(
                vendor_id=vendor.id,
                name=f"Concurrency Thali {self.suffix}",
                meal_type="lunch",
                food_format="ready_to_eat",
                price=Decimal("100.00"),
                is_available=True,
            )
            db.add(meal)

            plan = MealPlan(
                name=f"Concurrency Plan {self.suffix}",
                duration_type="weekly",
                duration_days=7,
                included_meal_types=["lunch"],
                allowed_food_formats=["ready_to_eat"],
                price=Decimal("700.00"),
                absence_credit_percentage=Decimal("80.00"),
                cutoff_hours_before_meal=4,
                is_active=True,
            )
            db.add(plan)
            db.flush()
            self.plan_id = plan.id

            student = Student(
                registration_number=f"24CONC{self.suffix}",
                name="Concurrency Student",
                email=f"conc-student-{self.suffix.lower()}@campus.edu",
                department="CSE",
                year_of_study=2,
                password_hash=hash_password("StudentPass123"),
                is_active=True,
            )
            db.add(student)
            db.flush()
            self.student_id = student.id
            db.commit()

        self.token = create_access_token(subject=self.student_id, role="student")

    def tearDown(self) -> None:
        with SessionLocal() as db:
            if self.student_id is not None:
                student = db.get(Student, self.student_id)
                if student is not None:
                    db.delete(student)
                    db.flush()
            if self.plan_id is not None:
                plan = db.get(MealPlan, self.plan_id)
                if plan is not None:
                    db.delete(plan)
            if self.vendor_id is not None:
                vendor = db.get(Vendor, self.vendor_id)
                if vendor is not None:
                    db.delete(vendor)
            db.commit()

    def test_simultaneous_overlapping_subscriptions_allow_only_one(self) -> None:
        barrier = threading.Barrier(2)
        payload = {
            "meal_plan_id": self.plan_id,
            "selected_meal_types": ["lunch"],
            "preferred_food_format": "ready_to_eat",
            "start_date": "2027-01-10",
        }
        headers = {"Authorization": f"Bearer {self.token}"}

        def send_request() -> int:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                resp = client.post(
                    "/api/v1/subscriptions", json=payload, headers=headers
                )
                return resp.status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(send_request)
            f2 = pool.submit(send_request)
            statuses = sorted([f1.result(), f2.result()])

        self.assertEqual(statuses, [201, 409])

        with SessionLocal() as db:
            active_count = db.scalar(
                select(func.count())
                .select_from(Subscription)
                .where(
                    Subscription.student_id == self.student_id,
                    Subscription.status == "active",
                    Subscription.start_date == date(2027, 1, 10),
                )
            )
            self.assertEqual(active_count, 1)
