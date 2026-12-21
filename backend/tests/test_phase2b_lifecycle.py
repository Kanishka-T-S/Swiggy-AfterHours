from datetime import date, datetime, time, timedelta
from decimal import Decimal

from app.core.config import IST
from app.core.security import create_access_token, hash_password
from app.models.meal import Meal
from app.models.meal_plan import MealPlan, MealPlanItem
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.vendor import Vendor
from app.models.wallet import WalletTransaction
from app.services.subscription_service import expire_overdue_subscriptions
from tests.db_test_helper import DatabaseTestCase


class TestPhase2BLifecycle(DatabaseTestCase):
    def _seed_setup(self):
        v = Vendor(
            name="Lifecycle Kitchen",
            contact_person="Chef",
            email="life_vendor@campus.edu",
            phone="9998887771",
            food_category="North Indian",
            password_hash=hash_password("VendorPass123!"),
            is_active=True,
        )
        s1 = Student(
            registration_number="24P2B01",
            name="Student One",
            email="life_s1@campus.edu",
            department="CSE",
            year_of_study=2,
            password_hash=hash_password("StudentPass123!"),
            is_active=True,
        )
        s2 = Student(
            registration_number="24P2B02",
            name="Student Two",
            email="life_s2@campus.edu",
            department="ECE",
            year_of_study=3,
            password_hash=hash_password("StudentPass123!"),
            is_active=True,
        )
        self.db.add_all([v, s1, s2])
        self.db.commit()
        self.db.refresh(v)
        self.db.refresh(s1)
        self.db.refresh(s2)

        meal = Meal(
            vendor_id=v.id,
            name="Lifecycle Thali",
            meal_type="lunch",
            food_format="ready_to_eat",
            price=Decimal("100.00"),
            is_available=True,
        )
        plan = MealPlan(
            vendor_id=v.id,
            name="Lifecycle Weekly Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["lunch"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("700.00"),
            is_published=True,
            is_active=True,
        )
        self.db.add_all([meal, plan])
        self.db.commit()
        self.db.refresh(meal)
        self.db.refresh(plan)

        self.db.add(
            MealPlanItem(meal_plan_id=plan.id, meal_id=meal.id, meal_type="lunch")
        )
        self.db.commit()

        h1 = {
            "Authorization": f"Bearer {create_access_token(subject=s1.id, role='student')}"
        }
        h2 = {
            "Authorization": f"Bearer {create_access_token(subject=s2.id, role='student')}"
        }
        vh = {
            "Authorization": f"Bearer {create_access_token(subject=v.id, role='vendor')}"
        }
        return v, s1, s2, meal, plan, h1, h2, vh

    def test_pause_and_resume_rules_and_past_schedule_handling(self) -> None:
        v, s1, _, meal, plan, h1, h2, vh = self._seed_setup()
        today_ist = datetime.now(IST).date()

        # Create subscription starting yesterday so there is 1 past schedule + future schedules
        sub = Subscription(
            student_id=s1.id,
            vendor_id=v.id,
            meal_plan_id=plan.id,
            selected_meal_types=["lunch"],
            selected_weekdays=[0, 1, 2, 3, 4, 5, 6],
            preferred_food_format="ready_to_eat",
            start_date=today_ist - timedelta(days=1),
            end_date=today_ist + timedelta(days=5),
            total_price=Decimal("700.00"),
            status="active",
            payment_status="not_required",
        )
        self.db.add(sub)
        self.db.commit()
        self.db.refresh(sub)

        past_sched = MealSchedule(
            subscription_id=sub.id,
            student_id=s1.id,
            meal_id=meal.id,
            vendor_id=v.id,
            meal_type="lunch",
            scheduled_date=today_ist - timedelta(days=1),
            scheduled_datetime=datetime.combine(
                today_ist - timedelta(days=1), time(12, 30), tzinfo=IST
            ),
            cutoff_datetime=datetime.combine(
                today_ist - timedelta(days=1), time(8, 30), tzinfo=IST
            ),
            unit_price=Decimal("100.00"),
            status="scheduled",
        )
        future_sched = MealSchedule(
            subscription_id=sub.id,
            student_id=s1.id,
            meal_id=meal.id,
            vendor_id=v.id,
            meal_type="lunch",
            scheduled_date=today_ist + timedelta(days=2),
            scheduled_datetime=datetime.combine(
                today_ist + timedelta(days=2), time(12, 30), tzinfo=IST
            ),
            cutoff_datetime=datetime.combine(
                today_ist + timedelta(days=2), time(8, 30), tzinfo=IST
            ),
            unit_price=Decimal("100.00"),
            status="scheduled",
        )
        self.db.add_all([past_sched, future_sched])
        self.db.commit()
        self.db.refresh(past_sched)
        self.db.refresh(future_sched)

        # Generate QR token for future_sched while active
        tok_res = self.client.post(
            "/api/v1/collections/tokens",
            json={"meal_schedule_id": future_sched.id},
            headers=h1,
        )
        self.assertEqual(tok_res.status_code, 201)
        raw_tok = tok_res.json()["qr_token"]

        # Non-owner cannot pause
        self.assertEqual(
            self.client.post(
                f"/api/v1/subscriptions/{sub.id}/pause", headers=h2
            ).status_code,
            403,
        )

        # Owner pauses -> status paused, paused_at set, end_date unchanged
        pause_res = self.client.post(
            f"/api/v1/subscriptions/{sub.id}/pause", headers=h1
        )
        self.assertEqual(pause_res.status_code, 200)
        self.assertEqual(pause_res.json()["status"], "paused")
        self.assertIsNotNone(pause_res.json()["paused_at"])
        self.assertEqual(
            pause_res.json()["end_date"],
            (today_ist + timedelta(days=5)).isoformat(),
        )

        # Repeated pause -> 409
        self.assertEqual(
            self.client.post(
                f"/api/v1/subscriptions/{sub.id}/pause", headers=h1
            ).status_code,
            409,
        )

        # Collection blocked while paused
        self.assertEqual(
            self.client.post(
                "/api/v1/collections/verify",
                json={"qr_token": raw_tok},
                headers=vh,
            ).status_code,
            400,
        )

        # Resume -> clears paused_at, marks past pause-period schedule cancelled, preserves end_date
        resume_res = self.client.post(
            f"/api/v1/subscriptions/{sub.id}/resume", headers=h1
        )
        self.assertEqual(resume_res.status_code, 200, resume_res.text)
        self.assertEqual(resume_res.json()["status"], "active")
        self.assertIsNone(resume_res.json()["paused_at"])

        self.db.refresh(past_sched)
        self.db.refresh(future_sched)
        self.assertEqual(past_sched.status, "cancelled")
        self.assertEqual(future_sched.status, "scheduled")

        # Active subscription cannot resume again
        self.assertEqual(
            self.client.post(
                f"/api/v1/subscriptions/{sub.id}/resume", headers=h1
            ).status_code,
            400,
        )

        # Overdue paused subscription cannot resume -> marks expired
        overdue_paused = Subscription(
            student_id=s1.id,
            vendor_id=v.id,
            meal_plan_id=plan.id,
            selected_meal_types=["lunch"],
            selected_weekdays=[0, 1, 2, 3, 4, 5, 6],
            preferred_food_format="ready_to_eat",
            start_date=today_ist - timedelta(days=10),
            end_date=today_ist - timedelta(days=4),
            total_price=Decimal("700.00"),
            status="paused",
            payment_status="not_required",
        )
        self.db.add(overdue_paused)
        self.db.commit()
        self.db.refresh(overdue_paused)

        res_exp = self.client.post(
            f"/api/v1/subscriptions/{overdue_paused.id}/resume", headers=h1
        )
        self.assertEqual(res_exp.status_code, 400)
        self.db.refresh(overdue_paused)
        self.assertEqual(overdue_paused.status, "expired")
        self.assertIsNotNone(overdue_paused.expired_at)

    def test_cancellation_expiration_and_renewal(self) -> None:
        v, s1, _, meal, plan, h1, h2, vh = self._seed_setup()
        today_ist = datetime.now(IST).date()

        # Create active subscription starting tomorrow
        create_res = self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": plan.id,
                "selected_meal_types": ["lunch"],
                "preferred_food_format": "ready_to_eat",
                "start_date": (today_ist + timedelta(days=1)).isoformat(),
            },
            headers=h1,
        )
        self.assertEqual(create_res.status_code, 201)
        sub_id = create_res.json()["id"]

        # Mark first schedule collected to verify historical preservation on cancel
        first_sched = (
            self.db.query(MealSchedule)
            .filter(MealSchedule.subscription_id == sub_id)
            .order_by(MealSchedule.scheduled_date)
            .first()
        )
        second_sched = (
            self.db.query(MealSchedule)
            .filter(
                MealSchedule.subscription_id == sub_id,
                MealSchedule.id != first_sched.id,
            )
            .order_by(MealSchedule.scheduled_date)
            .first()
        )
        tok_res = self.client.post(
            "/api/v1/collections/tokens",
            json={"meal_schedule_id": second_sched.id},
            headers=h1,
        )
        self.assertEqual(tok_res.status_code, 201)
        raw_tok = tok_res.json()["qr_token"]

        first_sched.status = "collected"
        self.db.commit()

        # Non-owner cannot cancel
        self.assertEqual(
            self.client.post(
                f"/api/v1/subscriptions/{sub_id}/cancel", headers=h2
            ).status_code,
            403,
        )

        # Owner cancels
        cancel_res = self.client.post(
            f"/api/v1/subscriptions/{sub_id}/cancel", headers=h1
        )
        self.assertEqual(cancel_res.status_code, 200)
        self.assertEqual(cancel_res.json()["status"], "cancelled")
        self.assertIsNotNone(cancel_res.json()["cancelled_at"])

        # Repeated cancel -> 409; pause after cancel -> 400
        self.assertEqual(
            self.client.post(
                f"/api/v1/subscriptions/{sub_id}/cancel", headers=h1
            ).status_code,
            409,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/subscriptions/{sub_id}/pause", headers=h1
            ).status_code,
            400,
        )

        self.db.refresh(first_sched)
        self.db.refresh(second_sched)
        self.assertEqual(first_sched.status, "collected")
        self.assertEqual(second_sched.status, "cancelled")

        # Token invalidated and zero wallet credits created
        self.assertEqual(
            self.client.post(
                "/api/v1/collections/verify",
                json={"qr_token": raw_tok},
                headers=vh,
            ).status_code,
            400,
        )
        self.assertEqual(
            self.db.query(WalletTransaction)
            .filter(WalletTransaction.student_id == s1.id)
            .count(),
            0,
        )

        # Renewal from cancelled subscription (next period)
        renew_ok = self.client.post(
            f"/api/v1/subscriptions/{sub_id}/renew",
            json={},
            headers=h1,
        )
        self.assertEqual(renew_ok.status_code, 201, renew_ok.text)
        renew_data = renew_ok.json()
        self.assertEqual(renew_data["renewed_from_subscription_id"], sub_id)
        self.assertEqual(renew_data["status"], "active")
        self.assertEqual(Decimal(renew_data["total_price"]), Decimal("700.00"))

        # Overlapping active renewal rejected (409)
        renew_dup = self.client.post(
            f"/api/v1/subscriptions/{sub_id}/renew",
            json={"start_date": renew_data["start_date"]},
            headers=h1,
        )
        self.assertEqual(renew_dup.status_code, 409)

        # Payment-required renewal stays pending_payment with 0 schedules
        renew_pay = self.client.post(
            f"/api/v1/subscriptions/{renew_data['id']}/renew",
            json={"require_payment": True},
            headers=h1,
        )
        self.assertEqual(renew_pay.status_code, 201)
        self.assertEqual(renew_pay.json()["status"], "pending_payment")
        self.assertEqual(renew_pay.json()["payment_status"], "pending")
        self.assertEqual(
            self.db.query(MealSchedule)
            .filter(MealSchedule.subscription_id == renew_pay.json()["id"])
            .count(),
            0,
        )

        # Cannot renew a pending_payment subscription
        self.assertEqual(
            self.client.post(
                f"/api/v1/subscriptions/{renew_pay.json()['id']}/renew",
                json={},
                headers=h1,
            ).status_code,
            400,
        )

        # Expiration service function: overdue active/paused expire, future stays active, idempotent
        overdue_sub = Subscription(
            student_id=s1.id,
            vendor_id=v.id,
            meal_plan_id=plan.id,
            selected_meal_types=["lunch"],
            selected_weekdays=[0, 1, 2, 3, 4, 5, 6],
            preferred_food_format="ready_to_eat",
            start_date=today_ist - timedelta(days=20),
            end_date=today_ist - timedelta(days=14),
            total_price=Decimal("700.00"),
            status="active",
            payment_status="not_required",
        )
        self.db.add(overdue_sub)
        self.db.commit()
        self.db.refresh(overdue_sub)

        expired_count_1 = expire_overdue_subscriptions(self.db, as_of_date=today_ist)
        self.assertEqual(expired_count_1, 1)
        self.db.refresh(overdue_sub)
        self.assertEqual(overdue_sub.status, "expired")
        self.assertIsNotNone(overdue_sub.expired_at)

        # Repeated run is safe and expires 0
        self.assertEqual(
            expire_overdue_subscriptions(self.db, as_of_date=today_ist), 0
        )
        # Future active renewed subscription remains active
        renewed_obj = self.db.get(Subscription, renew_data["id"])
        self.assertEqual(renewed_obj.status, "active")
