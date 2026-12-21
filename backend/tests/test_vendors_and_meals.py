from tests.db_test_helper import DatabaseTestCase


class TestVendorsAndMeals(DatabaseTestCase):
    def _register_vendor(self, name: str, email: str) -> dict:
        resp = self.client.post(
            "/api/v1/vendors/register",
            json={
                "name": name,
                "contact_person": "Chef Ramesh",
                "email": email,
                "phone": "9876543210",
                "food_category": "South Indian",
                "password": "VendorPass123",
            },
        )
        self.assertEqual(resp.status_code, 201, resp.text)
        return resp.json()

    def _login_vendor(self, email: str) -> dict:
        resp = self.client.post(
            "/api/v1/vendors/login",
            json={"email": email, "password": "VendorPass123"},
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        return {"Authorization": f"Bearer {resp.json()['access_token']}"}

    def test_vendor_creation_and_meal_catalog(self):
        vendor = self._register_vendor("Campus Tiffins", "tiffins@campus.edu")
        headers = self._login_vendor("tiffins@campus.edu")

        meal_resp = self.client.post(
            "/api/v1/meals",
            json={
                "name": "Masala Dosa",
                "description": "Crispy dosa with sambar and chutney",
                "meal_type": "breakfast",
                "food_format": "ready_to_eat",
                "price": "65.00",
                "calories": 380,
                "protein_grams": "9.50",
            },
            headers=headers,
        )
        self.assertEqual(meal_resp.status_code, 201, meal_resp.text)
        meal = meal_resp.json()
        self.assertEqual(meal["vendor_id"], vendor["id"])
        self.assertEqual(meal["food_format"], "ready_to_eat")
        self.assertEqual(meal["price"], "65.00")

        list_resp = self.client.get("/api/v1/meals?meal_type=breakfast")
        self.assertEqual(list_resp.status_code, 200)
        self.assertEqual(len(list_resp.json()), 1)

    def test_vendor_data_isolation_and_rbac(self):
        self._register_vendor("Vendor One", "v1@campus.edu")
        self._register_vendor("Vendor Two", "v2@campus.edu")
        h1 = self._login_vendor("v1@campus.edu")
        h2 = self._login_vendor("v2@campus.edu")

        meal_id = self.client.post(
            "/api/v1/meals",
            json={
                "name": "Paneer Wrap",
                "meal_type": "lunch",
                "food_format": "ready_to_eat",
                "price": "110.00",
            },
            headers=h1,
        ).json()["id"]

        # Vendor Two cannot modify Vendor One's meal
        forbidden = self.client.patch(
            f"/api/v1/meals/{meal_id}",
            json={"price": "120.00"},
            headers=h2,
        )
        self.assertEqual(forbidden.status_code, 403)

        # Student cannot create a meal
        self.client.post(
            "/api/v1/students/register",
            json={
                "registration_number": "24CS2001",
                "name": "Rohan",
                "email": "rohan@campus.edu",
                "department": "ECE",
                "year_of_study": 1,
                "password": "StudentPass123",
            },
        )
        s_token = self.client.post(
            "/api/v1/students/login",
            json={"email": "rohan@campus.edu", "password": "StudentPass123"},
        ).json()["access_token"]
        student_forbidden = self.client.post(
            "/api/v1/meals",
            json={
                "name": "Unauthorized Meal",
                "meal_type": "dinner",
                "food_format": "ready_to_cook",
                "price": "90.00",
            },
            headers={"Authorization": f"Bearer {s_token}"},
        )
        self.assertEqual(student_forbidden.status_code, 403)
