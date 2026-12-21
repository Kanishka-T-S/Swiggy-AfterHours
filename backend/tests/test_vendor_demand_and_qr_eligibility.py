from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, time, timedelta
from decimal import Decimal
import threading
import unittest
import uuid

from fastapi.testclient import TestClient

from app.core.config import IST
from app.core.security import create_access_token, hash_password
from app.database import SessionLocal
from app.main import app
from app.models.collection_token import MealCollectionToken
from app.models.meal import Meal
from app.models.meal_plan import MealPlan, MealPlanItem
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.vendor import Vendor
from app.services.collection_service import _hash_qr_token
from tests.db_test_helper import DatabaseTestCase, patch_collection_clock


class TestVendorDemandAndQrEligibility(DatabaseTestCase):
    def _seed_vendor_demand_fixture(self):
        today_ist = datetime.now(IST).date()

        v1 = Vendor(
            name="Demand Kitchen One",
            contact_person="Chef One",
            email="demand1@campus.edu",
            phone="9000010001",
            food_category="South Indian",
            password_hash=hash_password("VendorPass123!"),
            is_active=True,
        )
        v2 = Vendor(
            name="Demand Kitchen Two",
            contact_person="Chef Two",
            email="demand2@campus.edu",
            phone="9000010002",
            food_category="North Indian",
            password_hash=hash_password("VendorPass123!"),
            is_active=True,
        )
        self.db.add_all([v1, v2])
        self.db.flush()

        m_rte = Meal(
            vendor_id=v1.id,
            name="Idli Combo",
            meal_type="breakfast",
            food_format="ready_to_eat",
            price=Decimal("60.00"),
            is_available=True,
        )
        m_rtc = Meal(
            vendor_id=v1.id,
            name="Upma DIY Kit",
            meal_type="breakfast",
            food_format="ready_to_cook",
            price=Decimal("55.00"),
            is_available=True,
        )
        m_v2 = Meal(
            vendor_id=v2.id,
            name="Paratha Box",
            meal_type="breakfast",
            food_format="ready_to_eat",
            price=Decimal("75.00"),
            is_available=True,
        )
        self.db.add_all([m_rte, m_rtc, m_v2])
        self.db.flush()

        plan = MealPlan(
            vendor_id=v1.id,
            name="Vendor 1 Breakfast Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["breakfast"],
            allowed_food_formats=["ready_to_eat", "ready_to_cook"],
            daily_capacity=10,
            price=Decimal("420.00"),
            is_active=True,
            is_published=True,
        )
        self.db.add(plan)
        self.db.flush()

        students = []
        for idx in range(5):
            st = Student(
                registration_number=f"24DEM{idx:03d}",
                name=f"Student {idx}",
                email=f"demstu{idx}@campus.edu",
                department="CSE",
                year_of_study=2,
                password_hash=hash_password("StudentPass123!"),
                is_active=True,
            )
            students.append(st)
        self.db.add_all(students)
        self.db.flush()

        statuses = [
            "active",
            "paused",
            "pending_payment",
            "cancelled",
            "expired",
        ]
        subs = []
        for st, sub_status in zip(students, statuses):
            sub = Subscription(
                student_id=st.id,
                vendor_id=v1.id,
                meal_plan_id=plan.id,
                selected_meal_types=["breakfast"],
                preferred_food_format="ready_to_eat",
                start_date=today_ist - timedelta(days=1),
                end_date=today_ist + timedelta(days=5),
                total_price=Decimal("420.00"),
                status=sub_status,
            )
            subs.append(sub)
        self.db.add_all(subs)
        self.db.flush()

        # Extra active subscriptions for same-day RTC, cancelled, and missed rows
        # (since uq_meal_schedules_sub_date_type is unique on (sub_id, date, type))
        sub_active_rtc = Subscription(
            student_id=students[0].id,
            vendor_id=v1.id,
            meal_plan_id=plan.id,
            selected_meal_types=["breakfast"],
            preferred_food_format="ready_to_cook",
            start_date=today_ist,
            end_date=today_ist + timedelta(days=5),
            total_price=Decimal("420.00"),
            status="active",
        )
        sub_active_cancelled = Subscription(
            student_id=students[0].id,
            vendor_id=v1.id,
            meal_plan_id=plan.id,
            selected_meal_types=["breakfast"],
            preferred_food_format="ready_to_eat",
            start_date=today_ist,
            end_date=today_ist + timedelta(days=5),
            total_price=Decimal("420.00"),
            status="active",
        )
        sub_active_missed = Subscription(
            student_id=students[0].id,
            vendor_id=v1.id,
            meal_plan_id=plan.id,
            selected_meal_types=["breakfast"],
            preferred_food_format="ready_to_eat",
            start_date=today_ist,
            end_date=today_ist + timedelta(days=5),
            total_price=Decimal("420.00"),
            status="active",
        )
        self.db.add_all([sub_active_rtc, sub_active_cancelled, sub_active_missed])
        self.db.flush()

        # Active subscriptions: 1 scheduled today (RTE), 1 scheduled today (RTC),
        # 1 historical collected yesterday, 1 cancelled today, 1 missed today
        sched_rows = [
            MealSchedule(
                subscription_id=subs[0].id,
                student_id=students[0].id,
                meal_id=m_rte.id,
                vendor_id=v1.id,
                meal_type="breakfast",
                scheduled_date=today_ist,
                scheduled_datetime=datetime.combine(today_ist, time(8, 0), tzinfo=IST),
                cutoff_datetime=datetime.combine(today_ist, time(4, 0), tzinfo=IST),
                unit_price=Decimal("60.00"),
                status="scheduled",
            ),
            MealSchedule(
                subscription_id=sub_active_rtc.id,
                student_id=students[0].id,
                meal_id=m_rtc.id,
                vendor_id=v1.id,
                meal_type="breakfast",
                scheduled_date=today_ist,
                scheduled_datetime=datetime.combine(today_ist, time(8, 0), tzinfo=IST),
                cutoff_datetime=datetime.combine(today_ist, time(4, 0), tzinfo=IST),
                unit_price=Decimal("55.00"),
                status="scheduled",
            ),
            MealSchedule(
                subscription_id=subs[0].id,
                student_id=students[0].id,
                meal_id=m_rte.id,
                vendor_id=v1.id,
                meal_type="breakfast",
                scheduled_date=today_ist - timedelta(days=1),
                scheduled_datetime=datetime.combine(
                    today_ist - timedelta(days=1), time(8, 0), tzinfo=IST
                ),
                cutoff_datetime=datetime.combine(
                    today_ist - timedelta(days=1), time(4, 0), tzinfo=IST
                ),
                unit_price=Decimal("60.00"),
                status="collected",
            ),
            MealSchedule(
                subscription_id=sub_active_cancelled.id,
                student_id=students[0].id,
                meal_id=m_rte.id,
                vendor_id=v1.id,
                meal_type="breakfast",
                scheduled_date=today_ist,
                scheduled_datetime=datetime.combine(today_ist, time(8, 0), tzinfo=IST),
                cutoff_datetime=datetime.combine(today_ist, time(4, 0), tzinfo=IST),
                unit_price=Decimal("60.00"),
                status="cancelled",
            ),
            MealSchedule(
                subscription_id=sub_active_missed.id,
                student_id=students[0].id,
                meal_id=m_rte.id,
                vendor_id=v1.id,
                meal_type="breakfast",
                scheduled_date=today_ist,
                scheduled_datetime=datetime.combine(today_ist, time(8, 0), tzinfo=IST),
                cutoff_datetime=datetime.combine(today_ist, time(4, 0), tzinfo=IST),
                unit_price=Decimal("60.00"),
                status="missed",
            ),
        ]

        # Non-active subscriptions (paused, pending_payment, cancelled, expired):
        # each has a 'scheduled' row today + paused also has a historical 'collected' row
        for sub, st in zip(subs[1:], students[1:]):
            sched_rows.append(
                MealSchedule(
                    subscription_id=sub.id,
                    student_id=st.id,
                    meal_id=m_rte.id,
                    vendor_id=v1.id,
                    meal_type="breakfast",
                    scheduled_date=today_ist,
                    scheduled_datetime=datetime.combine(
                        today_ist, time(8, 0), tzinfo=IST
                    ),
                    cutoff_datetime=datetime.combine(
                        today_ist, time(4, 0), tzinfo=IST
                    ),
                    unit_price=Decimal("60.00"),
                    status="scheduled",
                )
            )
        # Historical collected meal on paused subscription must still be preserved
        sched_rows.append(
            MealSchedule(
                subscription_id=subs[1].id,
                student_id=students[1].id,
                meal_id=m_rte.id,
                vendor_id=v1.id,
                meal_type="breakfast",
                scheduled_date=today_ist - timedelta(days=1),
                scheduled_datetime=datetime.combine(
                    today_ist - timedelta(days=1), time(8, 0), tzinfo=IST
                ),
                cutoff_datetime=datetime.combine(
                    today_ist - timedelta(days=1), time(4, 0), tzinfo=IST
                ),
                unit_price=Decimal("60.00"),
                status="collected",
            )
        )
        # Vendor 2 active schedule (must remain isolated from Vendor 1)
        sub_v2 = Subscription(
            student_id=students[0].id,
            vendor_id=v2.id,
            meal_plan_id=plan.id,
            selected_meal_types=["breakfast"],
            preferred_food_format="ready_to_eat",
            start_date=today_ist,
            end_date=today_ist + timedelta(days=6),
            total_price=Decimal("420.00"),
            status="active",
        )
        self.db.add(sub_v2)
        self.db.flush()
        sched_rows.append(
            MealSchedule(
                subscription_id=sub_v2.id,
                student_id=students[0].id,
                meal_id=m_v2.id,
                vendor_id=v2.id,
                meal_type="breakfast",
                scheduled_date=today_ist,
                scheduled_datetime=datetime.combine(today_ist, time(8, 0), tzinfo=IST),
                cutoff_datetime=datetime.combine(today_ist, time(4, 0), tzinfo=IST),
                unit_price=Decimal("75.00"),
                status="scheduled",
            )
        )

        self.db.add_all(sched_rows)
        self.db.commit()

        v1_headers = {
            "Authorization": f"Bearer {create_access_token(subject=v1.id, role='vendor')}"
        }
        v2_headers = {
            "Authorization": f"Bearer {create_access_token(subject=v2.id, role='vendor')}"
        }
        s0_headers = {
            "Authorization": f"Bearer {create_access_token(subject=students[0].id, role='student')}"
        }
        return {
            "today_ist": today_ist,
            "v1": v1,
            "v2": v2,
            "m_rte": m_rte,
            "m_rtc": m_rtc,
            "m_v2": m_v2,
            "v1_headers": v1_headers,
            "v2_headers": v2_headers,
            "s0_headers": s0_headers,
            "active_sub": subs[0],
            "paused_sub": subs[1],
            "active_sched_today": sched_rows[0],
        }

    def test_demand_excludes_non_active_preserves_history_and_separates_food_formats(self):
        ctx = self._seed_vendor_demand_fixture()
        today_str = ctx["today_ist"].isoformat()

        # Demand endpoint for Vendor 1
        res = self.client.get(
            f"/api/v1/vendor-dashboard/demand?from_date={today_str}&to_date={today_str}",
            headers=ctx["v1_headers"],
        )
        self.assertEqual(res.status_code, 200, res.text)
        items = res.json()
        self.assertEqual(len(items), 2)

        by_meal_id = {item["meal_id"]: item for item in items}
        rte_item = by_meal_id[ctx["m_rte"].id]
        rtc_item = by_meal_id[ctx["m_rtc"].id]

        # Only the 1 active scheduled RTE meal counts (paused/pending/cancelled/expired excluded)
        self.assertEqual(rte_item["food_format"], "ready_to_eat")
        self.assertEqual(rte_item["scheduled_count"], 1)
        self.assertEqual(rte_item["pending_preparation_count"], 1)
        self.assertEqual(rte_item["cancelled_count"], 1)
        self.assertEqual(rte_item["missed_count"], 1)
        self.assertEqual(rte_item["daily_capacity"], 10)
        self.assertEqual(rte_item["capacity_utilization_pct"], 10.0)

        # Ready-to-cook meal is not combined with ready-to-eat
        self.assertEqual(rtc_item["food_format"], "ready_to_cook")
        self.assertEqual(rtc_item["scheduled_count"], 1)
        self.assertEqual(rtc_item["pending_preparation_count"], 1)

        # Vendor 2 isolated from Vendor 1
        v2_res = self.client.get(
            f"/api/v1/vendor-dashboard/demand?from_date={today_str}&to_date={today_str}",
            headers=ctx["v2_headers"],
        )
        self.assertEqual(v2_res.status_code, 200)
        self.assertEqual([i["meal_id"] for i in v2_res.json()], [ctx["m_v2"].id])

        # Dashboard summary matches demand eligibility & preserves historical collected counts
        summary = self.client.get(
            "/api/v1/vendor-dashboard/summary",
            headers=ctx["v1_headers"],
        ).json()
        self.assertEqual(summary["today_scheduled"], 2)
        self.assertEqual(summary["total_scheduled"], 2)
        self.assertEqual(summary["total_collected"], 2)  # 1 active yesterday + 1 paused yesterday
        self.assertEqual(summary["total_cancelled"], 1)
        self.assertEqual(summary["total_missed"], 1)

    def test_qr_verification_blocks_future_date_and_enforces_same_day_eligibility(self):
        ctx = self._seed_vendor_demand_fixture()
        future_date = ctx["today_ist"] + timedelta(days=2)

        future_sched = MealSchedule(
            subscription_id=ctx["active_sub"].id,
            student_id=ctx["active_sub"].student_id,
            meal_id=ctx["m_rte"].id,
            vendor_id=ctx["v1"].id,
            meal_type="breakfast",
            scheduled_date=future_date,
            scheduled_datetime=datetime.combine(future_date, time(8, 0), tzinfo=IST),
            cutoff_datetime=datetime.combine(future_date, time(4, 0), tzinfo=IST),
            unit_price=Decimal("60.00"),
            status="scheduled",
        )
        self.db.add(future_sched)
        self.db.commit()
        self.db.refresh(future_sched)

        # Student generates QR token for future schedule
        tok_resp = self.client.post(
            "/api/v1/collections/tokens",
            json={"meal_schedule_id": future_sched.id},
            headers=ctx["s0_headers"],
        )
        self.assertEqual(tok_resp.status_code, 201, tok_resp.text)
        future_token = tok_resp.json()["qr_token"]

        # Early collection today must be rejected (400)
        early_verify = self.client.post(
            "/api/v1/collections/verify",
            json={"qr_token": future_token},
            headers=ctx["v1_headers"],
        )
        self.assertEqual(early_verify.status_code, 400)
        self.assertIn("before its scheduled date", early_verify.json()["detail"])

        # Schedule remains 'scheduled' and token remains unused
        self.db.refresh(future_sched)
        self.assertEqual(future_sched.status, "scheduled")
        tok_row = (
            self.db.query(MealCollectionToken)
            .filter(MealCollectionToken.token_hash == _hash_qr_token(future_token))
            .one()
        )
        self.assertFalse(tok_row.is_used)

        # On the actual scheduled date, collection succeeds
        with patch_collection_clock(future_date, hour=8):
            ok_verify = self.client.post(
                "/api/v1/collections/verify",
                json={"qr_token": future_token},
                headers=ctx["v1_headers"],
            )
            self.assertEqual(ok_verify.status_code, 200, ok_verify.text)
            self.assertEqual(ok_verify.json()["status"], "collected")


