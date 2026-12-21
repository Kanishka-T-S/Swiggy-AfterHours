from datetime import date, datetime, timedelta

from app.core.config import IST
from tests.db_test_helper import DatabaseTestCase, patch_collection_clock


class TestPhase1FIntegration(DatabaseTestCase):
    def _bootstrap(self):
        self.client.post(
            "/api/v1/admin/register",
            json={
                "name": "Super Admin",
                "email": "admin@campus.edu",
                "password": "AdminPass123",
            },
        )
        admin_token = self.client.post(
            "/api/v1/admin/login",
            json={"email": "admin@campus.edu", "password": "AdminPass123"},
        ).json()["access_token"]
        admin_h = {"Authorization": f"Bearer {admin_token}"}

        vendor = self.client.post(
            "/api/v1/vendors/register",
            json={
                "name": "Campus Bowls",
                "contact_person": "Asha",
                "email": "bowls@campus.edu",
                "phone": "9000111222",
                "food_category": "Healthy",
                "password": "VendorPass123",
            },
        ).json()
        v_token = self.client.post(
            "/api/v1/vendors/login",
            json={"email": "bowls@campus.edu", "password": "VendorPass123"},
        ).json()["access_token"]
        v_h = {"Authorization": f"Bearer {v_token}"}

        meal = self.client.post(
            "/api/v1/meals",
            json={
                "name": "Quinoa Salad",
                "meal_type": "lunch",
                "food_format": "ready_to_eat",
                "price": "120.00",
                "calories": 410,
                "protein_grams": "16.00",
            },
            headers=v_h,
        ).json()

        plan = self.client.post(
            "/api/v1/meal-plans",
            json={
                "name": "2-Day Lunch",
                "duration_type": "custom",
                "duration_days": 2,
                "included_meal_types": ["lunch"],
                "allowed_food_formats": ["ready_to_eat"],
                "price": "240.00",
            },
            headers=admin_h,
        ).json()

        self.client.post(
            "/api/v1/students/register",
            json={
                "registration_number": "24CS6001",
                "name": "Nikhil",
                "email": "nikhil@campus.edu",
                "department": "CSE",
                "year_of_study": 2,
                "password": "StudentPass123",
            },
        )
        s_token = self.client.post(
            "/api/v1/students/login",
            json={"email": "nikhil@campus.edu", "password": "StudentPass123"},
        ).json()["access_token"]
        s_h = {"Authorization": f"Bearer {s_token}"}

        target_date = datetime.now(IST).date() + timedelta(days=1)
        self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": plan["id"],
                "selected_meal_types": ["lunch"],
                "preferred_food_format": "ready_to_eat",
                "start_date": target_date.isoformat(),
            },
            headers=s_h,
        )
        schedules = self.client.get("/api/v1/schedules/me", headers=s_h).json()
        return admin_h, v_h, s_h, vendor, meal, schedules, target_date

    def test_voting_feedback_dashboards_and_delivery_batches(self):
        admin_h, v_h, s_h, vendor, meal, schedules, target_date = self._bootstrap()

        # 1. Menu Voting & Duplicate Vote Prevention
        deadline = (datetime.now(IST) + timedelta(days=2)).isoformat()
        poll = self.client.post(
            "/api/v1/polls",
            json={
                "title": "Next Week Lunch Poll",
                "week_start_date": (target_date + timedelta(days=7)).isoformat(),
                "voting_deadline": deadline,
                "options": [
                    {"option_name": "Quinoa Salad", "meal_type": "lunch", "meal_id": meal["id"]},
                    {"option_name": "Chole Bhature", "meal_type": "lunch"},
                ],
            },
            headers=admin_h,
        ).json()

        opt_id = poll["options"][0]["id"]
        vote_resp = self.client.post(
            f"/api/v1/polls/{poll['id']}/vote",
            json={"option_id": opt_id},
            headers=s_h,
        )
        self.assertEqual(vote_resp.status_code, 201, vote_resp.text)

        dup_vote = self.client.post(
            f"/api/v1/polls/{poll['id']}/vote",
            json={"option_id": opt_id},
            headers=s_h,
        )
        self.assertEqual(dup_vote.status_code, 409)

        # 2. Pickup Point & Delivery Batch Generation
        pickup = self.client.post(
            "/api/v1/delivery/pickup-points",
            json={
                "name": "Main Academic Block Hub",
                "location_description": "Ground floor foyer near Block A",
                "campus_zone": "Central Campus",
            },
            headers=admin_h,
        ).json()

        batch_resp = self.client.post(
            "/api/v1/delivery/batches/generate",
            json={
                "vendor_id": vendor["id"],
                "pickup_point_id": pickup["id"],
                "delivery_date": target_date.isoformat(),
                "meal_type": "lunch",
            },
            headers=v_h,
        )
        self.assertEqual(batch_resp.status_code, 201, batch_resp.text)
        batch = batch_resp.json()
        self.assertEqual(batch["item_count"], 1)

        # 3. Collect Meal via QR, then Submit Feedback
        raw_token = self.client.post(
            "/api/v1/collections/tokens",
            json={"meal_schedule_id": schedules[0]["id"]},
            headers=s_h,
        ).json()["qr_token"]
        with patch_collection_clock(target_date, hour=13):
            self.client.post(
                "/api/v1/collections/verify",
                json={"qr_token": raw_token},
                headers=v_h,
            )

        fb_resp = self.client.post(
            "/api/v1/feedback",
            json={
                "meal_schedule_id": schedules[0]["id"],
                "rating": 5,
                "comment": "Fresh and tasty!",
                "quality_issue_reported": False,
            },
            headers=s_h,
        )
        self.assertEqual(fb_resp.status_code, 201, fb_resp.text)

        # 4. Vendor Dashboard (data isolated) & Admin Dashboard
        v_dash = self.client.get(
            "/api/v1/vendor-dashboard/summary", headers=v_h
        ).json()
        self.assertEqual(v_dash["total_collected"], 1)
        self.assertEqual(v_dash["total_scheduled"], 1)
        self.assertEqual(v_dash["average_rating"], 5.0)

        a_dash = self.client.get("/api/v1/admin/dashboard", headers=admin_h).json()
        self.assertEqual(a_dash["student_count"], 1)
        self.assertEqual(a_dash["vendor_count"], 1)
        self.assertEqual(a_dash["collected_meals"], 1)
        self.assertEqual(a_dash["poll_results"][0]["total_votes"], 1)

        # 5. Existing Restaurant Endpoint still works
        rest_resp = self.client.get("/restaurants/available")
        self.assertEqual(rest_resp.status_code, 200)
