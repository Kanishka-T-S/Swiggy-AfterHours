from datetime import datetime, time, timedelta
from decimal import Decimal

from app.core.config import IST
from app.core.security import create_access_token, hash_password
from app.models.meal import Meal
from app.models.meal_plan import MealPlan
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.vendor import Vendor
from tests.db_test_helper import DatabaseTestCase


class TestCustomerCalendarBackend(DatabaseTestCase):
    def _seed_calendar_fixture(self):
        today_ist = datetime.now(IST).date()

        v1 = Vendor(
            name="Calendar Kitchen",
            contact_person="Chef One",
            email="calv1@campus.edu",
            phone="9300000001",
            food_category="South Indian",
            password_hash=hash_password("VendorPass123!"),
            is_active=True,
        )
        self.db.add(v1)
        self.db.flush()

        m1 = Meal(
            vendor_id=v1.id,
            name="Pongal Combo",
            meal_type="breakfast",
            food_format="ready_to_eat",
            price=Decimal("60.00"),
            is_available=True,
        )
        m2 = Meal(
            vendor_id=v1.id,
            name="Curd Rice",
            meal_type="lunch",
            food_format="ready_to_cook",
            price=Decimal("80.00"),
            is_available=True,
        )
        self.db.add_all([m1, m2])
        self.db.flush()

        plan_active = MealPlan(
            vendor_id=v1.id,
            name="Active Monthly Breakfast",
            duration_type="monthly",
            duration_days=30,
            included_meal_types=["breakfast"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("1800.00"),
            is_active=True,
            is_published=True,
        )
        plan_unpub = MealPlan(
            vendor_id=v1.id,
            name="Historical Unpublished Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["lunch"],
            allowed_food_formats=["ready_to_cook"],
            price=Decimal("560.00"),
            is_active=False,
            is_published=False,
        )
        self.db.add_all([plan_active, plan_unpub])
        self.db.flush()

        s1 = Student(
            registration_number="23BCE2001",
            name="Kiran Rao",
            email="kiran@campus.edu",
            department="CSE",
            year_of_study=2,
            password_hash=hash_password("StudentPass123!"),
            is_active=True,
        )
        s2 = Student(
            registration_number="23BCE2002",
            name="Meera Nair",
            email="meera@campus.edu",
            department="ECE",
            year_of_study=3,
            password_hash=hash_password("StudentPass123!"),
            is_active=True,
        )
        self.db.add_all([s1, s2])
        self.db.flush()

        sub_s1_active = Subscription(
            student_id=s1.id,
            vendor_id=v1.id,
            meal_plan_id=plan_active.id,
            selected_meal_types=["breakfast"],
            selected_weekdays=[0, 1, 2, 3, 4, 5, 6],
            preferred_food_format="ready_to_eat",
            start_date=today_ist,
            end_date=today_ist + timedelta(days=29),
            total_price=Decimal("1800.00"),
            status="active",
            payment_status="paid",
        )
        sub_s1_paused = Subscription(
            student_id=s1.id,
            vendor_id=v1.id,
            meal_plan_id=plan_unpub.id,
            selected_meal_types=["lunch"],
            selected_weekdays=[0, 1, 2, 3, 4],
            preferred_food_format="ready_to_cook",
            start_date=today_ist,
            end_date=today_ist + timedelta(days=6),
            total_price=Decimal("560.00"),
            status="paused",
            payment_status="paid",
            paused_at=datetime.now(IST),
        )
        sub_s2_active = Subscription(
            student_id=s2.id,
            vendor_id=v1.id,
            meal_plan_id=plan_active.id,
            selected_meal_types=["breakfast"],
            selected_weekdays=[0, 1, 2, 3, 4],
            preferred_food_format="ready_to_eat",
            start_date=today_ist,
            end_date=today_ist + timedelta(days=6),
            total_price=Decimal("1800.00"),
            status="active",
            payment_status="paid",
        )
        self.db.add_all([sub_s1_active, sub_s1_paused, sub_s2_active])
        self.db.flush()

        # 30 days of schedules for s1's active subscription (day 0 collected, days 1..29 scheduled)
        schedules = []
        for offset in range(30):
            d = today_ist + timedelta(days=offset)
            dt = datetime.combine(d, time(8, 0), tzinfo=IST)
            schedules.append(
                MealSchedule(
                    subscription_id=sub_s1_active.id,
                    student_id=s1.id,
                    meal_id=m1.id,
                    vendor_id=v1.id,
                    scheduled_date=d,
                    meal_type="breakfast",
                    scheduled_datetime=dt,
                    cutoff_datetime=dt - timedelta(hours=2),
                    unit_price=Decimal("60.00"),
                    status="collected" if offset == 0 else "scheduled",
                )
            )

        # 3 schedules for s1's paused subscription (on unpublished plan)
        for offset in range(3):
            d = today_ist + timedelta(days=offset)
            dt = datetime.combine(d, time(12, 30), tzinfo=IST)
            schedules.append(
                MealSchedule(
                    subscription_id=sub_s1_paused.id,
                    student_id=s1.id,
                    meal_id=m2.id,
                    vendor_id=v1.id,
                    scheduled_date=d,
                    meal_type="lunch",
                    scheduled_datetime=dt,
                    cutoff_datetime=dt - timedelta(hours=2),
                    unit_price=Decimal("80.00"),
                    status="scheduled",
                )
            )

        # 2 schedules for s2 (to verify isolation)
        for offset in range(2):
            d = today_ist + timedelta(days=offset)
            dt = datetime.combine(d, time(8, 0), tzinfo=IST)
            schedules.append(
                MealSchedule(
                    subscription_id=sub_s2_active.id,
                    student_id=s2.id,
                    meal_id=m1.id,
                    vendor_id=v1.id,
                    scheduled_date=d,
                    meal_type="breakfast",
                    scheduled_datetime=dt,
                    cutoff_datetime=dt - timedelta(hours=2),
                    unit_price=Decimal("60.00"),
                    status="scheduled",
                )
            )

        self.db.add_all(schedules)
        self.db.commit()

        return {
            "today_ist": today_ist,
            "s1": s1,
            "s2": s2,
            "sub_s1_active": sub_s1_active,
            "sub_s1_paused": sub_s1_paused,
            "sub_s2_active": sub_s2_active,
            "s1_headers": {
                "Authorization": f"Bearer {create_access_token(str(s1.id), 'student')}"
            },
            "v1_headers": {
                "Authorization": f"Bearer {create_access_token(str(v1.id), 'vendor')}"
            },
        }

    def test_auth_and_cross_student_isolation(self):
        fx = self._seed_calendar_fixture()

        # Unauthenticated -> 401
        self.assertEqual(self.client.get("/api/v1/schedules/me").status_code, 401)
        # Vendor JWT -> 403
        self.assertEqual(
            self.client.get("/api/v1/schedules/me", headers=fx["v1_headers"]).status_code,
            403,
        )
        # Another student's subscription_id returns []
        other_sub_res = self.client.get(
            f"/api/v1/schedules/me?subscription_id={fx['sub_s2_active'].id}",
            headers=fx["s1_headers"],
        )
        self.assertEqual(other_sub_res.status_code, 200)
        self.assertEqual(other_sub_res.json(), [])

        # Invalid subscription_id / sort_order -> 422
        self.assertEqual(
            self.client.get(
                "/api/v1/schedules/me?subscription_id=0",
                headers=fx["s1_headers"],
            ).status_code,
            422,
        )
        self.assertEqual(
            self.client.get(
                "/api/v1/schedules/me?sort_order=random",
                headers=fx["s1_headers"],
            ).status_code,
            422,
        )

    def test_date_range_month_query_and_validation(self):
        fx = self._seed_calendar_fixture()
        today_ist = fx["today_ist"]

        # Invalid date range (from_date > to_date) -> 400
        bad_range = self.client.get(
            f"/api/v1/schedules/me?from_date={(today_ist + timedelta(days=5)).isoformat()}"
            f"&to_date={today_ist.isoformat()}",
            headers=fx["s1_headers"],
        )
        self.assertEqual(bad_range.status_code, 400)

        # Empty date range -> []
        empty_res = self.client.get(
            f"/api/v1/schedules/me?from_date={(today_ist + timedelta(days=60)).isoformat()}"
            f"&to_date={(today_ist + timedelta(days=90)).isoformat()}",
            headers=fx["s1_headers"],
        )
        self.assertEqual(empty_res.status_code, 200)
        self.assertEqual(empty_res.json(), [])

        # Complete 30-day month query in a single request (30 active + 3 paused = 33)
        month_res = self.client.get(
            f"/api/v1/schedules/me?from_date={today_ist.isoformat()}"
            f"&to_date={(today_ist + timedelta(days=29)).isoformat()}&limit=200",
            headers=fx["s1_headers"],
        )
        self.assertEqual(month_res.status_code, 200)
        rows = month_res.json()
        self.assertEqual(len(rows), 33)
        # Default ascending order
        dates = [r["scheduled_date"] for r in rows]
        self.assertEqual(dates, sorted(dates))

        # Status + date range combined
        collected_res = self.client.get(
            f"/api/v1/schedules/me?from_date={today_ist.isoformat()}"
            f"&to_date={(today_ist + timedelta(days=29)).isoformat()}&status=collected",
            headers=fx["s1_headers"],
        )
        self.assertEqual(collected_res.status_code, 200)
        self.assertEqual(len(collected_res.json()), 1)
        self.assertEqual(collected_res.json()[0]["meal_name"], "Pongal Combo")
        self.assertEqual(collected_res.json()[0]["vendor_name"], "Calendar Kitchen")
        self.assertEqual(
            collected_res.json()[0]["meal_plan_name"], "Active Monthly Breakfast"
        )
        self.assertEqual(collected_res.json()[0]["subscription_status"], "active")

    def test_subscription_filter_before_pagination_descending_sort_and_paused_status(self):
        fx = self._seed_calendar_fixture()

        # Filter by paused subscription (which uses an unpublished/inactive plan!)
        paused_res = self.client.get(
            f"/api/v1/schedules/me?subscription_id={fx['sub_s1_paused'].id}",
            headers=fx["s1_headers"],
        )
        self.assertEqual(paused_res.status_code, 200)
        paused_rows = paused_res.json()
        self.assertEqual(len(paused_rows), 3)
        for row in paused_rows:
            self.assertEqual(row["subscription_id"], fx["sub_s1_paused"].id)
            self.assertEqual(row["status"], "scheduled")
            self.assertEqual(row["subscription_status"], "paused")
            self.assertEqual(row["meal_plan_name"], "Historical Unpublished Plan")
            self.assertEqual(row["food_format"], "ready_to_cook")

        # Subscription filter applied BEFORE pagination (skip=1, limit=2 returns remaining 2 of 3)
        paged_res = self.client.get(
            f"/api/v1/schedules/me?subscription_id={fx['sub_s1_paused'].id}&skip=1&limit=2",
            headers=fx["s1_headers"],
        )
        self.assertEqual(paged_res.status_code, 200)
        self.assertEqual(len(paged_res.json()), 2)

        # Descending sort order
        desc_res = self.client.get(
            f"/api/v1/schedules/me?subscription_id={fx['sub_s1_active'].id}&sort_order=desc&limit=5",
            headers=fx["s1_headers"],
        )
        self.assertEqual(desc_res.status_code, 200)
        desc_dates = [r["scheduled_date"] for r in desc_res.json()]
        self.assertEqual(len(desc_dates), 5)
        self.assertEqual(desc_dates, sorted(desc_dates, reverse=True))
