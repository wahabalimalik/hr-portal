"""LeaveType approval routing for requests and allocations.

Routes: none | officer | employee_approver | both
"""

from __future__ import annotations

from typing import Optional, Tuple

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.employee import Employee
from app.models.leave import LeaveAllocation, LeaveRequest, LeaveType
from app.models.user import User

APPROVAL_ROUTES = frozenset({"none", "officer", "employee_approver", "both"})
STAGE_APPROVER = "approver_pending"
STAGE_OFFICER = "officer_pending"


def normalize_route(raw: Optional[str], default: str = "officer") -> str:
    route = (raw or default).strip().lower()
    return route if route in APPROVAL_ROUTES else default


def is_officer(user: User) -> bool:
    """Time Off Officer / admin gate used by this portal."""
    return bool(getattr(user, "is_superuser", False) or user.role in ("admin", "manager"))


def employee_for_user(db: Session, user: User) -> Optional[Employee]:
    if user.id:
        emp = db.query(Employee).filter(Employee.user_id == user.id).first()
        if emp:
            return emp
    return db.query(Employee).filter(Employee.email == user.email).first()


def designated_approver_id(db: Session, employee_id: str) -> Optional[str]:
    """Employee's manager / approver (manager_id, or optional approver_id)."""
    emp = db.query(Employee).filter(Employee.id == employee_id).first()
    if not emp:
        return None
    return getattr(emp, "approver_id", None) or emp.manager_id


def is_designated_approver(db: Session, user: User, employee_id: str) -> bool:
    actor = employee_for_user(db, user)
    if not actor:
        return False
    return actor.id == designated_approver_id(db, employee_id)


def can_act_as_approver(db: Session, user: User, employee_id: str) -> bool:
    """Manager of the employee, or an officer/admin."""
    return is_designated_approver(db, user, employee_id) or is_officer(user)


def initial_request_state(route: str) -> Tuple[str, Optional[str]]:
    """Return (status, approval_stage) for a newly created leave request."""
    route = normalize_route(route)
    if route == "none":
        return "approved", None
    if route == "both":
        return "pending", STAGE_APPROVER
    return "pending", None


def assert_can_decide_request(
    db: Session,
    user: User,
    lr: LeaveRequest,
    lt: LeaveType,
) -> str:
    """Authorize the current user for the next approval step. Returns route."""
    if lr.status != "pending":
        raise HTTPException(status_code=400, detail=f"Request is already {lr.status}")

    route = normalize_route(getattr(lt, "request_approval", None))
    if route == "none":
        raise HTTPException(status_code=400, detail="Request does not require approval")

    if route == "officer":
        if not is_officer(user):
            raise HTTPException(status_code=403, detail="Only a Time Off Officer can approve this request")
        return route

    if route == "employee_approver":
        if not can_act_as_approver(db, user, lr.employee_id):
            raise HTTPException(
                status_code=403,
                detail="Only the employee's approver (or an officer) can approve this request",
            )
        return route

    # both
    stage = lr.approval_stage or STAGE_APPROVER
    if stage == STAGE_APPROVER:
        if not can_act_as_approver(db, user, lr.employee_id):
            raise HTTPException(
                status_code=403,
                detail="Waiting for the employee's approver",
            )
        return route
    if stage == STAGE_OFFICER:
        if not is_officer(user):
            raise HTTPException(
                status_code=403,
                detail="Waiting for a Time Off Officer",
            )
        return route
    raise HTTPException(status_code=400, detail=f"Unknown approval stage '{stage}'")


def apply_request_approval_step(
    db: Session,
    user: User,
    lr: LeaveRequest,
    lt: LeaveType,
) -> bool:
    """Advance a leave request one approval step.

    Returns True when the request is fully approved (caller should deduct balance).
    """
    route = assert_can_decide_request(db, user, lr, lt)
    actor = employee_for_user(db, user)

    if route == "both":
        stage = lr.approval_stage or STAGE_APPROVER
        if stage == STAGE_APPROVER:
            lr.approval_stage = STAGE_OFFICER
            if actor:
                lr.first_approver_id = actor.id
                lr.approver_id = actor.id
            lr.status = "pending"
            return False
        # officer final step
        if actor:
            lr.second_approver_id = actor.id
            lr.approver_id = actor.id
        lr.approval_stage = None
        lr.status = "approved"
        return True

    # officer or employee_approver — single step
    if actor:
        lr.approver_id = actor.id
        lr.first_approver_id = actor.id
    lr.approval_stage = None
    lr.status = "approved"
    return True


