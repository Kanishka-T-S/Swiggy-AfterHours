from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from decimal import Decimal
import threading
import unittest
import uuid

from fastapi.testclient import TestClient

from app.core.config import IST
from app.core.security import create_access_token, hash_password
from app.database import SessionLocal
from app.main import app
from app.models.meal import Meal
from app.models.meal_plan import MealPlan, MealPlanItem
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.subscription_payment import SubscriptionPayment
from app.models.vendor import Vendor
from tests.db_test_helper import DatabaseTestCase, patch_collection_clock


class TestPaymentsLifecycle(DatabaseTestCase):
    def _seed_payment_fixture(self):
        today_ist = datetime.now(IST).date()

        v1 = Vendor(
            name="Payment Kitchen",
            contact_person="Chef Pay",
            email="payv1@campus.edu",
            phone="9400000001",
            food_category="South Indian",
            password_hash=hash_password("VendorPass123!"),
            is_active=True,
        )
        self.db.add(v1)
        self.db.flush()

        m1 = Meal(
            vendor_id=v1.id,
            name="Upma Bowl",
            meal_type="breakfast",
            food_format="ready_to_eat",
            price=Decimal("60.00"),
            is_available=True,
        )
        self.db.add(m1)
        self.db.flush()

        plan = MealPlan(
            vendor_id=v1.id,
            name="Weekly Payment Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["breakfast"],
            allowed_food_formats=["ready_to_eat"],
            available_weekdays=[0, 1, 2, 3, 4, 5, 6],
            price=Decimal("420.00"),
            is_active=True,
            is_published=True,
        )
        self.db.add(plan)
        self.db.flush()

        self.db.add(
            MealPlanItem(
                meal_plan_id=plan.id,
                meal_id=m1.id,
                meal_type="breakfast",
            )
        )

        s1 = Student(
            registration_number="23BCE3001",
            name="Pay Student 1",
            email="pays1@campus.edu",
            department="CSE",
            year_of_study=2,
            password_hash=hash_password("StudentPass123!"),
            is_active=True,
        )
        s2 = Student(
            registration_number="23BCE3002",
            name="Pay Student 2",
            email="pays2@campus.edu",
            department="ECE",
            year_of_study=3,
            password_hash=hash_password("StudentPass123!"),
            is_active=True,
        )
        self.db.add_all([s1, s2])
        self.db.commit()

        return {
            "today_ist": today_ist,
            "v1": v1,
            "plan": plan,
            "s1": s1,
            "s2": s2,
            "s1_headers": {
                "Authorization": f"Bearer {create_access_token(str(s1.id), 'student')}"
            },
            "s2_headers": {
                "Authorization": f"Bearer {create_access_token(str(s2.id), 'student')}"
            },
            "v1_headers": {
                "Authorization": f"Bearer {create_access_token(str(v1.id), 'vendor')}"
            },
        }

    def test_auth_and_isolation(self):
        fx = self._seed_payment_fixture()

        self.assertEqual(self.client.get("/api/v1/payments/me").status_code, 401)
        self.assertEqual(
            self.client.get("/api/v1/payments/me", headers=fx["v1_headers"]).status_code,
            403,
        )

        # Create pending subscription for s1
        sub_res = self.client.post(
            "/api/v1/subscriptions",
            headers=fx["s1_headers"],
            json={
                "meal_plan_id": fx["plan"].id,
                "selected_meal_types": ["breakfast"],
                "selected_weekdays": [0, 1, 2, 3, 4, 5, 6],
                "preferred_food_format": "ready_to_eat",
                "start_date": fx["today_ist"].isoformat(),
                "require_payment": True,
            },
        )
        self.assertEqual(sub_res.status_code, 201)
        sub_id = sub_res.json()["id"]
        self.assertEqual(sub_res.json()["status"], "pending_payment")

        # s2 cannot initiate payment for s1's subscription
        bad_init = self.client.post(
            "/api/v1/payments/initiate",
            headers=fx["s2_headers"],
            json={"subscription_id": sub_id, "payment_method": "demo_upi"},
        )
        self.assertEqual(bad_init.status_code, 403)

        # s1 initiates payment
        init_res = self.client.post(
            "/api/v1/payments/initiate",
            headers=fx["s1_headers"],
            json={"subscription_id": sub_id, "payment_method": "demo_upi"},
        )
        self.assertEqual(init_res.status_code, 201)
        payment_id = init_res.json()["id"]

        # s2 cannot see s1's payment in /payments/me or complete/fail it
        s2_hist = self.client.get("/api/v1/payments/me", headers=fx["s2_headers"]).json()
        self.assertEqual(s2_hist["total"], 0)
        self.assertEqual(s2_hist["items"], [])

        self.assertEqual(
            self.client.post(
                f"/api/v1/payments/{payment_id}/demo-complete",
                headers=fx["s2_headers"],
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/payments/{payment_id}/demo-fail",
                headers=fx["s2_headers"],
            ).status_code,
            403,
        )

    def test_initiate_fail_retry_complete_and_history(self):
        fx = self._seed_payment_fixture()

        # Create pending subscription (server price = 420.00)
        sub_res = self.client.post(
            "/api/v1/subscriptions",
            headers=fx["s1_headers"],
            json={
                "meal_plan_id": fx["plan"].id,
                "selected_meal_types": ["breakfast"],
                "selected_weekdays": [0, 1, 2, 3, 4, 5, 6],
                "preferred_food_format": "ready_to_eat",
                "start_date": fx["today_ist"].isoformat(),
                "require_payment": True,
            },
        )
        sub_id = sub_res.json()["id"]

        # Initiate twice -> idempotent pending payment
        init1 = self.client.post(
            "/api/v1/payments/initiate",
            headers=fx["s1_headers"],
            json={"subscription_id": sub_id, "payment_method": "demo_upi"},
        )
        self.assertEqual(init1.status_code, 201)
        p1 = init1.json()
        self.assertEqual(Decimal(p1["amount"]), Decimal("420.00"))
        self.assertEqual(p1["payment_mode"], "demo")
        self.assertEqual(p1["payment_status"], "pending")

        init2 = self.client.post(
            "/api/v1/payments/initiate",
            headers=fx["s1_headers"],
            json={"subscription_id": sub_id, "payment_method": "demo_card"},
        )
        self.assertEqual(init2.status_code, 201)
        self.assertEqual(init2.json()["id"], p1["id"])

        # Simulate failure
        fail_res = self.client.post(
            f"/api/v1/payments/{p1['id']}/demo-fail",
            headers=fx["s1_headers"],
            json={"failure_reason": "Demo bank timeout"},
        )
        self.assertEqual(fail_res.status_code, 200)
        self.assertEqual(fail_res.json()["payment_status"], "failed")
        self.assertEqual(fail_res.json()["failure_reason"], "Demo bank timeout")
        self.assertEqual(fail_res.json()["subscription_status"], "pending_payment")

        # Cannot complete or re-fail a terminal failed payment -> 409
        self.assertEqual(
            self.client.post(
                f"/api/v1/payments/{p1['id']}/demo-complete",
                headers=fx["s1_headers"],
            ).status_code,
            409,
        )

        # Retry creates a NEW payment attempt while keeping p1 in history
        retry_res = self.client.post(
            "/api/v1/payments/initiate",
            headers=fx["s1_headers"],
            json={"subscription_id": sub_id, "payment_method": "demo_card"},
        )
        self.assertEqual(retry_res.status_code, 201)
        p2 = retry_res.json()
        self.assertNotEqual(p2["id"], p1["id"])
        self.assertEqual(p2["payment_status"], "pending")

        # Complete retry -> subscription becomes active & 7 schedules created
        comp_res = self.client.post(
            f"/api/v1/payments/{p2['id']}/demo-complete",
            headers=fx["s1_headers"],
        )
        self.assertEqual(comp_res.status_code, 200)
        self.assertEqual(comp_res.json()["payment_status"], "succeeded")
        self.assertEqual(comp_res.json()["subscription_status"], "active")
        self.assertIsNotNone(comp_res.json()["paid_at"])

        # Duplicate completion rejected -> 409
        self.assertEqual(
            self.client.post(
                f"/api/v1/payments/{p2['id']}/demo-complete",
                headers=fx["s1_headers"],
            ).status_code,
            409,
        )

        # Schedules generated once (7 rows)
        sched_count = (
            self.db.query(MealSchedule)
            .filter(MealSchedule.subscription_id == sub_id)
            .count()
        )
        self.assertEqual(sched_count, 7)

        # History shows newest first (p2 succeeded, p1 failed) + summary counts
        hist = self.client.get("/api/v1/payments/me", headers=fx["s1_headers"]).json()
        self.assertEqual(hist["total"], 2)
        self.assertEqual(hist["total_succeeded_count"], 1)
        self.assertEqual(hist["total_failed_count"], 1)
        self.assertEqual(hist["items"][0]["id"], p2["id"])
        self.assertEqual(hist["items"][1]["id"], p1["id"])

        # Status filter works
        failed_hist = self.client.get(
            "/api/v1/payments/me?payment_status=failed", headers=fx["s1_headers"]
        ).json()
        self.assertEqual(failed_hist["total"], 1)
        self.assertEqual(failed_hist["items"][0]["id"], p1["id"])

    def test_real_mode_payment_rejected_and_renewal_payment_recovery(self):
        fx = self._seed_payment_fixture()

        # Active initial subscription
        sub_res = self.client.post(
            "/api/v1/subscriptions",
            headers=fx["s1_headers"],
            json={
                "meal_plan_id": fx["plan"].id,
                "selected_meal_types": ["breakfast"],
                "selected_weekdays": [0, 1, 2, 3, 4, 5, 6],
                "preferred_food_format": "ready_to_eat",
                "start_date": fx["today_ist"].isoformat(),
                "require_payment": False,
            },
        )
        self.assertEqual(sub_res.status_code, 201)
        orig_id = sub_res.json()["id"]

        # Renew with require_payment=True -> pending_payment
        renew_res = self.client.post(
            f"/api/v1/subscriptions/{orig_id}/renew",
            headers=fx["s1_headers"],
            json={"require_payment": True},
        )
        self.assertEqual(renew_res.status_code, 201)
        renew_id = renew_res.json()["id"]
        self.assertEqual(renew_res.json()["status"], "pending_payment")
        self.assertEqual(renew_res.json()["renewed_from_subscription_id"], orig_id)

        # Insert a real-mode pending payment and verify demo endpoints reject it
        real_payment = SubscriptionPayment(
            subscription_id=renew_id,
            student_id=fx["s1"].id,
            amount=Decimal("420.00"),
            currency="INR",
            payment_method="demo_card",
            payment_mode="real",
            payment_status="pending",
            payment_reference="REAL-TEST-001",
        )
        self.db.add(real_payment)
        self.db.commit()

        self.assertEqual(
            self.client.post(
                f"/api/v1/payments/{real_payment.id}/demo-complete",
                headers=fx["s1_headers"],
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/payments/{real_payment.id}/demo-fail",
                headers=fx["s1_headers"],
            ).status_code,
            400,
        )

        # Replace real_payment with failed so demo initiation can proceed cleanly
        real_payment.payment_status = "failed"
        self.db.commit()

        init_res = self.client.post(
            "/api/v1/payments/initiate",
            headers=fx["s1_headers"],
            json={"subscription_id": renew_id, "payment_method": "demo_upi"},
        )
        self.assertEqual(init_res.status_code, 201)
        demo_pay_id = init_res.json()["id"]

        comp_res = self.client.post(
            f"/api/v1/payments/{demo_pay_id}/demo-complete",
            headers=fx["s1_headers"],
        )
        self.assertEqual(comp_res.status_code, 200)
        self.assertEqual(comp_res.json()["subscription_status"], "active")

        # Verify renewal schedules generated and original subscription untouched
        self.db.expire_all()
        renewed_sub = self.db.get(Subscription, renew_id)
        self.assertEqual(renewed_sub.status, "active")
        self.assertEqual(renewed_sub.renewed_from_subscription_id, orig_id)
        self.assertEqual(
            self.db.query(MealSchedule)
            .filter(MealSchedule.subscription_id == renew_id)
            .count(),
            7,
        )

    def test_vendor_integration_and_qr_collection_after_demo_payment(self):
        fx = self._seed_payment_fixture()
        today_str = fx["today_ist"].isoformat()

        # 1. Create payment-required subscription -> no schedules, no vendor demand yet
        sub_res = self.client.post(
            "/api/v1/subscriptions",
            headers=fx["s1_headers"],
            json={
                "meal_plan_id": fx["plan"].id,
                "selected_meal_types": ["breakfast"],
                "selected_weekdays": [0, 1, 2, 3, 4, 5, 6],
                "preferred_food_format": "ready_to_eat",
                "start_date": today_str,
                "require_payment": True,
            },
        )
        self.assertEqual(sub_res.status_code, 201)
        sub_id = sub_res.json()["id"]

        self.assertEqual(
            self.client.get(
                f"/api/v1/schedules/me?subscription_id={sub_id}",
                headers=fx["s1_headers"],
            ).json(),
            [],
        )
        demand_before = self.client.get(
            f"/api/v1/vendor-dashboard/demand?from_date={today_str}&to_date={today_str}",
            headers=fx["v1_headers"],
        ).json()
        self.assertEqual(demand_before, [])

        # 2. Initiate and complete demo payment
        init_res = self.client.post(
            "/api/v1/payments/initiate",
            headers=fx["s1_headers"],
            json={"subscription_id": sub_id, "payment_method": "demo_upi"},
        )
        self.assertEqual(init_res.status_code, 201)
        pay_id = init_res.json()["id"]

        comp_res = self.client.post(
            f"/api/v1/payments/{pay_id}/demo-complete",
            headers=fx["s1_headers"],
        )
        self.assertEqual(comp_res.status_code, 200)
        self.assertEqual(comp_res.json()["subscription_status"], "active")

        # 3. Customer schedules, vendor directory, vendor demand, and vendor analytics reflect activation
        scheds = self.client.get(
            f"/api/v1/schedules/me?subscription_id={sub_id}",
            headers=fx["s1_headers"],
        ).json()
        self.assertEqual(len(scheds), 7)
        today_sched = next(s for s in scheds if s["scheduled_date"] == today_str)

        customers = self.client.get(
            "/api/v1/vendor-dashboard/customers",
            headers=fx["v1_headers"],
        ).json()
        self.assertTrue(
            any(c["student_id"] == fx["s1"].id for c in customers["items"])
        )

        demand_after = self.client.get(
            f"/api/v1/vendor-dashboard/demand?from_date={today_str}&to_date={today_str}",
            headers=fx["v1_headers"],
        ).json()
        self.assertEqual(len(demand_after), 1)
        self.assertEqual(demand_after[0]["pending_preparation_count"], 1)

        analytics = self.client.get(
            "/api/v1/vendor-dashboard/analytics",
            headers=fx["v1_headers"],
        ).json()
        self.assertGreaterEqual(analytics["payment_metrics"]["succeeded_count"], 1)
        self.assertGreaterEqual(
            Decimal(str(analytics["payment_metrics"]["gross_collected_amount"])),
            Decimal("420.00"),
        )

        # 4. Student generates QR token and vendor collects meal
        with patch_collection_clock(fx["today_ist"], hour=9):
            tok_res = self.client.post(
                "/api/v1/collections/tokens",
                headers=fx["s1_headers"],
                json={"meal_schedule_id": today_sched["id"]},
            )
            self.assertEqual(tok_res.status_code, 201)
            qr_token = tok_res.json()["qr_token"]

            verify_res = self.client.post(
                "/api/v1/collections/verify",
                headers=fx["v1_headers"],
                json={"qr_token": qr_token},
            )
            self.assertEqual(verify_res.status_code, 200)
            self.assertEqual(verify_res.json()["status"], "collected")

        collections_res = self.client.get(
            f"/api/v1/vendor-dashboard/orders?status=collected&from_date={today_str}&to_date={today_str}",
            headers=fx["v1_headers"],
        )
        self.assertEqual(collections_res.status_code, 200)
        collections = collections_res.json()
        self.assertTrue(
            any(
                item["schedule_id"] == today_sched["id"]
                for item in collections
            )
        )


