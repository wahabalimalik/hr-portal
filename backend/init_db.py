"""
Initialise the HR portal database.

Creates every SQLAlchemy table and (optionally) seeds a few starter rows:

- an admin user (email=admin@hrportal.local, employee_code=ADMIN001,
  password=Admin@12345 - change immediately in production)
- a handful of standard leave types
- one demo department

Run:
    python init_db.py
    python init_db.py --seed          # also insert the sample data
    python init_db.py --seed --force  # re-seed even if data already exists
"""

from __future__ import annotations

import argparse
from datetime import datetime

from sqlalchemy import inspect

from app.database import Base, SessionLocal, engine
from app.models import (
    Announcement,  # noqa: F401 - imported for metadata registration
    Attendance,  # noqa: F401
    Department,
    Employee,
    EmployeeDocument,  # noqa: F401
    LeaveBalance,  # noqa: F401
    LeaveRequest,  # noqa: F401
    LeaveType,
    Payslip,  # noqa: F401
    User,
)


def create_tables() -> None:
    print("Creating HR portal tables...")
    print(f"Found {len(Base.metadata.tables)} tables in metadata:")
    for name in sorted(Base.metadata.tables.keys()):
        print(f"  - {name}")

    Base.metadata.create_all(bind=engine)

    inspector = inspect(engine)
    existing = inspector.get_table_names()
    print(f"\nTables in database ({len(existing)}):")
    for name in sorted(existing):
        print(f"  - {name}")
    print("\nTables created successfully.")


def seed(force: bool = False) -> None:
    db = SessionLocal()
    try:
        if not force and db.query(User).count() > 0:
            print("Users already exist; skipping seed (pass --force to override).")
            return

        print("Seeding demo data...")

        admin = db.query(User).filter(User.email == "admin@hrportal.local").first()
        if not admin:
            admin = User(
                id="user_admin01",
                employee_code="ADMIN001",
                email="admin@hrportal.local",
                password="Admin@12345",
                name="HR Administrator",
                role="admin",
                is_active=True,
                is_activated=True,
            )
            db.add(admin)

        dep = db.query(Department).filter(Department.name_en == "Human Resources").first()
        if not dep:
            dep = Department(
                id="dep_hr",
                name_en="Human Resources",
                name_ar="الموارد البشرية",
            )
            db.add(dep)

        emp = db.query(Employee).filter(Employee.email == "admin@hrportal.local").first()
        if not emp:
            emp = Employee(
                id="emp_admin01",
                user_id="user_admin01",
                employee_code="ADMIN001",
                first_name="HR",
                last_name="Administrator",
                email="admin@hrportal.local",
                job_title="HR Administrator",
                department_id="dep_hr",
                contract_type="full_time",
                status="active",
                currency="USD",
                hire_date=datetime.utcnow().date(),
            )
            db.add(emp)

        leave_types = [
            ("lt_annual", "Annual Leave", "إجازة سنوية", 21, True, "#3b82f6"),
            ("lt_sick", "Sick Leave", "إجازة مرضية", 14, True, "#ef4444"),
            ("lt_unpaid", "Unpaid Leave", "إجازة بدون راتب", 30, False, "#94a3b8"),
            ("lt_maternity", "Maternity Leave", "إجازة أمومة", 90, True, "#f472b6"),
        ]
        for lt_id, name_en, name_ar, days, is_paid, color in leave_types:
            if not db.query(LeaveType).filter(LeaveType.id == lt_id).first():
                db.add(
                    LeaveType(
                        id=lt_id,
                        name_en=name_en,
                        name_ar=name_ar,
                        default_days_per_year=days,
                        is_paid=is_paid,
                        color=color,
                    )
                )

        db.commit()
        print("Seed data inserted.")
        print("Admin login:  admin@hrportal.local  /  Admin@12345")
    finally:
        db.close()


def main():
    parser = argparse.ArgumentParser(description="Initialise the HR portal DB")
    parser.add_argument("--seed", action="store_true", help="Insert sample data")
    parser.add_argument("--force", action="store_true", help="Re-seed even if data exists")
    args = parser.parse_args()

    print("=" * 60)
    print("HR Portal Database Initialization")
    print("=" * 60)
    create_tables()
    if args.seed:
        print()
        seed(force=args.force)
    print("\n" + "=" * 60)
    print("Done.")
    print("=" * 60)


if __name__ == "__main__":
    main()
