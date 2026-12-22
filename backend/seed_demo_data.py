"""Idempotent local demo-data seed script for Swiggy Campus Food Wallet.

Populates realistic campus vendors, meals, meal plans, and meal-plan items
without dropping, truncating, or overwriting existing student, admin, or
vendor records.

Usage (from repository root or backend/):
    cd backend
    python seed_demo_data.py
"""

from datetime import datetime, timedelta
from decimal import Decimal
import os

from sqlalchemy import select

from app.core.config import IST
from app.core.security import hash_password
from app.database import SessionLocal
from app.models.meal import Meal
from app.models.meal_plan import MealPlan, MealPlanItem
from app.models.vendor import Vendor
from app.schemas.meal_plan import MealPlanCreateRequest

DEFAULT_DEMO_VENDOR_PASSWORD = os.getenv("DEMO_VENDOR_PASSWORD", "VendorDemo123!")

DEMO_VENDORS = [
    {
        "name": "Campus Breakfast Corner",
        "contact_person": "Aarav Nair",
        "email": "breakfast.corner@campus.edu",
        "phone": "9876543210",
        "food_category": "South Indian & Breakfast",
    },
    {
        "name": "Fresh Meals Hub",
        "contact_person": "Priya Sharma",
        "email": "fresh.meals@campus.edu",
        "phone": "9876543211",
        "food_category": "North & South Indian Thalis",
    },
    {
        "name": "Evening Bites",
        "contact_person": "Rohan Verma",
        "email": "evening.bites@campus.edu",
        "phone": "9876543212",
        "food_category": "Healthy Bowls & Dinner",
    },
]

DEMO_MEALS_BY_VENDOR = {
    "breakfast.corner@campus.edu": [
        {
            "name": "Masala Dosa & Sambar",
            "description": "Veg. Crisp fermented dosa served with hot lentil sambar and coconut chutney.",
            "meal_type": "breakfast",
            "food_format": "ready_to_eat",
            "price": Decimal("65.00"),
            "calories": 420,
            "protein_grams": Decimal("12.00"),
            "is_available": True,
        },
        {
            "name": "High-Protein Egg Bhurji Toast",
            "description": "Non-Veg. Spiced scrambled eggs with multigrain toast and herb butter.",
            "meal_type": "breakfast",
            "food_format": "ready_to_eat",
            "price": Decimal("85.00"),
            "calories": 480,
            "protein_grams": Decimal("24.00"),
            "is_available": True,
        },
        {
            "name": "Idli Vada Combo",
            "description": "Veg. Three steamed rice idlis and one medu vada with twin chutneys.",
            "meal_type": "breakfast",
            "food_format": "ready_to_eat",
            "price": Decimal("55.00"),
            "calories": 360,
            "protein_grams": Decimal("10.00"),
            "is_available": True,
        },
        {
            "name": "Overnight Oats & Chia Kit",
            "description": "Veg. Portion-packed rolled oats, chia seeds, and dry fruits ready to mix.",
            "meal_type": "breakfast",
            "food_format": "ready_to_cook",
            "price": Decimal("70.00"),
            "calories": 340,
            "protein_grams": Decimal("14.00"),
            "is_available": True,
        },
    ],
    "fresh.meals@campus.edu": [
        {
            "name": "Homestyle Veg Thali",
            "description": "Veg. Dal tadka, seasonal sabzi, 3 phulkas, steamed rice, and curd.",
            "meal_type": "lunch",
            "food_format": "ready_to_eat",
            "price": Decimal("110.00"),
            "calories": 650,
            "protein_grams": Decimal("20.00"),
            "is_available": True,
        },
        {
            "name": "Grilled Chicken Rice Bowl",
            "description": "Non-Veg. Herb-marinated grilled chicken over jeera rice with salad.",
            "meal_type": "lunch",
            "food_format": "ready_to_eat",
            "price": Decimal("145.00"),
            "calories": 680,
            "protein_grams": Decimal("36.00"),
            "is_available": True,
        },
        {
            "name": "Paneer Butter Masala & Rotis",
            "description": "Veg. Creamy tomato paneer curry paired with 4 whole-wheat rotis.",
            "meal_type": "dinner",
            "food_format": "ready_to_eat",
            "price": Decimal("130.00"),
            "calories": 620,
            "protein_grams": Decimal("22.00"),
            "is_available": True,
        },
        {
            "name": "Instant Dal Khichdi Meal Kit",
            "description": "Veg. Pre-measured moong dal, aged rice, and spice sachet for hostel prep.",
            "meal_type": "dinner",
            "food_format": "ready_to_cook",
            "price": Decimal("95.00"),
            "calories": 490,
            "protein_grams": Decimal("16.00"),
            "is_available": True,
        },
    ],
    "evening.bites@campus.edu": [
        {
            "name": "Poha & Sprouts Box",
            "description": "Veg. Light flattened rice tempered with peanuts, curry leaves, and sprouts.",
            "meal_type": "breakfast",
            "food_format": "ready_to_eat",
            "price": Decimal("60.00"),
            "calories": 320,
            "protein_grams": Decimal("11.00"),
            "is_available": True,
        },
        {
            "name": "Rajma Chawal Comfort Bowl",
            "description": "Veg. Slow-simmered red kidney bean curry with basmati rice and onions.",
            "meal_type": "lunch",
            "food_format": "ready_to_eat",
            "price": Decimal("105.00"),
            "calories": 580,
            "protein_grams": Decimal("18.00"),
            "is_available": True,
        },
        {
            "name": "Pepper Chicken & Millet Bowl",
            "description": "Non-Veg. Roasted black-pepper chicken with foxtail millet and sautéed greens.",
            "meal_type": "dinner",
            "food_format": "ready_to_eat",
            "price": Decimal("150.00"),
            "calories": 610,
            "protein_grams": Decimal("34.00"),
            "is_available": True,
        },
        {
            "name": "Herb Pasta Ready-to-Cook Pack",
            "description": "Veg. Durum penne with vacuum-sealed basil pesto and vegetable medley.",
            "meal_type": "dinner",
            "food_format": "ready_to_cook",
            "price": Decimal("115.00"),
            "calories": 510,
            "protein_grams": Decimal("15.00"),
            "is_available": True,
        },
    ],
}


