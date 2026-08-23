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
from datetime import date, datetime

from sqlalchemy import inspect, text

from app.database import Base, SessionLocal, engine
from app.models import (
    AccessGroup,  # noqa: F401 - imported for metadata registration
    AccessGroupMenu,  # noqa: F401
    AccessGroupUser,  # noqa: F401
    AccrualLedger,  # noqa: F401
    AccrualMilestone,  # noqa: F401
    AccrualPlan,
    CarriedOverLot,  # noqa: F401 - imported for metadata registration
    Announcement,  # noqa: F401
    Attendance,  # noqa: F401
    Company,
    Department,
    Employee,
    EmployeeDocument,  # noqa: F401
    LeaveAllocation,  # noqa: F401
    LeaveBalance,  # noqa: F401
    LeaveRequest,  # noqa: F401
    LeaveType,
    Payslip,  # noqa: F401
    PublicHoliday,
    User,
)


def _seed_saudi_public_holidays(db) -> None:
    """Idempotent seed of example Saudi public holidays for the current year."""
    year = date.today().year
    holidays = [
        ("ph_founding", "Founding Day", "يوم التأسيس", date(year, 2, 22)),
        ("ph_eid_fitr", "Eid al-Fitr (placeholder)", "عيد الفطر (تجريبي)", date(year, 3, 20)),
        ("ph_eid_adha", "Eid al-Adha (placeholder)", "عيد الأضحى (تجريبي)", date(year, 5, 27)),
        ("ph_national", "Saudi National Day", "اليوم الوطني السعودي", date(year, 9, 23)),
        ("ph_flag", "Saudi Flag Day", "يوم العلم السعودي", date(year, 3, 11)),
    ]
    created = 0
    for hid, name_en, name_ar, day in holidays:
        existing = db.query(PublicHoliday).filter(PublicHoliday.id == hid).first()
        if existing:
            continue
        # Also skip if same global date already seeded under another id
        if (
            db.query(PublicHoliday)
            .filter(PublicHoliday.date == day, PublicHoliday.company_id.is_(None))
            .first()
        ):
            continue
        db.add(
            PublicHoliday(
                id=hid,
                name_en=name_en,
                name_ar=name_ar,
                date=day,
                company_id=None,
                is_active=True,
            )
        )
        created += 1
    if created:
        print(f"Created {created} example Saudi public holiday(s) for {year}")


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