class TestConcurrentQrDuplicateCollection(unittest.TestCase):
    def setUp(self) -> None:
        self.suffix = uuid.uuid4().hex[:8]
        self.today_ist = datetime.now(IST).date()
        self.created_ids: dict[str, int] = {}

        with SessionLocal() as db:
            v = Vendor(
                name=f"Conc QR Vendor {self.suffix}",
                contact_person="Chef",
                email=f"conc-qr-v-{self.suffix}@campus.edu",
                phone="9999900001",
                food_category="Meals",
                password_hash=hash_password("VendorPass123!"),
                is_active=True,
            )
            st = Student(
                registration_number=f"CQR{self.suffix.upper()}",
                name="Conc QR Student",
                email=f"conc-qr-s-{self.suffix}@campus.edu",
                department="CSE",
                year_of_study=2,
                password_hash=hash_password("StudentPass123!"),
                is_active=True,
            )
            db.add_all([v, st])
            db.flush()

            meal = Meal(
                vendor_id=v.id,
                name=f"Conc Meal {self.suffix}",
                meal_type="lunch",
                food_format="ready_to_eat",
                price=Decimal("90.00"),
                is_available=True,
            )
            plan = MealPlan(
                vendor_id=v.id,
                name=f"Conc Plan {self.suffix}",
                duration_type="daily",
                duration_days=1,
                included_meal_types=["lunch"],
                allowed_food_formats=["ready_to_eat"],
                price=Decimal("90.00"),
                is_active=True,
                is_published=True,
            )
            db.add_all([meal, plan])
            db.flush()

            sub = Subscription(
                student_id=st.id,
                vendor_id=v.id,
                meal_plan_id=plan.id,
                selected_meal_types=["lunch"],
                preferred_food_format="ready_to_eat",
                start_date=self.today_ist,
                end_date=self.today_ist,
                total_price=Decimal("90.00"),
                status="active",
            )
            db.add(sub)
            db.flush()

            sched = MealSchedule(
                subscription_id=sub.id,
                student_id=st.id,
                meal_id=meal.id,
                vendor_id=v.id,
                meal_type="lunch",
                scheduled_date=self.today_ist,
                scheduled_datetime=datetime.combine(
                    self.today_ist, time(13, 0), tzinfo=IST
                ),
                cutoff_datetime=datetime.combine(
                    self.today_ist, time(9, 0), tzinfo=IST
                ),
                unit_price=Decimal("90.00"),
                status="scheduled",
            )
            db.add(sched)
            db.commit()

            self.created_ids = {
                "vendor_id": v.id,
                "student_id": st.id,
                "meal_id": meal.id,
                "plan_id": plan.id,
                "sub_id": sub.id,
                "sched_id": sched.id,
            }

    def tearDown(self) -> None:
        with SessionLocal() as db:
            sched_id = self.created_ids.get("sched_id")
            sub_id = self.created_ids.get("sub_id")
            plan_id = self.created_ids.get("plan_id")
            meal_id = self.created_ids.get("meal_id")
            student_id = self.created_ids.get("student_id")
            vendor_id = self.created_ids.get("vendor_id")
            if sched_id:
                db.query(MealCollectionToken).filter(
                    MealCollectionToken.meal_schedule_id == sched_id
                ).delete()
                db.query(MealSchedule).filter(MealSchedule.id == sched_id).delete()
            if sub_id:
                db.query(Subscription).filter(Subscription.id == sub_id).delete()
            if plan_id:
                db.query(MealPlanItem).filter(
                    MealPlanItem.meal_plan_id == plan_id
                ).delete()
                db.query(MealPlan).filter(MealPlan.id == plan_id).delete()
            if meal_id:
                db.query(Meal).filter(Meal.id == meal_id).delete()
            if student_id:
                db.query(Student).filter(Student.id == student_id).delete()
            if vendor_id:
                db.query(Vendor).filter(Vendor.id == vendor_id).delete()
            db.commit()

    def test_concurrent_duplicate_qr_scans_collect_exactly_once(self) -> None:
        s_token = create_access_token(
            subject=self.created_ids["student_id"], role="student"
        )
        v_token = create_access_token(
            subject=self.created_ids["vendor_id"], role="vendor"
        )

        with TestClient(app) as client:
            tok_res = client.post(
                "/api/v1/collections/tokens",
                json={"meal_schedule_id": self.created_ids["sched_id"]},
                headers={"Authorization": f"Bearer {s_token}"},
            )
            self.assertEqual(tok_res.status_code, 201, tok_res.text)
            raw_token = tok_res.json()["qr_token"]

        barrier = threading.Barrier(2)

        def verify_req() -> int:
            with TestClient(app) as client:
                barrier.wait(timeout=5)
                resp = client.post(
                    "/api/v1/collections/verify",
                    json={"qr_token": raw_token},
                    headers={"Authorization": f"Bearer {v_token}"},
                )
                return resp.status_code

        with patch_collection_clock(self.today_ist, hour=13):
            with ThreadPoolExecutor(max_workers=2) as pool:
                f1 = pool.submit(verify_req)
                f2 = pool.submit(verify_req)
                codes = sorted([f1.result(), f2.result()])

        self.assertEqual(codes, [200, 409])