def _build_demo_plans() -> list[dict]:
    today_ist = datetime.now(IST).date()
    return [
        {
            "vendor_email": "breakfast.corner@campus.edu",
            "name": "Campus Daily Breakfast Pass",
            "description": "Single-day campus breakfast pass with ready-to-eat and ready-to-cook options.",
            "duration_type": "daily",
            "duration_days": 1,
            "included_meal_types": ["breakfast"],
            "allowed_food_formats": ["ready_to_eat", "ready_to_cook"],
            "available_weekdays": [0, 1, 2, 3, 4, 5, 6],
            "daily_capacity": 60,
            "max_subscribers": 150,
            "price": Decimal("75.00"),
            "absence_credit_percentage": Decimal("80.00"),
            "cutoff_hours_before_meal": 2,
            "is_published": True,
            "valid_from": today_ist,
            "valid_until": today_ist + timedelta(days=90),
            "is_active": True,
        },
        {
            "vendor_email": "fresh.meals@campus.edu",
            "name": "Weekday Lunch & Dinner Saver",
            "description": "7-day plan covering Monday to Friday lunch and dinner pickups.",
            "duration_type": "weekly",
            "duration_days": 7,
            "included_meal_types": ["lunch", "dinner"],
            "allowed_food_formats": ["ready_to_eat", "ready_to_cook"],
            "available_weekdays": [0, 1, 2, 3, 4],
            "daily_capacity": 80,
            "max_subscribers": 120,
            "price": Decimal("1099.00"),
            "absence_credit_percentage": Decimal("85.00"),
            "cutoff_hours_before_meal": 4,
            "is_published": True,
            "valid_from": today_ist,
            "valid_until": today_ist + timedelta(days=120),
            "is_active": True,
        },
        {
            "vendor_email": "fresh.meals@campus.edu",
            "name": "Monthly All-Day Campus Thali",
            "description": "30-day Monday-to-Saturday lunch and dinner subscription for regular hostelers.",
            "duration_type": "monthly",
            "duration_days": 30,
            "included_meal_types": ["lunch", "dinner"],
            "allowed_food_formats": ["ready_to_eat"],
            "available_weekdays": [0, 1, 2, 3, 4, 5],
            "daily_capacity": 100,
            "max_subscribers": 200,
            "price": Decimal("5299.00"),
            "absence_credit_percentage": Decimal("80.00"),
            "cutoff_hours_before_meal": 4,
            "is_published": True,
            "valid_from": today_ist,
            "valid_until": today_ist + timedelta(days=180),
            "is_active": True,
        },
        {
            "vendor_email": "evening.bites@campus.edu",
            "name": "14-Day Exam Prep Fuel Plan",
            "description": "Flexible 14-day custom plan with breakfast, lunch, and dinner every day.",
            "duration_type": "custom",
            "duration_days": 14,
            "included_meal_types": ["breakfast", "lunch", "dinner"],
            "allowed_food_formats": ["ready_to_eat", "ready_to_cook"],
            "available_weekdays": [0, 1, 2, 3, 4, 5, 6],
            "daily_capacity": 50,
            "max_subscribers": 100,
            "price": Decimal("3299.00"),
            "absence_credit_percentage": Decimal("75.00"),
            "cutoff_hours_before_meal": 3,
            "is_published": True,
            "valid_from": today_ist,
            "valid_until": today_ist + timedelta(days=90),
            "is_active": True,
        },
    ]


