from datetime import datetime, time, timedelta
from decimal import Decimal

from app.core.config import IST
from app.core.security import create_access_token, hash_password
from app.models.collection_token import MealCollectionToken
from app.models.meal import Meal
from app.models.meal_plan import MealPlan
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.vendor import Vendor
from app.models.vendor_customer_note import VendorCustomerNote
from tests.db_test_helper import DatabaseTestCase


class TestVendorCRM(DatabaseTestCase):
    def _seed_crm_fixture(self):
        today_ist = datetime.now(IST).date()

        v1 = Vendor(
            name="CRM Kitchen 1",
            contact_person="Chef One",
            email="crmv1@campus.edu",
            phone="9200000001",
            food_category="South Indian",
            password_hash=hash_password("VendorPass123!"),
            is_active=True,
        )
        v2 = Vendor(
            name="CRM Kitchen 2",
            contact_person="Chef Two",
            email="crmv2@campus.edu",
            phone="9200000002",
            food_category="North Indian",
            password_hash=hash_password("VendorPass123!"),
            is_active=True,
        )
        self.db.add_all([v1, v2])
        self.db.flush()

        m1 = Meal(
            vendor_id=v1.id,
            name="Idli Sambar",
            meal_type="breakfast",
            food_format="ready_to_eat",
            price=Decimal("60.00"),
            is_available=True,
        )
        m2 = Meal(
            vendor_id=v2.id,
            name="Paneer Thali",
            meal_type="lunch",
            food_format="ready_to_eat",
            price=Decimal("100.00"),
            is_available=True,
        )
        self.db.add_all([m1, m2])
        self.db.flush()

        plan_v1_pub = MealPlan(
            vendor_id=v1.id,
            name="V1 Weekly Breakfast",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["breakfast"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("420.00"),
            is_active=True,
            is_published=True,
        )
        plan_v1_unpub = MealPlan(
            vendor_id=v1.id,
            name="V1 Unpublished Plan",
            duration_type="daily",
            duration_days=1,
            included_meal_types=["breakfast"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("60.00"),
            is_active=True,
            is_published=False,
        )
        plan_v1_expired_window = MealPlan(
            vendor_id=v1.id,
            name="V1 Ended Promo Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["breakfast"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("390.00"),
            valid_from=today_ist - timedelta(days=30),
            valid_until=today_ist - timedelta(days=1),
            is_active=True,
            is_published=True,
        )
        plan_v2_pub = MealPlan(
            vendor_id=v2.id,
            name="V2 Lunch Plan",
            duration_type="weekly",
            duration_days=7,
            included_meal_types=["lunch"],
            allowed_food_formats=["ready_to_eat"],
            price=Decimal("700.00"),
            is_active=True,
            is_published=True,
        )
        self.db.add_all([plan_v1_pub, plan_v1_unpub, plan_v1_expired_window, plan_v2_pub])
        self.db.flush()

        s1 = Student(
            registration_number="23BCE1001",
            name="Aarav Sharma",
            email="aarav.secret@campus.edu",
            department="CSE",
            year_of_study=2,
            password_hash=hash_password("StudentPass123!"),
            is_active=True,
        )
        s2 = Student(
            registration_number="23BCE1002",
            name="Bhavna Iyer",
            email="bhavna.secret@campus.edu",
            department="ECE",
            year_of_study=3,
            password_hash=hash_password("StudentPass123!"),
            is_active=True,
        )
        s3 = Student(
            registration_number="23BCE1003",
            name="Chirag Patel",
            email="chirag.secret@campus.edu",
            department="MECH",
            year_of_study=4,
            password_hash=hash_password("StudentPass123!"),
            is_active=True,
        )
        s4_v2_only = Student(
            registration_number="23BCE1004",
            name="Divya Nair",
            email="divya.secret@campus.edu",
            department="EEE",
            year_of_study=1,
            password_hash=hash_password("StudentPass123!"),
            is_active=True,
        )
        self.db.add_all([s1, s2, s3, s4_v2_only])
        self.db.flush()

        # s1 has 2 V1 subscriptions (old expired on unpublished plan + active expiring in 2 days)
        # AND 1 V2 subscription (to test cross-vendor isolation on shared students)
        sub_s1_old = Subscription(
            student_id=s1.id,
            vendor_id=v1.id,
            meal_plan_id=plan_v1_unpub.id,
            selected_meal_types=["breakfast"],
            selected_weekdays=[0, 1, 2, 3, 4],
            preferred_food_format="ready_to_eat",
            start_date=today_ist - timedelta(days=20),
            end_date=today_ist - timedelta(days=19),
            total_price=Decimal("60.00"),
            status="expired",
            payment_status="paid",
            expired_at=datetime.now(IST) - timedelta(days=18),
        )
        sub_s1_active = Subscription(
            student_id=s1.id,
            vendor_id=v1.id,
            meal_plan_id=plan_v1_pub.id,
            selected_meal_types=["breakfast"],
            selected_weekdays=[0, 1, 2, 3, 4, 5, 6],
            preferred_food_format="ready_to_eat",
            start_date=today_ist - timedelta(days=4),
            end_date=today_ist + timedelta(days=2),
            total_price=Decimal("420.00"),
            status="active",
            payment_status="paid",
        )
        sub_s1_v2 = Subscription(
            student_id=s1.id,
            vendor_id=v2.id,
            meal_plan_id=plan_v2_pub.id,
            selected_meal_types=["lunch"],
            selected_weekdays=[0, 1, 2, 3, 4],
            preferred_food_format="ready_to_eat",
            start_date=today_ist,
            end_date=today_ist + timedelta(days=6),
            total_price=Decimal("700.00"),
            status="active",
            payment_status="paid",
        )
        # s2 paused on V1
        sub_s2_paused = Subscription(
            student_id=s2.id,
            vendor_id=v1.id,
            meal_plan_id=plan_v1_pub.id,
            selected_meal_types=["breakfast"],
            selected_weekdays=[0, 1, 2, 3, 4],
            preferred_food_format="ready_to_eat",
            start_date=today_ist - timedelta(days=1),
            end_date=today_ist + timedelta(days=5),
            total_price=Decimal("420.00"),
            status="paused",
            payment_status="paid",
            paused_at=datetime.now(IST) - timedelta(hours=2),
        )
        # s3 pending_payment on V1 expired_window plan
        sub_s3_pending = Subscription(
            student_id=s3.id,
            vendor_id=v1.id,
            meal_plan_id=plan_v1_expired_window.id,
            selected_meal_types=["breakfast"],
            selected_weekdays=[0, 1, 2, 3, 4],
            preferred_food_format="ready_to_eat",
            start_date=today_ist,
            end_date=today_ist + timedelta(days=6),
            total_price=Decimal("390.00"),
            status="pending_payment",
            payment_status="pending",
        )
        # s4 only on V2
        sub_s4_v2 = Subscription(
            student_id=s4_v2_only.id,
            vendor_id=v2.id,
            meal_plan_id=plan_v2_pub.id,
            selected_meal_types=["lunch"],
            selected_weekdays=[0, 1, 2, 3, 4],
            preferred_food_format="ready_to_eat",
            start_date=today_ist,
            end_date=today_ist + timedelta(days=6),
            total_price=Decimal("700.00"),
            status="active",
            payment_status="paid",
        )
        self.db.add_all(
            [sub_s1_old, sub_s1_active, sub_s1_v2, sub_s2_paused, sub_s3_pending, sub_s4_v2]
        )
        self.db.flush()

        # Schedules for s1 on V1 (1 collected, 1 scheduled) and 1 on V2
        sched_dt_past = datetime.combine(today_ist - timedelta(days=1), time(8, 30), tzinfo=IST)
        sched_dt_today = datetime.combine(today_ist, time(8, 30), tzinfo=IST)
        sched_s1_v1_collected = MealSchedule(
            subscription_id=sub_s1_active.id,
            student_id=s1.id,
            meal_id=m1.id,
            vendor_id=v1.id,
            scheduled_date=today_ist - timedelta(days=1),
            meal_type="breakfast",
            scheduled_datetime=sched_dt_past,
            cutoff_datetime=sched_dt_past - timedelta(hours=2),
            unit_price=Decimal("60.00"),
            status="collected",
        )
        sched_s1_v1_scheduled = MealSchedule(
            subscription_id=sub_s1_active.id,
            student_id=s1.id,
            meal_id=m1.id,
            vendor_id=v1.id,
            scheduled_date=today_ist,
            meal_type="breakfast",
            scheduled_datetime=sched_dt_today,
            cutoff_datetime=sched_dt_today - timedelta(hours=2),
            unit_price=Decimal("60.00"),
            status="scheduled",
        )
        sched_s1_v2 = MealSchedule(
            subscription_id=sub_s1_v2.id,
            student_id=s1.id,
            meal_id=m2.id,
            vendor_id=v2.id,
            scheduled_date=today_ist,
            meal_type="lunch",
            scheduled_datetime=datetime.combine(today_ist, time(12, 30), tzinfo=IST),
            cutoff_datetime=datetime.combine(today_ist, time(10, 30), tzinfo=IST),
            unit_price=Decimal("100.00"),
            status="collected",
        )
        self.db.add_all([sched_s1_v1_collected, sched_s1_v1_scheduled, sched_s1_v2])
        self.db.flush()

        tok = MealCollectionToken(
            meal_schedule_id=sched_s1_v1_collected.id,
            student_id=s1.id,
            token_hash="crm_hash_1",
            expires_at=sched_dt_past + timedelta(hours=4),
            is_used=True,
            used_at=sched_dt_past + timedelta(minutes=15),
        )
        self.db.add(tok)

        note_v2 = VendorCustomerNote(
            vendor_id=v2.id,
            student_id=s1.id,
            subscription_id=sub_s1_v2.id,
            note_type="general",
            follow_up_status="open",
            note_text="V2 private note on s1",
        )
        self.db.add(note_v2)
        self.db.commit()

        v1_headers = {
            "Authorization": f"Bearer {create_access_token(str(v1.id), 'vendor')}"
        }
        v2_headers = {
            "Authorization": f"Bearer {create_access_token(str(v2.id), 'vendor')}"
        }
        s1_headers = {
            "Authorization": f"Bearer {create_access_token(str(s1.id), 'student')}"
        }

        return {
            "v1": v1,
            "v2": v2,
            "s1": s1,
            "s2": s2,
            "s3": s3,
            "s4_v2_only": s4_v2_only,
            "plan_v1_pub": plan_v1_pub,
            "plan_v1_unpub": plan_v1_unpub,
            "sub_s1_active": sub_s1_active,
            "sub_s1_old": sub_s1_old,
            "sub_s1_v2": sub_s1_v2,
            "sub_s3_pending": sub_s3_pending,
            "note_v2": note_v2,
            "v1_headers": v1_headers,
            "v2_headers": v2_headers,
            "s1_headers": s1_headers,
        }

    def test_auth_and_role_enforcement(self):
        fx = self._seed_crm_fixture()

        # Unauthenticated -> 401
        self.assertEqual(self.client.get("/api/v1/vendor-dashboard/customers").status_code, 401)
        self.assertEqual(
            self.client.get(f"/api/v1/vendor-dashboard/customers/{fx['s1'].id}").status_code,
            401,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/vendor-dashboard/customers/{fx['s1'].id}/notes",
                json={"note_text": "hello"},
            ).status_code,
            401,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/vendor-dashboard/customers/{fx['s1'].id}/notes/{fx['note_v2'].id}",
                json={"follow_up_status": "resolved"},
            ).status_code,
            401,
        )

        # Student JWT -> 403
        self.assertEqual(
            self.client.get(
                "/api/v1/vendor-dashboard/customers", headers=fx["s1_headers"]
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.get(
                f"/api/v1/vendor-dashboard/customers/{fx['s1'].id}",
                headers=fx["s1_headers"],
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/vendor-dashboard/customers/{fx['s1'].id}/notes",
                headers=fx["s1_headers"],
                json={"note_text": "hello"},
            ).status_code,
            403,
        )

    def test_directory_filtering_sorting_pagination_and_privacy(self):
        fx = self._seed_crm_fixture()

        res = self.client.get(
            "/api/v1/vendor-dashboard/customers", headers=fx["v1_headers"]
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        # V1 has s1, s2, s3 (not s4_v2_only)
        self.assertEqual(data["total"], 3)
        self.assertEqual(len(data["items"]), 3)
        # Urgency sort: active first (s1), then paused/pending
        self.assertEqual(data["items"][0]["student_id"], fx["s1"].id)
        self.assertEqual(data["items"][0]["total_subscriptions_count"], 2)
        self.assertEqual(data["items"][0]["active_subscriptions_count"], 1)
        self.assertEqual(data["items"][0]["collected_count"], 1)
        self.assertEqual(data["items"][0]["scheduled_count"], 1)
        self.assertEqual(data["items"][0]["days_until_expiry"], 2)
        # Privacy: no email or password_hash exposed
        for item in data["items"]:
            self.assertNotIn("email", item)
            self.assertNotIn("password_hash", item)

        # Search by name or reg number
        search_res = self.client.get(
            "/api/v1/vendor-dashboard/customers?search=23BCE1002",
            headers=fx["v1_headers"],
        )
        self.assertEqual(search_res.status_code, 200)
        self.assertEqual(search_res.json()["total"], 1)
        self.assertEqual(search_res.json()["items"][0]["student_id"], fx["s2"].id)

        # Segment filters
        exp_res = self.client.get(
            "/api/v1/vendor-dashboard/customers?segment=expiring_soon",
            headers=fx["v1_headers"],
        )
        self.assertEqual(exp_res.json()["total"], 1)
        self.assertEqual(exp_res.json()["items"][0]["student_id"], fx["s1"].id)

        paused_res = self.client.get(
            "/api/v1/vendor-dashboard/customers?segment=paused",
            headers=fx["v1_headers"],
        )
        self.assertEqual(paused_res.json()["total"], 1)
        self.assertEqual(paused_res.json()["items"][0]["student_id"], fx["s2"].id)

        pending_res = self.client.get(
            "/api/v1/vendor-dashboard/customers?segment=pending_payment",
            headers=fx["v1_headers"],
        )
        self.assertEqual(pending_res.json()["total"], 1)
        self.assertEqual(pending_res.json()["items"][0]["student_id"], fx["s3"].id)

        # Meal plan filter (s1 had an old sub on plan_v1_unpub)
        plan_res = self.client.get(
            f"/api/v1/vendor-dashboard/customers?meal_plan_id={fx['plan_v1_unpub'].id}",
            headers=fx["v1_headers"],
        )
        self.assertEqual(plan_res.json()["total"], 1)
        self.assertEqual(plan_res.json()["items"][0]["student_id"], fx["s1"].id)

        # Pagination + name sort
        page_res = self.client.get(
            "/api/v1/vendor-dashboard/customers?sort_by=name&skip=1&limit=1",
            headers=fx["v1_headers"],
        )
        self.assertEqual(page_res.status_code, 200)
        self.assertEqual(page_res.json()["total"], 3)
        self.assertEqual(len(page_res.json()["items"]), 1)
        self.assertEqual(page_res.json()["items"][0]["student_id"], fx["s2"].id)

    def test_customer_detail_isolation_and_renewal_eligibility(self):
        fx = self._seed_crm_fixture()

        # V1 cannot access s4 (V2-only student)
        not_found_res = self.client.get(
            f"/api/v1/vendor-dashboard/customers/{fx['s4_v2_only'].id}",
            headers=fx["v1_headers"],
        )
        self.assertEqual(not_found_res.status_code, 404)

        # V1 accesses s1: sees only V1 subs, V1 schedules, V1 notes (not V2's note_v2 or sub_s1_v2)
        detail_res = self.client.get(
            f"/api/v1/vendor-dashboard/customers/{fx['s1'].id}",
            headers=fx["v1_headers"],
        )
        self.assertEqual(detail_res.status_code, 200)
        detail = detail_res.json()

        self.assertNotIn("email", detail["student"])
        self.assertNotIn("password_hash", detail["student"])
        self.assertEqual(detail["student"]["registration_number"], "23BCE1001")

        sub_ids = {s["id"] for s in detail["subscriptions"]}
        self.assertEqual(sub_ids, {fx["sub_s1_active"].id, fx["sub_s1_old"].id})
        self.assertNotIn(fx["sub_s1_v2"].id, sub_ids)

        sub_by_id = {s["id"]: s for s in detail["subscriptions"]}
        self.assertTrue(sub_by_id[fx["sub_s1_active"].id]["is_renew_eligible"])
        self.assertIsNone(
            sub_by_id[fx["sub_s1_active"].id]["renewal_ineligible_reason"]
        )
        self.assertFalse(sub_by_id[fx["sub_s1_old"].id]["is_renew_eligible"])
        self.assertIn(
            "unpublished",
            sub_by_id[fx["sub_s1_old"].id]["renewal_ineligible_reason"].lower(),
        )

        # Only V1 schedules (2 items), collected_at populated on collected one
        self.assertEqual(detail["total_schedules"], 2)
        self.assertEqual(len(detail["schedules"]), 2)
        collected_scheds = [s for s in detail["schedules"] if s["status"] == "collected"]
        self.assertEqual(len(collected_scheds), 1)
        self.assertIsNotNone(collected_scheds[0]["collected_at"])

        # V2's private note on s1 is NOT visible to V1
        self.assertEqual(detail["notes"], [])

        # s3 pending_payment is not renew eligible
        s3_detail = self.client.get(
            f"/api/v1/vendor-dashboard/customers/{fx['s3'].id}",
            headers=fx["v1_headers"],
        ).json()
        self.assertFalse(s3_detail["subscriptions"][0]["is_renew_eligible"])

    def test_vendor_notes_crud_validation_and_isolation(self):
        fx = self._seed_crm_fixture()

        # Blank or oversized note rejected
        blank_res = self.client.post(
            f"/api/v1/vendor-dashboard/customers/{fx['s1'].id}/notes",
            headers=fx["v1_headers"],
            json={"note_text": "   ", "note_type": "general", "follow_up_status": "none"},
        )
        self.assertEqual(blank_res.status_code, 422)

        long_res = self.client.post(
            f"/api/v1/vendor-dashboard/customers/{fx['s1'].id}/notes",
            headers=fx["v1_headers"],
            json={"note_text": "x" * 1001},
        )
        self.assertEqual(long_res.status_code, 422)

        # Cannot link another vendor's subscription_id
        bad_sub_res = self.client.post(
            f"/api/v1/vendor-dashboard/customers/{fx['s1'].id}/notes",
            headers=fx["v1_headers"],
            json={
                "subscription_id": fx["sub_s1_v2"].id,
                "note_text": "Trying to link V2 sub",
            },
        )
        self.assertEqual(bad_sub_res.status_code, 404)

        # Create valid note
        create_res = self.client.post(
            f"/api/v1/vendor-dashboard/customers/{fx['s1'].id}/notes",
            headers=fx["v1_headers"],
            json={
                "subscription_id": fx["sub_s1_active"].id,
                "note_type": "renewal_followup",
                "follow_up_status": "open",
                "note_text": "Called student about renewal before expiry.",
            },
        )
        self.assertEqual(create_res.status_code, 201)
        note_id = create_res.json()["id"]

        # Directory reflects open_follow_up_notes_count = 1
        dir_res = self.client.get(
            "/api/v1/vendor-dashboard/customers?search=Aarav",
            headers=fx["v1_headers"],
        ).json()
        self.assertEqual(dir_res["items"][0]["open_follow_up_notes_count"], 1)
        self.assertIsNotNone(dir_res["items"][0]["latest_note_at"])

        # V2 cannot update V1's note
        cross_patch = self.client.patch(
            f"/api/v1/vendor-dashboard/customers/{fx['s1'].id}/notes/{note_id}",
            headers=fx["v2_headers"],
            json={"follow_up_status": "resolved"},
        )
        self.assertEqual(cross_patch.status_code, 404)

        # V1 updates note to resolved
        patch_res = self.client.patch(
            f"/api/v1/vendor-dashboard/customers/{fx['s1'].id}/notes/{note_id}",
            headers=fx["v1_headers"],
            json={
                "follow_up_status": "resolved",
                "note_text": "Student confirmed renewal.",
            },
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(patch_res.json()["follow_up_status"], "resolved")
        self.assertEqual(patch_res.json()["note_text"], "Student confirmed renewal.")

        # Directory reflects open_follow_up_notes_count = 0
        dir_after = self.client.get(
            "/api/v1/vendor-dashboard/customers?search=Aarav",
            headers=fx["v1_headers"],
        ).json()
        self.assertEqual(dir_after["items"][0]["open_follow_up_notes_count"], 0)