def apply_schema_patches() -> None:
    """Add columns/tables that create_all cannot alter on existing databases."""
    print("Applying schema patches...")
    patches = [
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_superuser BOOLEAN DEFAULT FALSE",
        # LeaveType Odoo-style fields
        "ALTER TABLE leave_types ADD COLUMN IF NOT EXISTS duration_type VARCHAR(20) DEFAULT 'day'",
        "ALTER TABLE leave_types ADD COLUMN IF NOT EXISTS count_as VARCHAR(20) DEFAULT 'absence'",
        "ALTER TABLE leave_types ADD COLUMN IF NOT EXISTS requires_allocation BOOLEAN DEFAULT TRUE",
        "ALTER TABLE leave_types ADD COLUMN IF NOT EXISTS allow_employee_allocation_request BOOLEAN DEFAULT FALSE",
        "ALTER TABLE leave_types ADD COLUMN IF NOT EXISTS request_approval VARCHAR(40) DEFAULT 'officer'",
        "ALTER TABLE leave_types ADD COLUMN IF NOT EXISTS allocation_approval VARCHAR(40) DEFAULT 'officer'",
        "ALTER TABLE leave_types ADD COLUMN IF NOT EXISTS allow_negative BOOLEAN DEFAULT FALSE",
        "ALTER TABLE leave_types ADD COLUMN IF NOT EXISTS negative_cap NUMERIC(5,1) DEFAULT 0",
        "ALTER TABLE leave_types ADD COLUMN IF NOT EXISTS require_supporting_document BOOLEAN DEFAULT FALSE",
        "ALTER TABLE leave_types ADD COLUMN IF NOT EXISTS ignore_public_holidays BOOLEAN DEFAULT FALSE",
        "ALTER TABLE leave_types ADD COLUMN IF NOT EXISTS hide_on_dashboard BOOLEAN DEFAULT FALSE",
        "ALTER TABLE leave_types ADD COLUMN IF NOT EXISTS eligible_for_accrual_rate BOOLEAN DEFAULT TRUE",
        "ALTER TABLE leave_types ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE",
        "ALTER TABLE leave_types ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP",
        # LeaveBalance ledger fields
        "ALTER TABLE leave_balances ADD COLUMN IF NOT EXISTS allocated NUMERIC(8,2) DEFAULT 0",
        "ALTER TABLE leave_balances ADD COLUMN IF NOT EXISTS accrued NUMERIC(8,2) DEFAULT 0",
        "ALTER TABLE leave_balances ADD COLUMN IF NOT EXISTS carried_over NUMERIC(8,2) DEFAULT 0",
        "ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS approval_stage VARCHAR(40)",
        "ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS first_approver_id VARCHAR(50)",
        "ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS second_approver_id VARCHAR(50)",
        "ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS duration_type VARCHAR(20) DEFAULT 'day'",
        "ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS half_day_period VARCHAR(5)",
        "ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS start_time TIME",
        "ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS end_time TIME",
        "ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS document_id VARCHAR(50)",
        "ALTER TABLE accrual_milestones ADD COLUMN IF NOT EXISTS frequency_day_2 INTEGER",
        "ALTER TABLE accrual_milestones ADD COLUMN IF NOT EXISTS frequency_month INTEGER",
        "ALTER TABLE accrual_milestones ADD COLUMN IF NOT EXISTS frequency_month_2 INTEGER",
        "ALTER TABLE accrual_plans ADD COLUMN IF NOT EXISTS seniority_from VARCHAR(30) DEFAULT 'allocation_date'",
        "ALTER TABLE leave_allocations ADD COLUMN IF NOT EXISTS approval_stage VARCHAR(40)",
        "ALTER TABLE leave_allocations ADD COLUMN IF NOT EXISTS first_approver_id VARCHAR(50)",
        "ALTER TABLE leave_allocations ADD COLUMN IF NOT EXISTS second_approver_id VARCHAR(50)",
    ]
    with engine.begin() as conn:
        for sql in patches:
            conn.execute(text(sql))
        # Backfill entitled from legacy balances that only had entitled/taken
        conn.execute(
            text(
                """
                UPDATE leave_balances
                SET allocated = COALESCE(entitled, 0)
                WHERE COALESCE(allocated, 0) = 0
                  AND COALESCE(accrued, 0) = 0
                  AND COALESCE(carried_over, 0) = 0
                  AND COALESCE(entitled, 0) > 0
                """
            )
        )
    print("Schema patches applied.")


def bootstrap() -> None:
    """Ensure default company + superuser exist on existing databases."""
    db = SessionLocal()
    try:
        company = db.query(Company).filter(Company.id == "company_default").first()
        if not company:
            db.add(
                Company(
                    id="company_default",
                    name="My Company",
                    email="admin@hrportal.local",
                    phone="",
                    website="",
                    address="",
                )
            )
            print("Created default company: My Company")

        if db.query(User).filter(User.is_superuser.is_(True)).count() == 0:
            admin = db.query(User).filter(User.email == "admin@hrportal.local").first()
            if admin:
                admin.is_superuser = True
                print("Promoted admin@hrportal.local to superuser")

        # Ensure leave types have Odoo-style defaults on existing rows
        annual = db.query(LeaveType).filter(LeaveType.id == "lt_annual").first()
        if annual:
            annual.requires_allocation = True
            annual.request_approval = "officer"
            annual.allocation_approval = "officer"
            annual.count_as = "worked_time"
        unpaid = db.query(LeaveType).filter(LeaveType.id == "lt_unpaid").first()
        if unpaid:
            unpaid.requires_allocation = False
            unpaid.is_paid = False
            unpaid.request_approval = "officer"

        if not db.query(AccrualPlan).filter(AccrualPlan.id == "ap_annual_monthly").first():
            plan = AccrualPlan(
                id="ap_annual_monthly",
                name="Annual Leave - Monthly Accrual",
                description="24 days/year earned monthly (2 days). Carry-over up to 10 days.",
                accrued_gain_time="end_of_period",
                based_on_worked_time=False,
                carry_over_time="start_of_year",
                is_active=True,
            )
            db.add(plan)
            db.flush()
            db.add(
                AccrualMilestone(
                    id="am_annual_m1",
                    plan_id=plan.id,
                    name="Standard rate",
                    sequence=10,
                    milestone_start="immediate",
                    accrual_amount=2.0,
                    frequency="monthly",
                    yearly_cap=24,
                    balance_cap=40,
                    carry_over_policy="limited",
                    carry_over_limit=10,
                )
            )
            print("Created default accrual plan: Annual Leave - Monthly Accrual")

        _seed_saudi_public_holidays(db)

        db.commit()
    finally:
        db.close()


