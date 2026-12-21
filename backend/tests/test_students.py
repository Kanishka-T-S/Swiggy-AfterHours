from tests.db_test_helper import DatabaseTestCase


class TestStudentFoundation(DatabaseTestCase):
    def _register_payload(
        self,
        reg_no: str = "24CS1001",
        email: str = "ananya@campus.edu",
        name: str = "Ananya Sharma",
        department: str = "Computer Science",
        year: int = 2,
        password: str = "StrongPass123",
    ) -> dict:
        return {
            "registration_number": reg_no,
            "name": name,
            "email": email,
            "department": department,
            "year_of_study": year,
            "password": password,
        }

    def test_student_registration_success(self):
        resp = self.client.post("/api/v1/students/register", json=self._register_payload())
        self.assertEqual(resp.status_code, 201, resp.text)
        data = resp.json()
        self.assertEqual(data["registration_number"], "24CS1001")
        self.assertEqual(data["email"], "ananya@campus.edu")
        self.assertTrue(data["is_active"])
        self.assertNotIn("password_hash", data)
        self.assertNotIn("password", data)

    def test_duplicate_student_prevention(self):
        first = self.client.post("/api/v1/students/register", json=self._register_payload())
        self.assertEqual(first.status_code, 201)

        dup_reg = self.client.post(
            "/api/v1/students/register",
            json=self._register_payload(email="other@campus.edu"),
        )
        self.assertEqual(dup_reg.status_code, 409)

        dup_email = self.client.post(
            "/api/v1/students/register",
            json=self._register_payload(reg_no="24CS1002"),
        )
        self.assertEqual(dup_email.status_code, 409)

    def test_student_login_and_profile_apis(self):
        self.client.post("/api/v1/students/register", json=self._register_payload())

        login_resp = self.client.post(
            "/api/v1/students/login",
            json={"email": "ananya@campus.edu", "password": "StrongPass123"},
        )
        self.assertEqual(login_resp.status_code, 200, login_resp.text)
        token_data = login_resp.json()
        self.assertEqual(token_data["role"], "student")
        headers = {"Authorization": f"Bearer {token_data['access_token']}"}

        me_resp = self.client.get("/api/v1/students/me", headers=headers)
        self.assertEqual(me_resp.status_code, 200)
        self.assertEqual(me_resp.json()["name"], "Ananya Sharma")

        patch_resp = self.client.patch(
            "/api/v1/students/me",
            json={"department": "AI & Data Science", "year_of_study": 3},
            headers=headers,
        )
        self.assertEqual(patch_resp.status_code, 200)
        self.assertEqual(patch_resp.json()["department"], "AI & Data Science")
        self.assertEqual(patch_resp.json()["year_of_study"], 3)

    def test_student_ownership_and_unauthenticated_access(self):
        unauth = self.client.get("/api/v1/students/me")
        self.assertEqual(unauth.status_code, 401)

        s1 = self.client.post(
            "/api/v1/students/register",
            json=self._register_payload(reg_no="24CS1010", email="s1@campus.edu"),
        ).json()
        s2 = self.client.post(
            "/api/v1/students/register",
            json=self._register_payload(reg_no="24CS1011", email="s2@campus.edu"),
        ).json()

        login_s1 = self.client.post(
            "/api/v1/students/login",
            json={"email": "s1@campus.edu", "password": "StrongPass123"},
        ).json()
        headers = {"Authorization": f"Bearer {login_s1['access_token']}"}

        own_resp = self.client.get(f"/api/v1/students/{s1['id']}", headers=headers)
        self.assertEqual(own_resp.status_code, 200)

        other_resp = self.client.get(f"/api/v1/students/{s2['id']}", headers=headers)
        self.assertEqual(other_resp.status_code, 403)
