import os
import secrets
from decimal import Decimal
from functools import lru_cache
from zoneinfo import ZoneInfo

from dotenv import load_dotenv

load_dotenv()

IST = ZoneInfo("Asia/Kolkata")


class Settings:
    """Application configuration loaded from environment variables."""

    def __init__(self) -> None:
        self.app_name: str = os.getenv("APP_NAME", "Swiggy Campus Food Wallet")
        self.api_v1_prefix: str = "/api/v1"
        self.jwt_secret_key: str = os.getenv("JWT_SECRET_KEY") or secrets.token_urlsafe(32)
        self.jwt_algorithm: str = "HS256"
        self.access_token_expire_minutes: int = int(
            os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440")
        )
        self.default_absence_cutoff_hours: int = int(
            os.getenv("DEFAULT_ABSENCE_CUTOFF_HOURS", "4")
        )
        self.default_absence_credit_percentage: Decimal = Decimal(
            os.getenv("DEFAULT_ABSENCE_CREDIT_PERCENTAGE", "80.00")
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
