"""Accrual engine — posts earned leave onto LeaveBalance for approved allocations.

Designed after the Odoo 19 Accrual Plan workflow:
  allocation approved → pick active milestone → earn by frequency →
  respect yearly/balance caps → optional carry-over.
"""

from __future__ import annotations

import calendar
import logging
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional, Set, Tuple
from uuid import uuid4

from dateutil.relativedelta import relativedelta
from sqlalchemy.orm import Session

from app.config import settings
from app.models.attendance import Attendance
from app.models.employee import Employee
from app.models.leave import (
    AccrualLedger,
    AccrualMilestone,
    AccrualPlan,
    CarriedOverLot,
    LeaveAllocation,
    LeaveBalance,
    LeaveRequest,
)
from app.services.calendar import weekend_days_for_employee

logger = logging.getLogger(__name__)

_MAX_POSTING_DATES = 500
_HOURLY_FREQUENCIES = frozenset({"hourly", "per_hour_worked"})


def _gid(prefix: str) -> str:
    return f"{prefix}{uuid4().hex[:8]}"


def _clamp_day(year: int, month: int, day: int) -> int:
    last = calendar.monthrange(year, month)[1]
    return min(max(1, int(day)), last)


def _safe_date(year: int, month: int, day: int) -> date:
    month = min(max(1, int(month)), 12)
    return date(year, month, _clamp_day(year, month, day))


def _norm_freq(frequency: Optional[str]) -> str:
    return (frequency or "monthly").strip().lower()


def _weekday_target(milestone: AccrualMilestone, fallback: date) -> int:
    """Weekly target weekday as Python weekday() (0=Mon … 6=Sun)."""
    raw = milestone.frequency_day
    if raw is None:
        return fallback.weekday()
    value = int(raw)
    if 0 <= value <= 6:
        return value
    if value == 7:
        return 6  # Sunday (1–7 calendars)
    return fallback.weekday()


def _month_day_defaults(milestone: AccrualMilestone) -> Tuple[int, int, int, int]:
    """Return (month1, day1, month2, day2) with sensible defaults."""
    day1 = int(milestone.frequency_day) if milestone.frequency_day is not None else 1
    day2 = int(milestone.frequency_day_2) if milestone.frequency_day_2 is not None else 15
    month1 = int(milestone.frequency_month) if milestone.frequency_month is not None else 1
    month2 = int(milestone.frequency_month_2) if milestone.frequency_month_2 is not None else 7
    return (
        min(max(month1, 1), 12),
        min(max(day1, 1), 31),
        min(max(month2, 1), 12),
        min(max(day2, 1), 31),
    )


def _posting_dates(
    start: date,
    end: date,
    milestone: AccrualMilestone,
    gain_at_end: bool,
) -> List[date]:
    """Generate exact accrual posting dates for the milestone frequency (max 500)."""
    if end < start:
        return []

    freq = _norm_freq(milestone.frequency)
    dates: List[date] = []

    def _accept(d: date) -> bool:
        if d < start or d > end:
            return False
        if gain_at_end and d <= start:
            return False
        return True

    if freq in ("daily", "hourly", "per_hour_worked"):
        # Post once per calendar day; hourly amounts come from attendance hours.
        for d in _iter_dates(start, end):
            dates.append(d)
            if len(dates) >= _MAX_POSTING_DATES:
                break
        return dates

    if freq == "weekly":
        target = _weekday_target(milestone, start)
        cursor = start
        while cursor.weekday() != target:
            cursor += timedelta(days=1)
            if cursor > end:
                return []
        if gain_at_end and cursor <= start:
            cursor += timedelta(weeks=1)
        for _ in range(_MAX_POSTING_DATES):
            if cursor > end:
                break
            dates.append(cursor)
            cursor += timedelta(weeks=1)
        return dates

    if freq == "monthly":
        day = int(milestone.frequency_day) if milestone.frequency_day is not None else 1
        y, m = start.year, start.month
        for _ in range(_MAX_POSTING_DATES * 2):
            d = _safe_date(y, m, day)
            if d > end:
                break
            if _accept(d):
                dates.append(d)
                if len(dates) >= _MAX_POSTING_DATES:
                    break
            m += 1
            if m > 12:
                m = 1
                y += 1
        return dates

    if freq == "twice_month":
        day1 = int(milestone.frequency_day) if milestone.frequency_day is not None else 1
        day2 = int(milestone.frequency_day_2) if milestone.frequency_day_2 is not None else 15
        days = sorted({min(max(day1, 1), 31), min(max(day2, 1), 31)})
        y, m = start.year, start.month
        for _ in range(_MAX_POSTING_DATES * 2):
            for day in days:
                d = _safe_date(y, m, day)
                if d > end:
                    return dates
                if _accept(d):
                    dates.append(d)
                    if len(dates) >= _MAX_POSTING_DATES:
                        return dates
            m += 1
            if m > 12:
                m = 1
                y += 1
        return dates

    if freq == "twice_year":
        month1, day1, month2, day2 = _month_day_defaults(milestone)
        pairs = sorted({(month1, day1), (month2, day2)})
        for year in range(start.year, end.year + 1):
            for month, day in pairs:
                d = _safe_date(year, month, day)
                if _accept(d):
                    dates.append(d)
                    if len(dates) >= _MAX_POSTING_DATES:
                        return dates
        return dates

    if freq == "yearly":
        month1, day1, _, _ = _month_day_defaults(milestone)
        for year in range(start.year, end.year + 1):
            d = _safe_date(year, month1, day1)
            if _accept(d):
                dates.append(d)
                if len(dates) >= _MAX_POSTING_DATES:
                    break
        return dates

    # Unknown frequency → monthly on frequency_day (default 1)
    day = int(milestone.frequency_day) if milestone.frequency_day is not None else 1
    y, m = start.year, start.month
    for _ in range(_MAX_POSTING_DATES * 2):
        d = _safe_date(y, m, day)
        if d > end:
            break
        if _accept(d):
            dates.append(d)
            if len(dates) >= _MAX_POSTING_DATES:
                break
        m += 1
        if m > 12:
            m = 1
            y += 1
    return dates