def seed_demo_data() -> None:
    counts = {
        "vendors_created": 0,
        "vendors_existing": 0,
        "meals_created": 0,
        "meals_existing": 0,
        "plans_created": 0,
        "plans_existing": 0,
        "items_created": 0,
        "items_existing": 0,
    }

    with SessionLocal() as db:
        try:
            vendors_by_email: dict[str, Vendor] = {}
            for v_data in DEMO_VENDORS:
                existing_vendor = db.scalar(
                    select(Vendor).where(Vendor.email == v_data["email"])
                )
                if existing_vendor is None:
                    existing_vendor = Vendor(
                        name=v_data["name"],
                        contact_person=v_data["contact_person"],
                        email=v_data["email"],
                        phone=v_data["phone"],
                        food_category=v_data["food_category"],
                        password_hash=hash_password(DEFAULT_DEMO_VENDOR_PASSWORD),
                        is_active=True,
                    )
                    db.add(existing_vendor)
                    db.flush()
                    counts["vendors_created"] += 1
                    print(f"[CREATED] Vendor: {existing_vendor.name} ({existing_vendor.email})")
                else:
                    counts["vendors_existing"] += 1
                    print(f"[EXISTS]  Vendor: {existing_vendor.name} ({existing_vendor.email})")
                vendors_by_email[v_data["email"]] = existing_vendor

            meals_by_vendor_and_type: dict[tuple[str, str], list[Meal]] = {}
            for vendor_email, meal_list in DEMO_MEALS_BY_VENDOR.items():
                vendor = vendors_by_email[vendor_email]
                for m_data in meal_list:
                    existing_meal = db.scalar(
                        select(Meal).where(
                            Meal.vendor_id == vendor.id,
                            Meal.name == m_data["name"],
                            Meal.meal_type == m_data["meal_type"],
                        )
                    )
                    if existing_meal is None:
                        existing_meal = Meal(vendor_id=vendor.id, **m_data)
                        db.add(existing_meal)
                        db.flush()
                        counts["meals_created"] += 1
                        print(f"[CREATED] Meal: {existing_meal.name} ({existing_meal.meal_type})")
                    else:
                        counts["meals_existing"] += 1
                        print(f"[EXISTS]  Meal: {existing_meal.name} ({existing_meal.meal_type})")

                    meals_by_vendor_and_type.setdefault(
                        (vendor_email, existing_meal.meal_type), []
                    ).append(existing_meal)

            for p_data in _build_demo_plans():
                vendor_email = p_data["vendor_email"]
                vendor = vendors_by_email[vendor_email]
                plan_fields = {k: v for k, v in p_data.items() if k != "vendor_email"}

                # Validate plan against backend Pydantic rules before ORM persistence.
                validated = MealPlanCreateRequest(**plan_fields)

                existing_plan = db.scalar(
                    select(MealPlan).where(
                        MealPlan.vendor_id == vendor.id,
                        MealPlan.name == validated.name,
                    )
                )
                if existing_plan is None:
                    existing_plan = MealPlan(
                        vendor_id=vendor.id,
                        name=validated.name,
                        description=validated.description,
                        duration_type=validated.duration_type,
                        duration_days=validated.duration_days,
                        included_meal_types=validated.included_meal_types,
                        allowed_food_formats=validated.allowed_food_formats,
                        available_weekdays=validated.available_weekdays,
                        daily_capacity=validated.daily_capacity,
                        max_subscribers=validated.max_subscribers,
                        price=validated.price,
                        absence_credit_percentage=validated.absence_credit_percentage,
                        cutoff_hours_before_meal=validated.cutoff_hours_before_meal,
                        is_published=validated.is_published,
                        valid_from=validated.valid_from,
                        valid_until=validated.valid_until,
                        is_active=validated.is_active,
                    )
                    db.add(existing_plan)
                    db.flush()
                    counts["plans_created"] += 1
                    print(f"[CREATED] MealPlan: {existing_plan.name} ({existing_plan.duration_type})")
                else:
                    counts["plans_existing"] += 1
                    print(f"[EXISTS]  MealPlan: {existing_plan.name} ({existing_plan.duration_type})")

                for meal_type in existing_plan.included_meal_types:
                    candidate_meals = meals_by_vendor_and_type.get(
                        (vendor_email, meal_type), []
                    )
                    if not candidate_meals:
                        continue
                    default_meal = candidate_meals[0]
                    existing_item = db.scalar(
                        select(MealPlanItem).where(
                            MealPlanItem.meal_plan_id == existing_plan.id,
                            MealPlanItem.meal_id == default_meal.id,
                            MealPlanItem.meal_type == meal_type,
                            MealPlanItem.day_of_week.is_(None),
                        )
                    )
                    if existing_item is None:
                        db.add(
                            MealPlanItem(
                                meal_plan_id=existing_plan.id,
                                meal_id=default_meal.id,
                                meal_type=meal_type,
                                day_of_week=None,
                            )
                        )
                        counts["items_created"] += 1
                    else:
                        counts["items_existing"] += 1

            db.commit()
        except Exception:
            db.rollback()
            raise

    print(
        "\nDemo seed summary: "
        f"vendors(created={counts['vendors_created']}, existing={counts['vendors_existing']}), "
        f"meals(created={counts['meals_created']}, existing={counts['meals_existing']}), "
        f"plans(created={counts['plans_created']}, existing={counts['plans_existing']}), "
        f"plan_items(created={counts['items_created']}, existing={counts['items_existing']})."
    )


if __name__ == "__main__":
    seed_demo_data()
