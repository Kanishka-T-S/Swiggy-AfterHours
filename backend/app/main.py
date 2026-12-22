
from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import Depends, FastAPI
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.absences import router as absences_router
from app.api.admin import router as admin_router
from app.api.collections import router as collections_router
from app.api.delivery import router as delivery_router
from app.api.feedback import router as feedback_router
from app.api.meal_plans import router as meal_plans_router
from app.api.meals import router as meals_router
from app.api.payments import router as payments_router
from app.api.polls import router as polls_router
from app.api.schedules import router as schedules_router
from app.api.students import router as students_router
from app.api.subscriptions import router as subscriptions_router
from app.api.vendor_dashboard import router as vendor_dashboard_router
from app.api.vendors import router as vendors_router
from app.api.wallet import router as wallet_router
from app.core.config import get_settings
from app.database import get_db
from app.models.restaurant import Restaurant
from app.services.availability import is_open_at

settings = get_settings()

app = FastAPI(
    title="Swiggy AfterHours & Campus Food Wallet API",
    description="Late-night food discovery and Campus Food Wallet platform",
    version="1.0.0"
)

app.include_router(students_router, prefix=settings.api_v1_prefix)
app.include_router(vendors_router, prefix=settings.api_v1_prefix)
app.include_router(meals_router, prefix=settings.api_v1_prefix)
app.include_router(meal_plans_router, prefix=settings.api_v1_prefix)
app.include_router(subscriptions_router, prefix=settings.api_v1_prefix)
app.include_router(payments_router, prefix=settings.api_v1_prefix)
app.include_router(schedules_router, prefix=settings.api_v1_prefix)
app.include_router(absences_router, prefix=settings.api_v1_prefix)
app.include_router(wallet_router, prefix=settings.api_v1_prefix)
app.include_router(collections_router, prefix=settings.api_v1_prefix)
app.include_router(polls_router, prefix=settings.api_v1_prefix)
app.include_router(feedback_router, prefix=settings.api_v1_prefix)
app.include_router(vendor_dashboard_router, prefix=settings.api_v1_prefix)
app.include_router(delivery_router, prefix=settings.api_v1_prefix)
app.include_router(admin_router, prefix=settings.api_v1_prefix)

IST = ZoneInfo("Asia/Kolkata")


@app.get("/")
def home():
    return {
        "message": "Welcome to Swiggy AfterHours!",
        "status": "running"
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "application": "Swiggy AfterHours"
    }


@app.get("/restaurants/available")
def get_available_restaurants(
    at: datetime | None = None,
    db: Session = Depends(get_db)
):
    if at is None:
        current_time = datetime.now(IST)
    elif at.tzinfo is None:
        current_time = at.replace(tzinfo=IST)
    else:
        current_time = at.astimezone(IST)

    restaurants = db.scalars(
        select(Restaurant).order_by(Restaurant.id)
    ).all()

    results = []

    for restaurant in restaurants:
        is_open = is_open_at(
            restaurant.open_time,
            restaurant.close_time,
            restaurant.opening_days,
            current_time
        )

        results.append({
            "id": restaurant.id,
            "name": restaurant.name,
            "is_open": is_open,
            "accepting_orders": restaurant.accepting_orders,
            "available_to_order": (
                is_open and restaurant.accepting_orders
            )
        })

    return {
        "checked_at": current_time.isoformat(),
        "timezone": "Asia/Kolkata",
        "restaurants": results
    }
