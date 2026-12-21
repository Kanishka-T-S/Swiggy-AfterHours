"""Controlled CLI script to provision a Campus Admin account without hardcoded credentials."""

import argparse
import getpass
import sys

from sqlalchemy import select

from app.core.security import hash_password
from app.database import SessionLocal
from app.models.admin_user import AdminUser
from app.schemas.student import validate_email_format


def main() -> int:
    parser = argparse.ArgumentParser(description="Provision a Campus Admin user.")
    parser.add_argument("--name", required=True, help="Administrator full name")
    parser.add_argument("--email", required=True, help="Administrator email address")
    args = parser.parse_args()

    try:
        email = validate_email_format(args.email)
    except ValueError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    password = getpass.getpass("Enter admin password (min 8 chars): ")
    if len(password) < 8:
        print("Error: Password must be at least 8 characters.", file=sys.stderr)
        return 1

    with SessionLocal() as db:
        existing = db.scalar(select(AdminUser).where(AdminUser.email == email))
        if existing is not None:
            print(f"Error: Admin with email '{email}' already exists.", file=sys.stderr)
            return 1

        admin = AdminUser(
            name=args.name.strip(),
            email=email,
            password_hash=hash_password(password),
            is_active=True,
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
        print(f"Created active admin #{admin.id} ({admin.email}).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
