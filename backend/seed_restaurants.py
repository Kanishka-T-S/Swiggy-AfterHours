
from datetime import time

from sqlalchemy import select

from app.database import SessionLocal
from app.models.restaurant import Restaurant


sample_restaurants = [
    {
        "name": "Night Owl Bites",
        "open_time": time(18, 0),
        "close_time": time(2, 0),
        "opening_days": [0, 1, 2, 3, 4, 5, 6],
        "accepting_orders": True,
    },
    {
        "name": "Campus Cafe",
        "open_time": time(9, 0),
        "close_time": time(21, 0),
        "opening_days": [0, 1, 2, 3, 4, 5, 6],
        "accepting_orders": True,
    },
]


def seed_restaurants():
    with SessionLocal() as db:
        for data in sample_restaurants:
            existing = db.scalar(
                select(Restaurant).where(
                    Restaurant.name == data["name"]
                )
            )

            if existing is None:
                db.add(Restaurant(**data))

        db.commit()

    print("Restaurant seed completed successfully!")


if __name__ == "__main__":
    seed_restaurants()
