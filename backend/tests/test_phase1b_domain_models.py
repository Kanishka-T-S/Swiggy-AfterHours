from datetime import date, datetime, timezone
from decimal import Decimal

from sqlalchemy.exc import IntegrityError

from app.core.security import hash_password
from app.models.meal_plan import MealPlan
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.subscription_payment import SubscriptionPayment
from app.models.vendor import Vendor
from tests.db_test_helper import DatabaseTestCase


class TestPhase1BDomainModels(DatabaseTestCase):
    def _create_vendor(self, name: str, email: str) -> Vendor:
        v = Vendor(
            name=name,
            contact_person="Owner",
            email=email,
            phone="9999999999",
            food_category="South Indian",
            password_hash=hash_password("VendorPass123!"),
            is_active=True,
        )
        self.db.add(v)
        self.db.commit()
        self.db.refresh(v)
        return v

    def _create_student(self, reg: str, email: str) -> Student:
        s = Student(
            registration_number=reg,
            name="Domain Student",
            email=email,
            department="CSE",
            year_of_study=2,
            password_hash=hash_password("StudentPass123!"),
            is_active=True,
        )
        self.db.add(s)
        self.db.commit()
        self.db.refresh(s)
        return s

    def test_vendor_scoped_meal_plan_name_uniqueness_and_legacy_null(self) -> None:
        v1 = self._create_vendor("Vendor Alpha 1B", "valpha1b@campus.edu")
        v2 = self._create_vendor("Vendor Beta 1B", "vbeta1b@campus.edu")

        # Two different vendors can share the same plan name
        p1 = MealPlan(
            vendor_id=v1.id,
            name="Weekly Lunch Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["lunch"],
            allowed_food_formats=["ready_to_eat"],
            available_weekdays=[0, 1, 2, 3, 4, 5],
            daily_capacity=50,
            max_subscribers=40,
            is_published=True,
            valid_from=date(2026, 12, 1),
            valid_until=date(2027, 3, 31),
            price=Decimal("450.00"),
        )
        p2 = MealPlan(
            vendor_id=v2.id,
            name="Weekly Lunch Plan",
            duration_type="daily",
            duration_days=1,
            included_meal_types=["lunch"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("80.00"),
        )
        self.db.add_all([p1, p2])
        self.db.commit()

        # Same vendor cannot reuse the same plan name
        dup_vendor = MealPlan(
            vendor_id=v1.id,
            name="Weekly Lunch Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["lunch"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("500.00"),
        )
        self.db.add(dup_vendor)
        with self.assertRaises(IntegrityError):
            self.db.commit()
        self.db.rollback()

        # Legacy NULL vendor_id plans remain unique by name
        legacy_1 = MealPlan(
            vendor_id=None,
            name="Legacy Campus Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["breakfast"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("300.00"),
        )
        self.db.add(legacy_1)
        self.db.commit()

        legacy_2 = MealPlan(
            vendor_id=None,
            name="Legacy Campus Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["breakfast"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("350.00"),
        )
        self.db.add(legacy_2)
        with self.assertRaises(IntegrityError):
            self.db.commit()
        self.db.rollback()

    def test_weekday_validation_rejects_invalid_values(self) -> None:
        with self.assertRaises(ValueError):
            MealPlan(
                name="Bad Weekdays Empty",
                duration_type="weekly",
                duration_days=7,
                included_meal_types=["lunch"],
                allowed_food_formats=["ready_to_eat"],
                available_weekdays=[],
                price=Decimal("400.00"),
            )

        with self.assertRaises(ValueError):
            MealPlan(
                name="Bad Weekdays OutOfRange",
                duration_type="weekly",
                duration_days=7,
                included_meal_types=["lunch"],
                allowed_food_formats=["ready_to_eat"],
                available_weekdays=[0, 7],
                price=Decimal("400.00"),
            )

        with self.assertRaises(ValueError):
            MealPlan(
                name="Bad Weekdays Duplicate",
                duration_type="weekly",
                duration_days=7,
                included_meal_types=["lunch"],
                allowed_food_formats=["ready_to_eat"],
                available_weekdays=[1, 1],
                price=Decimal("400.00"),
            )

    def test_subscription_payment_and_lifecycle_fields(self) -> None:
        v = self._create_vendor("Pay Vendor 1B", "payven1b@campus.edu")
        s = self._create_student("22P1B01", "paystu1b@campus.edu")
        plan = MealPlan(
            vendor_id=v.id,
            name="Monthly Full Plan",
            duration_type="monthly",
            duration_days=30,
            included_meal_types=["breakfast", "lunch", "dinner"],
            allowed_food_formats=["ready_to_eat"],
            available_weekdays=[0, 1, 2, 3, 4, 5],
            price=Decimal("3000.00"),
        )
        self.db.add(plan)
        self.db.commit()
        self.db.refresh(plan)

        sub = Subscription(
            student_id=s.id,
            vendor_id=v.id,
            meal_plan_id=plan.id,
            selected_meal_types=["lunch", "dinner"],
            selected_weekdays=[0, 1, 2, 3, 4, 5],
            preferred_food_format="ready_to_eat",
            start_date=date(2027, 3, 1),
            end_date=date(2027, 3, 30),
            total_price=Decimal("2000.00"),
            status="pending_payment",
            payment_status="pending",
        )
        self.db.add(sub)
        self.db.commit()
        self.db.refresh(sub)

        pay = SubscriptionPayment(
            subscription_id=sub.id,
            student_id=s.id,
            amount=Decimal("2000.00"),
            payment_method="demo_upi",
            payment_mode="demo",
            payment_status="succeeded",
            payment_reference="DEMO-REF-1B-001",
            paid_at=datetime.now(timezone.utc),
        )
        self.db.add(pay)
        self.db.commit()
        self.db.refresh(pay)

        self.assertEqual(pay.currency, "INR")
        self.assertEqual(pay.payment_mode, "demo")
        self.assertEqual(pay.subscription_id, sub.id)

        # Duplicate payment_reference is rejected
        dup_pay = SubscriptionPayment(
            subscription_id=sub.id,
            student_id=s.id,
            amount=Decimal("2000.00"),
            payment_method="demo_upi",
            payment_mode="demo",
            payment_status="pending",
            payment_reference="DEMO-REF-1B-001",
        )
        self.db.add(dup_pay)
        with self.assertRaises(IntegrityError):
            self.db.commit()
        self.db.rollback()

        # Deleting subscription is blocked while payment history exists (RESTRICT)
        self.db.delete(sub)
        with self.assertRaises(IntegrityError):
            self.db.commit()
        self.db.rollback()