def _period_bounds_for_post(
    post_date: date,
    *,
    previous_post: Optional[date],
    next_post: Optional[date],
    allocation_start: date,
    frequency: str,
    gain_at_end: bool,
    range_end: date,
) -> Tuple[date, date]:
    """Inclusive calendar window covered by one accrual posting."""
    freq = _norm_freq(frequency)
    if freq in ("daily", "hourly", "per_hour_worked"):
        return post_date, post_date

    if gain_at_end:
        start = previous_post if previous_post is not None else allocation_start
        end = post_date - timedelta(days=1)
        if end < start:
            end = start
        return start, end

    start = post_date
    if next_post is not None:
        end = next_post - timedelta(days=1)
    else:
        end = range_end
    if end < start:
        end = start
    return start, end


def _worked_hours_in_period(
    db: Session,
    employee_id: str,
    period_start: date,
    period_end: date,
) -> float:
    """Sum attendance worked hours in [period_start, period_end]."""
    rows = (
        db.query(Attendance)
        .filter(
            Attendance.employee_id == employee_id,
            Attendance.date >= period_start,
            Attendance.date <= period_end,
        )
        .all()
    )
    hours_per_day = float(settings.hours_per_day or 8.0)
    total = 0.0
    for att in rows:
        status = (att.status or "").strip().lower()
        if status == "absent":
            continue
        if att.check_in and att.check_out and att.check_out > att.check_in:
            total += (att.check_out - att.check_in).total_seconds() / 3600.0
        elif att.check_in is not None or status in ("present", "late", "remote"):
            total += hours_per_day
    return max(0.0, total)


def _iter_dates(start: date, end: date):
    cur = start
    one = timedelta(days=1)
    while cur <= end:
        yield cur
        cur += one


def _attendance_day_units(att: Attendance, hours_per_day: float) -> float:
    """Convert an attendance row into 0..1 day-units."""
    status = (att.status or "").strip().lower()
    if status == "absent":
        return 0.0
    if att.check_in and att.check_out and att.check_out > att.check_in:
        hours = (att.check_out - att.check_in).total_seconds() / 3600.0
        per_day = hours_per_day if hours_per_day > 0 else 8.0
        return max(0.0, min(1.0, hours / per_day))
    if att.check_in is not None or status in ("present", "late", "remote"):
        return 1.0
    return 0.0


