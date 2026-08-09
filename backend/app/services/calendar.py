"""Working-day calendar helpers for leave duration calculation.

Saudi default weekend is Friday + Saturday. Override per employee via optional
``weekend_days`` / ``working_days`` attributes when those exist on the model.
"""

from __future__ import annotations

from datetime import date, datetime, time, timedelta
from typing import Any, Optional, Set

from sqlalchemy.orm import Session

from app.models.employee import Employee
from app.models.leave import LeaveType, PublicHoliday

# Python weekday(): Mon=0 … Sun=6
DEFAULT_WEEKEND_DAYS: Set[int] = {4, 5}  # Friday, Saturday (Saudi default)


def _as_weekday_set(raw: Any) -> Optional[Set[int]]:
    if raw is None:
        return None
    if isinstance(raw, (set, frozenset)):
        values = raw
    elif isinstance(raw, (list, tuple)):
        values = raw
    elif isinstance(raw, str):
        # e.g. "4,5" or "fri,sat"
        parts = [p.strip().lower() for p in raw.split(",") if p.strip()]
        name_map = {
            "mon": 0,
            "tue": 1,
            "wed": 2,
            "thu": 3,
            "fri": 4,
            "sat": 5,
            "sun": 6,
        }
        values = []
        for p in parts:
            if p.isdigit():
                values.append(int(p))
            elif p in name_map:
                values.append(name_map[p])
            else:
                return None
    else:
        return None
    try:
        return {int(v) for v in values if 0 <= int(v) <= 6}
    except (TypeError, ValueError):
        return None


def weekend_days_for_employee(employee: Optional[Employee]) -> Set[int]:
    """Resolve weekend weekdays for an employee, falling back to Saudi Fri/Sat."""
    if employee is None:
        return set(DEFAULT_WEEKEND_DAYS)

    weekend = _as_weekday_set(getattr(employee, "weekend_days", None))
    if weekend is not None:
        return weekend

    working = _as_weekday_set(getattr(employee, "working_days", None))
    if working is None:
        working = _as_weekday_set(getattr(employee, "work_days", None))
    if working is not None and working:
        return {d for d in range(7) if d not in working}

    return set(DEFAULT_WEEKEND_DAYS)


def _employee_company_id(db: Session, employee: Optional[Employee]) -> Optional[str]:
    if employee is None:
        return None
    company_id = getattr(employee, "company_id", None)
    if company_id:
        return company_id
    # Single-tenant fallback: default company row if present
    from app.models.company import Company

    company = db.query(Company).order_by(Company.created_at.asc()).first()
    return company.id if company else None


def _holiday_dates(
    db: Session,
    from_date: date,
    to_date: date,
    company_id: Optional[str],
) -> Set[date]:
    q = (
        db.query(PublicHoliday.date)
        .filter(
            PublicHoliday.is_active.is_(True),
            PublicHoliday.date >= from_date,
            PublicHoliday.date <= to_date,
        )
    )
    if company_id:
        q = q.filter(
            (PublicHoliday.company_id == company_id) | (PublicHoliday.company_id.is_(None))
        )
    else:
        q = q.filter(PublicHoliday.company_id.is_(None))
    return {row[0] for row in q.all() if row[0] is not None}


def working_days(
    db: Session,
    employee_id: str,
    from_date: date,
    to_date: date,
    leave_type: LeaveType,
) -> float:
    """Count inclusive working days between from_date and to_date.

    - Always skips the employee's weekend (default Fri/Sat).
    - When ``leave_type.ignore_public_holidays`` is True, also skips active
      public holidays for the employee's company (plus global holidays).
    """
    if to_date < from_date:
        return 0.0

    employee = db.query(Employee).filter(Employee.id == employee_id).first()
    weekend = weekend_days_for_employee(employee)

    holidays: Set[date] = set()
    if getattr(leave_type, "ignore_public_holidays", False):
        company_id = _employee_company_id(db, employee)
        holidays = _holiday_dates(db, from_date, to_date, company_id)

    count = 0
    current = from_date
    one_day = timedelta(days=1)
    while current <= to_date:
        if current.weekday() not in weekend and current not in holidays:
            count += 1
        current += one_day
    return float(count)


def parse_time(raw: Any) -> Optional[time]:
    if raw is None or raw == "":
        return None
    if isinstance(raw, time):
        return raw
    if isinstance(raw, datetime):
        return raw.time().replace(microsecond=0)
    text = str(raw).strip()
    for fmt in ("%H:%M:%S", "%H:%M"):
        try:
            return datetime.strptime(text, fmt).time()
        except ValueError:
            continue
    raise ValueError(f"Invalid time '{raw}' (use HH:MM)")


def request_duration_days(
    db: Session,
    employee_id: str,
    leave_type: LeaveType,
    from_date: date,
    to_date: date,
    *,
    duration_type: Optional[str] = None,
    half_day_period: Optional[str] = None,
    start_time: Any = None,
    end_time: Any = None,
    hours_per_day: float = 8.0,
) -> float:
    """Compute leave amount in day-units for day / half_day / hours requests."""
    dtype = (duration_type or getattr(leave_type, "duration_type", None) or "day").strip().lower()
    if dtype not in ("day", "half_day", "hours"):
        dtype = "day"

    if dtype == "day":
        days = working_days(db, employee_id, from_date, to_date, leave_type)
        if days <= 0:
            raise ValueError("Selected range has no working days")
        return days

    if dtype == "half_day":
        if from_date != to_date:
            raise ValueError("Half-day leave must be a single day")
        period = (half_day_period or "").strip().lower()
        if period not in ("am", "pm"):
            raise ValueError("half_day_period must be 'am' or 'pm'")
        days = working_days(db, employee_id, from_date, to_date, leave_type)
        if days <= 0:
            raise ValueError("Selected day is not a working day")
        return 0.5

    # hours
    if from_date != to_date:
        raise ValueError("Hourly leave must be on a single day")
    start = parse_time(start_time)
    end = parse_time(end_time)
    if not start or not end:
        raise ValueError("start_time and end_time are required for hourly leave")
    if end <= start:
        raise ValueError("end_time must be after start_time")
    days = working_days(db, employee_id, from_date, to_date, leave_type)
    if days <= 0:
        raise ValueError("Selected day is not a working day")
    seconds = (
        datetime.combine(from_date, end) - datetime.combine(from_date, start)
    ).total_seconds()
    hours = seconds / 3600.0
    per_day = float(hours_per_day) if hours_per_day and hours_per_day > 0 else 8.0
    amount = round(hours / per_day, 4)
    if amount <= 0:
        raise ValueError("Hourly leave duration must be greater than zero")
    return amount
