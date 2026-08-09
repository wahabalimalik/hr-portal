"""Background jobs for Time Off accruals, carry-over, and carry-over expiry.

Shares accrual helpers with the manual API endpoints.
"""

from __future__ import annotations

import calendar
import logging
from datetime import date
from typing import Any, Dict, Optional, Tuple

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from tzlocal import get_localzone

from app.database import SessionLocal
from app.models.leave import AccrualLedger, AccrualPlan, LeaveAllocation
from app.services.accrual import expire_carried_over, run_all_accruals, run_carry_over

logger = logging.getLogger(__name__)

_scheduler: Optional[BackgroundScheduler] = None

# Early morning daily run (local server time)
_ACCRUAL_CRON = CronTrigger(hour=2, minute=0, timezone=get_localzone())


def carry_over_md_for_plan(
    plan: AccrualPlan,
    allocation: LeaveAllocation,
) -> Tuple[int, int]:
    """Return (month, day) of the plan's effective carry-over anniversary."""
    mode = (plan.carry_over_time or "start_of_year").strip().lower()
    if mode == "allocation_date" and allocation.start_date:
        return allocation.start_date.month, allocation.start_date.day
    if mode == "custom":
        month = int(plan.carry_over_month or 1)
        day = int(plan.carry_over_day or 1)
        month = min(max(month, 1), 12)
        max_day = calendar.monthrange(date.today().year, month)[1]
        day = min(max(day, 1), max_day)
        return month, day
    # start_of_year (default)
    return 1, 1


def _is_carry_over_due(plan: AccrualPlan, allocation: LeaveAllocation, as_of: date) -> bool:
    month, day = carry_over_md_for_plan(plan, allocation)
    # Clamp day for shorter months (e.g. Feb 30 → Feb 28/29)
    max_day = calendar.monthrange(as_of.year, month)[1]
    day = min(day, max_day)
    return as_of.month == month and as_of.day == day


def _already_carried(db, allocation_id: str, to_year: int) -> bool:
    """Skip if a carry-over ledger entry already exists for the destination year."""
    exists = (
        db.query(AccrualLedger.id)
        .filter(
            AccrualLedger.allocation_id == allocation_id,
            AccrualLedger.entry_type == "carry_over",
            AccrualLedger.entry_date >= date(to_year, 1, 1),
            AccrualLedger.entry_date <= date(to_year, 12, 31),
        )
        .first()
    )
    return exists is not None


def job_run_accruals(as_of: Optional[date] = None) -> Dict[str, Any]:
    """Daily accrual posting — opens its own DB session."""
    as_of = as_of or date.today()
    db = SessionLocal()
    try:
        logger.info("Scheduler: starting daily accrual run (as_of=%s)", as_of.isoformat())
        result = run_all_accruals(db, as_of=as_of)
        logger.info(
            "Scheduler: accrual run done — processed=%s posted=%s",
            result.get("allocations_processed"),
            result.get("total_posted"),
        )
        return result
    except Exception:
        logger.exception("Scheduler: accrual run failed")
        try:
            db.rollback()
        except Exception:
            pass
        return {"error": "accrual_run_failed", "as_of": as_of.isoformat()}
    finally:
        db.close()


def job_run_due_carry_overs(as_of: Optional[date] = None) -> Dict[str, Any]:
    """Carry-over for allocations whose plan carry-over date is today."""
    as_of = as_of or date.today()
    to_year = as_of.year
    from_year = to_year - 1
    db = SessionLocal()
    try:
        logger.info("Scheduler: checking carry-overs due on %s", as_of.isoformat())
        allocations = (
            db.query(LeaveAllocation)
            .filter(
                LeaveAllocation.status.in_(("validate", "approved")),
                LeaveAllocation.allocation_type == "accrual",
            )
            .all()
        )
        results = []
        for allocation in allocations:
            plan = allocation.accrual_plan
            if not plan or not plan.is_active:
                continue
            if not _is_carry_over_due(plan, allocation, as_of):
                continue
            if _already_carried(db, allocation.id, to_year):
                results.append(
                    {
                        "allocation_id": allocation.id,
                        "skipped": "already_carried",
                        "to_year": to_year,
                    }
                )
                continue
            try:
                result = run_carry_over(db, allocation, from_year, to_year)
                results.append({"allocation_id": allocation.id, **result})
            except Exception:
                logger.exception(
                    "Scheduler: carry-over failed for allocation %s",
                    allocation.id,
                )
                results.append({"allocation_id": allocation.id, "error": "carry_over_failed"})
        db.commit()
        total = sum(float(r.get("carried") or 0) for r in results)
        logger.info(
            "Scheduler: carry-over done — candidates=%s total_carried=%s",
            len(results),
            total,
        )
        return {
            "as_of": as_of.isoformat(),
            "from_year": from_year,
            "to_year": to_year,
            "results": results,
            "total_carried": total,
        }
    except Exception:
        logger.exception("Scheduler: carry-over job failed")
        try:
            db.rollback()
        except Exception:
            pass
        return {"error": "carry_over_job_failed", "as_of": as_of.isoformat()}
    finally:
        db.close()


def job_expire_carried_over(as_of: Optional[date] = None) -> Dict[str, Any]:
    """Expire unused carried-over lots past their validity date."""
    as_of = as_of or date.today()
    db = SessionLocal()
    try:
        logger.info("Scheduler: expiring carried-over balances (as_of=%s)", as_of.isoformat())
        result = expire_carried_over(db, as_of=as_of)
        db.commit()
        logger.info(
            "Scheduler: carry-over expiry done — lots=%s total=%s",
            result.get("lots_expired"),
            result.get("total_expired"),
        )
        return result
    except Exception:
        logger.exception("Scheduler: carry-over expiry failed")
        try:
            db.rollback()
        except Exception:
            pass
        return {"error": "expire_carried_over_failed", "as_of": as_of.isoformat()}
    finally:
        db.close()


def job_daily_leave_maintenance() -> None:
    """Combined early-morning job: accruals, due carry-overs, then expiry."""
    job_run_accruals()
    job_run_due_carry_overs()
    job_expire_carried_over()


def start_scheduler() -> Optional[BackgroundScheduler]:
    """Start the background scheduler (idempotent)."""
    global _scheduler
    if _scheduler is not None and _scheduler.running:
        logger.info("Scheduler already running")
        return _scheduler

    local_tz = get_localzone()
    scheduler = BackgroundScheduler(timezone=local_tz)
    scheduler.add_job(
        job_daily_leave_maintenance,
        trigger=_ACCRUAL_CRON,
        id="daily_leave_accrual_and_carry_over",
        name="Daily leave accrual + carry-over + expiry",
        replace_existing=True,
        max_instances=1,
        coalesce=True,
    )
    scheduler.start()
    _scheduler = scheduler

    job = scheduler.get_job("daily_leave_accrual_and_carry_over")
    next_run = job.next_run_time if job else None
    logger.info(
        "Scheduler started — daily accrual/carry-over/expiry scheduled (next run: %s)",
        next_run,
    )
    return scheduler


def shutdown_scheduler() -> None:
    """Stop the background scheduler if running."""
    global _scheduler
    if _scheduler is None:
        return
    try:
        if _scheduler.running:
            _scheduler.shutdown(wait=False)
            logger.info("Scheduler shut down")
    except Exception:
        logger.exception("Scheduler shutdown failed")
    finally:
        _scheduler = None