def _leave_day_coverage(
    db: Session,
    employee_id: str,
    period_start: date,
    period_end: date,
) -> Dict[date, List[Tuple[str, float]]]:
    """Map date → list of (count_as, day_fraction) from approved leave overlapping the period."""
    rows = (
        db.query(LeaveRequest)
        .filter(
            LeaveRequest.employee_id == employee_id,
            LeaveRequest.status == "approved",
            LeaveRequest.from_date <= period_end,
            LeaveRequest.to_date >= period_start,
        )
        .all()
    )
    coverage: Dict[date, List[Tuple[str, float]]] = {}
    for lr in rows:
        lt = lr.leave_type
        count_as = (getattr(lt, "count_as", None) or "absence").strip().lower()
        if count_as not in ("absence", "worked_time"):
            count_as = "absence"
        dtype = (getattr(lr, "duration_type", None) or "day").strip().lower()
        if dtype == "half_day":
            day_frac = 0.5
        elif dtype == "hours":
            hours_per_day = float(settings.hours_per_day or 8.0)
            if lr.start_time and lr.end_time and lr.from_date:
                seconds = (
                    datetime.combine(lr.from_date, lr.end_time)
                    - datetime.combine(lr.from_date, lr.start_time)
                ).total_seconds()
                day_frac = max(0.0, min(1.0, (seconds / 3600.0) / hours_per_day))
            else:
                day_frac = float(lr.days or 0)
        else:
            day_frac = 1.0

        cur = max(lr.from_date, period_start)
        last = min(lr.to_date, period_end)
        for d in _iter_dates(cur, last):
            coverage.setdefault(d, []).append((count_as, day_frac if dtype != "day" else 1.0))
    return coverage


def worked_ratio_for_period(
    db: Session,
    employee_id: str,
    period_start: date,
    period_end: date,
) -> Tuple[float, float, float]:
    """Return (worked_ratio, qualifying_units, scheduled_units) for an accrual period.

    Qualifying units = attendance present days (or hour fractions) plus leave that
    counts as worked_time. Leave that counts as absence does not qualify.
    Ratio is capped at 1.0. When there are no scheduled working days, returns 1.0
    so accrual is not zeroed by empty calendars.
    """
    if period_end < period_start:
        return 1.0, 0.0, 0.0

    employee = db.query(Employee).filter(Employee.id == employee_id).first()
    weekend: Set[int] = weekend_days_for_employee(employee)
    scheduled_dates = [d for d in _iter_dates(period_start, period_end) if d.weekday() not in weekend]
    scheduled = float(len(scheduled_dates))
    if scheduled <= 0:
        return 1.0, 0.0, 0.0

    attendance_rows = (
        db.query(Attendance)
        .filter(
            Attendance.employee_id == employee_id,
            Attendance.date >= period_start,
            Attendance.date <= period_end,
        )
        .all()
    )
    attendance_by_date = {a.date: a for a in attendance_rows if a.date}
    leave_coverage = _leave_day_coverage(db, employee_id, period_start, period_end)
    hours_per_day = float(settings.hours_per_day or 8.0)

    qualifying = 0.0
    for d in scheduled_dates:
        leaves = leave_coverage.get(d) or []
        absence_frac = sum(frac for count_as, frac in leaves if count_as == "absence")
        worked_leave_frac = sum(frac for count_as, frac in leaves if count_as == "worked_time")
        absence_frac = min(1.0, absence_frac)
        worked_leave_frac = min(1.0, worked_leave_frac)

        # Absence leave does not count; it also blocks attendance for that fraction.
        remaining = max(0.0, 1.0 - absence_frac)
        day_units = min(remaining, worked_leave_frac)

        if remaining > worked_leave_frac:
            att = attendance_by_date.get(d)
            if att is not None:
                att_units = _attendance_day_units(att, hours_per_day)
                day_units += min(remaining - worked_leave_frac, att_units)

        qualifying += min(1.0, day_units)

    ratio = min(1.0, qualifying / scheduled)
    return ratio, qualifying, scheduled


def _seniority_start(db: Session, allocation: LeaveAllocation, plan: AccrualPlan) -> date:
    """Anchor date for 'after period' milestones (allocation start or hire/join date)."""
    mode = (getattr(plan, "seniority_from", None) or "allocation_date").strip().lower()
    if mode in ("hire_date", "join_date"):
        emp = allocation.employee
        if emp is None:
            emp = db.query(Employee).filter(Employee.id == allocation.employee_id).first()
        if emp and emp.hire_date:
            return emp.hire_date
    return allocation.start_date


def _milestone_active(milestone: AccrualMilestone, allocation_start: date, as_of: date) -> bool:
    if milestone.milestone_start == "immediate" or not milestone.after_value:
        return as_of >= allocation_start
    unit = milestone.after_unit or "years"
    value = int(milestone.after_value or 0)
    if unit == "days":
        unlock = allocation_start + timedelta(days=value)
    elif unit == "months":
        unlock = allocation_start + relativedelta(months=value)
    else:
        unlock = allocation_start + relativedelta(years=value)
    return as_of >= unlock


