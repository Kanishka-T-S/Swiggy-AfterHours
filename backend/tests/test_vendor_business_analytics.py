from datetime import datetime, time, timedelta
from decimal import Decimal

from app.core.config import IST
from app.core.security import create_access_token, hash_password
from app.models.meal import Meal
from app.models.meal_plan import MealPlan
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.subscription_payment import SubscriptionPayment
from app.models.vendor import Vendor
from tests.db_test_helper import DatabaseTestCase


class TestVendorBusinessAnalytics(DatabaseTestCase):
    def _seed_analytics_fixture(self):
        today_ist = datetime.now(IST).date()

        v1 = Vendor(
            name="Analytics Kitchen 1",
            contact_person="Owner 1",
            email="anav1@campus.edu",
            phone="9100000001",
            food_category="South Indian",
            password_hash=hash_password("VendorPass123!"),
            is_active=True,
        )
        v2 = Vendor(
            name="Analytics Kitchen 2",
            contact_person="Owner 2",
            email="anav2@campus.edu",
            phone="9100000002",
            food_category="North Indian",
            password_hash=hash_password("VendorPass123!"),
            is_active=True,
        )
        self.db.add_all([v1, v2])
        self.db.flush()

        m1 = Meal(
            vendor_id=v1.id,
            name="Dosa Meal",
            meal_type="breakfast",
            food_format="ready_to_eat",
            price=Decimal("70.00"),
            is_available=True,
        )
        m2 = Meal(
            vendor_id=v2.id,
            name="Roti Meal",
            meal_type="lunch",
            food_format="ready_to_eat",
            price=Decimal("90.00"),
            is_available=True,
        )
        self.db.add_all([m1, m2])
        self.db.flush()

        p_pub = MealPlan(
            vendor_id=v1.id,
            name="V1 Popular Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["breakfast"],
            allowed_food_formats=["ready_to_eat"],
            max_subscribers=2,
            price=Decimal("490.00"),
            is_active=True,
            is_published=True,
        )
        p_draft = MealPlan(
            vendor_id=v1.id,
            name="V1 Unpublished Plan",
            duration_type="daily",
            duration_days=1,
            included_meal_types=["breakfast"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("70.00"),
            is_active=True,
            is_published=False,
        )
        p_v2 = MealPlan(
            vendor_id=v2.id,
            name="V2 Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["lunch"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("630.00"),
            is_active=True,
            is_published=True,
        )
        self.db.add_all([p_pub, p_draft, p_v2])
        self.db.flush()

        students = []
        for idx in range(4):
            st = Student(
                registration_number=f"24ANA{idx:03d}",
                name=f"Analytics Student {idx}",
                email=f"anastu{idx}@campus.edu",
                department="CSE",
                year_of_study=2,
                password_hash=hash_password("StudentPass123!"),
                is_active=True,
            )
            students.append(st)
        self.db.add_all(students)
        self.db.flush()

        # Student 0: expired old sub -> renewed into active sub expiring in 2 days
        s0_expired = Subscription(
            student_id=students[0].id,
            vendor_id=v1.id,
            meal_plan_id=p_pub.id,
            selected_meal_types=["breakfast"],
            preferred_food_format="ready_to_eat",
            start_date=today_ist - timedelta(days=10),
            end_date=today_ist - timedelta(days=4),
            total_price=Decimal("490.00"),
            status="expired",
            payment_status="paid",
        )
        self.db.add(s0_expired)
        self.db.flush()

        s0_active = Subscription(
            student_id=students[0].id,
            vendor_id=v1.id,
            meal_plan_id=p_pub.id,
            renewed_from_subscription_id=s0_expired.id,
            selected_meal_types=["breakfast"],
            preferred_food_format="ready_to_eat",
            start_date=today_ist - timedelta(days=3),
            end_date=today_ist + timedelta(days=2),
            total_price=Decimal("490.00"),
            status="active",
            payment_status="paid",
        )
        # Student 1: active sub expiring in 6 days
        s1_active = Subscription(
            student_id=students[1].id,
            vendor_id=v1.id,
            meal_plan_id=p_pub.id,
            selected_meal_types=["breakfast"],
            preferred_food_format="ready_to_eat",
            start_date=today_ist,
            end_date=today_ist + timedelta(days=6),
            total_price=Decimal("490.00"),
            status="active",
            payment_status="paid",
        )
        # Student 2: paused sub
        s2_paused = Subscription(
            student_id=students[2].id,
            vendor_id=v1.id,
            meal_plan_id=p_pub.id,
            selected_meal_types=["breakfast"],
            preferred_food_format="ready_to_eat",
            start_date=today_ist,
            end_date=today_ist + timedelta(days=6),
            total_price=Decimal("490.00"),
            status="paused",
            payment_status="paid",
        )
        # Student 3: pending_payment sub on unpublished plan (historical) + cancelled
        s3_pending = Subscription(
            student_id=students[3].id,
            vendor_id=v1.id,
            meal_plan_id=p_draft.id,
            selected_meal_types=["breakfast"],
            preferred_food_format="ready_to_eat",
            start_date=today_ist,
            end_date=today_ist,
            total_price=Decimal("70.00"),
            status="pending_payment",
            payment_status="pending",
        )
        # Vendor 2 active sub (must remain isolated)
        s0_v2 = Subscription(
            student_id=students[0].id,
            vendor_id=v2.id,
            meal_plan_id=p_v2.id,
            selected_meal_types=["lunch"],
            preferred_food_format="ready_to_eat",
            start_date=today_ist,
            end_date=today_ist + timedelta(days=6),
            total_price=Decimal("630.00"),
            status="active",
            payment_status="paid",
        )
        self.db.add_all([s0_active, s1_active, s2_paused, s3_pending, s0_v2])
        self.db.flush()

        # Schedules: 1 active scheduled today, 1 active collected today, 1 paused scheduled today
        scheds = [
            MealSchedule(
                subscription_id=s0_active.id,
                student_id=students[0].id,
                meal_id=m1.id,
                vendor_id=v1.id,
                meal_type="breakfast",
                scheduled_date=today_ist,
                scheduled_datetime=datetime.combine(today_ist, time(8, 0), tzinfo=IST),
                cutoff_datetime=datetime.combine(today_ist, time(4, 0), tzinfo=IST),
                unit_price=Decimal("70.00"),
                status="collected",
            ),
            MealSchedule(
                subscription_id=s1_active.id,
                student_id=students[1].id,
                meal_id=m1.id,
                vendor_id=v1.id,
                meal_type="breakfast",
                scheduled_date=today_ist,
                scheduled_datetime=datetime.combine(today_ist, time(8, 0), tzinfo=IST),
                cutoff_datetime=datetime.combine(today_ist, time(4, 0), tzinfo=IST),
                unit_price=Decimal("70.00"),
                status="scheduled",
            ),
            MealSchedule(
                subscription_id=s2_paused.id,
                student_id=students[2].id,
                meal_id=m1.id,
                vendor_id=v1.id,
                meal_type="breakfast",
                scheduled_date=today_ist,
                scheduled_datetime=datetime.combine(today_ist, time(8, 0), tzinfo=IST),
                cutoff_datetime=datetime.combine(today_ist, time(4, 0), tzinfo=IST),
                unit_price=Decimal("70.00"),
                status="scheduled",
            ),
            MealSchedule(
                subscription_id=s0_v2.id,
                student_id=students[0].id,
                meal_id=m2.id,
                vendor_id=v2.id,
                meal_type="lunch",
                scheduled_date=today_ist,
                scheduled_datetime=datetime.combine(today_ist, time(13, 0), tzinfo=IST),
                cutoff_datetime=datetime.combine(today_ist, time(9, 0), tzinfo=IST),
                unit_price=Decimal("90.00"),
                status="scheduled",
            ),
        ]
        self.db.add_all(scheds)
        self.db.commit()

        v1_headers = {
            "Authorization": f"Bearer {create_access_token(subject=v1.id, role='vendor')}"
        }
        v2_headers = {
            "Authorization": f"Bearer {create_access_token(subject=v2.id, role='vendor')}"
        }
        stu_headers = {
            "Authorization": f"Bearer {create_access_token(subject=students[0].id, role='student')}"
        }
        return {
            "today_ist": today_ist,
            "v1": v1,
            "v2": v2,
            "v1_headers": v1_headers,
            "v2_headers": v2_headers,
            "stu_headers": stu_headers,
            "s0_active": s0_active,
            "s2_paused": s2_paused,
            "s3_pending": s3_pending,
        }

    def test_analytics_metrics_isolation_segments_and_unavailable_payments(self):
        ctx = self._seed_analytics_fixture()

        # Unauthorized & student callers rejected
        self.assertEqual(
            self.client.get("/api/v1/vendor-dashboard/analytics").status_code, 401
        )
        self.assertEqual(
            self.client.get(
                "/api/v1/vendor-dashboard/analytics", headers=ctx["stu_headers"]
            ).status_code,
            403,
        )

        # Invalid date range rejected
        bad_range = self.client.get(
            "/api/v1/vendor-dashboard/analytics?from_date=2026-12-31&to_date=2026-12-01",
            headers=ctx["v1_headers"],
        )
        self.assertEqual(bad_range.status_code, 400)

        # Vendor 1 full analytics
        res = self.client.get(
            "/api/v1/vendor-dashboard/analytics",
            headers=ctx["v1_headers"],
        )
        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()

        sm = data["subscription_metrics"]
        self.assertEqual(sm["active_subscribers"], 2)
        self.assertEqual(sm["active_subscriptions"], 2)
        self.assertEqual(sm["paused_subscriptions"], 1)
        self.assertEqual(sm["pending_payment_subscriptions"], 1)
        self.assertEqual(sm["expired_subscriptions"], 1)
        self.assertEqual(sm["expiring_in_3_days"], 1)
        self.assertEqual(sm["expiring_in_7_days"], 2)
        self.assertEqual(sm["renewed_subscriptions_in_period"], 1)
        self.assertEqual(sm["customers_who_renewed_count"], 1)
        self.assertIn("renewal_share_pct", sm)
        self.assertNotIn("renewal_rate_pct", sm)
        self.assertGreaterEqual(len(sm["daily_trends"]), 1)

        mpm = data["meal_plan_metrics"]
        self.assertEqual(mpm["total_plans"], 2)
        self.assertEqual(mpm["published_plans"], 1)
        self.assertEqual(mpm["unpublished_or_inactive_plans"], 1)
        self.assertEqual(mpm["plans_with_zero_active_subscribers"], 1)

        # Collection metrics exclude paused subscription's scheduled row
        cm = data["collection_metrics"]
        self.assertEqual(cm["scheduled_in_period"], 1)
        self.assertEqual(cm["awaiting_collection"], 1)
        self.assertEqual(cm["collected_in_period"], 1)
        self.assertEqual(cm["collection_completion_pct"], 100.0)

        # No SubscriptionPayment rows -> honest unavailable state
        pm = data["payment_metrics"]
        self.assertFalse(pm["has_payment_records"])
        self.assertEqual(Decimal(pm["gross_collected_amount"]), Decimal("0.00"))
        self.assertIsNotNone(pm["unavailable_reason"])

        # Customer segmentation & pagination
        exp3 = self.client.get(
            "/api/v1/vendor-dashboard/analytics?customer_segment=expiring_3d",
            headers=ctx["v1_headers"],
        ).json()
        self.assertEqual(exp3["total_customers"], 1)
        self.assertEqual(exp3["customers"][0]["registration_number"], "24ANA000")
        self.assertEqual(exp3["customers"][0]["collected_count"], 1)
        self.assertNotIn("recent_collected_count", exp3["customers"][0])

        paged = self.client.get(
            "/api/v1/vendor-dashboard/analytics?customer_skip=1&customer_limit=2",
            headers=ctx["v1_headers"],
        ).json()
        self.assertEqual(paged["total_customers"], 4)
        self.assertEqual(len(paged["customers"]), 2)

        # Operational insights include expiring_soon, high utilization (2/2), unpublished_with_history
        insight_codes = {i["code"] for i in data["operational_insights"]}
        self.assertIn("expiring_soon", insight_codes)
        self.assertIn("today_pickups_pending", insight_codes)

        # Vendor 2 isolated
        v2_data = self.client.get(
            "/api/v1/vendor-dashboard/analytics", headers=ctx["v2_headers"]
        ).json()
        self.assertEqual(v2_data["subscription_metrics"]["total_subscriptions"], 1)
        self.assertEqual(v2_data["total_customers"], 1)

    def test_payment_metrics_gross_refunded_period_availability_and_in_place_refund(
        self,
    ):
        ctx = self._seed_analytics_fixture()

        # Insert authoritative SubscriptionPayment records (succeeded, pending, failed, refunded)
        succ_pay = SubscriptionPayment(
            subscription_id=ctx["s0_active"].id,
            student_id=ctx["s0_active"].student_id,
            amount=Decimal("490.00"),
            currency="INR",
            payment_method="demo_upi",
            payment_mode="demo",
            payment_status="succeeded",
            payment_reference="PAY-SUCC-001",
            paid_at=datetime.now(IST),
        )
        self.db.add_all(
            [
                succ_pay,
                SubscriptionPayment(
                    subscription_id=ctx["s2_paused"].id,
                    student_id=ctx["s2_paused"].student_id,
                    amount=Decimal("100.00"),
                    currency="INR",
                    payment_method="demo_upi",
                    payment_mode="demo",
                    payment_status="refunded",
                    payment_reference="PAY-REF-001",
                    paid_at=datetime.now(IST),
                ),
                SubscriptionPayment(
                    subscription_id=ctx["s3_pending"].id,
                    student_id=ctx["s3_pending"].student_id,
                    amount=Decimal("70.00"),
                    currency="INR",
                    payment_method="demo_card",
                    payment_mode="demo",
                    payment_status="pending",
                    payment_reference="PAY-PEND-001",
                ),
                SubscriptionPayment(
                    subscription_id=ctx["s3_pending"].id,
                    student_id=ctx["s3_pending"].student_id,
                    amount=Decimal("70.00"),
                    currency="INR",
                    payment_method="demo_card",
                    payment_mode="demo",
                    payment_status="failed",
                    payment_reference="PAY-FAIL-001",
                    failure_reason="Insufficient balance",
                ),
            ]
        )
        self.db.commit()

        data = self.client.get(
            "/api/v1/vendor-dashboard/analytics", headers=ctx["v1_headers"]
        ).json()
        pm = data["payment_metrics"]
        self.assertTrue(pm["has_payment_records"])
        self.assertNotIn("net_revenue_amount", pm)
        self.assertEqual(Decimal(pm["gross_collected_amount"]), Decimal("490.00"))
        self.assertEqual(Decimal(pm["refunded_amount"]), Decimal("100.00"))
        self.assertEqual(pm["succeeded_count"], 1)
        self.assertEqual(pm["refunded_count"], 1)
        self.assertEqual(pm["pending_count"], 1)
        self.assertEqual(pm["failed_count"], 1)

        # Period outside payment created_at -> has_payment_records must be False
        out_of_range = self.client.get(
            "/api/v1/vendor-dashboard/analytics?from_date=2020-01-01&to_date=2020-01-31",
            headers=ctx["v1_headers"],
        ).json()
        out_pm = out_of_range["payment_metrics"]
        self.assertFalse(out_pm["has_payment_records"])
        self.assertEqual(Decimal(out_pm["gross_collected_amount"]), Decimal("0.00"))
        self.assertIsNotNone(out_pm["unavailable_reason"])

        # In-place status update to refunded must NOT produce negative revenue
        succ_pay.payment_status = "refunded"
        self.db.add(succ_pay)
        self.db.commit()

        after_refund = self.client.get(
            "/api/v1/vendor-dashboard/analytics", headers=ctx["v1_headers"]
        ).json()
        after_pm = after_refund["payment_metrics"]
        self.assertTrue(after_pm["has_payment_records"])
        self.assertNotIn("net_revenue_amount", after_pm)
        self.assertEqual(Decimal(after_pm["gross_collected_amount"]), Decimal("0.00"))
        self.assertEqual(Decimal(after_pm["refunded_amount"]), Decimal("590.00"))
        self.assertEqual(after_pm["succeeded_count"], 0)
        self.assertEqual(after_pm["refunded_count"], 2)
