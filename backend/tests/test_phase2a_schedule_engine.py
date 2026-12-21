from datetime import date, datetime, time, timedelta
from decimal import Decimal

from fastapi import HTTPException

from app.core.config import IST
from app.core.security import create_access_token, hash_password
from app.models.meal import Meal
from app.models.meal_plan import MealPlan, MealPlanItem
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.vendor import Vendor
from app.services.subscription_service import generate_schedules_for_subscription
from tests.db_test_helper import DatabaseTestCase


class TestPhase2AScheduleEngine(DatabaseTestCase):
    def _create_vendor(
        self, name: str, email: str, is_active: bool = True
    ) -> Vendor:
        v = Vendor(
            name=name,
            contact_person="Chef",
            email=email,
            phone="9876543210",
            food_category="South Indian",
            password_hash=hash_password("VendorPass123!"),
            is_active=is_active,
        )
        self.db.add(v)
        self.db.commit()
        self.db.refresh(v)
        return v

    def _create_student(self, reg: str, email: str) -> Student:
        s = Student(
            registration_number=reg,
            name="Phase 2A Student",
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

    def _create_meal(
        self,
        vendor_id: int,
        name: str,
        meal_type: str = "lunch",
        food_format: str = "ready_to_eat",
        is_available: bool = True,
    ) -> Meal:
        m = Meal(
            vendor_id=vendor_id,
            name=name,
            meal_type=meal_type,
            food_format=food_format,
            price=Decimal("80.00"),
            is_available=is_available,
        )
        self.db.add(m)
        self.db.commit()
        self.db.refresh(m)
        return m

    def test_weekday_aware_subscription_and_item_preference(self) -> None:
        v = self._create_vendor("V2A Primary", "v2a_primary@campus.edu")
        s = self._create_student("24P2A01", "s2a_1@campus.edu")
        headers = {
            "Authorization": f"Bearer {create_access_token(subject=s.id, role='student')}"
        }

        generic_lunch = self._create_meal(v.id, "Generic Thali", "lunch")
        monday_lunch = self._create_meal(v.id, "Monday Special Pulao", "lunch")

        plan = MealPlan(
            vendor_id=v.id,
            name="Mon-Sat Lunch Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["lunch"],
            allowed_food_formats=["ready_to_eat"],
            available_weekdays=[0, 1, 2, 3, 4, 5],  # Mon-Sat
            is_published=True,
            valid_from=date(2027, 1, 1),
            valid_until=date(2027, 12, 31),
            price=Decimal("600.00"),
        )
        self.db.add(plan)
        self.db.commit()
        self.db.refresh(plan)

        # Generic item + Monday-specific item
        self.db.add_all(
            [
                MealPlanItem(
                    meal_plan_id=plan.id,
                    meal_id=generic_lunch.id,
                    meal_type="lunch",
                    day_of_week=None,
                ),
                MealPlanItem(
                    meal_plan_id=plan.id,
                    meal_id=monday_lunch.id,
                    meal_type="lunch",
                    day_of_week=0,  # Monday
                ),
            ]
        )
        self.db.commit()

        # Weekday outside plan availability (Sunday=6) rejected
        bad_day = self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": plan.id,
                "selected_meal_types": ["lunch"],
                "selected_weekdays": [0, 6],
                "preferred_food_format": "ready_to_eat",
                "start_date": "2027-01-04",
            },
            headers=headers,
        )
        self.assertEqual(bad_day.status_code, 400)

        # Duplicate / out-of-range / empty weekdays rejected
        for bad_weekdays in ([0, 0], [0, 7], []):
            res_invalid = self.client.post(
                "/api/v1/subscriptions",
                json={
                    "meal_plan_id": plan.id,
                    "selected_meal_types": ["lunch"],
                    "selected_weekdays": bad_weekdays,
                    "preferred_food_format": "ready_to_eat",
                    "start_date": "2027-01-04",
                },
                headers=headers,
            )
            self.assertEqual(res_invalid.status_code, 422)

        # Out-of-validity-window start_date rejected
        before_valid = self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": plan.id,
                "selected_meal_types": ["lunch"],
                "selected_weekdays": [0, 2, 4],
                "preferred_food_format": "ready_to_eat",
                "start_date": "2026-12-28",
            },
            headers=headers,
        )
        self.assertEqual(before_valid.status_code, 400)

        # Valid Mon/Wed/Fri [0, 2, 4] starting Monday 2027-01-04
        ok = self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": plan.id,
                "selected_meal_types": ["lunch"],
                "selected_weekdays": [0, 2, 4],
                "preferred_food_format": "ready_to_eat",
                "start_date": "2027-01-04",
            },
            headers=headers,
        )
        self.assertEqual(ok.status_code, 201, ok.text)
        sub_data = ok.json()
        self.assertEqual(sub_data["vendor_id"], v.id)
        self.assertEqual(sub_data["selected_weekdays"], [0, 2, 4])
        self.assertEqual(sub_data["payment_status"], "not_required")

        schedules = (
            self.db.query(MealSchedule)
            .filter(MealSchedule.subscription_id == sub_data["id"])
            .order_by(MealSchedule.scheduled_date)
            .all()
        )
        # Only Mon (Jan 4), Wed (Jan 6), Fri (Jan 8) -> 3 schedules
        self.assertEqual(len(schedules), 3)
        self.assertEqual(
            [s_row.scheduled_date for s_row in schedules],
            [date(2027, 1, 4), date(2027, 1, 6), date(2027, 1, 8)],
        )
        # Monday used exact-day MealPlanItem; Wed & Fri fell back to generic item
        self.assertEqual(schedules[0].meal_id, monday_lunch.id)
        self.assertEqual(schedules[1].meal_id, generic_lunch.id)
        self.assertEqual(schedules[2].meal_id, generic_lunch.id)
        self.assertTrue(all(s_row.vendor_id == v.id for s_row in schedules))

        # Mark Monday collected, re-run generate-schedules -> idempotent, collected preserved
        schedules[0].status = "collected"
        self.db.commit()

        regen = self.client.post(
            f"/api/v1/subscriptions/{sub_data['id']}/generate-schedules",
            headers=headers,
        )
        self.assertEqual(regen.status_code, 200)
        self.assertEqual(regen.json()["created_count"], 0)
        self.assertEqual(regen.json()["total_schedules"], 3)
        self.db.refresh(schedules[0])
        self.assertEqual(schedules[0].status, "collected")

    def test_no_cross_vendor_fallback_and_unpublished_plan_rejected(self) -> None:
        v1 = self._create_vendor("V2A Owner", "v2a_owner@campus.edu")
        v2 = self._create_vendor("V2A Other", "v2a_other@campus.edu")
        s = self._create_student("24P2A02", "s2a_2@campus.edu")
        headers = {
            "Authorization": f"Bearer {create_access_token(subject=s.id, role='student')}"
        }

        # Other vendor has an available lunch, but v1's plan has no available lunch
        self._create_meal(v2.id, "Other Vendor Lunch", "lunch", is_available=True)
        unavailable_v1 = self._create_meal(
            v1.id, "Unavailable V1 Lunch", "lunch", is_available=False
        )

        plan = MealPlan(
            vendor_id=v1.id,
            name="V1 Strict Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["lunch"],
            allowed_food_formats=["ready_to_eat"],
            is_published=True,
            price=Decimal("500.00"),
        )
        self.db.add(plan)
        self.db.commit()
        self.db.refresh(plan)

        self.db.add(
            MealPlanItem(
                meal_plan_id=plan.id,
                meal_id=unavailable_v1.id,
                meal_type="lunch",
            )
        )
        self.db.commit()

        # Must NOT fall back to v2's meal
        res = self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": plan.id,
                "selected_meal_types": ["lunch"],
                "preferred_food_format": "ready_to_eat",
                "start_date": "2027-01-11",
            },
            headers=headers,
        )
        self.assertEqual(res.status_code, 400)

        # Unpublished plan rejected (404)
        plan.is_published = False
        self.db.commit()
        unpub = self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": plan.id,
                "selected_meal_types": ["lunch"],
                "preferred_food_format": "ready_to_eat",
                "start_date": "2027-01-11",
            },
            headers=headers,
        )
        self.assertEqual(unpub.status_code, 404)

    def test_pending_payment_blocked_and_legacy_multivendor_preserved(self) -> None:
        v1 = self._create_vendor("Legacy V1", "leg_v1@campus.edu")
        v2 = self._create_vendor("Legacy V2", "leg_v2@campus.edu")
        s = self._create_student("24P2A03", "s2a_3@campus.edu")
        headers = {
            "Authorization": f"Bearer {create_access_token(subject=s.id, role='student')}"
        }

        m_breakfast = self._create_meal(v1.id, "Leg Breakfast", "breakfast")
        m_dinner = self._create_meal(v2.id, "Leg Dinner", "dinner")

        # Legacy multi-vendor plan (vendor_id=None)
        legacy_plan = MealPlan(
            vendor_id=None,
            name="Legacy Multi-Vendor Combo",
            duration_type="daily",
            duration_days=1,
            included_meal_types=["breakfast", "dinner"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("200.00"),
        )
        self.db.add(legacy_plan)
        self.db.commit()
        self.db.refresh(legacy_plan)

        self.db.add_all(
            [
                MealPlanItem(
                    meal_plan_id=legacy_plan.id,
                    meal_id=m_breakfast.id,
                    meal_type="breakfast",
                ),
                MealPlanItem(
                    meal_plan_id=legacy_plan.id,
                    meal_id=m_dinner.id,
                    meal_type="dinner",
                ),
            ]
        )
        self.db.commit()

        # Subscribing works, keeps subscription.vendor_id=None, assigns each meal's actual vendor
        ok = self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": legacy_plan.id,
                "selected_meal_types": ["breakfast", "dinner"],
                "preferred_food_format": "ready_to_eat",
                "start_date": "2027-01-12",
            },
            headers=headers,
        )
        self.assertEqual(ok.status_code, 201, ok.text)
        self.assertIsNone(ok.json()["vendor_id"])

        scheds = (
            self.db.query(MealSchedule)
            .filter(MealSchedule.subscription_id == ok.json()["id"])
            .all()
        )
        by_type = {row.meal_type: row for row in scheds}
        self.assertEqual(by_type["breakfast"].vendor_id, v1.id)
        self.assertEqual(by_type["dinner"].vendor_id, v2.id)

        # pending_payment subscription cannot generate schedules
        pending_sub = Subscription(
            student_id=s.id,
            vendor_id=None,
            meal_plan_id=legacy_plan.id,
            selected_meal_types=["breakfast"],
            selected_weekdays=[0, 1, 2, 3, 4, 5, 6],
            preferred_food_format="ready_to_eat",
            start_date=date(2027, 2, 1),
            end_date=date(2027, 2, 1),
            total_price=Decimal("100.00"),
            status="pending_payment",
            payment_status="pending",
        )
        self.db.add(pending_sub)
        self.db.commit()
        self.db.refresh(pending_sub)

        with self.assertRaises(HTTPException) as ctx:
            generate_schedules_for_subscription(self.db, pending_sub)
        self.assertEqual(ctx.exception.status_code, 400)
        self.assertEqual(
            self.db.query(MealSchedule)
            .filter(MealSchedule.subscription_id == pending_sub.id)
            .count(),
            0,
        )