class TestPaymentConcurrency(unittest.TestCase):
    def setUp(self) -> None:
        app.dependency_overrides.clear()
        self.suffix = uuid.uuid4().hex[:8].upper()
        self.vendor_id: int | None = None
        self.plan_id: int | None = None
        self.student_id: int | None = None
        self.meal_id: int | None = None

        with SessionLocal() as db:
            v = Vendor(
                name=f"Conc Pay Kitchen {self.suffix}",
                contact_person="Chef Conc",
                email=f"conc-pay-{self.suffix.lower()}@campus.edu",
                phone="9400000099",
                food_category="South Indian",
                password_hash=hash_password("VendorPass123!"),
                is_active=True,
            )
            db.add(v)
            db.flush()
            self.vendor_id = v.id

            m = Meal(
                vendor_id=v.id,
                name="Conc Idli",
                meal_type="breakfast",
                food_format="ready_to_eat",
                price=Decimal("60.00"),
                is_available=True,
            )
            db.add(m)
            db.flush()
            self.meal_id = m.id

            p = MealPlan(
                vendor_id=v.id,
                name=f"Conc Pay Plan {self.suffix}",
                duration_type="weekly",
                duration_days=7,
                included_meal_types=["breakfast"],
                allowed_food_formats=["ready_to_eat"],
                available_weekdays=[0, 1, 2, 3, 4, 5, 6],
                price=Decimal("420.00"),
                is_active=True,
                is_published=True,
            )
            db.add(p)
            db.flush()
            self.plan_id = p.id

            db.add(MealPlanItem(meal_plan_id=p.id, meal_id=m.id, meal_type="breakfast"))

            s = Student(
                registration_number=f"23CONC{self.suffix[:4]}",
                name="Conc Student",
                email=f"conc-stu-{self.suffix.lower()}@campus.edu",
                department="CSE",
                year_of_study=2,
                password_hash=hash_password("StudentPass123!"),
                is_active=True,
            )
            db.add(s)
            db.flush()
            self.student_id = s.id
            db.commit()

        self.headers = {
            "Authorization": f"Bearer {create_access_token(str(self.student_id), 'student')}"
        }

    def tearDown(self) -> None:
        with SessionLocal() as db:
            if self.student_id is not None:
                db.query(SubscriptionPayment).filter(
                    SubscriptionPayment.student_id == self.student_id
                ).delete()
                db.query(MealSchedule).filter(
                    MealSchedule.student_id == self.student_id
                ).delete()
                db.query(Subscription).filter(
                    Subscription.student_id == self.student_id
                ).delete()
                db.query(Student).filter(Student.id == self.student_id).delete()
            if self.plan_id is not None:
                db.query(MealPlanItem).filter(
                    MealPlanItem.meal_plan_id == self.plan_id
                ).delete()
                db.query(MealPlan).filter(MealPlan.id == self.plan_id).delete()
            if self.meal_id is not None:
                db.query(Meal).filter(Meal.id == self.meal_id).delete()
            if self.vendor_id is not None:
                db.query(Vendor).filter(Vendor.id == self.vendor_id).delete()
            db.commit()

    def test_concurrent_demo_completion_allows_only_one(self):
        today_ist = datetime.now(IST).date()
        with TestClient(app) as client:
            sub_res = client.post(
                "/api/v1/subscriptions",
                headers=self.headers,
                json={
                    "meal_plan_id": self.plan_id,
                    "selected_meal_types": ["breakfast"],
                    "selected_weekdays": [0, 1, 2, 3, 4, 5, 6],
                    "preferred_food_format": "ready_to_eat",
                    "start_date": today_ist.isoformat(),
                    "require_payment": True,
                },
            )
            self.assertEqual(sub_res.status_code, 201)
            sub_id = sub_res.json()["id"]

            init_res = client.post(
                "/api/v1/payments/initiate",
                headers=self.headers,
                json={"subscription_id": sub_id, "payment_method": "demo_upi"},
            )
            self.assertEqual(init_res.status_code, 201)
            payment_id = init_res.json()["id"]

        barrier = threading.Barrier(2)

        def _complete():
            with TestClient(app) as client:
                barrier.wait(timeout=10)
                return client.post(
                    f"/api/v1/payments/{payment_id}/demo-complete",
                    headers=self.headers,
                )

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_complete)
            f2 = pool.submit(_complete)
            r1, r2 = f1.result(), f2.result()

        statuses = sorted([r1.status_code, r2.status_code])
        self.assertEqual(statuses, [200, 409])

        with SessionLocal() as db:
            self.assertEqual(
                db.query(MealSchedule)
                .filter(MealSchedule.subscription_id == sub_id)
                .count(),
                7,
            )