def initial_allocation_on_create(route: str) -> Tuple[str, Optional[str], bool]:
    """Return (status, approval_stage, activate_now) for a new allocation."""
    route = normalize_route(route)
    if route == "none":
        return "validate", None, True
    return "draft", None, False


def initial_allocation_on_employee_request(route: str) -> Tuple[str, Optional[str], bool]:
    """Return (status, approval_stage, activate_now) for an employee-submitted request.

    Lands as ``pending`` (awaiting approval) unless allocation_approval is ``none``.
    """
    route = normalize_route(route)
    if route == "none":
        return "validate", None, True
    if route == "both":
        return "pending", STAGE_APPROVER, False
    return "pending", None, False


def prepare_allocation_confirm(allocation: LeaveAllocation, lt: LeaveType) -> None:
    route = normalize_route(getattr(lt, "allocation_approval", None))
    allocation.status = "confirm"
    if route == "both":
        allocation.approval_stage = STAGE_APPROVER
    else:
        allocation.approval_stage = None


def assert_can_approve_allocation(
    db: Session,
    user: User,
    allocation: LeaveAllocation,
    lt: LeaveType,
) -> str:
    status = (allocation.status or "").strip().lower()
    if status in ("validate", "approved"):
        raise HTTPException(status_code=400, detail="Allocation is already validated")
    if status in ("refuse", "refused", "cancel", "cancelled"):
        raise HTTPException(status_code=400, detail=f"Cannot approve allocation in '{status}' state")

    route = normalize_route(getattr(lt, "allocation_approval", None))
    if route == "none":
        # Already auto-validated on create; allow officer re-trigger as no-op upstream
        return route

    if route == "officer":
        if not is_officer(user):
            raise HTTPException(status_code=403, detail="Only a Time Off Officer can approve this allocation")
        return route

    if route == "employee_approver":
        if not can_act_as_approver(db, user, allocation.employee_id):
            raise HTTPException(
                status_code=403,
                detail="Only the employee's approver (or an officer) can approve this allocation",
            )
        return route

    # both
    stage = allocation.approval_stage or STAGE_APPROVER
    if stage == STAGE_APPROVER:
        if not can_act_as_approver(db, user, allocation.employee_id):
            raise HTTPException(status_code=403, detail="Waiting for the employee's approver")
        return route
    if stage == STAGE_OFFICER:
        if not is_officer(user):
            raise HTTPException(status_code=403, detail="Waiting for a Time Off Officer")
        return route
    raise HTTPException(status_code=400, detail=f"Unknown approval stage '{stage}'")


def apply_allocation_approval_step(
    db: Session,
    user: User,
    allocation: LeaveAllocation,
    lt: LeaveType,
) -> bool:
    """Advance an allocation one approval step.

    Returns True when validated (caller should post credit / run accrual).
    """
    route = assert_can_approve_allocation(db, user, allocation, lt)
    actor = employee_for_user(db, user)

    if route == "none":
        allocation.status = "validate"
        allocation.approval_stage = None
        return True

    if route == "both":
        stage = allocation.approval_stage or STAGE_APPROVER
        if stage == STAGE_APPROVER:
            allocation.status = "confirm"
            allocation.approval_stage = STAGE_OFFICER
            if actor:
                allocation.first_approver_id = actor.id
            return False
        allocation.status = "validate"
        allocation.approval_stage = None
        if actor:
            allocation.second_approver_id = actor.id
        return True

    # officer / employee_approver
    allocation.status = "validate"
    allocation.approval_stage = None
    if actor:
        allocation.first_approver_id = actor.id
    return True
