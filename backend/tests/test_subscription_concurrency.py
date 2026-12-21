from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, time, timedelta
from decimal import Decimal
import threading
import unittest
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.core.config import IST
from app.core.security import create_access_token, hash_password
from app.database import SessionLocal
from app.main import app
from app.models.admin_audit_log import AdminAuditLog
from app.models.admin_user import AdminUser
from app.models.collection_token import MealCollectionToken
from app.models.meal import Meal
from app.models.meal_plan import MealPlan, MealPlanItem
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.vendor import Vendor
from tests.db_test_helper import patch_collection_clock


class TestSubscriptionConcurrency(unittest.TestCase):
    """Real multi-connection PostgreSQL concurrency test for subscription creation."""

    def setUp(self) -> None:
        app.dependency_overrides.clear()
        self.suffix = uuid.uuid4().hex[:8].upper()
        self.vendor_id: int | None = None
        self.plan_id: int | None = None
        self.student_id: int | None = None
        self.meal_id: int | None = None
        self.admin_id: int | None = None
        self.second_student_id: int | None = None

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
            db.flush()
            self.meal_id = meal.id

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
            if self.admin_id is not None:
                for log in db.query(AdminAuditLog).filter(
                    AdminAuditLog.admin_id == self.admin_id
                ):
                    db.delete(log)
                db.flush()
                admin = db.get(AdminUser, self.admin_id)
                if admin is not None:
                    db.delete(admin)
                    db.flush()
            if self.second_student_id is not None:
                s2 = db.get(Student, self.second_student_id)
                if s2 is not None:
                    db.delete(s2)
                    db.flush()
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

    def test_concurrent_admin_resume_and_student_create_prevent_overlap(self) -> None:
        with SessionLocal() as db:
            admin = AdminUser(
                name=f"Conc Admin {self.suffix}",
                email=f"conc-admin-{self.suffix.lower()}@campus.edu",
                password_hash=hash_password("AdminPass123!"),
                is_active=True,
            )
            db.add(admin)
            db.flush()
            self.admin_id = admin.id

            paused_sub = Subscription(
                student_id=self.student_id,
                meal_plan_id=self.plan_id,
                selected_meal_types=["lunch"],
                preferred_food_format="ready_to_eat",
                start_date=date(2027, 2, 1),
                end_date=date(2027, 2, 7),
                total_price=Decimal("700.00"),
                status="paused",
            )
            db.add(paused_sub)
            db.flush()
            paused_sub_id = paused_sub.id
            db.commit()

        admin_token = create_access_token(subject=self.admin_id, role="admin")
        barrier = threading.Barrier(2)

        def student_create() -> int:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                resp = client.post(
                    "/api/v1/subscriptions",
                    json={
                        "meal_plan_id": self.plan_id,
                        "selected_meal_types": ["lunch"],
                        "preferred_food_format": "ready_to_eat",
                        "start_date": "2027-02-01",
                    },
                    headers={"Authorization": f"Bearer {self.token}"},
                )
                return resp.status_code

        def admin_resume() -> int:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                resp = client.patch(
                    f"/api/v1/admin/subscriptions/{paused_sub_id}/status",
                    json={"status": "active", "reason": "Concurrent resume"},
                    headers={"Authorization": f"Bearer {admin_token}"},
                )
                return resp.status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            f_create = pool.submit(student_create)
            f_resume = pool.submit(admin_resume)
            create_status = f_create.result()
            resume_status = f_resume.result()

        self.assertIn(
            (create_status, resume_status),
            [(201, 409), (409, 200)],
            f"Unexpected status pair: create={create_status}, resume={resume_status}",
        )

        with SessionLocal() as db:
            active_count = db.scalar(
                select(func.count())
                .select_from(Subscription)
                .where(
                    Subscription.student_id == self.student_id,
                    Subscription.status == "active",
                    Subscription.start_date == date(2027, 2, 1),
                )
            )
            self.assertEqual(active_count, 1)

    def _seed_qr_concurrency_fixture(self) -> tuple[int, int, str, str]:
        today_ist = datetime.now(IST).date()
        future_date = today_ist + timedelta(days=2)
        with SessionLocal() as db:
            admin = AdminUser(
                name=f"QR Conc Admin {self.suffix}",
                email=f"qr-conc-admin-{self.suffix.lower()}@campus.edu",
                password_hash=hash_password("AdminPass123!"),
                is_active=True,
            )
            db.add(admin)
            db.flush()
            self.admin_id = admin.id

            sub = Subscription(
                student_id=self.student_id,
                meal_plan_id=self.plan_id,
                selected_meal_types=["lunch"],
                preferred_food_format="ready_to_eat",
                start_date=today_ist,
                end_date=today_ist + timedelta(days=6),
                total_price=Decimal("700.00"),
                status="active",
            )
            db.add(sub)
            db.flush()

            sched = MealSchedule(
                subscription_id=sub.id,
                student_id=self.student_id,
                meal_id=self.meal_id,
                vendor_id=self.vendor_id,
                meal_type="lunch",
                scheduled_date=future_date,
                scheduled_datetime=datetime.combine(
                    future_date, time(13, 0), tzinfo=IST
                ),
                cutoff_datetime=datetime.combine(future_date, time(9, 0), tzinfo=IST),
                unit_price=Decimal("100.00"),
                status="scheduled",
            )
            db.add(sched)
            db.flush()
            sub_id = sub.id
            sched_id = sched.id
            db.commit()

        admin_token = create_access_token(subject=self.admin_id, role="admin")
        vendor_token = create_access_token(subject=self.vendor_id, role="vendor")
        return sub_id, sched_id, admin_token, vendor_token

    def test_concurrent_qr_token_generation_single_row_and_rotation(self) -> None:
        _, sched_id, _, vendor_token = self._seed_qr_concurrency_fixture()
        barrier = threading.Barrier(2)
        headers = {"Authorization": f"Bearer {self.token}"}

        def generate_req() -> tuple[int, str | None]:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                resp = client.post(
                    "/api/v1/collections/tokens",
                    json={"meal_schedule_id": sched_id},
                    headers=headers,
                )
                tok = resp.json().get("qr_token") if resp.status_code == 201 else None
                return resp.status_code, tok

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(generate_req)
            f2 = pool.submit(generate_req)
            r1, r2 = f1.result(), f2.result()

        self.assertEqual(r1[0], 201)
        self.assertEqual(r2[0], 201)
        self.assertIsNotNone(r1[1])
        self.assertIsNotNone(r2[1])
        self.assertNotEqual(r1[1], r2[1])

        with SessionLocal() as db:
            token_count = db.scalar(
                select(func.count())
                .select_from(MealCollectionToken)
                .where(MealCollectionToken.meal_schedule_id == sched_id)
            )
            self.assertEqual(token_count, 1)
            sched_date = db.get(MealSchedule, sched_id).scheduled_date

        # Only the final rotated token is valid; the overwritten one is rejected (404)
        with patch_collection_clock(sched_date, hour=13):
            with TestClient(app) as client:
                v1 = client.post(
                    "/api/v1/collections/verify",
                    json={"qr_token": r1[1]},
                    headers={"Authorization": f"Bearer {vendor_token}"},
                )
                v2 = client.post(
                    "/api/v1/collections/verify",
                    json={"qr_token": r2[1]},
                    headers={"Authorization": f"Bearer {vendor_token}"},
                )
                self.assertEqual(sorted([v1.status_code, v2.status_code]), [200, 404])

    def test_concurrent_qr_generation_vs_admin_pause(self) -> None:
        sub_id, sched_id, admin_token, vendor_token = (
            self._seed_qr_concurrency_fixture()
        )
        barrier = threading.Barrier(2)

        def generate_req() -> tuple[int, str | None]:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                resp = client.post(
                    "/api/v1/collections/tokens",
                    json={"meal_schedule_id": sched_id},
                    headers={"Authorization": f"Bearer {self.token}"},
                )
                tok = resp.json().get("qr_token") if resp.status_code == 201 else None
                return resp.status_code, tok

        def pause_req() -> int:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                resp = client.patch(
                    f"/api/v1/admin/subscriptions/{sub_id}/status",
                    json={"status": "paused", "reason": "Concurrent pause"},
                    headers={"Authorization": f"Bearer {admin_token}"},
                )
                return resp.status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            f_gen = pool.submit(generate_req)
            f_pause = pool.submit(pause_req)
            (gen_status, raw_tok), pause_status = f_gen.result(), f_pause.result()

        self.assertEqual(pause_status, 200)
        self.assertIn(gen_status, (201, 400))

        with SessionLocal() as db:
            sub = db.get(Subscription, sub_id)
            self.assertIsNotNone(sub)
            self.assertEqual(sub.status, "paused")

        # Even if generation won the lock first, collection must fail while paused
        if raw_tok is not None:
            with TestClient(app) as client:
                v_res = client.post(
                    "/api/v1/collections/verify",
                    json={"qr_token": raw_tok},
                    headers={"Authorization": f"Bearer {vendor_token}"},
                )
                self.assertEqual(v_res.status_code, 400)

    def test_concurrent_qr_generation_vs_admin_cancel(self) -> None:
        sub_id, sched_id, admin_token, vendor_token = (
            self._seed_qr_concurrency_fixture()
        )
        barrier = threading.Barrier(2)

        def generate_req() -> tuple[int, str | None]:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                resp = client.post(
                    "/api/v1/collections/tokens",
                    json={"meal_schedule_id": sched_id},
                    headers={"Authorization": f"Bearer {self.token}"},
                )
                tok = resp.json().get("qr_token") if resp.status_code == 201 else None
                return resp.status_code, tok

        def cancel_req() -> int:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                resp = client.patch(
                    f"/api/v1/admin/subscriptions/{sub_id}/status",
                    json={"status": "cancelled", "reason": "Concurrent cancel"},
                    headers={"Authorization": f"Bearer {admin_token}"},
                )
                return resp.status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            f_gen = pool.submit(generate_req)
            f_cancel = pool.submit(cancel_req)
            (gen_status, raw_tok), cancel_status = f_gen.result(), f_cancel.result()

        self.assertEqual(cancel_status, 200)
        self.assertIn(gen_status, (201, 400))

        with SessionLocal() as db:
            sub = db.get(Subscription, sub_id)
            sched = db.get(MealSchedule, sched_id)
            self.assertEqual(sub.status, "cancelled")
            self.assertEqual(sched.status, "cancelled")

            if gen_status == 201:
                tok_row = db.scalar(
                    select(MealCollectionToken).where(
                        MealCollectionToken.meal_schedule_id == sched_id
                    )
                )
                self.assertIsNotNone(tok_row)
                self.assertLess(tok_row.expires_at, datetime.now(IST))

        if raw_tok is not None:
            with TestClient(app) as client:
                v_res = client.post(
                    "/api/v1/collections/verify",
                    json={"qr_token": raw_tok},
                    headers={"Authorization": f"Bearer {vendor_token}"},
                )
                self.assertEqual(v_res.status_code, 400)

    def test_concurrent_qr_collection_vs_admin_cancel(self) -> None:
        sub_id, sched_id, admin_token, vendor_token = (
            self._seed_qr_concurrency_fixture()
        )
        with TestClient(app) as client:
            gen_res = client.post(
                "/api/v1/collections/tokens",
                json={"meal_schedule_id": sched_id},
                headers={"Authorization": f"Bearer {self.token}"},
            )
            self.assertEqual(gen_res.status_code, 201)
            raw_tok = gen_res.json()["qr_token"]

        barrier = threading.Barrier(2)

        def collect_req() -> int:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                resp = client.post(
                    "/api/v1/collections/verify",
                    json={"qr_token": raw_tok},
                    headers={"Authorization": f"Bearer {vendor_token}"},
                )
                return resp.status_code

        def cancel_req() -> int:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                resp = client.patch(
                    f"/api/v1/admin/subscriptions/{sub_id}/status",
                    json={"status": "cancelled", "reason": "Concurrent cancel"},
                    headers={"Authorization": f"Bearer {admin_token}"},
                )
                return resp.status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            f_col = pool.submit(collect_req)
            f_can = pool.submit(cancel_req)
            col_status, can_status = f_col.result(), f_can.result()

        self.assertEqual(can_status, 200)
        self.assertIn(col_status, (200, 400))

        with SessionLocal() as db:
            sub = db.get(Subscription, sub_id)
            sched = db.get(MealSchedule, sched_id)
            tok_row = db.scalar(
                select(MealCollectionToken).where(
                    MealCollectionToken.meal_schedule_id == sched_id
                )
            )
            self.assertEqual(sub.status, "cancelled")
            if col_status == 200:
                self.assertEqual(sched.status, "collected")
                self.assertTrue(tok_row.is_used)
            else:
                self.assertEqual(sched.status, "cancelled")
                self.assertFalse(tok_row.is_used)

        # Token can never be used a second time (or after cancellation)
        with TestClient(app) as client:
            replay_res = client.post(
                "/api/v1/collections/verify",
                json={"qr_token": raw_tok},
                headers={"Authorization": f"Bearer {vendor_token}"},
            )
            self.assertIn(replay_res.status_code, (400, 409))

    def test_concurrent_student_pause_vs_qr_collection(self) -> None:
        sub_id, sched_id, _, vendor_token = self._seed_qr_concurrency_fixture()
        with TestClient(app) as client:
            gen_res = client.post(
                "/api/v1/collections/tokens",
                json={"meal_schedule_id": sched_id},
                headers={"Authorization": f"Bearer {self.token}"},
            )
            self.assertEqual(gen_res.status_code, 201)
            raw_tok = gen_res.json()["qr_token"]

        barrier = threading.Barrier(2)

        def pause_req() -> int:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                return client.post(
                    f"/api/v1/subscriptions/{sub_id}/pause",
                    headers={"Authorization": f"Bearer {self.token}"},
                ).status_code

        def collect_req() -> int:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                return client.post(
                    "/api/v1/collections/verify",
                    json={"qr_token": raw_tok},
                    headers={"Authorization": f"Bearer {vendor_token}"},
                ).status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            f_pause = pool.submit(pause_req)
            f_col = pool.submit(collect_req)
            pause_status, col_status = f_pause.result(), f_col.result()

        self.assertEqual(pause_status, 200)
        self.assertIn(col_status, (200, 400))
        with SessionLocal() as db:
            sub = db.get(Subscription, sub_id)
            sched = db.get(MealSchedule, sched_id)
            self.assertEqual(sub.status, "paused")
            if col_status == 200:
                self.assertEqual(sched.status, "collected")
            else:
                self.assertEqual(sched.status, "scheduled")

    def test_concurrent_student_cancel_vs_qr_collection(self) -> None:
        sub_id, sched_id, _, vendor_token = self._seed_qr_concurrency_fixture()
        with TestClient(app) as client:
            gen_res = client.post(
                "/api/v1/collections/tokens",
                json={"meal_schedule_id": sched_id},
                headers={"Authorization": f"Bearer {self.token}"},
            )
            self.assertEqual(gen_res.status_code, 201)
            raw_tok = gen_res.json()["qr_token"]

        barrier = threading.Barrier(2)

        def cancel_req() -> int:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                return client.post(
                    f"/api/v1/subscriptions/{sub_id}/cancel",
                    headers={"Authorization": f"Bearer {self.token}"},
                ).status_code

        def collect_req() -> int:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                return client.post(
                    "/api/v1/collections/verify",
                    json={"qr_token": raw_tok},
                    headers={"Authorization": f"Bearer {vendor_token}"},
                ).status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            f_can = pool.submit(cancel_req)
            f_col = pool.submit(collect_req)
            can_status, col_status = f_can.result(), f_col.result()

        self.assertEqual(can_status, 200)
        self.assertIn(col_status, (200, 400))
        with SessionLocal() as db:
            sub = db.get(Subscription, sub_id)
            sched = db.get(MealSchedule, sched_id)
            self.assertEqual(sub.status, "cancelled")
            self.assertEqual(
                sched.status, "collected" if col_status == 200 else "cancelled"
            )

    def test_concurrent_subscription_renewal_allows_only_one(self) -> None:
        sub_id, _, _, _ = self._seed_qr_concurrency_fixture()
        barrier = threading.Barrier(2)
        target_start = (datetime.now(IST).date() + timedelta(days=10)).isoformat()

        def renew_req() -> int:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                return client.post(
                    f"/api/v1/subscriptions/{sub_id}/renew",
                    json={"start_date": target_start},
                    headers={"Authorization": f"Bearer {self.token}"},
                ).status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(renew_req)
            f2 = pool.submit(renew_req)
            statuses = sorted([f1.result(), f2.result()])

        self.assertEqual(statuses, [201, 409])
        with SessionLocal() as db:
            renewed_count = db.scalar(
                select(func.count())
                .select_from(Subscription)
                .where(
                    Subscription.student_id == self.student_id,
                    Subscription.renewed_from_subscription_id == sub_id,
                )
            )
            self.assertEqual(renewed_count, 1)

    def _setup_two_student_plan_limit(
        self, *, max_subscribers: int | None, daily_capacity: int | None
    ) -> tuple[int, str, str]:
        with SessionLocal() as db:
            s2 = Student(
                registration_number=f"24CONC2{self.suffix}",
                name="Concurrency Student 2",
                email=f"conc-student2-{self.suffix.lower()}@campus.edu",
                department="CSE",
                year_of_study=2,
                password_hash=hash_password("StudentPass123"),
                is_active=True,
            )
            db.add(s2)
            db.flush()
            self.second_student_id = s2.id

            plan = db.get(MealPlan, self.plan_id)
            plan.vendor_id = self.vendor_id
            plan.max_subscribers = max_subscribers
            plan.daily_capacity = daily_capacity
            db.add(plan)
            db.add(
                MealPlanItem(
                    meal_plan_id=plan.id, meal_id=self.meal_id, meal_type="lunch"
                )
            )
            db.commit()
            plan_id = plan.id
            s2_id = s2.id

        tok2 = create_access_token(subject=s2_id, role="student")
        return plan_id, self.token, tok2

    def test_concurrent_max_subscribers_prevents_overbooking(self) -> None:
        plan_id, tok1, tok2 = self._setup_two_student_plan_limit(
            max_subscribers=1, daily_capacity=None
        )
        barrier = threading.Barrier(2)
        start_str = (datetime.now(IST).date() + timedelta(days=2)).isoformat()

        def sub_req(tok: str) -> int:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                return client.post(
                    "/api/v1/subscriptions",
                    json={
                        "meal_plan_id": plan_id,
                        "selected_meal_types": ["lunch"],
                        "preferred_food_format": "ready_to_eat",
                        "start_date": start_str,
                    },
                    headers={"Authorization": f"Bearer {tok}"},
                ).status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(sub_req, tok1)
            f2 = pool.submit(sub_req, tok2)
            statuses = sorted([f1.result(), f2.result()])

        self.assertEqual(statuses, [201, 409])
        with SessionLocal() as db:
            cnt = db.scalar(
                select(func.count())
                .select_from(Subscription)
                .where(
                    Subscription.meal_plan_id == plan_id,
                    Subscription.status == "active",
                )
            )
            self.assertEqual(cnt, 1)

    def test_concurrent_daily_capacity_prevents_overbooking(self) -> None:
        plan_id, tok1, tok2 = self._setup_two_student_plan_limit(
            max_subscribers=None, daily_capacity=1
        )
        barrier = threading.Barrier(2)
        start_date = datetime.now(IST).date() + timedelta(days=3)
        start_str = start_date.isoformat()

        def sub_req(tok: str) -> int:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                return client.post(
                    "/api/v1/subscriptions",
                    json={
                        "meal_plan_id": plan_id,
                        "selected_meal_types": ["lunch"],
                        "preferred_food_format": "ready_to_eat",
                        "start_date": start_str,
                    },
                    headers={"Authorization": f"Bearer {tok}"},
                ).status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(sub_req, tok1)
            f2 = pool.submit(sub_req, tok2)
            statuses = sorted([f1.result(), f2.result()])

        self.assertEqual(statuses, [201, 409])
        with SessionLocal() as db:
            sched_cnt = db.scalar(
                select(func.count(MealSchedule.id))
                .join(Subscription, Subscription.id == MealSchedule.subscription_id)
                .where(
                    Subscription.meal_plan_id == plan_id,
                    MealSchedule.scheduled_date == start_date,
                    MealSchedule.meal_type == "lunch",
                    MealSchedule.status == "scheduled",
                )
            )
            self.assertEqual(sched_cnt, 1)