def _active_milestone(plan: AccrualPlan, allocation_start: date, as_of: date) -> Optional[AccrualMilestone]:
    """Highest seniority milestone that has been reached."""
    candidates = [
        m
        for m in (plan.milestones or [])
        if _milestone_active(m, allocation_start, as_of)
    ]
    if not candidates:
        return None

    def seniority_key(m: AccrualMilestone) -> Tuple[int, int]:
        unit_rank = {"days": 1, "months": 2, "years": 3}.get(m.after_unit or "years", 3)
        if m.milestone_start == "immediate" or not m.after_value:
            return (0, 0)
        return (unit_rank, int(m.after_value or 0))

    return sorted(candidates, key=seniority_key)[-1]


def get_or_create_balance(
    db: Session,
    employee_id: str,
    leave_type_id: str,
    year: int,
) -> LeaveBalance:
    bal = (
        db.query(LeaveBalance)
        .filter(
            LeaveBalance.employee_id == employee_id,
            LeaveBalance.leave_type_id == leave_type_id,
            LeaveBalance.year == year,
        )
        .first()
    )
    if bal:
        return bal
    bal = LeaveBalance(
        id=_gid("lb_"),
        employee_id=employee_id,
        leave_type_id=leave_type_id,
        year=year,
        entitled=0,
        allocated=0,
        accrued=0,
        carried_over=0,
        taken=0,
    )
    db.add(bal)
    db.flush()
    return bal


def _recompute_entitled(bal: LeaveBalance) -> None:
    bal.entitled = (
        float(bal.allocated or 0)
        + float(bal.accrued or 0)
        + float(bal.carried_over or 0)
    )


def post_ledger(
    db: Session,
    *,
    employee_id: str,
    leave_type_id: str,
    allocation_id: Optional[str],
    entry_type: str,
    amount: float,
    entry_date: date,
    note: str = "",
) -> None:
    db.add(
        AccrualLedger(
            id=_gid("al_"),
            employee_id=employee_id,
            leave_type_id=leave_type_id,
            allocation_id=allocation_id,
            entry_type=entry_type,
            amount=amount,
            entry_date=entry_date,
            note=note or None,
        )
    )


def apply_regular_allocation(db: Session, allocation: LeaveAllocation) -> LeaveBalance:
    """Credit a fixed regular allocation into the balance."""
    days = float(allocation.number_of_days or 0)
    year = allocation.start_date.year
    bal = get_or_create_balance(db, allocation.employee_id, allocation.leave_type_id, year)
    bal.allocated = float(bal.allocated or 0) + days
    _recompute_entitled(bal)
    bal.updated_at = datetime.utcnow()
    post_ledger(
        db,
        employee_id=allocation.employee_id,
        leave_type_id=allocation.leave_type_id,
        allocation_id=allocation.id,
        entry_type="allocation",
        amount=days,
        entry_date=allocation.start_date,
        note=f"Regular allocation {allocation.name}",
    )
    return bal


