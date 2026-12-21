from datetime import date, timedelta

from tests.db_test_helper import DatabaseTestCase, patch_collection_clock


class TestCollectionsAndTracker(DatabaseTestCase):
    def _setup_data(self):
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
                "name": "South Express",
                "contact_person": "Suresh",
                "email": "south@campus.edu",
                "phone": "9888777666",
                "food_category": "South Indian",
                "password": "VendorPass123",
            },
        )
        v_token = self.client.post(
            "/api/v1/vendors/login",
            json={"email": "south@campus.edu", "password": "VendorPass123"},
        ).json()["access_token"]
        v_h = {"Authorization": f"Bearer {v_token}"}

        self.client.post(
            "/api/v1/meals",
            json={
                "name": "Poha Bowl",
                "meal_type": "breakfast",
                "food_format": "ready_to_eat",
                "price": "60.00",
                "calories": 350,
                "protein_grams": "8.50",
            },
            headers=v_h,
        )

        plan = self.client.post(
            "/api/v1/meal-plans",
            json={
                "name": "3-Day Breakfast",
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
                "registration_number": "24CS5001",
                "name": "Dev",
                "email": "dev@campus.edu",
                "department": "MECH",
                "year_of_study": 4,
                "password": "StudentPass123",
            },
        )
        s_token = self.client.post(
            "/api/v1/students/login",
            json={"email": "dev@campus.edu", "password": "StudentPass123"},
        ).json()["access_token"]
        s_h = {"Authorization": f"Bearer {s_token}"}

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
        return schedules, s_h, v_h

    def test_qr_collection_and_reuse_prevention(self):
        schedules, s_h, v_h = self._setup_data()
        schedule_id = schedules[0]["id"]

        token_resp = self.client.post(
            "/api/v1/collections/tokens",
            json={"meal_schedule_id": schedule_id},
            headers=s_h,
        )
        self.assertEqual(token_resp.status_code, 201, token_resp.text)
        raw_token = token_resp.json()["qr_token"]
        self.assertGreaterEqual(len(raw_token), 32)

        # Student cannot verify their own QR token
        student_verify = self.client.post(
            "/api/v1/collections/verify",
            json={"qr_token": raw_token},
            headers=s_h,
        )
        self.assertEqual(student_verify.status_code, 403)

        # Vendor verifies and collects the meal
        sched_date = date.fromisoformat(schedules[0]["scheduled_date"])
        with patch_collection_clock(sched_date, hour=8):
            verify_resp = self.client.post(
                "/api/v1/collections/verify",
                json={"qr_token": raw_token},
                headers=v_h,
            )
        self.assertEqual(verify_resp.status_code, 200, verify_resp.text)
        self.assertEqual(verify_resp.json()["status"], "collected")

        # Token reuse must fail
        reuse_resp = self.client.post(
            "/api/v1/collections/verify",
            json={"qr_token": raw_token},
            headers=v_h,
        )
        self.assertEqual(reuse_resp.status_code, 409)

        # Tracker reflects collected meal & nutrition summary
        tracker = self.client.get("/api/v1/tracker/me", headers=s_h).json()
        self.assertEqual(len(tracker["collected_meals"]), 1)
        self.assertEqual(len(tracker["upcoming_meals"]), 2)
        self.assertEqual(tracker["nutrition_summary"]["total_calories"], 350)
        self.assertEqual(tracker["nutrition_summary"]["total_protein_grams"], "8.50")
