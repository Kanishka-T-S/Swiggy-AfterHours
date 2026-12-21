from tests.db_test_helper import DatabaseTestCase


class TestSubscriptionsAndSchedules(DatabaseTestCase):
    def _setup_catalog_and_admin(self):
        # Register first admin
        self.client.post(
            "/api/v1/admin/register",
            json={
                "name": "Campus Admin",
                "email": "admin@campus.edu",
                "password": "AdminPass123",
            },
        )
        admin_token = self.client.post(
            "/api/v1/admin/login",
            json={"email": "admin@campus.edu", "password": "AdminPass123"},
        ).json()["access_token"]
        admin_headers = {"Authorization": f"Bearer {admin_token}"}

        # Register vendor and create breakfast + lunch meals
        self.client.post(
            "/api/v1/vendors/register",
            json={
                "name": "Mess Central",
                "contact_person": "Priya",
                "email": "mess@campus.edu",
                "phone": "9998887776",
                "food_category": "Multi-Cuisine",
                "password": "VendorPass123",
            },
        )
        v_token = self.client.post(
            "/api/v1/vendors/login",
            json={"email": "mess@campus.edu", "password": "VendorPass123"},
        ).json()["access_token"]
        v_headers = {"Authorization": f"Bearer {v_token}"}

        b_meal = self.client.post(
            "/api/v1/meals",
            json={
                "name": "Idli Vada",
                "meal_type": "breakfast",
                "food_format": "ready_to_eat",
                "price": "50.00",
                "calories": 320,
                "protein_grams": "10.00",
            },
            headers=v_headers,
        ).json()
        l_meal = self.client.post(
            "/api/v1/meals",
            json={
                "name": "Veg Thali",
                "meal_type": "lunch",
                "food_format": "ready_to_eat",
                "price": "100.00",
                "calories": 620,
                "protein_grams": "18.00",
            },
            headers=v_headers,
        ).json()

        # Create weekly meal plan
        plan = self.client.post(
            "/api/v1/meal-plans",
            json={
                "name": "Weekly B+L Plan",
                "duration_type": "weekly",
                "duration_days": 7,
                "included_meal_types": ["breakfast", "lunch"],
                "allowed_food_formats": ["ready_to_eat", "ready_to_cook"],
                "price": "980.00",
                "absence_credit_percentage": "80.00",
                "cutoff_hours_before_meal": 4,
            },
            headers=admin_headers,
        ).json()

        self.client.post(
            f"/api/v1/meal-plans/{plan['id']}/items",
            json={"meal_id": b_meal["id"], "meal_type": "breakfast"},
            headers=admin_headers,
        )
        self.client.post(
            f"/api/v1/meal-plans/{plan['id']}/items",
            json={"meal_id": l_meal["id"], "meal_type": "lunch"},
            headers=admin_headers,
        )

        # Register student
        self.client.post(
            "/api/v1/students/register",
            json={
                "registration_number": "24CS3001",
                "name": "Meera",
                "email": "meera@campus.edu",
                "department": "CSE",
                "year_of_study": 2,
                "password": "StudentPass123",
            },
        )
        s_token = self.client.post(
            "/api/v1/students/login",
            json={"email": "meera@campus.edu", "password": "StudentPass123"},
        ).json()["access_token"]
        return plan, {"Authorization": f"Bearer {s_token}"}

    def test_subscription_and_idempotent_schedule_generation(self):
        plan, s_headers = self._setup_catalog_and_admin()

        sub_resp = self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": plan["id"],
                "selected_meal_types": ["breakfast", "lunch"],
                "preferred_food_format": "ready_to_eat",
                "start_date": "2026-12-22",
            },
            headers=s_headers,
        )
        self.assertEqual(sub_resp.status_code, 201, sub_resp.text)
        sub = sub_resp.json()
        self.assertEqual(sub["end_date"], "2026-12-28")
        self.assertEqual(sub["total_price"], "980.00")

        schedules = self.client.get("/api/v1/schedules/me", headers=s_headers).json()
        self.assertEqual(len(schedules), 14)  # 7 days * 2 meals

        # Re-running schedule generation must be idempotent (0 new schedules created)
        regen_resp = self.client.post(
            f"/api/v1/subscriptions/{sub['id']}/generate-schedules",
            headers=s_headers,
        )
        self.assertEqual(regen_resp.status_code, 200)
        self.assertEqual(regen_resp.json()["created_count"], 0)
        self.assertEqual(regen_resp.json()["total_schedules"], 14)

    def test_flexible_subset_meal_plan_proration(self):
        plan, s_headers = self._setup_catalog_and_admin()

        sub_resp = self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": plan["id"],
                "selected_meal_types": ["lunch"],
                "preferred_food_format": "ready_to_eat",
                "start_date": "2026-12-22",
            },
            headers=s_headers,
        )
        self.assertEqual(sub_resp.status_code, 201, sub_resp.text)
        self.assertEqual(sub_resp.json()["total_price"], "490.00")

        schedules = self.client.get("/api/v1/schedules/me", headers=s_headers).json()
        self.assertEqual(len(schedules), 7)
        self.assertTrue(all(s["meal_type"] == "lunch" for s in schedules))
