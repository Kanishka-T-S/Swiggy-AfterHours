from datetime import date, datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from app.core.security import create_access_token, hash_password
from app.models.admin_audit_log import AdminAuditLog
from app.models.admin_user import AdminUser
from app.models.collection_token import MealCollectionToken
from app.models.feedback import MealFeedback
from app.models.meal import Meal
from app.models.meal_plan import MealPlan
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.vendor import Vendor
from app.models.wallet import StudentWallet, WalletTransaction
from tests.db_test_helper import DatabaseTestCase, patch_collection_clock

IST = ZoneInfo("Asia/Kolkata")


class AdminPortalTests(DatabaseTestCase):
    def _create_admin(
        self,
        email: str = "portal_admin@campus.edu",
        password: str = "AdminPass123!",
        is_active: bool = True,
    ) -> AdminUser:
        admin = AdminUser(
            name="Portal Admin",
            email=email,
            password_hash=hash_password(password),
            is_active=is_active,
        )
        self.db.add(admin)
        self.db.commit()
        self.db.refresh(admin)
        return admin

    def _login_admin(self, email: str, password: str) -> str:
        res = self.client.post(
            "/api/v1/admin/login",
            json={"email": email, "password": password},
        )
        self.assertEqual(res.status_code, 200, res.text)
        body = res.json()
        self.assertEqual(body["role"], "admin")
        return body["access_token"]

    def _create_student(
        self,
        reg: str,
        name: str,
        email: str,
        is_active: bool = True,
    ) -> Student:
        s = Student(
            registration_number=reg,
            name=name,
            email=email,
            department="CSE",
            year_of_study=3,
            password_hash=hash_password("StudentPass123!"),
            is_active=is_active,
        )
        self.db.add(s)
        self.db.commit()
        self.db.refresh(s)
        return s

    def _create_vendor(
        self,
        name: str,
        email: str,
        contact: str = "Manager",
        category: str = "South Indian",
        is_active: bool = True,
    ) -> Vendor:
        v = Vendor(
            name=name,
            contact_person=contact,
            email=email,
            phone="9876543210",
            food_category=category,
            password_hash=hash_password("VendorPass123!"),
            is_active=is_active,
        )
        self.db.add(v)
        self.db.commit()
        self.db.refresh(v)
        return v

    def _create_meal_plan(self, name: str = "Admin Test Plan") -> MealPlan:
        plan = MealPlan(
            name=name,
            description="Test plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["breakfast", "lunch", "dinner"],
            allowed_food_formats=["ready_to_eat", "ready_to_cook"],
            price=Decimal("700.00"),
            is_active=True,
        )
        self.db.add(plan)
        self.db.commit()
        self.db.refresh(plan)
        return plan

    def test_admin_auth_and_cross_role_isolation(self) -> None:
        self._create_admin(email="active_admin@campus.edu", is_active=True)
        self._create_admin(email="inactive_admin@campus.edu", is_active=False)
        student = self._create_student(
            reg="22ADM001", name="Stu One", email="stu_adm1@campus.edu"
        )
        vendor = self._create_vendor(
            name="Adm Test Vendor", email="ven_adm1@campus.edu"
        )

        # Unauthenticated
        self.assertEqual(self.client.get("/api/v1/admin/me").status_code, 401)
        self.assertEqual(
            self.client.get("/api/v1/admin/dashboard/summary").status_code, 401
        )

        # Invalid password
        bad_login = self.client.post(
            "/api/v1/admin/login",
            json={"email": "active_admin@campus.edu", "password": "WrongPassword"},
        )
        self.assertEqual(bad_login.status_code, 401)

        # Inactive admin
        inactive_login = self.client.post(
            "/api/v1/admin/login",
            json={"email": "inactive_admin@campus.edu", "password": "AdminPass123!"},
        )
        self.assertIn(inactive_login.status_code, (401, 403))

        # Valid admin login + /me
        admin_token = self._login_admin("active_admin@campus.edu", "AdminPass123!")
        me_res = self.client.get(
            "/api/v1/admin/me",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        self.assertEqual(me_res.status_code, 200)
        self.assertEqual(me_res.json()["email"], "active_admin@campus.edu")

        # Cross-role: student JWT cannot access admin endpoints
        student_token = create_access_token(
            subject=str(student.id), role="student"
        )
        self.assertEqual(
            self.client.get(
                "/api/v1/admin/dashboard/summary",
                headers={"Authorization": f"Bearer {student_token}"},
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.get(
                "/api/v1/admin/students",
                headers={"Authorization": f"Bearer {student_token}"},
            ).status_code,
            403,
        )

        # Cross-role: vendor JWT cannot access admin endpoints
        vendor_token = create_access_token(
            subject=str(vendor.id), role="vendor"
        )
        self.assertEqual(
            self.client.get(
                "/api/v1/admin/dashboard/summary",
                headers={"Authorization": f"Bearer {vendor_token}"},
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.get(
                "/api/v1/admin/vendors",
                headers={"Authorization": f"Bearer {vendor_token}"},
            ).status_code,
            403,
        )

        # Cross-role: admin JWT cannot access student/vendor-only endpoints
        self.assertEqual(
            self.client.get(
                "/api/v1/students/me",
                headers={"Authorization": f"Bearer {admin_token}"},
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.get(
                "/api/v1/vendors/me",
                headers={"Authorization": f"Bearer {admin_token}"},
            ).status_code,
            403,
        )

    def test_dashboard_summary_ist_counts(self) -> None:
        self._create_admin(email="dash_admin@campus.edu")
        token = self._login_admin("dash_admin@campus.edu", "AdminPass123!")
        headers = {"Authorization": f"Bearer {token}"}

        # Baseline summary before adding our test records
        base_res = self.client.get("/api/v1/admin/dashboard/summary", headers=headers)
        self.assertEqual(base_res.status_code, 200, base_res.text)
        base = base_res.json()
        today_ist = datetime.now(IST).date()
        self.assertEqual(base["campus_date_ist"], today_ist.isoformat())

        s1 = self._create_student("22DS001", "Dash Active", "dash1@campus.edu", True)
        s2 = self._create_student("22DS002", "Dash Inactive", "dash2@campus.edu", False)
        v1 = self._create_vendor("Dash V1", "dv1@campus.edu", is_active=True)
        v2 = self._create_vendor("Dash V2", "dv2@campus.edu", is_active=False)
        plan = self._create_meal_plan("Dash Plan")

        meal = Meal(
            vendor_id=v1.id,
            name="Dash Idli",
            description="Steamed idli",
            meal_type="breakfast",
            food_format="ready_to_eat",
            price=Decimal("40.00"),
            is_available=True,
        )
        self.db.add(meal)
        self.db.commit()
        self.db.refresh(meal)

        sub = Subscription(
            student_id=s1.id,
            meal_plan_id=plan.id,
            selected_meal_types=["breakfast", "lunch"],
            preferred_food_format="ready_to_eat",
            start_date=today_ist,
            end_date=today_ist + timedelta(days=6),
            total_price=Decimal("700.00"),
            status="active",
        )
        self.db.add(sub)
        self.db.commit()
        self.db.refresh(sub)

        # Today IST schedules: 1 scheduled, 1 collected, 1 cancelled, 1 missed
        # Plus 1 tomorrow scheduled (must NOT count in today_* metrics)
        now_ist = datetime.now(IST)
        schedules = [
            MealSchedule(
                subscription_id=sub.id,
                student_id=s1.id,
                meal_id=meal.id,
                vendor_id=v1.id,
                meal_type="breakfast",
                scheduled_date=today_ist,
                scheduled_datetime=datetime.combine(today_ist, time(8, 0), tzinfo=IST),
                cutoff_datetime=datetime.combine(today_ist, time(4, 0), tzinfo=IST),
                unit_price=Decimal("40.00"),
                status="scheduled",
            ),
            MealSchedule(
                subscription_id=sub.id,
                student_id=s1.id,
                meal_id=meal.id,
                vendor_id=v1.id,
                meal_type="lunch",
                scheduled_date=today_ist,
                scheduled_datetime=datetime.combine(today_ist, time(13, 0), tzinfo=IST),
                cutoff_datetime=datetime.combine(today_ist, time(9, 0), tzinfo=IST),
                unit_price=Decimal("40.00"),
                status="collected",
            ),
            MealSchedule(
                subscription_id=sub.id,
                student_id=s1.id,
                meal_id=meal.id,
                vendor_id=v1.id,
                meal_type="dinner",
                scheduled_date=today_ist,
                scheduled_datetime=datetime.combine(today_ist, time(20, 0), tzinfo=IST),
                cutoff_datetime=datetime.combine(today_ist, time(16, 0), tzinfo=IST),
                unit_price=Decimal("40.00"),
                status="cancelled",
            ),
            MealSchedule(
                subscription_id=sub.id,
                student_id=s2.id,
                meal_id=meal.id,
                vendor_id=v1.id,
                meal_type="snacks",
                scheduled_date=today_ist,
                scheduled_datetime=datetime.combine(today_ist, time(17, 0), tzinfo=IST),
                cutoff_datetime=datetime.combine(today_ist, time(13, 0), tzinfo=IST),
                unit_price=Decimal("40.00"),
                status="missed",
            ),
            MealSchedule(
                subscription_id=sub.id,
                student_id=s1.id,
                meal_id=meal.id,
                vendor_id=v1.id,
                meal_type="breakfast",
                scheduled_date=today_ist + timedelta(days=1),
                scheduled_datetime=datetime.combine(
                    today_ist + timedelta(days=1), time(8, 0), tzinfo=IST
                ),
                cutoff_datetime=datetime.combine(
                    today_ist + timedelta(days=1), time(4, 0), tzinfo=IST
                ),
                unit_price=Decimal("40.00"),
                status="scheduled",
            ),
        ]
        self.db.add_all(schedules)
        self.db.commit()

        res = self.client.get("/api/v1/admin/dashboard/summary", headers=headers)
        self.assertEqual(res.status_code, 200)
        data = res.json()

        self.assertEqual(data["total_students"], base["total_students"] + 2)
        self.assertEqual(data["active_students"], base["active_students"] + 1)
        self.assertEqual(data["inactive_students"], base["inactive_students"] + 1)
        self.assertEqual(data["total_vendors"], base["total_vendors"] + 2)
        self.assertEqual(data["active_vendors"], base["active_vendors"] + 1)
        self.assertEqual(data["inactive_vendors"], base["inactive_vendors"] + 1)
        self.assertEqual(
            data["active_subscriptions"], base["active_subscriptions"] + 1
        )
        self.assertEqual(
            data["today_scheduled_meals"], base["today_scheduled_meals"] + 1
        )
        self.assertEqual(
            data["today_collected_meals"], base["today_collected_meals"] + 1
        )
        self.assertEqual(
            data["today_pending_collections"], base["today_pending_collections"] + 1
        )
        self.assertEqual(
            data["today_cancelled_meals"], base["today_cancelled_meals"] + 1
        )
        self.assertEqual(data["today_missed_meals"], base["today_missed_meals"] + 1)
        self.assertTrue(len(data["recent_subscriptions"]) >= 1)
        self.assertTrue(len(data["recent_students"]) >= 2)
        self.assertTrue(len(data["recent_vendors"]) >= 2)

    def test_admin_student_management_and_audit_log(self) -> None:
        self._create_admin(email="stu_mgr@campus.edu")
        token = self._login_admin("stu_mgr@campus.edu", "AdminPass123!")
        headers = {"Authorization": f"Bearer {token}"}

        s1 = self._create_student(
            "22ST101", "Aarav Kumar", "aarav.test@campus.edu", True
        )
        s2 = self._create_student(
            "22ST102", "Bhavna Rao", "bhavna.test@campus.edu", False
        )
        plan = self._create_meal_plan("Student Mgmt Plan")
        today = date.today()
        sub = Subscription(
            student_id=s1.id,
            meal_plan_id=plan.id,
            selected_meal_types=["lunch"],
            preferred_food_format="ready_to_eat",
            start_date=today,
            end_date=today + timedelta(days=6),
            total_price=Decimal("400.00"),
            status="active",
        )
        wallet = StudentWallet(student_id=s1.id, balance=Decimal("150.00"))
        self.db.add_all([sub, wallet])
        self.db.commit()

        tx = WalletTransaction(
            wallet_id=wallet.id,
            student_id=s1.id,
            transaction_type="absence_credit",
            direction="credit",
            amount=Decimal("50.00"),
            balance_after=Decimal("150.00"),
            idempotency_key=f"test-credit-{s1.id}",
            description="Test credit",
        )
        self.db.add(tx)
        self.db.commit()

        # Search by name/reg/email
        r_search = self.client.get(
            "/api/v1/admin/students",
            params={"search": "22ST101"},
            headers=headers,
        )
        self.assertEqual(r_search.status_code, 200)
        self.assertEqual(r_search.json()["total"], 1)
        self.assertEqual(r_search.json()["items"][0]["active_subscription_count"], 1)
        self.assertEqual(
            r_search.json()["items"][0]["active_plan_name"], "Student Mgmt Plan"
        )

        # Filter by is_active & has_active_subscription
        r_inactive = self.client.get(
            "/api/v1/admin/students",
            params={"search": "bhavna.test", "is_active": False},
            headers=headers,
        )
        self.assertEqual(r_inactive.status_code, 200)
        self.assertEqual(r_inactive.json()["total"], 1)
        self.assertEqual(r_inactive.json()["items"][0]["id"], s2.id)

        r_has_sub = self.client.get(
            "/api/v1/admin/students",
            params={"search": "22ST10", "has_active_subscription": True},
            headers=headers,
        )
        self.assertEqual(r_has_sub.status_code, 200)
        self.assertEqual(r_has_sub.json()["total"], 1)

        # Pagination
        r_page = self.client.get(
            "/api/v1/admin/students",
            params={"search": "22ST10", "skip": 1, "limit": 1},
            headers=headers,
        )
        self.assertEqual(r_page.status_code, 200)
        self.assertEqual(r_page.json()["total"], 2)
        self.assertEqual(len(r_page.json()["items"]), 1)

        # Student detail
        r_detail = self.client.get(
            f"/api/v1/admin/students/{s1.id}", headers=headers
        )
        self.assertEqual(r_detail.status_code, 200)
        detail = r_detail.json()
        self.assertEqual(detail["student"]["id"], s1.id)
        self.assertEqual(Decimal(detail["wallet_balance"]), Decimal("150.00"))
        self.assertEqual(len(detail["subscriptions"]), 1)
        self.assertEqual(len(detail["recent_transactions"]), 1)

        # Deactivate student + verify audit log
        r_patch = self.client.patch(
            f"/api/v1/admin/students/{s1.id}/status",
            json={"is_active": False},
            headers=headers,
        )
        self.assertEqual(r_patch.status_code, 200)
        self.assertFalse(r_patch.json()["is_active"])

        r_logs = self.client.get("/api/v1/admin/audit/logs", headers=headers)
        self.assertEqual(r_logs.status_code, 200)
        matching = [
            log
            for log in r_logs.json()
            if log["target_type"] == "student"
            and log["target_id"] == s1.id
            and log["action"] == "student_status_updated"
        ]
        self.assertTrue(len(matching) >= 1)

    def test_admin_vendor_management_and_audit_log(self) -> None:
        self._create_admin(email="ven_mgr@campus.edu")
        token = self._login_admin("ven_mgr@campus.edu", "AdminPass123!")
        headers = {"Authorization": f"Bearer {token}"}

        v1 = self._create_vendor(
            name="Admin Tiffin Co",
            email="tiffin_adm@campus.edu",
            contact="Ravi",
            category="North Indian",
            is_active=True,
        )
        v2 = self._create_vendor(
            name="Admin Bakery Co",
            email="bakery_adm@campus.edu",
            contact="Meera",
            category="Bakery",
            is_active=False,
        )
        meal = Meal(
            vendor_id=v1.id,
            name="Paneer Thali",
            description="Full thali",
            meal_type="lunch",
            food_format="ready_to_eat",
            price=Decimal("90.00"),
            is_available=True,
        )
        s = self._create_student("22VN001", "Feedback Stu", "fb_vn@campus.edu")
        plan = self._create_meal_plan("Vendor Detail Plan")
        self.db.add(meal)
        self.db.commit()
        self.db.refresh(meal)

        today = date.today()
        sub = Subscription(
            student_id=s.id,
            meal_plan_id=plan.id,
            selected_meal_types=["lunch"],
            preferred_food_format="ready_to_eat",
            start_date=today,
            end_date=today + timedelta(days=6),
            total_price=Decimal("400.00"),
            status="active",
        )
        self.db.add(sub)
        self.db.commit()
        self.db.refresh(sub)

        sched = MealSchedule(
            subscription_id=sub.id,
            student_id=s.id,
            meal_id=meal.id,
            vendor_id=v1.id,
            meal_type="lunch",
            scheduled_date=today,
            scheduled_datetime=datetime.combine(today, time(13, 0), tzinfo=IST),
            cutoff_datetime=datetime.combine(today, time(9, 0), tzinfo=IST),
            unit_price=Decimal("90.00"),
            status="collected",
        )
        self.db.add(sched)
        self.db.commit()
        self.db.refresh(sched)

        fb = MealFeedback(
            student_id=s.id,
            meal_schedule_id=sched.id,
            meal_id=meal.id,
            vendor_id=v1.id,
            rating=5,
            comment="Great thali",
        )
        self.db.add(fb)
        self.db.commit()

        # Search & category filter
        r_list = self.client.get(
            "/api/v1/admin/vendors",
            params={"search": "Ravi", "food_category": "North"},
            headers=headers,
        )
        self.assertEqual(r_list.status_code, 200)
        self.assertEqual(r_list.json()["total"], 1)
        self.assertEqual(r_list.json()["items"][0]["id"], v1.id)
        self.assertEqual(r_list.json()["items"][0]["total_meals"], 1)
        self.assertEqual(r_list.json()["items"][0]["available_meals"], 1)

        # Inactive filter
        r_inactive = self.client.get(
            "/api/v1/admin/vendors",
            params={"search": "Admin", "is_active": False},
            headers=headers,
        )
        self.assertEqual(r_inactive.status_code, 200)
        self.assertEqual(r_inactive.json()["total"], 1)
        self.assertEqual(r_inactive.json()["items"][0]["id"], v2.id)

        # Detail
        r_detail = self.client.get(
            f"/api/v1/admin/vendors/{v1.id}", headers=headers
        )
        self.assertEqual(r_detail.status_code, 200)
        detail = r_detail.json()
        self.assertEqual(detail["vendor"]["id"], v1.id)
        self.assertEqual(len(detail["meals"]), 1)
        self.assertEqual(detail["feedback_count"], 1)
        self.assertEqual(detail["average_rating"], 5.0)

        # Status update + audit log
        r_patch = self.client.patch(
            f"/api/v1/admin/vendors/{v1.id}/status",
            json={"is_active": False},
            headers=headers,
        )
        self.assertEqual(r_patch.status_code, 200)
        self.assertFalse(r_patch.json()["is_active"])

        r_logs = self.client.get("/api/v1/admin/audit/logs", headers=headers)
        self.assertEqual(r_logs.status_code, 200)
        self.assertTrue(
            any(
                log["target_type"] == "vendor"
                and log["target_id"] == v1.id
                and log["action"] == "vendor_status_updated"
                for log in r_logs.json()
            )
        )

    def test_admin_subscription_management_and_transitions(self) -> None:
        self._create_admin(email="sub_mgr@campus.edu")
        token = self._login_admin("sub_mgr@campus.edu", "AdminPass123!")
        headers = {"Authorization": f"Bearer {token}"}

        s = self._create_student("22SB001", "Sub Student", "sub_stu@campus.edu")
        v = self._create_vendor("Sub Mgmt Vendor", "sub_mgmt_v@campus.edu")
        self.db.add_all(
            [
                Meal(
                    vendor_id=v.id,
                    name="Sub Mgmt Breakfast",
                    meal_type="breakfast",
                    food_format="ready_to_eat",
                    price=Decimal("40.00"),
                    is_available=True,
                ),
                Meal(
                    vendor_id=v.id,
                    name="Sub Mgmt Dinner",
                    meal_type="dinner",
                    food_format="ready_to_eat",
                    price=Decimal("80.00"),
                    is_available=True,
                ),
            ]
        )
        self.db.commit()
        plan = self._create_meal_plan("Sub Mgmt Plan")
        today = date.today()

        sub_active = Subscription(
            student_id=s.id,
            meal_plan_id=plan.id,
            selected_meal_types=["breakfast", "dinner"],
            preferred_food_format="ready_to_eat",
            start_date=today,
            end_date=today + timedelta(days=6),
            total_price=Decimal("600.00"),
            status="active",
        )
        sub_expired = Subscription(
            student_id=s.id,
            meal_plan_id=plan.id,
            selected_meal_types=["lunch"],
            preferred_food_format="ready_to_cook",
            start_date=today - timedelta(days=14),
            end_date=today - timedelta(days=8),
            total_price=Decimal("350.00"),
            status="expired",
        )
        self.db.add_all([sub_active, sub_expired])
        self.db.commit()
        self.db.refresh(sub_active)
        self.db.refresh(sub_expired)

        # Search by subscription ID
        r_id = self.client.get(
            "/api/v1/admin/subscriptions",
            params={"search": str(sub_active.id)},
            headers=headers,
        )
        self.assertEqual(r_id.status_code, 200)
        self.assertEqual(r_id.json()["total"], 1)
        self.assertEqual(r_id.json()["items"][0]["id"], sub_active.id)

        # Filter by meal_type & status
        r_mt = self.client.get(
            "/api/v1/admin/subscriptions",
            params={"search": "22SB001", "meal_type": "breakfast", "status": "active"},
            headers=headers,
        )
        self.assertEqual(r_mt.status_code, 200)
        self.assertEqual(r_mt.json()["total"], 1)

        # Detail
        r_detail = self.client.get(
            f"/api/v1/admin/subscriptions/{sub_active.id}", headers=headers
        )
        self.assertEqual(r_detail.status_code, 200)
        self.assertEqual(r_detail.json()["meal_plan_name"], "Sub Mgmt Plan")

        # Valid transitions: active -> paused -> active -> cancelled
        for target_status in ("paused", "active", "cancelled"):
            r_tr = self.client.patch(
                f"/api/v1/admin/subscriptions/{sub_active.id}/status",
                json={"status": target_status, "reason": "Admin test"},
                headers=headers,
            )
            self.assertEqual(r_tr.status_code, 200, r_tr.text)
            self.assertEqual(r_tr.json()["status"], target_status)

        # Verify NO wallet refund/credit was created by admin cancellation
        tx_count = (
            self.db.query(WalletTransaction)
            .filter(WalletTransaction.student_id == s.id)
            .count()
        )
        self.assertEqual(tx_count, 0)

        # Invalid transitions: cancelled -> active, expired -> active
        r_bad_cancel = self.client.patch(
            f"/api/v1/admin/subscriptions/{sub_active.id}/status",
            json={"status": "active"},
            headers=headers,
        )
        self.assertEqual(r_bad_cancel.status_code, 400)

        r_bad_exp = self.client.patch(
            f"/api/v1/admin/subscriptions/{sub_expired.id}/status",
            json={"status": "active"},
            headers=headers,
        )
        self.assertEqual(r_bad_exp.status_code, 400)

        # Verify audit log recorded transitions
        r_logs = self.client.get("/api/v1/admin/audit/logs", headers=headers)
        self.assertEqual(r_logs.status_code, 200)
        sub_logs = [
            log
            for log in r_logs.json()
            if log["target_type"] == "subscription"
            and log["target_id"] == sub_active.id
        ]
        self.assertEqual(len(sub_logs), 3)

    def test_qr_enforcement_on_paused_and_cancelled_subscriptions(self) -> None:
        self._create_admin(email="qr_admin@campus.edu")
        admin_token = self._login_admin("qr_admin@campus.edu", "AdminPass123!")
        admin_headers = {"Authorization": f"Bearer {admin_token}"}

        s = self._create_student("22QR001", "QR Student", "qr_stu@campus.edu")
        v = self._create_vendor("QR Kitchen", "qr_ven@campus.edu")
        plan = self._create_meal_plan("QR Enforcement Plan")

        student_token = create_access_token(subject=str(s.id), role="student")
        student_headers = {"Authorization": f"Bearer {student_token}"}
        vendor_token = create_access_token(subject=str(v.id), role="vendor")
        vendor_headers = {"Authorization": f"Bearer {vendor_token}"}

        meal = Meal(
            vendor_id=v.id,
            name="QR Dosa",
            description="Masala dosa",
            meal_type="lunch",
            food_format="ready_to_eat",
            price=Decimal("70.00"),
            is_available=True,
        )
        self.db.add(meal)
        self.db.commit()
        self.db.refresh(meal)

        today_ist = datetime.now(IST).date()
        future_date = today_ist + timedelta(days=2)
        sub = Subscription(
            student_id=s.id,
            meal_plan_id=plan.id,
            selected_meal_types=["lunch"],
            preferred_food_format="ready_to_eat",
            start_date=today_ist,
            end_date=today_ist + timedelta(days=6),
            total_price=Decimal("490.00"),
            status="active",
        )
        self.db.add(sub)
        self.db.commit()
        self.db.refresh(sub)

        sched_1 = MealSchedule(
            subscription_id=sub.id,
            student_id=s.id,
            meal_id=meal.id,
            vendor_id=v.id,
            meal_type="lunch",
            scheduled_date=future_date,
            scheduled_datetime=datetime.combine(future_date, time(13, 0), tzinfo=IST),
            cutoff_datetime=datetime.combine(future_date, time(9, 0), tzinfo=IST),
            unit_price=Decimal("70.00"),
            status="scheduled",
        )
        sched_2 = MealSchedule(
            subscription_id=sub.id,
            student_id=s.id,
            meal_id=meal.id,
            vendor_id=v.id,
            meal_type="dinner",
            scheduled_date=future_date + timedelta(days=1),
            scheduled_datetime=datetime.combine(
                future_date + timedelta(days=1), time(20, 0), tzinfo=IST
            ),
            cutoff_datetime=datetime.combine(
                future_date + timedelta(days=1), time(16, 0), tzinfo=IST
            ),
            unit_price=Decimal("70.00"),
            status="scheduled",
        )
        sched_collected = MealSchedule(
            subscription_id=sub.id,
            student_id=s.id,
            meal_id=meal.id,
            vendor_id=v.id,
            meal_type="breakfast",
            scheduled_date=today_ist,
            scheduled_datetime=datetime.combine(today_ist, time(8, 0), tzinfo=IST),
            cutoff_datetime=datetime.combine(today_ist, time(4, 0), tzinfo=IST),
            unit_price=Decimal("70.00"),
            status="collected",
        )
        self.db.add_all([sched_1, sched_2, sched_collected])
        self.db.commit()
        self.db.refresh(sched_1)
        self.db.refresh(sched_2)
        self.db.refresh(sched_collected)

        # 1. Active subscription allows QR token generation
        gen_res = self.client.post(
            "/api/v1/collections/tokens",
            json={"meal_schedule_id": sched_1.id},
            headers=student_headers,
        )
        self.assertEqual(gen_res.status_code, 201, gen_res.text)
        raw_token_1 = gen_res.json()["qr_token"]

        # 2. Pause subscription -> blocks token generation AND blocks verification
        pause_res = self.client.patch(
            f"/api/v1/admin/subscriptions/{sub.id}/status",
            json={"status": "paused", "reason": "Pause test"},
            headers=admin_headers,
        )
        self.assertEqual(pause_res.status_code, 200)

        gen_paused = self.client.post(
            "/api/v1/collections/tokens",
            json={"meal_schedule_id": sched_2.id},
            headers=student_headers,
        )
        self.assertEqual(gen_paused.status_code, 400)

        verify_paused = self.client.post(
            "/api/v1/collections/verify",
            json={"qr_token": raw_token_1},
            headers=vendor_headers,
        )
        self.assertEqual(verify_paused.status_code, 400)

        # Future schedules remain 'scheduled' while paused
        self.db.refresh(sched_1)
        self.assertEqual(sched_1.status, "scheduled")

        # 3. Resume subscription -> previously scheduled meal becomes collectible again
        resume_res = self.client.patch(
            f"/api/v1/admin/subscriptions/{sub.id}/status",
            json={"status": "active", "reason": "Resume test"},
            headers=admin_headers,
        )
        self.assertEqual(resume_res.status_code, 200)

        gen_res_2 = self.client.post(
            "/api/v1/collections/tokens",
            json={"meal_schedule_id": sched_2.id},
            headers=student_headers,
        )
        self.assertEqual(gen_res_2.status_code, 201)
        raw_token_2 = gen_res_2.json()["qr_token"]

        with patch_collection_clock(sched_1.scheduled_date, hour=8):
            verify_active = self.client.post(
                "/api/v1/collections/verify",
                json={"qr_token": raw_token_1},
                headers=vendor_headers,
            )
        self.assertEqual(verify_active.status_code, 200, verify_active.text)
        self.db.refresh(sched_1)
        self.assertEqual(sched_1.status, "collected")

        # 4. Cancel subscription -> cancels future scheduled meals, invalidates unused tokens,
        #    preserves collected schedules, and creates zero wallet transactions
        cancel_res = self.client.patch(
            f"/api/v1/admin/subscriptions/{sub.id}/status",
            json={"status": "cancelled", "reason": "Cancel test"},
            headers=admin_headers,
        )
        self.assertEqual(cancel_res.status_code, 200)

        self.db.refresh(sched_2)
        self.db.refresh(sched_collected)
        self.assertEqual(sched_2.status, "cancelled")
        self.assertEqual(sched_collected.status, "collected")

        gen_cancelled = self.client.post(
            "/api/v1/collections/tokens",
            json={"meal_schedule_id": sched_2.id},
            headers=student_headers,
        )
        self.assertEqual(gen_cancelled.status_code, 400)

        verify_cancelled_tok = self.client.post(
            "/api/v1/collections/verify",
            json={"qr_token": raw_token_2},
            headers=vendor_headers,
        )
        self.assertEqual(verify_cancelled_tok.status_code, 400)

        tx_count = (
            self.db.query(WalletTransaction)
            .filter(WalletTransaction.student_id == s.id)
            .count()
        )
        self.assertEqual(tx_count, 0)

    def test_resume_paused_subscription_overlap_protection(self) -> None:
        self._create_admin(email="resume_admin@campus.edu")
        admin_token = self._login_admin("resume_admin@campus.edu", "AdminPass123!")
        admin_headers = {"Authorization": f"Bearer {admin_token}"}

        s = self._create_student("22RS001", "Resume Stu", "resume_stu@campus.edu")
        v = self._create_vendor("Resume Vendor", "resume_v@campus.edu")
        self.db.add(
            Meal(
                vendor_id=v.id,
                name="Resume Lunch",
                meal_type="lunch",
                food_format="ready_to_eat",
                price=Decimal("70.00"),
                is_available=True,
            )
        )
        self.db.commit()
        plan = self._create_meal_plan("Resume Plan")
        today_ist = datetime.now(IST).date()

        sub_paused = Subscription(
            student_id=s.id,
            meal_plan_id=plan.id,
            selected_meal_types=["lunch"],
            preferred_food_format="ready_to_eat",
            start_date=today_ist + timedelta(days=1),
            end_date=today_ist + timedelta(days=7),
            total_price=Decimal("400.00"),
            status="paused",
        )
        sub_overlapping = Subscription(
            student_id=s.id,
            meal_plan_id=plan.id,
            selected_meal_types=["dinner"],
            preferred_food_format="ready_to_eat",
            start_date=today_ist + timedelta(days=5),
            end_date=today_ist + timedelta(days=11),
            total_price=Decimal("400.00"),
            status="active",
        )
        sub_non_overlapping = Subscription(
            student_id=s.id,
            meal_plan_id=plan.id,
            selected_meal_types=["lunch"],
            preferred_food_format="ready_to_eat",
            start_date=today_ist + timedelta(days=15),
            end_date=today_ist + timedelta(days=21),
            total_price=Decimal("400.00"),
            status="active",
        )
        self.db.add_all([sub_paused, sub_overlapping, sub_non_overlapping])
        self.db.commit()
        self.db.refresh(sub_paused)
        self.db.refresh(sub_overlapping)

        # Conflict on resume -> 409, remains paused, no audit log written
        conflict_res = self.client.patch(
            f"/api/v1/admin/subscriptions/{sub_paused.id}/status",
            json={"status": "active", "reason": "Should fail"},
            headers=admin_headers,
        )
        self.assertEqual(conflict_res.status_code, 409)
        self.db.refresh(sub_paused)
        self.assertEqual(sub_paused.status, "paused")

        failed_logs = (
            self.db.query(AdminAuditLog)
            .filter(
                AdminAuditLog.target_type == "subscription",
                AdminAuditLog.target_id == sub_paused.id,
            )
            .count()
        )
        self.assertEqual(failed_logs, 0)

        # Cancel overlapping active sub; non-overlapping sub_non_overlapping remains active
        cancel_res = self.client.patch(
            f"/api/v1/admin/subscriptions/{sub_overlapping.id}/status",
            json={"status": "cancelled"},
            headers=admin_headers,
        )
        self.assertEqual(cancel_res.status_code, 200)

        # Now resume succeeds
        ok_res = self.client.patch(
            f"/api/v1/admin/subscriptions/{sub_paused.id}/status",
            json={"status": "active", "reason": "Conflict cleared"},
            headers=admin_headers,
        )
        self.assertEqual(ok_res.status_code, 200, ok_res.text)
        self.assertEqual(ok_res.json()["status"], "active")

    def test_admin_register_security(self) -> None:
        active_admin = self._create_admin(
            email="reg_active@campus.edu", is_active=True
        )
        inactive_admin = self._create_admin(
            email="reg_inactive@campus.edu", is_active=False
        )
        student = self._create_student("22RG001", "Reg Stu", "reg_stu@campus.edu")
        vendor = self._create_vendor("Reg Vendor", "reg_ven@campus.edu")

        active_token = self._login_admin("reg_active@campus.edu", "AdminPass123!")
        # Unexpired JWT minted before/for an inactive admin
        inactive_token = create_access_token(
            subject=str(inactive_admin.id), role="admin"
        )
        student_token = create_access_token(subject=str(student.id), role="student")
        vendor_token = create_access_token(subject=str(vendor.id), role="vendor")

        # 1. Public registration without token rejected
        pub_res = self.client.post(
            "/api/v1/admin/register",
            json={
                "name": "Public Try",
                "email": "pub_try@campus.edu",
                "password": "Password123!",
            },
        )
        self.assertEqual(pub_res.status_code, 401)

        # 2. Inactive admin with unexpired JWT rejected (403)
        inact_res = self.client.post(
            "/api/v1/admin/register",
            json={
                "name": "Inactive Try",
                "email": "inact_try@campus.edu",
                "password": "Password123!",
            },
            headers={"Authorization": f"Bearer {inactive_token}"},
        )
        self.assertEqual(inact_res.status_code, 403)

        # 3. Student JWT rejected (403)
        stu_res = self.client.post(
            "/api/v1/admin/register",
            json={
                "name": "Student Try",
                "email": "stu_try@campus.edu",
                "password": "Password123!",
            },
            headers={"Authorization": f"Bearer {student_token}"},
        )
        self.assertEqual(stu_res.status_code, 403)

        # 4. Vendor JWT rejected (403)
        ven_res = self.client.post(
            "/api/v1/admin/register",
            json={
                "name": "Vendor Try",
                "email": "ven_try@campus.edu",
                "password": "Password123!",
            },
            headers={"Authorization": f"Bearer {vendor_token}"},
        )
        self.assertEqual(ven_res.status_code, 403)

        # 5. Active admin can register another admin (201)
        ok_res = self.client.post(
            "/api/v1/admin/register",
            json={
                "name": "Second Admin",
                "email": "second_admin@campus.edu",
                "password": "Password123!",
            },
            headers={"Authorization": f"Bearer {active_token}"},
        )
        self.assertEqual(ok_res.status_code, 201, ok_res.text)
        self.assertEqual(ok_res.json()["email"], "second_admin@campus.edu")
        self.assertNotIn("password_hash", ok_res.json())
        self.assertIsNotNone(active_admin.id)

    def test_admin_resume_overdue_and_valid_lifecycle_parity(self) -> None:
        self._create_admin(email="adm_parity@campus.edu")
        admin_token = self._login_admin("adm_parity@campus.edu", "AdminPass123!")
        admin_headers = {"Authorization": f"Bearer {admin_token}"}

        s1 = self._create_student("22PR001", "Parity Stu 1", "parity1@campus.edu")
        s2 = self._create_student("22PR002", "Parity Stu 2", "parity2@campus.edu")
        v = self._create_vendor("Parity Kitchen", "parity_ven@campus.edu")
        meal = Meal(
            vendor_id=v.id,
            name="Parity Meal",
            meal_type="lunch",
            food_format="ready_to_eat",
            price=Decimal("80.00"),
            is_available=True,
        )
        plan = MealPlan(
            vendor_id=v.id,
            name="Parity Max-1 Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["lunch"],
            allowed_food_formats=["ready_to_eat"],
            max_subscribers=1,
            price=Decimal("560.00"),
            is_published=True,
            is_active=True,
        )
        self.db.add_all([meal, plan])
        self.db.commit()
        self.db.refresh(meal)
        self.db.refresh(plan)

        from app.models.meal_plan import MealPlanItem

        self.db.add(
            MealPlanItem(meal_plan_id=plan.id, meal_id=meal.id, meal_type="lunch")
        )
        self.db.commit()

        today_ist = datetime.now(IST).date()

        # 1. Overdue paused subscription -> admin resume marks expired (persisted) & returns 400
        overdue_sub = Subscription(
            student_id=s1.id,
            vendor_id=v.id,
            meal_plan_id=plan.id,
            selected_meal_types=["lunch"],
            selected_weekdays=[0, 1, 2, 3, 4, 5, 6],
            preferred_food_format="ready_to_eat",
            start_date=today_ist - timedelta(days=10),
            end_date=today_ist - timedelta(days=4),
            total_price=Decimal("560.00"),
            status="paused",
            payment_status="not_required",
        )
        self.db.add(overdue_sub)
        self.db.commit()
        self.db.refresh(overdue_sub)

        overdue_sched = MealSchedule(
            subscription_id=overdue_sub.id,
            student_id=s1.id,
            meal_id=meal.id,
            vendor_id=v.id,
            meal_type="lunch",
            scheduled_date=today_ist - timedelta(days=5),
            scheduled_datetime=datetime.combine(
                today_ist - timedelta(days=5), time(12, 30), tzinfo=IST
            ),
            cutoff_datetime=datetime.combine(
                today_ist - timedelta(days=5), time(8, 30), tzinfo=IST
            ),
            unit_price=Decimal("80.00"),
            status="scheduled",
        )
        self.db.add(overdue_sched)
        self.db.commit()
        self.db.refresh(overdue_sched)

        tok_overdue = MealCollectionToken(
            meal_schedule_id=overdue_sched.id,
            student_id=s1.id,
            token_hash="overduehash" + ("0" * 53),
            is_used=False,
            expires_at=datetime.now(IST) + timedelta(hours=2),
        )
        self.db.add(tok_overdue)
        self.db.commit()

        res_overdue = self.client.patch(
            f"/api/v1/admin/subscriptions/{overdue_sub.id}/status",
            json={"status": "active", "reason": "Try resume overdue"},
            headers=admin_headers,
        )
        self.assertEqual(res_overdue.status_code, 400)

        self.db.refresh(overdue_sub)
        self.db.refresh(tok_overdue)
        self.assertEqual(overdue_sub.status, "expired")
        self.assertIsNotNone(overdue_sub.expired_at)
        self.assertLess(tok_overdue.expires_at, datetime.now(IST))

        # Cannot become active after expiration
        self.assertEqual(
            self.client.patch(
                f"/api/v1/admin/subscriptions/{overdue_sub.id}/status",
                json={"status": "active"},
                headers=admin_headers,
            ).status_code,
            400,
        )

        # 2. Valid paused subscription with past & future schedules + subscriber-limit check
        valid_sub = Subscription(
            student_id=s1.id,
            vendor_id=v.id,
            meal_plan_id=plan.id,
            selected_meal_types=["lunch"],
            selected_weekdays=[0, 1, 2, 3, 4, 5, 6],
            preferred_food_format="ready_to_eat",
            start_date=today_ist - timedelta(days=1),
            end_date=today_ist + timedelta(days=5),
            total_price=Decimal("560.00"),
            status="paused",
            paused_at=datetime.now(IST),
            payment_status="not_required",
        )
        blocking_sub = Subscription(
            student_id=s2.id,
            vendor_id=v.id,
            meal_plan_id=plan.id,
            selected_meal_types=["lunch"],
            selected_weekdays=[0, 1, 2, 3, 4, 5, 6],
            preferred_food_format="ready_to_eat",
            start_date=today_ist + timedelta(days=1),
            end_date=today_ist + timedelta(days=7),
            total_price=Decimal("560.00"),
            status="active",
            payment_status="not_required",
        )
        self.db.add_all([valid_sub, blocking_sub])
        self.db.commit()
        self.db.refresh(valid_sub)
        self.db.refresh(blocking_sub)

        past_sched = MealSchedule(
            subscription_id=valid_sub.id,
            student_id=s1.id,
            meal_id=meal.id,
            vendor_id=v.id,
            meal_type="lunch",
            scheduled_date=today_ist - timedelta(days=1),
            scheduled_datetime=datetime.combine(
                today_ist - timedelta(days=1), time(12, 30), tzinfo=IST
            ),
            cutoff_datetime=datetime.combine(
                today_ist - timedelta(days=1), time(8, 30), tzinfo=IST
            ),
            unit_price=Decimal("80.00"),
            status="scheduled",
        )
        future_sched = MealSchedule(
            subscription_id=valid_sub.id,
            student_id=s1.id,
            meal_id=meal.id,
            vendor_id=v.id,
            meal_type="lunch",
            scheduled_date=today_ist + timedelta(days=2),
            scheduled_datetime=datetime.combine(
                today_ist + timedelta(days=2), time(12, 30), tzinfo=IST
            ),
            cutoff_datetime=datetime.combine(
                today_ist + timedelta(days=2), time(8, 30), tzinfo=IST
            ),
            unit_price=Decimal("80.00"),
            status="scheduled",
        )
        self.db.add_all([past_sched, future_sched])
        self.db.commit()
        self.db.refresh(past_sched)
        self.db.refresh(future_sched)

        # Blocked by max_subscribers=1 while s2 is active
        self.assertEqual(
            self.client.patch(
                f"/api/v1/admin/subscriptions/{valid_sub.id}/status",
                json={"status": "active"},
                headers=admin_headers,
            ).status_code,
            409,
        )

        # Cancel s2 -> admin resume succeeds, cancels past_sched, keeps/regenerates future without duplicates
        self.assertEqual(
            self.client.patch(
                f"/api/v1/admin/subscriptions/{blocking_sub.id}/status",
                json={"status": "cancelled"},
                headers=admin_headers,
            ).status_code,
            200,
        )

        res_ok = self.client.patch(
            f"/api/v1/admin/subscriptions/{valid_sub.id}/status",
            json={"status": "active", "reason": "Parity resume"},
            headers=admin_headers,
        )
        self.assertEqual(res_ok.status_code, 200, res_ok.text)
        self.assertEqual(res_ok.json()["status"], "active")
        self.assertIsNone(res_ok.json()["paused_at"])

        self.db.refresh(past_sched)
        self.db.refresh(future_sched)
        self.assertEqual(past_sched.status, "cancelled")
        self.assertEqual(future_sched.status, "scheduled")

        # Today..end_date (6 days) + 1 cancelled past day = 7 total schedules, no duplicates
        total_scheds = (
            self.db.query(MealSchedule)
            .filter(MealSchedule.subscription_id == valid_sub.id)
            .count()
        )
        self.assertEqual(total_scheds, 7)