def seed(force: bool = False) -> None:
    db = SessionLocal()
    try:
        if not force and db.query(User).count() > 0:
            print("Users already exist; skipping seed (pass --force to override).")
            return

        print("Seeding demo data...")

        company = db.query(Company).filter(Company.id == "company_default").first()
        if not company:
            company = Company(
                id="company_default",
                name="My Company",
                email="admin@hrportal.local",
                phone="",
                website="",
                address="",
            )
            db.add(company)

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
                is_superuser=True,
            )
            db.add(admin)
        else:
            admin.is_superuser = True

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
            # id, en, ar, days, paid, color, requires_alloc, count_as
            ("lt_annual", "Annual Leave", "إجازة سنوية", 24, True, "#3b82f6", True, "worked_time"),
            ("lt_sick", "Sick Leave", "إجازة مرضية", 14, True, "#ef4444", True, "absence"),
            ("lt_unpaid", "Unpaid Leave", "إجازة بدون راتب", 0, False, "#94a3b8", False, "absence"),
            ("lt_maternity", "Maternity Leave", "إجازة أمومة", 90, True, "#f472b6", True, "absence"),
        ]
        for lt_id, name_en, name_ar, days, is_paid, color, req_alloc, count_as in leave_types:
            if not db.query(LeaveType).filter(LeaveType.id == lt_id).first():
                db.add(
                    LeaveType(
                        id=lt_id,
                        name_en=name_en,
                        name_ar=name_ar,
                        default_days_per_year=days,
                        is_paid=is_paid,
                        color=color,
                        requires_allocation=req_alloc,
                        count_as=count_as,
                        request_approval="officer",
                        allocation_approval="officer",
                        is_active=True,
                    )
                )

        if not db.query(AccrualPlan).filter(AccrualPlan.id == "ap_annual_monthly").first():
            plan = AccrualPlan(
                id="ap_annual_monthly",
                name="Annual Leave - Monthly Accrual",
                description="24 days/year earned monthly (2 days). Carry-over up to 10 days.",
                accrued_gain_time="end_of_period",
                based_on_worked_time=False,
                carry_over_time="start_of_year",
                is_active=True,
            )
            db.add(plan)
            db.flush()
            db.add(
                AccrualMilestone(
                    id="am_annual_m1",
                    plan_id=plan.id,
                    name="Standard rate",
                    sequence=10,
                    milestone_start="immediate",
                    accrual_amount=2.0,
                    frequency="monthly",
                    yearly_cap=24,
                    balance_cap=40,
                    carry_over_policy="limited",
                    carry_over_limit=10,
                )
            )

        _seed_saudi_public_holidays(db)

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
    apply_schema_patches()
    bootstrap()
    if args.seed:
        print()
        seed(force=args.force)
    print("\n" + "=" * 60)
    print("Done.")
    print("=" * 60)


if __name__ == "__main__":
    main()
