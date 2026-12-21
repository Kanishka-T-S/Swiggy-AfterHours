from datetime import date, datetime, timedelta

from app.core.config import IST
from app.models.collection_token import MealCollectionToken
from app.models.meal_schedule import MealSchedule
from app.services.collection_service import _hash_qr_token
from tests.db_test_helper import DatabaseTestCase, patch_collection_clock


class TestVendorOperationsAndAnalytics(DatabaseTestCase):
    def _setup_two_vendors_and_student(self):
        self.client.post(
            "/api/v1/admin/register",
            json={
                "name": "Admin",
                "email": "admin@campus.edu",
                "password": "AdminPass123",
            },
        )
        admin_token = self.client.post(
            "/api/v1/admin/login",
            json={"email": "admin@campus.edu", "password": "AdminPass123"},
        ).json()["access_token"]
        admin_h = {"Authorization": f"Bearer {admin_token}"}

        self.client.post(
            "/api/v1/vendors/register",
            json={
                "name": "Vendor Alpha",
                "contact_person": "Alpha Chef",
                "email": "alpha@campus.edu",
                "phone": "9000000001",
                "food_category": "South Indian",
                "password": "VendorPass123",
            },
        )
        va_h = {
            "Authorization": "Bearer "
            + self.client.post(
                "/api/v1/vendors/login",
                json={"email": "alpha@campus.edu", "password": "VendorPass123"},
            ).json()["access_token"]
        }

        self.client.post(
            "/api/v1/vendors/register",
            json={
                "name": "Vendor Beta",
                "contact_person": "Beta Chef",
                "email": "beta@campus.edu",
                "phone": "9000000002",
                "food_category": "North Indian",
                "password": "VendorPass123",
            },
        )
        vb_h = {
            "Authorization": "Bearer "
            + self.client.post(
                "/api/v1/vendors/login",
                json={"email": "beta@campus.edu", "password": "VendorPass123"},
            ).json()["access_token"]
        }

        meal_a = self.client.post(
            "/api/v1/meals",
            json={
                "name": "Alpha Dosa",
                "meal_type": "breakfast",
                "food_format": "ready_to_eat",
                "price": "60.00",
            },
            headers=va_h,
        ).json()

        self.client.post(
            "/api/v1/meals",
            json={
                "name": "Beta Paratha",
                "meal_type": "lunch",
                "food_format": "ready_to_eat",
                "price": "90.00",
            },
            headers=vb_h,
        )

        plan = self.client.post(
            "/api/v1/meal-plans",
            json={
                "name": "Alpha 3-Day Breakfast",
                "duration_type": "custom",
                "duration_days": 3,
                "included_meal_types": ["breakfast"],
                "allowed_food_formats": ["ready_to_eat"],
                "price": "180.00",
            },
            headers=admin_h,
        ).json()

        self.client.post(
            "/api/v1/students/register",
            json={
                "registration_number": "24VOP101",
                "name": "Sita",
                "email": "sita@campus.edu",
                "department": "CSE",
                "year_of_study": 2,
                "password": "StudentPass123",
            },
        )
        s_h = {
            "Authorization": "Bearer "
            + self.client.post(
                "/api/v1/students/login",
                json={"email": "sita@campus.edu", "password": "StudentPass123"},
            ).json()["access_token"]
        }

        tomorrow = (date.today() + timedelta(days=1)).isoformat()
        self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": plan["id"],
                "selected_meal_types": ["breakfast"],
                "preferred_food_format": "ready_to_eat",
                "start_date": tomorrow,
            },
            headers=s_h,
        )
        schedules = self.client.get("/api/v1/schedules/me", headers=s_h).json()
        return va_h, vb_h, s_h, meal_a, schedules

    def test_vendor_demand_orders_and_cross_vendor_isolation(self):
        va_h, vb_h, s_h, meal_a, schedules = self._setup_two_vendors_and_student()

        # Student cannot access vendor operations endpoints
        self.assertEqual(
            self.client.get("/api/v1/vendor-dashboard/orders", headers=s_h).status_code,
            403,
        )
        self.assertEqual(
            self.client.get("/api/v1/vendor-dashboard/demand", headers=s_h).status_code,
            403,
        )

        # Vendor Alpha sees 3 scheduled orders & 3 demand slots; no private student email exposed
        orders_a = self.client.get(
            "/api/v1/vendor-dashboard/orders", headers=va_h
        ).json()
        self.assertEqual(len(orders_a), 3)
        self.assertEqual(orders_a[0]["meal_name"], "Alpha Dosa")
        self.assertEqual(orders_a[0]["student_registration_number"], "24VOP101")
        self.assertNotIn("email", orders_a[0])

        demand_a = self.client.get(
            "/api/v1/vendor-dashboard/demand", headers=va_h
        ).json()
        self.assertEqual(len(demand_a), 3)
        self.assertEqual(demand_a[0]["scheduled_count"], 1)

        # Vendor Beta sees 0 orders, 0 demand, and 0 analytics counts (cross-vendor isolation)
        orders_b = self.client.get(
            "/api/v1/vendor-dashboard/orders", headers=vb_h
        ).json()
        self.assertEqual(orders_b, [])
        demand_b = self.client.get(
            "/api/v1/vendor-dashboard/demand", headers=vb_h
        ).json()
        self.assertEqual(demand_b, [])
        summary_b = self.client.get(
            "/api/v1/vendor-dashboard/summary", headers=vb_h
        ).json()
        self.assertEqual(summary_b["total_scheduled"], 0)
        self.assertEqual(summary_b["total_collected"], 0)

    def test_qr_security_and_vendor_analytics_accuracy(self):
        va_h, vb_h, s_h, meal_a, schedules = self._setup_two_vendors_and_student()

        # Generate QR token for schedule[0]
        qr_token = self.client.post(
            "/api/v1/collections/tokens",
            json={"meal_schedule_id": schedules[0]["id"]},
            headers=s_h,
        ).json()["qr_token"]

        sched_date = date.fromisoformat(schedules[0]["scheduled_date"])
        with patch_collection_clock(sched_date, hour=8):
            # Cross-vendor collection rejected (403)
            self.assertEqual(
                self.client.post(
                    "/api/v1/collections/verify",
                    json={"qr_token": qr_token},
                    headers=vb_h,
                ).status_code,
                403,
            )

            # Invalid token rejected (404)
            self.assertEqual(
                self.client.post(
                    "/api/v1/collections/verify",
                    json={"qr_token": "invalid-nonexistent-token-123456"},
                    headers=va_h,
                ).status_code,
                404,
            )

            # Authorized vendor collects (200), then duplicate fails (409)
            ok = self.client.post(
                "/api/v1/collections/verify",
                json={"qr_token": qr_token},
                headers=va_h,
            )
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.json()["status"], "collected")
        self.assertEqual(
            self.client.post(
                "/api/v1/collections/verify",
                json={"qr_token": qr_token},
                headers=va_h,
            ).status_code,
            409,
        )

        # Expired token rejected (400)
        qr_token_2 = self.client.post(
            "/api/v1/collections/tokens",
            json={"meal_schedule_id": schedules[1]["id"]},
            headers=s_h,
        ).json()["qr_token"]
        tok_obj = (
            self.db.query(MealCollectionToken)
            .filter(MealCollectionToken.token_hash == _hash_qr_token(qr_token_2))
            .first()
        )
        tok_obj.expires_at = datetime.now(IST) - timedelta(minutes=10)
        self.db.commit()
        self.assertEqual(
            self.client.post(
                "/api/v1/collections/verify",
                json={"qr_token": qr_token_2},
                headers=va_h,
            ).status_code,
            400,
        )

        # Mark schedule[2] as missed to verify collection rate & analytics
        sched_2 = self.db.get(MealSchedule, schedules[2]["id"])
        sched_2.status = "missed"
        self.db.commit()

        # Submit feedback on collected schedule[0]
        self.client.post(
            "/api/v1/feedback",
            json={"meal_schedule_id": schedules[0]["id"], "rating": 5, "comment": "Crisp!"},
            headers=s_h,
        )

        summary_a = self.client.get(
            "/api/v1/vendor-dashboard/summary", headers=va_h
        ).json()
        self.assertEqual(summary_a["total_collected"], 1)
        self.assertEqual(summary_a["total_scheduled"], 1)
        self.assertEqual(summary_a["total_missed"], 1)
        self.assertEqual(summary_a["rating_distribution"]["5"], 1)
        self.assertEqual(summary_a["meal_performance"][0]["meal_id"], meal_a["id"])
        self.assertEqual(summary_a["meal_performance"][0]["collected_count"], 1)
        self.assertEqual(summary_a["meal_performance"][0]["missed_count"], 1)

        # Date filter excluding tomorrow returns 0 schedules
        far_future = (date.today() + timedelta(days=30)).isoformat()
        filtered_summary = self.client.get(
            f"/api/v1/vendor-dashboard/summary?from_date={far_future}",
            headers=va_h,
        ).json()
        self.assertEqual(filtered_summary["total_scheduled"], 0)
        self.assertEqual(filtered_summary["total_collected"], 0)