def run_accrual_for_allocation(
    db: Session,
    allocation: LeaveAllocation,
    as_of: Optional[date] = None,
) -> Dict[str, Any]:
    """Post missing accrual periods for one validated accrual allocation."""
    as_of = as_of or date.today()
    if allocation.status not in ("validate", "approved"):
        return {"allocation_id": allocation.id, "posted": 0, "skipped": "not_approved"}
    if allocation.allocation_type != "accrual" or not allocation.accrual_plan_id:
        return {"allocation_id": allocation.id, "posted": 0, "skipped": "not_accrual"}
    if allocation.start_date > as_of:
        return {"allocation_id": allocation.id, "posted": 0, "skipped": "not_started"}
    if allocation.end_date and allocation.end_date < as_of:
        effective_end = allocation.end_date
    else:
        effective_end = as_of

    plan = allocation.accrual_plan
    if not plan or not plan.is_active:
        return {"allocation_id": allocation.id, "posted": 0, "skipped": "inactive_plan"}

    seniority = _seniority_start(db, allocation, plan)
    milestone = _active_milestone(plan, seniority, as_of)
    if not milestone:
        return {"allocation_id": allocation.id, "posted": 0, "skipped": "no_milestone"}

    gain_at_end = (plan.accrued_gain_time or "end_of_period") == "end_of_period"
    last = allocation.last_accrual_date
    gen_start = allocation.start_date

    candidates = _posting_dates(gen_start, effective_end, milestone, gain_at_end)
    if last:
        candidates = [d for d in candidates if d > last]

    posted = 0
    skipped_no_attendance = 0

    for idx, post_date in enumerate(candidates):
        # Re-evaluate milestone at each date (seniority can change)
        ms = _active_milestone(plan, seniority, post_date) or milestone
        # If frequency config changes with seniority, regenerate is not done mid-loop;
        # amounts/caps still follow the active milestone.
        amount = float(ms.accrual_amount or 0)
        yearly_cap = float(ms.yearly_cap) if ms.yearly_cap is not None else None
        balance_cap = float(ms.balance_cap) if ms.balance_cap is not None else None
        freq = _norm_freq(ms.frequency)

        year = post_date.year
        # Reset yearly accrued counter on year change
        if allocation.last_accrual_date and allocation.last_accrual_date.year != year:
            allocation.accrued_this_year = 0

        if yearly_cap is not None and float(allocation.accrued_this_year or 0) >= yearly_cap:
            continue

        previous_post = candidates[idx - 1] if idx > 0 else last
        next_post = candidates[idx + 1] if idx + 1 < len(candidates) else None
        p_start, p_end = _period_bounds_for_post(
            post_date,
            previous_post=previous_post,
            next_post=next_post,
            allocation_start=allocation.start_date,
            frequency=freq,
            gain_at_end=gain_at_end,
            range_end=effective_end,
        )

        bal = get_or_create_balance(db, allocation.employee_id, allocation.leave_type_id, year)
        remaining_now = float(bal.entitled or 0) - float(bal.taken or 0)
        credit = amount
        worked_ratio = 1.0
        qualifying_units = None
        scheduled_units = None
        worked_hours = None

        if freq in _HOURLY_FREQUENCIES:
            worked_hours = _worked_hours_in_period(
                db, allocation.employee_id, p_start, p_end
            )
            if worked_hours <= 0:
                logger.info(
                    "Accrual skip (no attendance hours): allocation=%s employee=%s "
                    "date=%s frequency=%s period=%s..%s",
                    allocation.id,
                    allocation.employee_id,
                    post_date.isoformat(),
                    freq,
                    p_start.isoformat(),
                    p_end.isoformat(),
                )
                allocation.last_accrual_date = post_date
                skipped_no_attendance += 1
                continue
            credit = amount * worked_hours
        elif getattr(plan, "based_on_worked_time", False):
            worked_ratio, qualifying_units, scheduled_units = worked_ratio_for_period(
                db, allocation.employee_id, p_start, p_end
            )
            credit = amount * worked_ratio

        if balance_cap is not None and remaining_now + credit > balance_cap:
            credit = max(0.0, balance_cap - remaining_now)
        if yearly_cap is not None:
            room = yearly_cap - float(allocation.accrued_this_year or 0)
            credit = min(credit, max(0.0, room))
        if credit <= 0:
            # Still advance cursor for hourly already handled; for other freqs skip
            # without advancing would retry forever on capped periods — advance.
            allocation.last_accrual_date = post_date
            continue

        bal.accrued = float(bal.accrued or 0) + credit
        _recompute_entitled(bal)
        bal.updated_at = datetime.utcnow()
        allocation.accrued_this_year = float(allocation.accrued_this_year or 0) + credit
        allocation.last_accrual_date = post_date
        note = f"Accrual ({freq}) via {plan.name}"
        if freq in _HOURLY_FREQUENCIES and worked_hours is not None:
            note = f"{note}; worked_hours={worked_hours:.2f} (amount×hours)"
        elif getattr(plan, "based_on_worked_time", False):
            note = (
                f"{note}; worked_ratio={worked_ratio:.4f}"
                f" ({qualifying_units:.2f}/{scheduled_units:.2f} units)"
            )
        post_ledger(
            db,
            employee_id=allocation.employee_id,
            leave_type_id=allocation.leave_type_id,
            allocation_id=allocation.id,
            entry_type="accrual",
            amount=credit,
            entry_date=post_date,
            note=note,
        )
        posted += 1

    allocation.updated_at = datetime.utcnow()
    return {
        "allocation_id": allocation.id,
        "posted": posted,
        "skipped_no_attendance": skipped_no_attendance,
        "last_accrual_date": allocation.last_accrual_date.isoformat()
        if allocation.last_accrual_date
        else None,
        "accrued_this_year": float(allocation.accrued_this_year or 0),
    }


