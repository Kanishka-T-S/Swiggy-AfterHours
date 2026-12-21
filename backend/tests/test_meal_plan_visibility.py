from datetime import timedelta
from decimal import Decimal

from app.core.security import create_access_token
from app.models.admin_user import AdminUser
from app.models.meal_plan import MealPlan
from app.models.vendor import Vendor
from tests.db_test_helper import DatabaseTestCase


class TestMealPlanVisibility(DatabaseTestCase):
    def _seed_actors_and_plans(self):
        # Admin
        self.client.post(
            "/api/v1/admin/register",
            json={
                "name": "Visibility Admin",
                "email": "visadmin@campus.edu",
                "password": "AdminPass123",
            },
        )
        admin_token = self.client.post(
            "/api/v1/admin/login",
            json={"email": "visadmin@campus.edu", "password": "AdminPass123"},
        ).json()["access_token"]
        admin_headers = {"Authorization": f"Bearer {admin_token}"}

        # Vendor A & Vendor B
        v1 = self.client.post(
            "/api/v1/vendors/register",
            json={
                "name": "Vendor One",
                "contact_person": "One",
                "email": "v1@campus.edu",
                "phone": "9000000001",
                "food_category": "South Indian",
                "password": "VendorPass123",
            },
        ).json()
        v1_token = self.client.post(
            "/api/v1/vendors/login",
            json={"email": "v1@campus.edu", "password": "VendorPass123"},
        ).json()["access_token"]
        v1_headers = {"Authorization": f"Bearer {v1_token}"}

        v2 = self.client.post(
            "/api/v1/vendors/register",
            json={
                "name": "Vendor Two",
                "contact_person": "Two",
                "email": "v2@campus.edu",
                "phone": "9000000002",
                "food_category": "North Indian",
                "password": "VendorPass123",
            },
        ).json()
        v2_token = self.client.post(
            "/api/v1/vendors/login",
            json={"email": "v2@campus.edu", "password": "VendorPass123"},
        ).json()["access_token"]
        v2_headers = {"Authorization": f"Bearer {v2_token}"}

        # Student
        self.client.post(
            "/api/v1/students/register",
            json={
                "registration_number": "24CS9001",
                "name": "Vis Student",
                "email": "visstudent@campus.edu",
                "department": "CSE",
                "year_of_study": 2,
                "password": "StudentPass123",
            },
        )
        s_token = self.client.post(
            "/api/v1/students/login",
            json={"email": "visstudent@campus.edu", "password": "StudentPass123"},
        ).json()["access_token"]
        s_headers = {"Authorization": f"Bearer {s_token}"}

        # Seed plans directly for vendor ownership & visibility combinations
        public_plan = MealPlan(
            vendor_id=v1["id"],
            name="V1 Public Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["lunch"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("499.00"),
            is_active=True,
            is_published=True,
        )
        unpublished_plan = MealPlan(
            vendor_id=v1["id"],
            name="V1 Unpublished Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["lunch"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("499.00"),
            is_active=True,
            is_published=False,
        )
        inactive_plan = MealPlan(
            vendor_id=v1["id"],
            name="V1 Inactive Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["lunch"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("499.00"),
            is_active=False,
            is_published=True,
        )
        v2_unpublished_plan = MealPlan(
            vendor_id=v2["id"],
            name="V2 Unpublished Plan",
            duration_type="daily",
            duration_days=1,
            included_meal_types=["dinner"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("99.00"),
            is_active=True,
            is_published=False,
        )
        self.db.add_all(
            [public_plan, unpublished_plan, inactive_plan, v2_unpublished_plan]
        )
        self.db.commit()
        ids = {
            "public": public_plan.id,
            "unpublished": unpublished_plan.id,
            "inactive": inactive_plan.id,
            "v2_unpublished": v2_unpublished_plan.id,
        }

        return {
            "admin_headers": admin_headers,
            "v1_headers": v1_headers,
            "v2_headers": v2_headers,
            "student_headers": s_headers,
            "ids": ids,
        }

    def test_public_and_student_visibility_restrictions(self):
        ctx = self._seed_actors_and_plans()
        ids = ctx["ids"]

        for headers in (None, ctx["student_headers"]):
            # Listing: only active + published returned
            res = self.client.get("/api/v1/meal-plans", headers=headers)
            self.assertEqual(res.status_code, 200)
            returned_ids = {p["id"] for p in res.json()}
            self.assertEqual(returned_ids, {ids["public"]})

            # Query parameter ?is_active=false cannot bypass visibility
            bypass_res = self.client.get(
                "/api/v1/meal-plans?is_active=false", headers=headers
            )
            self.assertEqual(bypass_res.status_code, 200)
            self.assertEqual(bypass_res.json(), [])

            # Detail lookup: public plan works, unpublished/inactive return 404
            ok_detail = self.client.get(
                f"/api/v1/meal-plans/{ids['public']}", headers=headers
            )
            self.assertEqual(ok_detail.status_code, 200)

            for hidden_id in (ids["unpublished"], ids["inactive"], ids["v2_unpublished"]):
                hidden_detail = self.client.get(
                    f"/api/v1/meal-plans/{hidden_id}", headers=headers
                )
                self.assertEqual(hidden_detail.status_code, 404)

    def test_vendor_and_admin_visibility_boundaries(self):
        ctx = self._seed_actors_and_plans()
        ids = ctx["ids"]

        # Admin sees all plans (including unpublished & inactive)
        admin_list = self.client.get(
            "/api/v1/meal-plans", headers=ctx["admin_headers"]
        )
        self.assertEqual(admin_list.status_code, 200)
        self.assertEqual(
            {p["id"] for p in admin_list.json()},
            {
                ids["public"],
                ids["unpublished"],
                ids["inactive"],
                ids["v2_unpublished"],
            },
        )
        for pid in ids.values():
            res = self.client.get(
                f"/api/v1/meal-plans/{pid}", headers=ctx["admin_headers"]
            )
            self.assertEqual(res.status_code, 200)

        # Vendor 1 sees public + own unpublished/inactive, NOT Vendor 2's unpublished
        v1_list = self.client.get("/api/v1/meal-plans", headers=ctx["v1_headers"])
        self.assertEqual(v1_list.status_code, 200)
        self.assertEqual(
            {p["id"] for p in v1_list.json()},
            {ids["public"], ids["unpublished"], ids["inactive"]},
        )
        self.assertEqual(
            self.client.get(
                f"/api/v1/meal-plans/{ids['unpublished']}", headers=ctx["v1_headers"]
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.get(
                f"/api/v1/meal-plans/{ids['inactive']}", headers=ctx["v1_headers"]
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.get(
                f"/api/v1/meal-plans/{ids['v2_unpublished']}", headers=ctx["v1_headers"]
            ).status_code,
            404,
        )

        # Vendor 2 cannot see Vendor 1's unpublished/inactive plans even with ?is_active=false
        v2_inactive = self.client.get(
            "/api/v1/meal-plans?is_active=false", headers=ctx["v2_headers"]
        )
        self.assertEqual(v2_inactive.status_code, 200)
        self.assertEqual(v2_inactive.json(), [])
        self.assertEqual(
            self.client.get(
                f"/api/v1/meal-plans/{ids['unpublished']}", headers=ctx["v2_headers"]
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.get(
                f"/api/v1/meal-plans/{ids['inactive']}", headers=ctx["v2_headers"]
            ).status_code,
            404,
        )

    def test_invalid_and_expired_tokens_rejected_with_401(self):
        ctx = self._seed_actors_and_plans()
        public_id = ctx["ids"]["public"]

        expired_token = create_access_token(
            subject=1,
            role="student",
            expires_delta=timedelta(minutes=-5),
        )
        valid_token = create_access_token(subject=1, role="student")
        tampered_token = f"{valid_token[:-4]}XXXX"

        for bad_token in ("not-a-valid-jwt", tampered_token, expired_token):
            headers = {"Authorization": f"Bearer {bad_token}"}
            list_res = self.client.get("/api/v1/meal-plans", headers=headers)
            self.assertEqual(list_res.status_code, 401)

            detail_res = self.client.get(
                f"/api/v1/meal-plans/{public_id}", headers=headers
            )
            self.assertEqual(detail_res.status_code, 401)

    def test_inactive_vendor_and_admin_rejected_with_403(self):
        ctx = self._seed_actors_and_plans()
        public_id = ctx["ids"]["public"]

        vendor_one = self.db.query(Vendor).filter(Vendor.email == "v1@campus.edu").one()
        vendor_one.is_active = False
        admin_user = (
            self.db.query(AdminUser)
            .filter(AdminUser.email == "visadmin@campus.edu")
            .one()
        )
        admin_user.is_active = False
        self.db.commit()

        for headers in (ctx["v1_headers"], ctx["admin_headers"]):
            list_res = self.client.get("/api/v1/meal-plans", headers=headers)
            self.assertEqual(list_res.status_code, 403)

            detail_res = self.client.get(
                f"/api/v1/meal-plans/{public_id}", headers=headers
            )
            self.assertEqual(detail_res.status_code, 403)
