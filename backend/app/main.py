
from datetime import datetime, time
from zoneinfo import ZoneInfo

from fastapi import FastAPI

from app.services.availability import is_open_at

app = FastAPI(
    title="Swiggy AfterHours API",
    description="AI-powered late-night food discovery platform",
    version="1.0.0"
)

IST = ZoneInfo("Asia/Kolkata")


# Temporary demo restaurant data.
# We will replace this with PostgreSQL later.

RESTAURANTS = [
    {
        "id": 1,
        "name": "Night Owl Bites",
        "open_time": time(18, 0),
        "close_time": time(2, 0),
        "opening_days": [0, 1, 2, 3, 4, 5, 6],
        "accepting_orders": True
    },
    {
        "id": 2,
        "name": "Campus Cafe",
        "open_time": time(9, 0),
        "close_time": time(21, 0),
        "opening_days": [0, 1, 2, 3, 4, 5, 6],
        "accepting_orders": True
    }
]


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
def get_available_restaurants(at: datetime | None = None):

    if at is None:
        current_time = datetime.now(IST)
    elif at.tzinfo is None:
        current_time = at.replace(tzinfo=IST)
    else:
        current_time = at.astimezone(IST)

    results = []

    for restaurant in RESTAURANTS:

        is_open = is_open_at(
            restaurant["open_time"],
            restaurant["close_time"],
            restaurant["opening_days"],
            current_time
        )

        accepting_orders = restaurant["accepting_orders"]

        results.append({
            "id": restaurant["id"],
            "name": restaurant["name"],
            "is_open": is_open,
            "accepting_orders": accepting_orders,
            "available_to_order": is_open and accepting_orders
        })

    return {
        "checked_at": current_time.isoformat(),
        "timezone": "Asia/Kolkata",
        "restaurants": results
    }