def _carry_over_expiry(
    carry_date: date,
    value: Optional[int],
    unit: Optional[str],
) -> Optional[date]:
    """Return expiry date from validity, or None when validity is unset (never expires)."""
    if value is None or int(value) <= 0:
        return None
    unit_norm = (unit or "months").strip().lower()
    n = int(value)
    if unit_norm == "days":
        return carry_date + timedelta(days=n)
    if unit_norm == "years":
        return carry_date + relativedelta(years=n)
    # months (default)
    return carry_date + relativedelta(months=n)


def consume_carried_over(
    db: Session,
    employee_id: str,
    leave_type_id: str,
    year: int,
    amount: float,
) -> float:
    """FIFO-consume unused carried lots when leave is taken. Does not touch LeaveBalance."""
    if amount <= 0:
        return 0.0
    lots = (
        db.query(CarriedOverLot)
        .filter(
            CarriedOverLot.employee_id == employee_id,
            CarriedOverLot.leave_type_id == leave_type_id,
            CarriedOverLot.year == year,
            CarriedOverLot.remaining > 0,
            CarriedOverLot.is_expired.is_(False),
        )
        .order_by(
            CarriedOverLot.expiry_date.asc().nullslast(),
            CarriedOverLot.created_at.asc(),
        )
        .all()
    )
    left = float(amount)
    consumed = 0.0
    for lot in lots:
        if left <= 0:
            break
        take = min(float(lot.remaining or 0), left)
        if take <= 0:
            continue
        lot.remaining = float(lot.remaining or 0) - take
        left -= take
        consumed += take
    return consumed


def expire_carried_over(db: Session, as_of: Optional[date] = None) -> Dict[str, Any]:
    """Remove unused carried amounts past their expiry; post negative adjustment ledger rows.

    Only carried_over portions expire — allocated/accrued balances are untouched.
    Lots without expiry_date never expire.
    """
    as_of = as_of or date.today()
    lots = (
        db.query(CarriedOverLot)
        .filter(
            CarriedOverLot.expiry_date.isnot(None),
            CarriedOverLot.expiry_date <= as_of,
            CarriedOverLot.remaining > 0,
            CarriedOverLot.is_expired.is_(False),
        )
        .all()
    )
    expired_rows: List[Dict[str, Any]] = []
    total_expired = 0.0
    for lot in lots:
        expire_amt = float(lot.remaining or 0)
        if expire_amt <= 0:
            lot.remaining = 0
            lot.is_expired = True
            continue

        bal = get_or_create_balance(db, lot.employee_id, lot.leave_type_id, lot.year)
        # Cap to what's still tracked as carried on the balance
        expire_amt = min(expire_amt, float(bal.carried_over or 0))
        if expire_amt <= 0:
            lot.remaining = 0
            lot.is_expired = True
            continue

        bal.carried_over = float(bal.carried_over or 0) - expire_amt
        _recompute_entitled(bal)
        bal.updated_at = datetime.utcnow()
        post_ledger(
            db,
            employee_id=lot.employee_id,
            leave_type_id=lot.leave_type_id,
            allocation_id=lot.allocation_id,
            entry_type="adjustment",
            amount=-expire_amt,
            entry_date=as_of,
            note=f"Expired carried-over balance (lot {lot.id}, expiry {lot.expiry_date})",
        )
        lot.remaining = 0
        lot.is_expired = True
        total_expired += expire_amt
        expired_rows.append(
            {
                "lot_id": lot.id,
                "employee_id": lot.employee_id,
                "leave_type_id": lot.leave_type_id,
                "year": lot.year,
                "expired": expire_amt,
                "expiry_date": lot.expiry_date.isoformat() if lot.expiry_date else None,
            }
        )
    return {
        "as_of": as_of.isoformat(),
        "lots_expired": len(expired_rows),
        "total_expired": total_expired,
        "results": expired_rows,
    }


