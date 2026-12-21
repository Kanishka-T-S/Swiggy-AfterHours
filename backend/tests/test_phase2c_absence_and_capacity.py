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
from app.models.wallet import StudentWallet, WalletTransaction
from tests.db_test_helper import DatabaseTestCase


class TestPhase2CAbsenceAndCapacity(DatabaseTestCase):
    def _create_vendor(self, name: str, email: str) -> Vendor:
        v = Vendor(
            name=name,
            contact_person="Chef",
            email=email,
            phone="9998887772",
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
            name=f"Student {reg}",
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

    def _headers(self, entity_id: int, role: str) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {create_access_token(subject=entity_id, role=role)}"
        }

    def test_absence_invalidates_qr_token_and_enforces_ownership_and_state(self) -> None:
        v = self._create_vendor("Abs Kitchen", "abs_v@campus.edu")
        s1 = self._create_student("24P2C01", "abs_s1@campus.edu")
        s2 = self._create_student("24P2C02", "abs_s2@campus.edu")
        h1 = self._headers(s1.id, "student")
        h2 = self._headers(s2.id, "student")
        vh = self._headers(v.id, "vendor")

        meal = Meal(
            vendor_id=v.id,
            name="Abs Lunch",
            meal_type="lunch",
            food_format="ready_to_eat",
            price=Decimal("100.00"),
            is_available=True,
        )
        plan = MealPlan(
            vendor_id=v.id,
            name="Abs Plan",
            duration_type="daily",
            duration_days=1,
            included_meal_types=["lunch"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("100.00"),
            absence_credit_percentage=Decimal("80.00"),
            cutoff_hours_before_meal=4,
            is_published=True,
        )
        self.db.add_all([meal, plan])
        self.db.commit()
        self.db.refresh(meal)
        self.db.refresh(plan)
        self.db.add(
            MealPlanItem(meal_plan_id=plan.id, meal_id=meal.id, meal_type="lunch")
        )
        self.db.commit()

        future_date = (datetime.now(IST).date() + timedelta(days=3)).isoformat()
        sub_res = self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": plan.id,
                "selected_meal_types": ["lunch"],
                "preferred_food_format": "ready_to_eat",
                "start_date": future_date,
            },
            headers=h1,
        )
        self.assertEqual(sub_res.status_code, 201)
        sched = (
            self.db.query(MealSchedule)
            .filter(MealSchedule.subscription_id == sub_res.json()["id"])
            .one()
        )

        # Generate QR token first
        tok_res = self.client.post(
            "/api/v1/collections/tokens",
            json={"meal_schedule_id": sched.id},
            headers=h1,
        )
        self.assertEqual(tok_res.status_code, 201)
        raw_tok = tok_res.json()["qr_token"]

        # Wrong student cannot declare absence
        self.assertEqual(
            self.client.post(
                "/api/v1/absences",
                json={"meal_schedule_id": sched.id, "reason": "Other"},
                headers=h2,
            ).status_code,
            403,
        )

        # Owner declares absence -> 201, credits 80.00, expires QR token
        abs_res = self.client.post(
            "/api/v1/absences",
            json={"meal_schedule_id": sched.id, "reason": "Out of town"},
            headers=h1,
        )
        self.assertEqual(abs_res.status_code, 201, abs_res.text)
        self.assertEqual(Decimal(abs_res.json()["credit_amount"]), Decimal("80.00"))

        # Pre-generated QR token is now rejected
        self.assertEqual(
            self.client.post(
                "/api/v1/collections/verify",
                json={"qr_token": raw_tok},
                headers=vh,
            ).status_code,
            400,
        )

        # Duplicate absence rejected (409) and wallet credited only once
        self.assertEqual(
            self.client.post(
                "/api/v1/absences",
                json={"meal_schedule_id": sched.id, "reason": "Dup"},
                headers=h1,
            ).status_code,
            409,
        )
        wallet = (
            self.db.query(StudentWallet)
            .filter(StudentWallet.student_id == s1.id)
            .one()
        )
        self.assertEqual(wallet.balance, Decimal("80.00"))
        self.assertEqual(
            self.db.query(WalletTransaction)
            .filter(WalletTransaction.student_id == s1.id)
            .count(),
            1,
        )

    def test_daily_capacity_and_absence_release_and_vendor_demand(self) -> None:
        v = self._create_vendor("Cap Kitchen", "cap_v@campus.edu")
        other_v = self._create_vendor("Other Cap Kitchen", "other_cap@campus.edu")
        s1 = self._create_student("24P2C03", "cap_s1@campus.edu")
        s2 = self._create_student("24P2C04", "cap_s2@campus.edu")
        h1 = self._headers(s1.id, "student")
        h2 = self._headers(s2.id, "student")
        vh = self._headers(v.id, "vendor")
        other_vh = self._headers(other_v.id, "vendor")

        meal = Meal(
            vendor_id=v.id,
            name="Cap Thali",
            meal_type="lunch",
            food_format="ready_to_eat",
            price=Decimal("90.00"),
            is_available=True,
        )
        plan = MealPlan(
            vendor_id=v.id,
            name="Cap-1 Plan",
            duration_type="daily",
            duration_days=1,
            included_meal_types=["lunch"],
            allowed_food_formats=["ready_to_eat"],
            daily_capacity=1,
            price=Decimal("90.00"),
            is_published=True,
        )
        self.db.add_all([meal, plan])
        self.db.commit()
        self.db.refresh(meal)
        self.db.refresh(plan)
        self.db.add(
            MealPlanItem(meal_plan_id=plan.id, meal_id=meal.id, meal_type="lunch")
        )
        self.db.commit()

        target_date = (datetime.now(IST).date() + timedelta(days=4)).isoformat()

        # First student takes capacity 1/1
        r1 = self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": plan.id,
                "selected_meal_types": ["lunch"],
                "preferred_food_format": "ready_to_eat",
                "start_date": target_date,
            },
            headers=h1,
        )
        self.assertEqual(r1.status_code, 201)

        # Second student rejected (409) with zero partial subscription/schedules
        r2 = self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": plan.id,
                "selected_meal_types": ["lunch"],
                "preferred_food_format": "ready_to_eat",
                "start_date": target_date,
            },
            headers=h2,
        )
        self.assertEqual(r2.status_code, 409)
        self.assertEqual(
            self.db.query(Subscription)
            .filter(Subscription.student_id == s2.id)
            .count(),
            0,
        )

        # Vendor demand shows pending_preparation_count=1, daily_capacity=1, 100.0%
        demand = self.client.get(
            "/api/v1/vendor-dashboard/demand", headers=vh
        ).json()
        self.assertEqual(len(demand), 1)
        self.assertEqual(demand[0]["pending_preparation_count"], 1)
        self.assertEqual(demand[0]["daily_capacity"], 1)
        self.assertEqual(demand[0]["capacity_utilization_pct"], 100.0)

        # Other vendor cannot see v's demand
        self.assertEqual(
            self.client.get(
                "/api/v1/vendor-dashboard/demand", headers=other_vh
            ).json(),
            [],
        )

        # Student 1 declares absence -> releases preparation capacity for Student 2
        sched_1 = (
            self.db.query(MealSchedule)
            .filter(MealSchedule.subscription_id == r1.json()["id"])
            .one()
        )
        self.assertEqual(
            self.client.post(
                "/api/v1/absences",
                json={"meal_schedule_id": sched_1.id},
                headers=h1,
            ).status_code,
            201,
        )

        r2_retry = self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": plan.id,
                "selected_meal_types": ["lunch"],
                "preferred_food_format": "ready_to_eat",
                "start_date": target_date,
            },
            headers=h2,
        )
        self.assertEqual(r2_retry.status_code, 201)

    def test_max_subscribers_and_paused_resume_and_renewal(self) -> None:
        v = self._create_vendor("SubLim Kitchen", "sublim_v@campus.edu")
        s1 = self._create_student("24P2C05", "sublim_s1@campus.edu")
        s2 = self._create_student("24P2C06", "sublim_s2@campus.edu")
        h1 = self._headers(s1.id, "student")
        h2 = self._headers(s2.id, "student")

        meal = Meal(
            vendor_id=v.id,
            name="SubLim Bowl",
            meal_type="lunch",
            food_format="ready_to_eat",
            price=Decimal("80.00"),
            is_available=True,
        )
        plan = MealPlan(
            vendor_id=v.id,
            name="Max-1 Plan",
            duration_type="daily",
            duration_days=1,
            included_meal_types=["lunch"],
            allowed_food_formats=["ready_to_eat"],
            max_subscribers=1,
            price=Decimal("80.00"),
            is_published=True,
        )
        self.db.add_all([meal, plan])
        self.db.commit()
        self.db.refresh(meal)
        self.db.refresh(plan)
        self.db.add(
            MealPlanItem(meal_plan_id=plan.id, meal_id=meal.id, meal_type="lunch")
        )
        self.db.commit()

        d1 = (datetime.now(IST).date() + timedelta(days=5)).isoformat()
        d2 = (datetime.now(IST).date() + timedelta(days=6)).isoformat()

        r1 = self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": plan.id,
                "selected_meal_types": ["lunch"],
                "preferred_food_format": "ready_to_eat",
                "start_date": d1,
            },
            headers=h1,
        )
        self.assertEqual(r1.status_code, 201)
        sub1_id = r1.json()["id"]

        # s2 blocked at max_subscribers=1 (409)
        self.assertEqual(
            self.client.post(
                "/api/v1/subscriptions",
                json={
                    "meal_plan_id": plan.id,
                    "selected_meal_types": ["lunch"],
                    "preferred_food_format": "ready_to_eat",
                    "start_date": d2,
                },
                headers=h2,
            ).status_code,
            409,
        )

        # s1 pauses -> slot freed; s2 can subscribe; s1 cannot resume while full (409)
        self.assertEqual(
            self.client.post(
                f"/api/v1/subscriptions/{sub1_id}/pause", headers=h1
            ).status_code,
            200,
        )
        r2 = self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": plan.id,
                "selected_meal_types": ["lunch"],
                "preferred_food_format": "ready_to_eat",
                "start_date": d2,
            },
            headers=h2,
        )
        self.assertEqual(r2.status_code, 201)
        sub2_id = r2.json()["id"]

        self.assertEqual(
            self.client.post(
                f"/api/v1/subscriptions/{sub1_id}/resume", headers=h1
            ).status_code,
            409,
        )

        # Renewal at capacity is also blocked (409)
        self.assertEqual(
            self.client.post(
                f"/api/v1/subscriptions/{sub2_id}/renew",
                json={},
                headers=h2,
            ).status_code,
            409,
        )

        # Cancel s2 -> s1 can now resume
        self.assertEqual(
            self.client.post(
                f"/api/v1/subscriptions/{sub2_id}/cancel", headers=h2
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/subscriptions/{sub1_id}/resume", headers=h1
            ).status_code,
            200,
        )
