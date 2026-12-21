from datetime import date, datetime, timedelta
from decimal import Decimal

from app.core.config import IST
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.services.absence_service import declare_absence
from tests.db_test_helper import DatabaseTestCase


class TestAbsencesAndWallet(DatabaseTestCase):
    def _setup_subscription(self):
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
                "name": "Campus Kitchen",
                "contact_person": "Vikram",
                "email": "kitchen@campus.edu",
                "phone": "9123456780",
                "food_category": "North Indian",
                "password": "VendorPass123",
            },
        )
        v_token = self.client.post(
            "/api/v1/vendors/login",
            json={"email": "kitchen@campus.edu", "password": "VendorPass123"},
        ).json()["access_token"]
        v_h = {"Authorization": f"Bearer {v_token}"}

        meal = self.client.post(
            "/api/v1/meals",
            json={
                "name": "Rajma Chawal",
                "meal_type": "lunch",
                "food_format": "ready_to_eat",
                "price": "100.00",
            },
            headers=v_h,
        ).json()

        plan = self.client.post(
            "/api/v1/meal-plans",
            json={
                "name": "Weekly Lunch",
                "duration_type": "weekly",
                "duration_days": 7,
                "included_meal_types": ["lunch"],
                "allowed_food_formats": ["ready_to_eat"],
                "price": "700.00",
                "absence_credit_percentage": "80.00",
                "cutoff_hours_before_meal": 4,
            },
            headers=admin_h,
        ).json()

        student = self.client.post(
            "/api/v1/students/register",
            json={
                "registration_number": "24CS4001",
                "name": "Kavya",
                "email": "kavya@campus.edu",
                "department": "IT",
                "year_of_study": 3,
                "password": "StudentPass123",
            },
        ).json()
        s_token = self.client.post(
            "/api/v1/students/login",
            json={"email": "kavya@campus.edu", "password": "StudentPass123"},
        ).json()["access_token"]
        s_h = {"Authorization": f"Bearer {s_token}"}

        # Start date 5 days in the future so cutoff has not passed
        future_start = (date.today() + timedelta(days=5)).isoformat()
        self.client.post(
            "/api/v1/subscriptions",
            json={
                "meal_plan_id": plan["id"],
                "selected_meal_types": ["lunch"],
                "preferred_food_format": "ready_to_eat",
                "start_date": future_start,
            },
            headers=s_h,
        )
        schedules = self.client.get("/api/v1/schedules/me", headers=s_h).json()
        return student, meal, schedules, s_h, admin_h

    def test_absence_before_cutoff_credits_wallet_once(self):
        _, _, schedules, s_h, _ = self._setup_subscription()
        schedule_id = schedules[0]["id"]

        absence_resp = self.client.post(
            "/api/v1/absences",
            json={"meal_schedule_id": schedule_id, "reason": "Hackathon"},
            headers=s_h,
        )
        self.assertEqual(absence_resp.status_code, 201, absence_resp.text)
        absence = absence_resp.json()
        self.assertEqual(absence["credit_amount"], "80.00")

        # Duplicate absence must be rejected
        dup_resp = self.client.post(
            "/api/v1/absences",
            json={"meal_schedule_id": schedule_id, "reason": "Again"},
            headers=s_h,
        )
        self.assertEqual(dup_resp.status_code, 409)

        # Wallet balance and ledger consistency
        wallet = self.client.get("/api/v1/wallet/me", headers=s_h).json()
        self.assertEqual(wallet["balance"], "80.00")
        txs = self.client.get("/api/v1/wallet/me/transactions", headers=s_h).json()
        self.assertEqual(len(txs), 1)
        self.assertEqual(txs[0]["transaction_type"], "absence_credit")
        self.assertEqual(txs[0]["balance_after"], "80.00")

    def test_absence_after_cutoff_rejected(self):
        student_data, _, schedules, _, _ = self._setup_subscription()
        schedule = self.db.get(MealSchedule, schedules[0]["id"])
        student = self.db.get(Student, student_data["id"])
        after_cutoff = schedule.cutoff_datetime + timedelta(minutes=5)

        with self.assertRaises(Exception) as ctx:
            declare_absence(
                self.db,
                student=student,
                meal_schedule_id=schedule.id,
                reason="Too late",
                declared_at=after_cutoff,
            )
        self.assertEqual(ctx.exception.status_code, 400)

    def test_wallet_debit_and_insufficient_balance(self):
        _, meal, schedules, s_h, admin_h = self._setup_subscription()
        # Credit 80.00 via absence
        self.client.post(
            "/api/v1/absences",
            json={"meal_schedule_id": schedules[0]["id"]},
            headers=s_h,
        )
        # Meal price is 100.00 -> insufficient balance
        fail_redeem = self.client.post(
            "/api/v1/wallet/me/redeem",
            json={"meal_id": meal["id"]},
            headers=s_h,
        )
        self.assertEqual(fail_redeem.status_code, 400)

        # Credit another 80.00 via second absence -> balance 160.00
        self.client.post(
            "/api/v1/absences",
            json={"meal_schedule_id": schedules[1]["id"]},
            headers=s_h,
        )
        ok_redeem = self.client.post(
            "/api/v1/wallet/me/redeem",
            json={"meal_id": meal["id"], "idempotency_key": "redeem-test-1"},
            headers=s_h,
        )
        self.assertEqual(ok_redeem.status_code, 201, ok_redeem.text)
        self.assertEqual(ok_redeem.json()["balance_after"], "60.00")

        wallet = self.client.get("/api/v1/wallet/me", headers=s_h).json()
        self.assertEqual(wallet["balance"], "60.00")