def run_carry_over(
    db: Session,
    allocation: LeaveAllocation,
    from_year: int,
    to_year: int,
) -> Dict[str, Any]:
    """Apply milestone carry-over from one year balance to the next."""
    if allocation.allocation_type != "accrual" or not allocation.accrual_plan:
        return {"carried": 0, "skipped": "not_accrual"}
    plan = allocation.accrual_plan
    as_of = date(to_year, 1, 1)
    ms = _active_milestone(plan, _seniority_start(db, allocation, plan), as_of)
    if not ms:
        return {"carried": 0, "skipped": "no_milestone"}

    src = (
        db.query(LeaveBalance)
        .filter(
            LeaveBalance.employee_id == allocation.employee_id,
            LeaveBalance.leave_type_id == allocation.leave_type_id,
            LeaveBalance.year == from_year,
        )
        .first()
    )
    if not src:
        return {"carried": 0, "skipped": "no_source_balance"}

    unused = max(0.0, float(src.entitled or 0) - float(src.taken or 0))
    policy = ms.carry_over_policy or "lost"
    if policy == "lost":
        carried = 0.0
    elif policy == "unlimited":
        carried = unused
    else:  # limited
        limit = float(ms.carry_over_limit or 0)
        carried = min(unused, limit)

    if carried <= 0:
        return {"carried": 0}

    carry_date = date(to_year, 1, 1)
    expiry = _carry_over_expiry(
        carry_date,
        ms.carry_over_validity_value,
        ms.carry_over_validity_unit,
    )

    dest = get_or_create_balance(db, allocation.employee_id, allocation.leave_type_id, to_year)
    dest.carried_over = float(dest.carried_over or 0) + carried
    _recompute_entitled(dest)
    dest.updated_at = datetime.utcnow()
    post_ledger(
        db,
        employee_id=allocation.employee_id,
        leave_type_id=allocation.leave_type_id,
        allocation_id=allocation.id,
        entry_type="carry_over",
        amount=carried,
        entry_date=carry_date,
        note=f"Carry-over {from_year}→{to_year} ({policy})",
    )
    db.add(
        CarriedOverLot(
            id=_gid("col_"),
            employee_id=allocation.employee_id,
            leave_type_id=allocation.leave_type_id,
            allocation_id=allocation.id,
            year=to_year,
            amount=carried,
            remaining=carried,
            carry_date=carry_date,
            expiry_date=expiry,
            is_expired=False,
        )
    )
    allocation.accrued_this_year = 0
    return {
        "carried": carried,
        "from_year": from_year,
        "to_year": to_year,
        "expiry_date": expiry.isoformat() if expiry else None,
    }


def run_all_accruals(db: Session, as_of: Optional[date] = None) -> Dict[str, Any]:
    as_of = as_of or date.today()
    allocations = (
        db.query(LeaveAllocation)
        .filter(
            LeaveAllocation.status.in_(("validate", "approved")),
            LeaveAllocation.allocation_type == "accrual",
        )
        .all()
    )
    results = [run_accrual_for_allocation(db, a, as_of=as_of) for a in allocations]
    db.commit()
    return {
        "as_of": as_of.isoformat(),
        "allocations_processed": len(results),
        "total_posted": sum(r.get("posted", 0) for r in results),
        "results": results,
    }


def available_balance(db: Session, employee_id: str, leave_type_id: str, year: Optional[int] = None) -> float:
    year = year or date.today().year
    bal = (
        db.query(LeaveBalance)
        .filter(
            LeaveBalance.employee_id == employee_id,
            LeaveBalance.leave_type_id == leave_type_id,
            LeaveBalance.year == year,
        )
        .first()
    )
    if not bal:
        return 0.0
    return float(bal.entitled or 0) - float(bal.taken or 0)


def _simulate_future_accruals(
    db: Session,
    employee_id: str,
    leave_type_id: str,
    *,
    from_exclusive: date,
    as_of: date,
    starting_available: float,
) -> Tuple[float, List[Dict[str, Any]]]:
    """Read-only accrual simulation from day after from_exclusive through as_of.

    Future periods assume full milestone amounts (no attendance-based weighting).
    Does not mutate allocations, balances, or ledger rows.
    """
    if as_of <= from_exclusive:
        return 0.0, []

    allocations = (
        db.query(LeaveAllocation)
        .filter(
            LeaveAllocation.employee_id == employee_id,
            LeaveAllocation.leave_type_id == leave_type_id,
            LeaveAllocation.status.in_(("validate", "approved")),
            LeaveAllocation.allocation_type == "accrual",
        )
        .all()
    )

    total = 0.0
    details: List[Dict[str, Any]] = []
    # Running available used only for balance_cap simulation
    sim_available = float(starting_available)

    for allocation in allocations:
        plan = allocation.accrual_plan
        if not plan or not plan.is_active:
            continue
        if allocation.start_date > as_of:
            continue
        effective_end = as_of
        if allocation.end_date and allocation.end_date < as_of:
            effective_end = allocation.end_date

        seniority = _seniority_start(db, allocation, plan)
        milestone = _active_milestone(plan, seniority, as_of)
        if not milestone:
            continue

        gain_at_end = (plan.accrued_gain_time or "end_of_period") == "end_of_period"
        last = allocation.last_accrual_date
        candidates = _posting_dates(
            allocation.start_date, effective_end, milestone, gain_at_end
        )
        candidates = [d for d in candidates if d > from_exclusive and d <= as_of]
        if last:
            candidates = [d for d in candidates if d > last]

        sim_accrued_year = float(allocation.accrued_this_year or 0)
        sim_last_year = last.year if last else None

        for post_date in candidates:
            ms = _active_milestone(plan, seniority, post_date) or milestone
            amount = float(ms.accrual_amount or 0)
            yearly_cap = float(ms.yearly_cap) if ms.yearly_cap is not None else None
            balance_cap = float(ms.balance_cap) if ms.balance_cap is not None else None
            freq = _norm_freq(ms.frequency)

            if sim_last_year is not None and sim_last_year != post_date.year:
                sim_accrued_year = 0.0
            sim_last_year = post_date.year

            if yearly_cap is not None and sim_accrued_year >= yearly_cap:
                continue

            # Future attendance is unknown — skip hour-based frequencies
            if freq in _HOURLY_FREQUENCIES:
                continue

            credit = amount
            if balance_cap is not None and sim_available + credit > balance_cap:
                credit = max(0.0, balance_cap - sim_available)
            if yearly_cap is not None:
                room = yearly_cap - sim_accrued_year
                credit = min(credit, max(0.0, room))
            if credit <= 0:
                continue

            total += credit
            sim_available += credit
            sim_accrued_year += credit
            details.append(
                {
                    "allocation_id": allocation.id,
                    "date": post_date.isoformat(),
                    "amount": credit,
                    "frequency": freq,
                }
            )

    return total, details


def project_balance(
    db: Session,
    employee_id: str,
    leave_type_id: str,
    as_of: date,
    *,
    today: Optional[date] = None,
) -> Dict[str, Any]:
    """Project available leave balance at ``as_of`` without writing to the DB.

    Starts from today's available balance, adds simulated future accruals, and
    subtracts pending (planned) leave in the window. Approved future leave is
    already reflected in ``taken`` / current available.
    """
    today = today or date.today()
    if as_of < today:
        raise ValueError("as_of must be today or a future date")

    year = today.year
    bal = (
        db.query(LeaveBalance)
        .filter(
            LeaveBalance.employee_id == employee_id,
            LeaveBalance.leave_type_id == leave_type_id,
            LeaveBalance.year == year,
        )
        .first()
    )
    entitled = float(bal.entitled or 0) if bal else 0.0
    taken = float(bal.taken or 0) if bal else 0.0
    current_available = entitled - taken

    projected_accrual, accrual_schedule = _simulate_future_accruals(
        db,
        employee_id,
        leave_type_id,
        from_exclusive=today,
        as_of=as_of,
        starting_available=current_available,
    )

    # Planned = pending requests overlapping (today, as_of]
    pending_rows = (
        db.query(LeaveRequest)
        .filter(
            LeaveRequest.employee_id == employee_id,
            LeaveRequest.leave_type_id == leave_type_id,
            LeaveRequest.status == "pending",
            LeaveRequest.from_date <= as_of,
            LeaveRequest.to_date >= today,
        )
        .all()
    )
    planned_leave = sum(float(r.days or 0) for r in pending_rows)

    # Approved leave dated in the future (already deducted from taken)
    approved_future_rows = (
        db.query(LeaveRequest)
        .filter(
            LeaveRequest.employee_id == employee_id,
            LeaveRequest.leave_type_id == leave_type_id,
            LeaveRequest.status == "approved",
            LeaveRequest.from_date > today,
            LeaveRequest.from_date <= as_of,
        )
        .all()
    )
    approved_future_leave = sum(float(r.days or 0) for r in approved_future_rows)

    projected_available = current_available + projected_accrual - planned_leave

    return {
        "employee_id": employee_id,
        "leave_type_id": leave_type_id,
        "as_of": as_of.isoformat(),
        "as_of_today": today.isoformat(),
        "current_available": current_available,
        "entitled": entitled,
        "taken": taken,
        "projected_accrual": projected_accrual,
        "planned_leave": planned_leave,
        "approved_future_leave": approved_future_leave,
        "projected_available": projected_available,
        "accrual_schedule": accrual_schedule,
        "planned_requests": [
            {
                "id": r.id,
                "from_date": r.from_date.isoformat() if r.from_date else None,
                "to_date": r.to_date.isoformat() if r.to_date else None,
                "days": float(r.days or 0),
                "status": r.status,
            }
            for r in pending_rows
        ],
    }
