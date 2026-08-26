"""
HR Portal API - FastAPI backend backed exclusively by PostgreSQL.

All data lives in Postgres — there is no Odoo integration. The auth
flow (login, signup-request/OTP, forgot/reset/set-password) mirrors the
customer-portal so shared translations, redux slices and public pages
remain drop-in compatible.

Endpoints (prefixed with ``/api``):

Auth
    POST  /auth/login
    POST  /auth/signup-request     (email + employee_code -> OTP mail)
    POST  /auth/signup             (no-op success response, kept for parity)
    POST  /auth/set-password
    POST  /auth/forgot-password
    POST  /auth/reset-password
    GET   /auth/me
    POST  /auth/logout

Profile
    GET   /profile
    PATCH /profile

Dashboard
    GET   /dashboard
    GET   /company                 (branding: name/logo)
    GET   /features                (feature toggles - static defaults)
    GET   /health

Employees
    GET   /employees
    POST  /employees
    GET   /employees/{id}
    PATCH /employees/{id}
    DELETE /employees/{id}
    GET   /employees/me

Departments
    GET   /departments
    POST  /departments

Attendance
    POST  /attendance/check-in
    POST  /attendance/check-out
    GET   /attendance/me
    GET   /attendance              (admin/manager - all)

Leaves
    GET   /leaves/types
    POST  /leaves/types            (admin)
    GET   /leaves/requests         (mine or all if admin/manager)
    POST  /leaves/requests
    POST  /leaves/requests/{id}/approve
    POST  /leaves/requests/{id}/reject
    GET   /leaves/balances/me
    GET   /leaves/balances         (admin)

Payroll
    GET   /payroll/payslips/me
    GET   /payroll/payslips        (admin)
    GET   /payroll/payslips/{id}
    POST  /payroll/payslips        (admin)

Documents
    GET   /documents/me
    GET   /documents               (admin)
    POST  /documents               (admin)
    DELETE /documents/{id}         (admin)

Announcements
    GET   /announcements
    POST  /announcements           (admin)
    DELETE /announcements/{id}     (admin)
"""

from __future__ import annotations

import json
import logging
import secrets
import string
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional
from urllib.parse import unquote
from uuid import uuid4

from pathlib import Path

from fastapi import Body, Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.database import Base, SessionLocal, engine, get_db
from app.models import (
    AVAILABLE_MENU_KEYS,
    AVAILABLE_MENUS,
    AccessGroup,
    AccessGroupMenu,
    AccessGroupUser,
    AccrualLedger,
    AccrualMilestone,
    AccrualPlan,
    CarriedOverLot,
    Announcement,
    Attendance,
    Company,
    Department,
    Employee,
    EmployeeDocument,
    LeaveAllocation,
    LeaveBalance,
    LeaveRequest,
    LeaveType,
    Payslip,
    PublicHoliday,
    User,
)
from app.services.accrual import (
    apply_regular_allocation,
    available_balance,
    consume_carried_over,
    expire_carried_over,
    get_or_create_balance,
    project_balance,
    run_accrual_for_allocation,
    run_all_accruals,
    run_carry_over,
)
from app.services.approval import (
    STAGE_APPROVER,
    apply_allocation_approval_step,
    apply_request_approval_step,
    assert_can_decide_request,
    designated_approver_id,
    initial_allocation_on_create,
    initial_allocation_on_employee_request,
    initial_request_state,
    is_officer,
    normalize_route,
    prepare_allocation_confirm,
)
from app.services.calendar import parse_time, request_duration_days
from app.services.email import (
    send_otp_email,
    send_password_reset_email,
)
from app.services.scheduler import shutdown_scheduler, start_scheduler

logger = logging.getLogger(__name__)

_UPLOAD_DIR = Path(__file__).resolve().parent / "uploads"
_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(
    title=settings.app.name,
    description="HR Portal API - PostgreSQL backend, no Odoo",
    version=settings.app.version,
)


# =============================================================================
# CORS
# =============================================================================

if settings.cors.origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors.origins,
        allow_credentials=settings.cors.allow_credentials,
        allow_methods=settings.cors.allow_methods,
        allow_headers=settings.cors.allow_headers,
    )
else:
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=(
            r"http://(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|"
            r"192\.168\.\d+\.\d+|172\.(1[6-9]|2[0-9]|3[0-1])\.\d+\.\d+)"
            r":(3000|3001|3008)"
        ),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )


@app.exception_handler(Exception)
async def general_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled exception: %s", exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error", "error": str(exc)},
    )


# =============================================================================
# Helpers
# =============================================================================

def generate_id(prefix: str = "") -> str:
    return f"{prefix}{uuid4().hex[:8]}"


def generate_otp() -> str:
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(8))


def generate_reset_token() -> str:
    return secrets.token_urlsafe(32)


def _user_from_request(request: Request, db: Session) -> Optional[User]:
    """Resolve the caller from the ``session`` cookie or ``X-User-Email``.

    The frontend stores a JSON-encoded snapshot of the user object in a
    ``session`` cookie after login; we accept both raw and URL-encoded
    payloads.
    """
    try:
        session_cookie = request.cookies.get("session")
        if session_cookie:
            try:
                decoded = unquote(session_cookie)
                data = json.loads(decoded)
                email = data.get("email")
                if email:
                    user = db.query(User).filter(User.email == email).first()
                    if user:
                        return user
            except (json.JSONDecodeError, KeyError, AttributeError):
                pass
        header_email = request.headers.get("X-User-Email")
        if header_email:
            user = db.query(User).filter(User.email == header_email).first()
            if user:
                return user
    except Exception as exc:
        logger.warning("Failed to resolve user context: %s", exc)
    return None


def require_user(request: Request, db: Session = Depends(get_db)) -> User:
    user = _user_from_request(request, db)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is not active")
    return user


def require_admin(request: Request, db: Session = Depends(get_db)) -> User:
    user = require_user(request, db)
    if getattr(user, "is_superuser", False) or user.role in ("admin", "manager"):
        return user
    raise HTTPException(status_code=403, detail="Admin privileges required")


def require_superuser(request: Request, db: Session = Depends(get_db)) -> User:
    user = require_user(request, db)
    if not getattr(user, "is_superuser", False):
        raise HTTPException(status_code=403, detail="Superuser privileges required")
    return user


def _menus_for_user(db: Session, user: User) -> List[str]:
    """Resolve menu keys the user may see.

    Superusers get every menu. Everyone else gets the union of menus from
    their access groups, plus ``profile`` as a baseline.
    """
    if getattr(user, "is_superuser", False):
        return sorted(AVAILABLE_MENU_KEYS)

    rows = (
        db.query(AccessGroupMenu.menu_key)
        .join(AccessGroup, AccessGroup.id == AccessGroupMenu.group_id)
        .join(AccessGroupUser, AccessGroupUser.group_id == AccessGroup.id)
        .filter(AccessGroupUser.user_id == user.id)
        .distinct()
        .all()
    )
    menus = {r[0] for r in rows if r[0] in AVAILABLE_MENU_KEYS}
    menus.add("profile")
    # Parent settings if any settings.* child is present
    if any(m.startswith("settings.") for m in menus):
        menus.add("settings")
    return sorted(menus)


def require_menu(menu_key: str):
    """Dependency factory: require superuser or an assigned menu key.

    Holding the parent ``settings`` key also grants every ``settings.*`` child.
    """

    def _dep(request: Request, db: Session = Depends(get_db)) -> User:
        user = require_user(request, db)
        if getattr(user, "is_superuser", False):
            return user
        allowed = set(_menus_for_user(db, user))
        if menu_key in allowed:
            return user
        if menu_key.startswith("settings.") and "settings" in allowed:
            return user
        raise HTTPException(status_code=403, detail=f"Menu access required: {menu_key}")

    return _dep


def _employee_for_user(db: Session, user: User) -> Optional[Employee]:
    if user.id:
        emp = db.query(Employee).filter(Employee.user_id == user.id).first()
        if emp:
            return emp
    return db.query(Employee).filter(Employee.email == user.email).first()


def _ensure_default_company(db: Session) -> Company:
    company = db.query(Company).order_by(Company.created_at.asc()).first()
    if company:
        return company
    company = Company(
        id="company_default",
        name="My Company",
        email=settings.email.from_email,
        phone="",
        website="",
        address="",
        logo_url=None,
    )
    db.add(company)
    db.commit()
    db.refresh(company)
    return company


def _serialize_company(company: Company) -> Dict[str, Any]:
    return {
        "id": company.id,
        "name": company.name,
        "logo_url": company.logo_url,
        "logo": company.logo_url,
        "email": company.email or "",
        "phone": company.phone or "",
        "website": company.website or "",
        "address": company.address or "",
    }


def _serialize_user(user: User) -> Dict[str, Any]:
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "employee_code": user.employee_code,
        "role": user.role,
        "profile_image": user.profile_image,
        "is_active": bool(user.is_active),
        "is_activated": bool(user.is_activated),
        "is_superuser": bool(getattr(user, "is_superuser", False)),
        "created_at": user.created_at.isoformat() if user.created_at else None,
        "updated_at": user.updated_at.isoformat() if user.updated_at else None,
    }


def _serialize_user_detail(user: User, db: Session) -> Dict[str, Any]:
    data = _serialize_user(user)
    emp = db.query(Employee).filter(Employee.user_id == user.id).first()
    groups = (
        db.query(AccessGroup)
        .join(AccessGroupUser, AccessGroupUser.group_id == AccessGroup.id)
        .filter(AccessGroupUser.user_id == user.id)
        .order_by(AccessGroup.name)
        .all()
    )
    data["employee"] = _serialize_employee(emp) if emp else None
    data["access_groups"] = [{"id": g.id, "name": g.name} for g in groups]
    return data


def _serialize_employee(emp: Employee) -> Dict[str, Any]:
    return {
        "id": emp.id,
        "user_id": emp.user_id,
        "has_user": bool(emp.user_id),
        "employee_code": emp.employee_code,
        "first_name": emp.first_name,
        "last_name": emp.last_name,
        "full_name": emp.full_name,
        "email": emp.email,
        "phone": emp.phone,
        "job_title": emp.job_title,
        "department_id": emp.department_id,
        "department_name": emp.department.name_en if emp.department else None,
        "manager_id": emp.manager_id,
        "hire_date": emp.hire_date.isoformat() if emp.hire_date else None,
        "contract_type": emp.contract_type,
        "status": emp.status,
        "salary": float(emp.salary) if emp.salary is not None else None,
        "currency": emp.currency,
        "date_of_birth": emp.date_of_birth.isoformat() if emp.date_of_birth else None,
        "nationality": emp.nationality,
        "address": emp.address,
    }


def _serialize_department(dep: Department) -> Dict[str, Any]:
    return {
        "id": dep.id,
        "name_en": dep.name_en,
        "name_ar": dep.name_ar,
        "manager_id": dep.manager_id,
        "employee_count": len(dep.employees) if dep.employees else 0,
    }


def _serialize_leave_type(lt: LeaveType) -> Dict[str, Any]:
    return {
        "id": lt.id,
        "name_en": lt.name_en,
        "name_ar": lt.name_ar,
        "default_days_per_year": float(lt.default_days_per_year or 0),
        "is_paid": bool(lt.is_paid),
        "color": lt.color,
        "duration_type": getattr(lt, "duration_type", None) or "day",
        "count_as": getattr(lt, "count_as", None) or "absence",
        "requires_allocation": bool(getattr(lt, "requires_allocation", True)),
        "allow_employee_allocation_request": bool(
            getattr(lt, "allow_employee_allocation_request", False)
        ),
        "request_approval": getattr(lt, "request_approval", None) or "officer",
        "allocation_approval": getattr(lt, "allocation_approval", None) or "officer",
        "allow_negative": bool(getattr(lt, "allow_negative", False)),
        "negative_cap": float(getattr(lt, "negative_cap", 0) or 0),
        "require_supporting_document": bool(
            getattr(lt, "require_supporting_document", False)
        ),
        "ignore_public_holidays": bool(getattr(lt, "ignore_public_holidays", False)),
        "hide_on_dashboard": bool(getattr(lt, "hide_on_dashboard", False)),
        "eligible_for_accrual_rate": bool(getattr(lt, "eligible_for_accrual_rate", True)),
        "is_active": bool(getattr(lt, "is_active", True)),
    }


def _serialize_milestone(m: AccrualMilestone) -> Dict[str, Any]:
    return {
        "id": m.id,
        "plan_id": m.plan_id,
        "name": m.name or "",
        "sequence": m.sequence or 10,
        "milestone_start": m.milestone_start or "immediate",
        "after_value": m.after_value or 0,
        "after_unit": m.after_unit or "years",
        "accrual_amount": float(m.accrual_amount or 0),
        "frequency": m.frequency or "monthly",
        "frequency_day": m.frequency_day,
        "frequency_day_2": getattr(m, "frequency_day_2", None),
        "frequency_month": getattr(m, "frequency_month", None),
        "frequency_month_2": getattr(m, "frequency_month_2", None),
        "yearly_cap": float(m.yearly_cap) if m.yearly_cap is not None else None,
        "balance_cap": float(m.balance_cap) if m.balance_cap is not None else None,
        "carry_over_policy": m.carry_over_policy or "limited",
        "carry_over_limit": float(m.carry_over_limit) if m.carry_over_limit is not None else None,
        "carry_over_validity_value": m.carry_over_validity_value,
        "carry_over_validity_unit": m.carry_over_validity_unit,
    }


def _normalize_seniority_from(raw: Any) -> str:
    value = str(raw or "allocation_date").strip().lower()
    if value in ("hire_date", "join_date"):
        return "hire_date"
    return "allocation_date"


def _milestone_create_kwargs(plan_id: str, ms: dict, idx: int) -> Dict[str, Any]:
    return {
        "id": generate_id("am_"),
        "plan_id": plan_id,
        "name": ms.get("name") or f"Milestone {idx + 1}",
        "sequence": ms.get("sequence", (idx + 1) * 10),
        "milestone_start": ms.get("milestone_start") or "immediate",
        "after_value": ms.get("after_value") or 0,
        "after_unit": ms.get("after_unit") or "years",
        "accrual_amount": ms.get("accrual_amount") or 0,
        "frequency": ms.get("frequency") or "monthly",
        "frequency_day": ms.get("frequency_day"),
        "frequency_day_2": ms.get("frequency_day_2"),
        "frequency_month": ms.get("frequency_month"),
        "frequency_month_2": ms.get("frequency_month_2"),
        "yearly_cap": ms.get("yearly_cap"),
        "balance_cap": ms.get("balance_cap"),
        "carry_over_policy": ms.get("carry_over_policy") or "limited",
        "carry_over_limit": ms.get("carry_over_limit"),
        "carry_over_validity_value": ms.get("carry_over_validity_value"),
        "carry_over_validity_unit": ms.get("carry_over_validity_unit"),
    }


def _serialize_accrual_plan(plan: AccrualPlan) -> Dict[str, Any]:
    return {
        "id": plan.id,
        "name": plan.name,
        "description": plan.description or "",
        "accrued_gain_time": plan.accrued_gain_time or "end_of_period",
        "based_on_worked_time": bool(plan.based_on_worked_time),
        "carry_over_time": plan.carry_over_time or "start_of_year",
        "carry_over_month": plan.carry_over_month,
        "carry_over_day": plan.carry_over_day,
        "seniority_from": getattr(plan, "seniority_from", None) or "allocation_date",
        "is_active": bool(plan.is_active),
        "milestones": [_serialize_milestone(m) for m in (plan.milestones or [])],
        "milestone_count": len(plan.milestones or []),
    }


_ALLOCATION_STATUS_LEGACY = {
    "pending": "confirm",
    "approved": "validate",
    "refused": "refuse",
    "cancelled": "cancel",
}
_ALLOCATION_STATUSES = ("draft", "confirm", "validate", "refuse", "cancel")
_ALLOCATION_ACTIVE_STATUSES = ("validate", "approved")


def _normalize_allocation_status(status: Optional[str]) -> str:
    raw = (status or "draft").strip().lower()
    mapped = _ALLOCATION_STATUS_LEGACY.get(raw, raw)
    return mapped if mapped in _ALLOCATION_STATUSES else "draft"


def _activate_allocation(db: Session, allocation: LeaveAllocation) -> None:
    """Post opening balance / run accrual when an allocation becomes validated."""
    if allocation.allocation_type == "regular":
        apply_regular_allocation(db, allocation)
    else:
        run_accrual_for_allocation(db, allocation)


def _serialize_allocation(a: LeaveAllocation) -> Dict[str, Any]:
    return {
        "id": a.id,
        "name": a.name,
        "employee_id": a.employee_id,
        "employee_name": a.employee.full_name if a.employee else "",
        "leave_type_id": a.leave_type_id,
        "leave_type_name": a.leave_type.name_en if a.leave_type else "",
        "allocation_type": a.allocation_type or "regular",
        "accrual_plan_id": a.accrual_plan_id,
        "accrual_plan_name": a.accrual_plan.name if a.accrual_plan else None,
        "number_of_days": float(a.number_of_days or 0),
        "start_date": a.start_date.isoformat() if a.start_date else None,
        "end_date": a.end_date.isoformat() if a.end_date else None,
        "status": _normalize_allocation_status(a.status),
        "notes": a.notes or "",
        "last_accrual_date": a.last_accrual_date.isoformat() if a.last_accrual_date else None,
        "accrued_this_year": float(a.accrued_this_year or 0),
        "approval_stage": getattr(a, "approval_stage", None),
        "first_approver_id": getattr(a, "first_approver_id", None),
        "second_approver_id": getattr(a, "second_approver_id", None),
        "allocation_approval": (
            normalize_route(getattr(a.leave_type, "allocation_approval", None))
            if a.leave_type
            else "officer"
        ),
    }


def _serialize_leave_request(lr: LeaveRequest, current: Optional[User] = None, db: Optional[Session] = None) -> Dict[str, Any]:
    route = (
        normalize_route(getattr(lr.leave_type, "request_approval", None))
        if lr.leave_type
        else "officer"
    )
    can_approve = False
    if current is not None and db is not None and lr.status == "pending" and lr.leave_type:
        try:
            assert_can_decide_request(db, current, lr, lr.leave_type)
            can_approve = True
        except HTTPException:
            can_approve = False
    return {
        "id": lr.id,
        "employee_id": lr.employee_id,
        "employee_name": lr.employee.full_name if lr.employee else "",
        "leave_type_id": lr.leave_type_id,
        "leave_type_name": lr.leave_type.name_en if lr.leave_type else "",
        "from_date": lr.from_date.isoformat() if lr.from_date else None,
        "to_date": lr.to_date.isoformat() if lr.to_date else None,
        "days": float(lr.days or 0),
        "duration_type": getattr(lr, "duration_type", None) or "day",
        "half_day_period": getattr(lr, "half_day_period", None),
        "start_time": lr.start_time.strftime("%H:%M") if getattr(lr, "start_time", None) else None,
        "end_time": lr.end_time.strftime("%H:%M") if getattr(lr, "end_time", None) else None,
        "reason": lr.reason,
        "status": lr.status,
        "approver_id": lr.approver_id,
        "approver_note": lr.approver_note,
        "document_id": getattr(lr, "document_id", None),
        "document": (
            _serialize_document(lr.document)
            if getattr(lr, "document", None) is not None
            else None
        ),
        "approval_stage": getattr(lr, "approval_stage", None),
        "first_approver_id": getattr(lr, "first_approver_id", None),
        "second_approver_id": getattr(lr, "second_approver_id", None),
        "request_approval": route,
        "can_approve": can_approve,
        "submitted_at": lr.submitted_at.isoformat() if lr.submitted_at else None,
        "decided_at": lr.decided_at.isoformat() if lr.decided_at else None,
    }


def _serialize_leave_balance(r: LeaveBalance) -> Dict[str, Any]:
    entitled = float(r.entitled or 0)
    taken = float(r.taken or 0)
    return {
        "id": r.id,
        "employee_id": r.employee_id,
        "employee_name": r.employee.full_name if r.employee else "",
        "leave_type_id": r.leave_type_id,
        "leave_type_name": r.leave_type.name_en if r.leave_type else "",
        "year": r.year,
        "entitled": entitled,
        "allocated": float(getattr(r, "allocated", 0) or 0),
        "accrued": float(getattr(r, "accrued", 0) or 0),
        "carried_over": float(getattr(r, "carried_over", 0) or 0),
        "taken": taken,
        "remaining": entitled - taken,
    }


def _serialize_attendance(a: Attendance) -> Dict[str, Any]:
    return {
        "id": a.id,
        "employee_id": a.employee_id,
        "date": a.date.isoformat() if a.date else None,
        "check_in": a.check_in.isoformat() if a.check_in else None,
        "check_out": a.check_out.isoformat() if a.check_out else None,
        "source": a.source,
        "status": a.status,
        "notes": a.notes,
    }


def _serialize_payslip(p: Payslip) -> Dict[str, Any]:
    return {
        "id": p.id,
        "employee_id": p.employee_id,
        "employee_name": p.employee.full_name if p.employee else "",
        "period_start": p.period_start.isoformat() if p.period_start else None,
        "period_end": p.period_end.isoformat() if p.period_end else None,
        "gross": float(p.gross or 0),
        "deductions": float(p.deductions or 0),
        "net": float(p.net or 0),
        "currency": p.currency,
        "status": p.status,
        "pdf_url": p.pdf_url,
        "notes": p.notes,
    }


def _serialize_document(d: EmployeeDocument) -> Dict[str, Any]:
    return {
        "id": d.id,
        "employee_id": d.employee_id,
        "document_type": d.document_type,
        "title": d.title,
        "filename": d.filename,
        "storage_path": d.storage_path,
        "mime_type": d.mime_type,
        "notes": d.notes,
        "uploaded_at": d.uploaded_at.isoformat() if d.uploaded_at else None,
    }


def _serialize_announcement(a: Announcement) -> Dict[str, Any]:
    return {
        "id": a.id,
        "title_en": a.title_en,
        "title_ar": a.title_ar,
        "body_en": a.body_en,
        "body_ar": a.body_ar,
        "audience": a.audience,
        "published_at": a.published_at.isoformat() if a.published_at else None,
        "author_id": a.author_id,
    }


# =============================================================================
# Health / meta
# =============================================================================

@app.get("/api/health")
async def health_check():
    return {"status": "ok", "database": "postgresql", "service": "hr-portal"}


@app.get("/api/features")
async def get_features():
    """Feature toggles - static defaults for the HR portal."""
    return {
        "enable_announcements": True,
        "enable_documents": True,
        "enable_payroll": True,
        "enable_leaves": True,
        "enable_attendance": True,
    }


@app.get("/api/company")
async def get_company(db: Session = Depends(get_db)):
    """Branding info for the top-nav / Settings › Company."""
    company = _ensure_default_company(db)
    return _serialize_company(company)


@app.patch("/api/company")
async def update_company(
    data: dict = Body(...),
    _user: User = Depends(require_menu("settings.company")),
    db: Session = Depends(get_db),
):
    company = _ensure_default_company(db)
    for field in ("name", "email", "phone", "website", "address", "logo_url"):
        if field in data:
            value = data[field]
            setattr(company, field, value if value != "" else None)
    if not company.name:
        company.name = "My Company"
    company.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(company)
    return {"success": True, "company": _serialize_company(company)}


@app.get("/api/auth/menus")
async def get_my_menus(
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    return {
        "menus": _menus_for_user(db, current),
        "is_superuser": bool(getattr(current, "is_superuser", False)),
        "available_menus": AVAILABLE_MENUS,
    }


@app.get("/api/menus")
async def list_available_menus(
    _user: User = Depends(require_menu("settings.access_groups")),
):
    return {"menus": AVAILABLE_MENUS}


# =============================================================================
# Authentication
# =============================================================================

@app.post("/api/auth/login")
async def login(data: dict = Body(...), db: Session = Depends(get_db)):
    email = (data.get("email") or "").strip().lower()
    password = (data.get("password") or "").strip()

    user = db.query(User).filter(User.email == email).first()
    if not user or user.password != password:
        return {"success": False, "message": "Invalid email or password"}

    if not user.is_active:
        return {"success": False, "message": "Account is not active. Please contact HR."}

    is_otp_login = not bool(user.is_activated)
    if is_otp_login and user.otp_expires_at and datetime.utcnow() > user.otp_expires_at:
        return {
            "success": False,
            "message": "Your one-time password has expired. Please request a new one.",
        }

    return {
        "success": True,
        "message": "Login successful",
        "user": _serialize_user(user),
        "token": f"token_{user.id}_{datetime.utcnow().timestamp()}",
        "requires_password_setup": is_otp_login,
    }


@app.post("/api/auth/logout")
async def logout():
    return {"success": True, "message": "Logged out"}


@app.get("/api/auth/me")
async def get_me(current: User = Depends(require_user)):
    return {"success": True, "user": _serialize_user(current)}


@app.post("/api/auth/forgot-password")
async def forgot_password(data: dict = Body(...), db: Session = Depends(get_db)):
    email = (data.get("email") or "").strip().lower()
    if not email:
        return {"success": False, "message": "Email is required"}

    user = db.query(User).filter(User.email == email).first()
    if not user:
        return {"success": False, "message": "Email does not exist in our system"}
    if not user.is_active:
        return {"success": False, "message": "Account is not active. Please contact HR."}

    token = generate_reset_token()
    user.password_reset_token = token
    user.password_reset_expires_at = datetime.utcnow() + timedelta(hours=1)
    user.updated_at = datetime.utcnow()
    db.commit()

    send_password_reset_email(email=user.email, name=user.name, reset_token=token)

    return {
        "success": True,
        "message": "Password reset link has been sent to your email. Please check your inbox.",
    }


@app.post("/api/auth/reset-password")
async def reset_password(data: dict = Body(...), db: Session = Depends(get_db)):
    email = (data.get("email") or "").strip().lower()
    token = (data.get("token") or "").strip()
    new_password = (data.get("new_password") or "").strip()

    if not email or not token or not new_password:
        return {"success": False, "message": "Email, token, and new password are required"}
    if len(new_password) < 8:
        return {"success": False, "message": "Password must be at least 8 characters long"}

    user = (
        db.query(User)
        .filter(User.email == email, User.password_reset_token == token)
        .first()
    )
    if not user:
        return {"success": False, "message": "Invalid or expired reset token"}
    if not user.password_reset_expires_at or datetime.utcnow() > user.password_reset_expires_at:
        user.password_reset_token = None
        user.password_reset_expires_at = None
        db.commit()
        return {"success": False, "message": "Reset token has expired. Please request a new one."}

    user.password = new_password
    user.password_reset_token = None
    user.password_reset_expires_at = None
    user.is_activated = True
    user.updated_at = datetime.utcnow()
    db.commit()

    return {
        "success": True,
        "message": "Password reset successfully. You can now log in with your new password.",
    }


@app.post("/api/auth/signup-request")
async def signup_request(data: dict = Body(...), db: Session = Depends(get_db)):
    email = (data.get("email") or "").strip().lower()
    employee_code = (
        (data.get("employee_code") or data.get("customer_id") or "").strip().upper()
    )
    if not email or not employee_code:
        return {"success": False, "message": "Email and Employee Code are required"}

    user = (
        db.query(User)
        .filter(User.email == email, User.employee_code == employee_code)
        .first()
    )
    if not user:
        by_email = db.query(User).filter(User.email == email).first()
        if by_email:
            return {"success": False, "message": "Employee Code does not match the registered email"}
        by_code = db.query(User).filter(User.employee_code == employee_code).first()
        if by_code:
            return {"success": False, "message": "Email does not match the registered Employee Code"}
        return {"success": False, "message": "No account found with the provided Email and Employee Code"}

    if user.is_activated:
        return {"success": False, "message": "This account is already activated. Please use the login page."}

    otp = generate_otp()
    user.password = otp
    user.otp_expires_at = datetime.utcnow() + timedelta(hours=24)
    user.is_active = True
    user.updated_at = datetime.utcnow()
    db.commit()

    send_otp_email(email=user.email, name=user.name, otp=otp)

    return {
        "success": True,
        "message": f"A one-time password has been sent to {email}. Please check your inbox.",
    }


@app.post("/api/auth/set-password")
async def set_password(data: dict = Body(...), db: Session = Depends(get_db)):
    email = (data.get("email") or "").strip().lower()
    new_password = (data.get("new_password") or "").strip()
    if not email or not new_password:
        return {"success": False, "message": "Email and new password are required"}
    if len(new_password) < 8:
        return {"success": False, "message": "Password must be at least 8 characters long"}

    user = db.query(User).filter(User.email == email).first()
    if not user:
        return {"success": False, "message": "User not found"}

    user.password = new_password
    user.is_activated = True
    user.otp_expires_at = None
    user.updated_at = datetime.utcnow()
    db.commit()

    return {
        "success": True,
        "message": "Password set successfully. You can now log in with your new password.",
    }


@app.post("/api/auth/signup")
async def signup(data: dict = Body(...)):
    # Kept for wire-compat with the customer-portal front-end signup page.
    # Real account provisioning happens via signup-request + set-password.
    return {"success": True, "message": "Account created successfully"}


# =============================================================================
# Profile
# =============================================================================

@app.get("/api/profile")
async def get_profile(
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    emp = _employee_for_user(db, current)
    return {
        "user": _serialize_user(current),
        "employee": _serialize_employee(emp) if emp else None,
    }


@app.patch("/api/profile")
async def update_profile(
    data: dict = Body(...),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    if "name" in data:
        current.name = data["name"]
    if "profile_image" in data:
        current.profile_image = data["profile_image"]
    current.updated_at = datetime.utcnow()

    emp = _employee_for_user(db, current)
    if emp:
        for field in ("phone", "address", "nationality"):
            if field in data:
                setattr(emp, field, data[field])
        emp.updated_at = datetime.utcnow()

    db.commit()
    return {"success": True, "message": "Profile updated successfully"}


# =============================================================================
# Departments
# =============================================================================

@app.get("/api/departments")
async def list_departments(
    _current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    departments = db.query(Department).order_by(Department.name_en).all()
    return {"departments": [_serialize_department(d) for d in departments]}


@app.post("/api/departments")
async def create_department(
    data: dict = Body(...),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    name_en = (data.get("name_en") or "").strip()
    if not name_en:
        raise HTTPException(status_code=400, detail="name_en is required")
    dep = Department(
        id=generate_id("dep_"),
        name_en=name_en,
        name_ar=data.get("name_ar") or None,
        manager_id=data.get("manager_id") or None,
    )
    db.add(dep)
    db.commit()
    db.refresh(dep)
    return {"success": True, "department": _serialize_department(dep)}


# =============================================================================
# Employees
# =============================================================================

@app.get("/api/employees")
async def list_employees(
    search: Optional[str] = Query(None),
    department_id: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    _current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    q = db.query(Employee)
    if search:
        needle = f"%{search.strip().lower()}%"
        q = q.filter(
            or_(
                func.lower(Employee.first_name).like(needle),
                func.lower(Employee.last_name).like(needle),
                func.lower(Employee.email).like(needle),
                func.lower(Employee.employee_code).like(needle),
            )
        )
    if department_id:
        q = q.filter(Employee.department_id == department_id)
    if status:
        q = q.filter(Employee.status == status)
    total = q.count()
    rows = q.order_by(Employee.first_name).offset(offset).limit(limit).all()
    return {
        "employees": [_serialize_employee(e) for e in rows],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@app.get("/api/employees/me")
async def get_my_employee(
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    emp = _employee_for_user(db, current)
    if not emp:
        raise HTTPException(status_code=404, detail="Employee record not found for this user")
    return {"employee": _serialize_employee(emp)}


@app.get("/api/employees/{emp_id}")
async def get_employee(
    emp_id: str,
    _current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    emp = db.query(Employee).filter(Employee.id == emp_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")
    return {"employee": _serialize_employee(emp)}


@app.post("/api/employees")
async def create_employee(
    data: dict = Body(...),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    required = ("employee_code", "first_name", "last_name", "email")
    for field in required:
        if not data.get(field):
            raise HTTPException(status_code=400, detail=f"{field} is required")

    email = data["email"].strip().lower()
    employee_code = data["employee_code"].strip().upper()

    # Duplicates can live in either table (an employee may be soft-deleted /
    # `terminated` but its `users` row still hogs the unique email / code).
    # Check both so we return a friendly 409 instead of a low-level
    # IntegrityError on commit.
    existing_emp = (
        db.query(Employee)
        .filter(or_(Employee.email == email, Employee.employee_code == employee_code))
        .first()
    )
    existing_user = (
        db.query(User)
        .filter(or_(User.email == email, User.employee_code == employee_code))
        .first()
    )
    if existing_emp or existing_user:
        which = []
        if (existing_emp and existing_emp.email == email) or (
            existing_user and existing_user.email == email
        ):
            which.append("email")
        if (existing_emp and existing_emp.employee_code == employee_code) or (
            existing_user and existing_user.employee_code == employee_code
        ):
            which.append("employee_code")
        raise HTTPException(
            status_code=409,
            detail=f"Duplicate {' and '.join(which)}: an employee with this "
                   f"{' / '.join(which)} already exists.",
        )

    # Reject references we can't satisfy so we don't hit the DB FK check
    # with an opaque message.
    department_id = data.get("department_id") or None
    if department_id and not db.query(Department).filter(Department.id == department_id).first():
        raise HTTPException(status_code=400, detail=f"Department '{department_id}' does not exist")
    manager_id = data.get("manager_id") or None
    if manager_id and not db.query(Employee).filter(Employee.id == manager_id).first():
        raise HTTPException(status_code=400, detail=f"Manager '{manager_id}' does not exist")

    emp = Employee(
        id=generate_id("emp_"),
        employee_code=employee_code,
        first_name=data["first_name"],
        last_name=data["last_name"],
        email=email,
        phone=data.get("phone") or None,
        job_title=data.get("job_title") or None,
        department_id=department_id,
        manager_id=manager_id,
        hire_date=_parse_date(data.get("hire_date")),
        contract_type=data.get("contract_type") or "full_time",
        status=data.get("status") or "active",
        salary=data.get("salary") or None,
        currency=data.get("currency") or "USD",
        address=data.get("address") or None,
        date_of_birth=_parse_date(data.get("date_of_birth")),
        nationality=data.get("nationality") or None,
    )

    # Employees do not automatically get a portal login. Create a User from
    # Settings › Users when the employee should be able to sign in.
    try:
        db.add(emp)
        db.commit()
        db.refresh(emp)
    except IntegrityError as exc:
        db.rollback()
        logger.exception("IntegrityError creating employee: %s", exc)
        raise HTTPException(
            status_code=400,
            detail=f"Could not create employee: {getattr(exc, 'orig', exc)}",
        ) from exc
    except Exception as exc:
        db.rollback()
        logger.exception("Unexpected error creating employee: %s", exc)
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    return {"success": True, "employee": _serialize_employee(emp)}


@app.patch("/api/employees/{emp_id}")
async def update_employee(
    emp_id: str,
    data: dict = Body(...),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    emp = db.query(Employee).filter(Employee.id == emp_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")

    # Same FK sanity checks as create so we never hit the DB with a bad ref.
    if "department_id" in data:
        dep_id = data.get("department_id") or None
        if dep_id and not db.query(Department).filter(Department.id == dep_id).first():
            raise HTTPException(status_code=400, detail=f"Department '{dep_id}' does not exist")
    if "manager_id" in data:
        mgr_id = data.get("manager_id") or None
        if mgr_id and mgr_id != emp.id and not db.query(Employee).filter(Employee.id == mgr_id).first():
            raise HTTPException(status_code=400, detail=f"Manager '{mgr_id}' does not exist")

    for field in (
        "first_name",
        "last_name",
        "phone",
        "job_title",
        "department_id",
        "manager_id",
        "contract_type",
        "status",
        "salary",
        "currency",
        "address",
        "nationality",
    ):
        if field in data:
            value = data[field]
            setattr(emp, field, value if value != "" else None)
    if "hire_date" in data:
        emp.hire_date = _parse_date(data["hire_date"])
    if "date_of_birth" in data:
        emp.date_of_birth = _parse_date(data["date_of_birth"])
    emp.updated_at = datetime.utcnow()
    try:
        db.commit()
        db.refresh(emp)
    except IntegrityError as exc:
        db.rollback()
        logger.exception("IntegrityError updating employee: %s", exc)
        raise HTTPException(
            status_code=400,
            detail=f"Could not update employee: {getattr(exc, 'orig', exc)}",
        ) from exc
    return {"success": True, "employee": _serialize_employee(emp)}


@app.delete("/api/employees/{emp_id}")
async def delete_employee(
    emp_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    emp = db.query(Employee).filter(Employee.id == emp_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")
    emp.status = "terminated"
    emp.updated_at = datetime.utcnow()
    db.commit()
    return {"success": True, "message": "Employee terminated"}


# =============================================================================
# Users (Settings › Users)
# Every portal user must be linked to an employee. Employees may exist without
# a user account.
# =============================================================================

@app.get("/api/users")
async def list_users(
    search: Optional[str] = Query(None),
    _user: User = Depends(require_menu("settings.users")),
    db: Session = Depends(get_db),
):
    q = db.query(User)
    if search:
        needle = f"%{search.strip().lower()}%"
        q = q.filter(
            or_(
                func.lower(User.name).like(needle),
                func.lower(User.email).like(needle),
                func.lower(User.employee_code).like(needle),
            )
        )
    rows = q.order_by(User.name).all()
    return {"users": [_serialize_user(u) for u in rows], "total": len(rows)}


@app.get("/api/users/available-employees")
async def list_employees_without_user(
    _user: User = Depends(require_menu("settings.users")),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(Employee)
        .filter(Employee.user_id.is_(None), Employee.status != "terminated")
        .order_by(Employee.first_name)
        .all()
    )
    return {"employees": [_serialize_employee(e) for e in rows]}


@app.post("/api/users")
async def create_user(
    data: dict = Body(...),
    actor: User = Depends(require_menu("settings.users")),
    db: Session = Depends(get_db),
):
    employee_id = (data.get("employee_id") or "").strip()
    if not employee_id:
        raise HTTPException(status_code=400, detail="employee_id is required")

    emp = db.query(Employee).filter(Employee.id == employee_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")
    if emp.user_id:
        raise HTTPException(status_code=409, detail="This employee already has a user account")

    existing = (
        db.query(User)
        .filter(or_(User.email == emp.email, User.employee_code == emp.employee_code))
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=409,
            detail="A user with this email or employee code already exists",
        )

    is_superuser = bool(data.get("is_superuser"))
    if is_superuser and not getattr(actor, "is_superuser", False):
        raise HTTPException(status_code=403, detail="Only a superuser can create another superuser")

    user = User(
        id=generate_id("user_"),
        employee_code=emp.employee_code,
        email=emp.email,
        name=emp.full_name,
        password=generate_otp(),
        role=data.get("role") or "employee",
        is_active=True,
        is_activated=False,
        is_superuser=is_superuser,
    )
    try:
        # Insert the user first. Setting emp.user_id before flush can make
        # SQLAlchemy UPDATE employees first and trip employees_user_id_fkey.
        db.add(user)
        db.flush()
        emp.user_id = user.id
        db.commit()
        db.refresh(user)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail=f"Could not create user: {getattr(exc, 'orig', exc)}",
        ) from exc
    return {"success": True, "user": _serialize_user(user)}


@app.get("/api/users/{user_id}")
async def get_user(
    user_id: str,
    _user: User = Depends(require_menu("settings.users")),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return {"user": _serialize_user_detail(user, db)}


@app.patch("/api/users/{user_id}")
async def update_user(
    user_id: str,
    data: dict = Body(...),
    actor: User = Depends(require_menu("settings.users")),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if "role" in data and data["role"] in ("employee", "manager", "admin"):
        user.role = data["role"]
    if "is_active" in data:
        # Never deactivate the last superuser
        if not data["is_active"] and getattr(user, "is_superuser", False):
            other = (
                db.query(User)
                .filter(User.is_superuser.is_(True), User.id != user.id, User.is_active.is_(True))
                .count()
            )
            if other == 0:
                raise HTTPException(status_code=400, detail="Cannot deactivate the only superuser")
        user.is_active = bool(data["is_active"])
    if "is_superuser" in data:
        if not getattr(actor, "is_superuser", False):
            raise HTTPException(status_code=403, detail="Only a superuser can change superuser status")
        new_val = bool(data["is_superuser"])
        if not new_val and getattr(user, "is_superuser", False):
            other = (
                db.query(User)
                .filter(User.is_superuser.is_(True), User.id != user.id, User.is_active.is_(True))
                .count()
            )
            if other == 0:
                raise HTTPException(status_code=400, detail="Cannot remove the only superuser")
        user.is_superuser = new_val
    if "name" in data and data["name"]:
        user.name = data["name"].strip()

    user.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(user)
    return {"success": True, "user": _serialize_user_detail(user, db)}


@app.post("/api/users/{user_id}/set-password")
async def admin_set_user_password(
    user_id: str,
    data: dict = Body(...),
    _actor: User = Depends(require_menu("settings.users")),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    password = (data.get("password") or "").strip()
    if len(password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
    user.password = password
    user.is_activated = True
    user.otp_expires_at = None
    user.password_reset_token = None
    user.password_reset_expires_at = None
    user.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(user)
    return {
        "success": True,
        "message": "Password set. This user can now log in with the new password.",
        "user": _serialize_user_detail(user, db),
    }


@app.post("/api/users/{user_id}/send-password-link")
async def send_user_password_link(
    user_id: str,
    _actor: User = Depends(require_menu("settings.users")),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    token = generate_reset_token()
    user.password_reset_token = token
    user.password_reset_expires_at = datetime.utcnow() + timedelta(hours=24)
    user.updated_at = datetime.utcnow()
    db.commit()
    send_password_reset_email(email=user.email, name=user.name, reset_token=token)
    return {
        "success": True,
        "message": "Password link sent to the user's email.",
        "user": _serialize_user_detail(user, db),
    }


# =============================================================================
# Access Groups (Settings › Access Groups)
# =============================================================================

def _serialize_access_group(group: AccessGroup, db: Session) -> Dict[str, Any]:
    user_ids = [r.user_id for r in group.users]
    menu_keys = sorted({r.menu_key for r in group.menus})
    users = db.query(User).filter(User.id.in_(user_ids)).all() if user_ids else []
    return {
        "id": group.id,
        "name": group.name,
        "description": group.description or "",
        "user_ids": user_ids,
        "menu_keys": menu_keys,
        "users": [_serialize_user(u) for u in users],
        "user_count": len(user_ids),
        "menu_count": len(menu_keys),
        "created_at": group.created_at.isoformat() if group.created_at else None,
    }


@app.get("/api/access-groups")
async def list_access_groups(
    _user: User = Depends(require_menu("settings.access_groups")),
    db: Session = Depends(get_db),
):
    groups = db.query(AccessGroup).order_by(AccessGroup.name).all()
    return {"access_groups": [_serialize_access_group(g, db) for g in groups]}


@app.post("/api/access-groups")
async def create_access_group(
    data: dict = Body(...),
    _user: User = Depends(require_menu("settings.access_groups")),
    db: Session = Depends(get_db),
):
    name = (data.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="name is required")
    if db.query(AccessGroup).filter(func.lower(AccessGroup.name) == name.lower()).first():
        raise HTTPException(status_code=409, detail="An access group with this name already exists")

    group = AccessGroup(
        id=generate_id("ag_"),
        name=name,
        description=(data.get("description") or "").strip() or None,
    )
    db.add(group)
    db.flush()

    for uid in data.get("user_ids") or []:
        if db.query(User).filter(User.id == uid).first():
            db.add(AccessGroupUser(id=generate_id("agu_"), group_id=group.id, user_id=uid))
    for key in data.get("menu_keys") or []:
        if key in AVAILABLE_MENU_KEYS:
            db.add(AccessGroupMenu(id=generate_id("agm_"), group_id=group.id, menu_key=key))

    db.commit()
    db.refresh(group)
    return {"success": True, "access_group": _serialize_access_group(group, db)}


@app.get("/api/access-groups/{group_id}")
async def get_access_group(
    group_id: str,
    _user: User = Depends(require_menu("settings.access_groups")),
    db: Session = Depends(get_db),
):
    group = db.query(AccessGroup).filter(AccessGroup.id == group_id).first()
    if not group:
        raise HTTPException(status_code=404, detail="Access group not found")
    return {"access_group": _serialize_access_group(group, db)}


@app.patch("/api/access-groups/{group_id}")
async def update_access_group(
    group_id: str,
    data: dict = Body(...),
    _user: User = Depends(require_menu("settings.access_groups")),
    db: Session = Depends(get_db),
):
    group = db.query(AccessGroup).filter(AccessGroup.id == group_id).first()
    if not group:
        raise HTTPException(status_code=404, detail="Access group not found")

    if "name" in data:
        name = (data.get("name") or "").strip()
        if not name:
            raise HTTPException(status_code=400, detail="name is required")
        clash = (
            db.query(AccessGroup)
            .filter(func.lower(AccessGroup.name) == name.lower(), AccessGroup.id != group.id)
            .first()
        )
        if clash:
            raise HTTPException(status_code=409, detail="An access group with this name already exists")
        group.name = name
    if "description" in data:
        group.description = (data.get("description") or "").strip() or None

    if "user_ids" in data:
        db.query(AccessGroupUser).filter(AccessGroupUser.group_id == group.id).delete()
        for uid in data.get("user_ids") or []:
            if db.query(User).filter(User.id == uid).first():
                db.add(AccessGroupUser(id=generate_id("agu_"), group_id=group.id, user_id=uid))

    if "menu_keys" in data:
        db.query(AccessGroupMenu).filter(AccessGroupMenu.group_id == group.id).delete()
        for key in data.get("menu_keys") or []:
            if key in AVAILABLE_MENU_KEYS:
                db.add(AccessGroupMenu(id=generate_id("agm_"), group_id=group.id, menu_key=key))

    group.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(group)
    return {"success": True, "access_group": _serialize_access_group(group, db)}


@app.delete("/api/access-groups/{group_id}")
async def delete_access_group(
    group_id: str,
    _user: User = Depends(require_menu("settings.access_groups")),
    db: Session = Depends(get_db),
):
    group = db.query(AccessGroup).filter(AccessGroup.id == group_id).first()
    if not group:
        raise HTTPException(status_code=404, detail="Access group not found")
    db.delete(group)
    db.commit()
    return {"success": True, "message": "Access group deleted"}


def _parse_date(raw: Any) -> Optional[date]:
    if not raw:
        return None
    if isinstance(raw, date):
        return raw
    try:
        return datetime.strptime(str(raw)[:10], "%Y-%m-%d").date()
    except Exception:
        return None


# =============================================================================
# Attendance
# =============================================================================

@app.post("/api/attendance/check-in")
async def attendance_check_in(
    data: dict = Body(default={}),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    emp = _employee_for_user(db, current)
    if not emp:
        raise HTTPException(status_code=404, detail="Employee record not found")

    today = date.today()
    row = (
        db.query(Attendance)
        .filter(Attendance.employee_id == emp.id, Attendance.date == today)
        .first()
    )
    now = datetime.utcnow()
    if row and row.check_in:
        return {"success": False, "message": "Already checked in today", "attendance": _serialize_attendance(row)}
    if not row:
        row = Attendance(
            id=generate_id("att_"),
            employee_id=emp.id,
            date=today,
            check_in=now,
            source=data.get("source", "web"),
            status="present",
            notes=data.get("notes"),
        )
        db.add(row)
    else:
        row.check_in = now
        row.source = data.get("source", row.source)
    db.commit()
    db.refresh(row)
    return {"success": True, "attendance": _serialize_attendance(row)}


@app.post("/api/attendance/check-out")
async def attendance_check_out(
    data: dict = Body(default={}),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    emp = _employee_for_user(db, current)
    if not emp:
        raise HTTPException(status_code=404, detail="Employee record not found")
    today = date.today()
    row = (
        db.query(Attendance)
        .filter(Attendance.employee_id == emp.id, Attendance.date == today)
        .first()
    )
    if not row or not row.check_in:
        raise HTTPException(status_code=400, detail="You have not checked in today")
    row.check_out = datetime.utcnow()
    if data.get("notes"):
        row.notes = data["notes"]
    db.commit()
    db.refresh(row)
    return {"success": True, "attendance": _serialize_attendance(row)}


@app.get("/api/attendance/me")
async def my_attendance(
    from_date: Optional[str] = Query(None),
    to_date: Optional[str] = Query(None),
    limit: int = Query(60, ge=1, le=365),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    emp = _employee_for_user(db, current)
    if not emp:
        raise HTTPException(status_code=404, detail="Employee record not found")
    q = db.query(Attendance).filter(Attendance.employee_id == emp.id)
    if from_date:
        q = q.filter(Attendance.date >= _parse_date(from_date))
    if to_date:
        q = q.filter(Attendance.date <= _parse_date(to_date))
    rows = q.order_by(Attendance.date.desc()).limit(limit).all()
    return {"records": [_serialize_attendance(r) for r in rows]}


@app.get("/api/attendance")
async def all_attendance(
    from_date: Optional[str] = Query(None),
    to_date: Optional[str] = Query(None),
    employee_id: Optional[str] = Query(None),
    limit: int = Query(200, ge=1, le=1000),
    offset: int = Query(0, ge=0),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    q = db.query(Attendance)
    if employee_id:
        q = q.filter(Attendance.employee_id == employee_id)
    if from_date:
        q = q.filter(Attendance.date >= _parse_date(from_date))
    if to_date:
        q = q.filter(Attendance.date <= _parse_date(to_date))
    total = q.count()
    rows = q.order_by(Attendance.date.desc()).offset(offset).limit(limit).all()
    return {
        "records": [_serialize_attendance(r) for r in rows],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


# =============================================================================
# Leaves / Time Off (Odoo-style accrual workflow)
# =============================================================================

_LEAVE_TYPE_FIELDS = (
    "name_ar",
    "default_days_per_year",
    "is_paid",
    "color",
    "duration_type",
    "count_as",
    "requires_allocation",
    "allow_employee_allocation_request",
    "request_approval",
    "allocation_approval",
    "allow_negative",
    "negative_cap",
    "require_supporting_document",
    "ignore_public_holidays",
    "hide_on_dashboard",
    "eligible_for_accrual_rate",
    "is_active",
)


@app.get("/api/leaves/types")
async def list_leave_types(
    active_only: bool = Query(False),
    _current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    q = db.query(LeaveType)
    if active_only:
        q = q.filter(LeaveType.is_active.is_(True))
    types = q.order_by(LeaveType.name_en).all()
    return {"leave_types": [_serialize_leave_type(t) for t in types]}


@app.get("/api/leaves/types/{type_id}")
async def get_leave_type(
    type_id: str,
    _current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    lt = db.query(LeaveType).filter(LeaveType.id == type_id).first()
    if not lt:
        raise HTTPException(status_code=404, detail="Leave type not found")
    return {"leave_type": _serialize_leave_type(lt)}


@app.post("/api/leaves/types")
async def create_leave_type(
    data: dict = Body(...),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    name_en = (data.get("name_en") or "").strip()
    if not name_en:
        raise HTTPException(status_code=400, detail="name_en is required")
    lt = LeaveType(
        id=generate_id("lt_"),
        name_en=name_en,
        name_ar=data.get("name_ar"),
        default_days_per_year=data.get("default_days_per_year", 0),
        is_paid=data.get("is_paid", True),
        color=data.get("color", "#3b82f6"),
        duration_type=data.get("duration_type") or "day",
        count_as=data.get("count_as") or "absence",
        requires_allocation=data.get("requires_allocation", True),
        allow_employee_allocation_request=data.get("allow_employee_allocation_request", False),
        request_approval=data.get("request_approval") or "officer",
        allocation_approval=data.get("allocation_approval") or "officer",
        allow_negative=data.get("allow_negative", False),
        negative_cap=data.get("negative_cap") or 0,
        require_supporting_document=data.get("require_supporting_document", False),
        ignore_public_holidays=data.get("ignore_public_holidays", False),
        hide_on_dashboard=data.get("hide_on_dashboard", False),
        eligible_for_accrual_rate=data.get("eligible_for_accrual_rate", True),
        is_active=data.get("is_active", True),
    )
    db.add(lt)
    db.commit()
    db.refresh(lt)
    return {"success": True, "leave_type": _serialize_leave_type(lt)}


@app.patch("/api/leaves/types/{type_id}")
async def update_leave_type(
    type_id: str,
    data: dict = Body(...),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    lt = db.query(LeaveType).filter(LeaveType.id == type_id).first()
    if not lt:
        raise HTTPException(status_code=404, detail="Leave type not found")
    if "name_en" in data and data["name_en"]:
        lt.name_en = data["name_en"].strip()
    for field in _LEAVE_TYPE_FIELDS:
        if field in data:
            setattr(lt, field, data[field])
    lt.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(lt)
    return {"success": True, "leave_type": _serialize_leave_type(lt)}


# --- Public Holidays ---

def _serialize_public_holiday(h: PublicHoliday) -> Dict[str, Any]:
    return {
        "id": h.id,
        "name_en": h.name_en,
        "name_ar": h.name_ar,
        "date": h.date.isoformat() if h.date else None,
        "company_id": h.company_id,
        "company_name": h.company.name if h.company else None,
        "is_active": bool(h.is_active),
        "created_at": h.created_at.isoformat() if h.created_at else None,
    }


def _assert_holiday_unique(
    db: Session,
    holiday_date: date,
    company_id: Optional[str],
    exclude_id: Optional[str] = None,
) -> None:
    q = db.query(PublicHoliday).filter(PublicHoliday.date == holiday_date)
    if company_id:
        q = q.filter(PublicHoliday.company_id == company_id)
    else:
        q = q.filter(PublicHoliday.company_id.is_(None))
    if exclude_id:
        q = q.filter(PublicHoliday.id != exclude_id)
    if q.first():
        raise HTTPException(
            status_code=409,
            detail="A public holiday already exists for this date and company",
        )


@app.get("/api/leaves/public-holidays")
async def list_public_holidays(
    year: Optional[int] = Query(None),
    company_id: Optional[str] = Query(None),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    q = db.query(PublicHoliday)
    if year:
        q = q.filter(
            PublicHoliday.date >= date(year, 1, 1),
            PublicHoliday.date <= date(year, 12, 31),
        )
    if company_id:
        # Company-specific + global (NULL) holidays
        q = q.filter(
            (PublicHoliday.company_id == company_id) | (PublicHoliday.company_id.is_(None))
        )
    rows = q.order_by(PublicHoliday.date.asc()).all()
    return {"public_holidays": [_serialize_public_holiday(h) for h in rows]}


@app.get("/api/leaves/public-holidays/{holiday_id}")
async def get_public_holiday(
    holiday_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    holiday = db.query(PublicHoliday).filter(PublicHoliday.id == holiday_id).first()
    if not holiday:
        raise HTTPException(status_code=404, detail="Public holiday not found")
    return {"public_holiday": _serialize_public_holiday(holiday)}


@app.post("/api/leaves/public-holidays")
async def create_public_holiday(
    data: dict = Body(...),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    name_en = (data.get("name_en") or "").strip()
    holiday_date = _parse_date(data.get("date"))
    if not name_en or not holiday_date:
        raise HTTPException(status_code=400, detail="name_en and date are required")

    company_id = data.get("company_id") or None
    if company_id and not db.query(Company).filter(Company.id == company_id).first():
        raise HTTPException(status_code=404, detail="Company not found")

    _assert_holiday_unique(db, holiday_date, company_id)

    holiday = PublicHoliday(
        id=generate_id("ph_"),
        name_en=name_en,
        name_ar=(data.get("name_ar") or "").strip() or None,
        date=holiday_date,
        company_id=company_id,
        is_active=bool(data.get("is_active", True)),
    )
    db.add(holiday)
    db.commit()
    db.refresh(holiday)
    return {"success": True, "public_holiday": _serialize_public_holiday(holiday)}


@app.patch("/api/leaves/public-holidays/{holiday_id}")
async def update_public_holiday(
    holiday_id: str,
    data: dict = Body(...),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    holiday = db.query(PublicHoliday).filter(PublicHoliday.id == holiday_id).first()
    if not holiday:
        raise HTTPException(status_code=404, detail="Public holiday not found")

    if "name_en" in data:
        name_en = (data.get("name_en") or "").strip()
        if not name_en:
            raise HTTPException(status_code=400, detail="name_en is required")
        holiday.name_en = name_en
    if "name_ar" in data:
        holiday.name_ar = (data.get("name_ar") or "").strip() or None
    if "date" in data:
        holiday_date = _parse_date(data.get("date"))
        if not holiday_date:
            raise HTTPException(status_code=400, detail="Invalid date")
        holiday.date = holiday_date
    if "company_id" in data:
        company_id = data.get("company_id") or None
        if company_id and not db.query(Company).filter(Company.id == company_id).first():
            raise HTTPException(status_code=404, detail="Company not found")
        holiday.company_id = company_id
    if "is_active" in data:
        holiday.is_active = bool(data["is_active"])

    _assert_holiday_unique(db, holiday.date, holiday.company_id, exclude_id=holiday.id)
    db.commit()
    db.refresh(holiday)
    return {"success": True, "public_holiday": _serialize_public_holiday(holiday)}


@app.delete("/api/leaves/public-holidays/{holiday_id}")
async def delete_public_holiday(
    holiday_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    holiday = db.query(PublicHoliday).filter(PublicHoliday.id == holiday_id).first()
    if not holiday:
        raise HTTPException(status_code=404, detail="Public holiday not found")
    db.delete(holiday)
    db.commit()
    return {"success": True, "message": "Public holiday deleted"}


# --- Accrual Plans ---

@app.get("/api/leaves/accrual-plans")
async def list_accrual_plans(
    _current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    """Readable by all authenticated users (needed for employee allocation requests)."""
    plans = (
        db.query(AccrualPlan)
        .filter(AccrualPlan.is_active.is_(True))
        .order_by(AccrualPlan.name)
        .all()
    )
    return {"accrual_plans": [_serialize_accrual_plan(p) for p in plans]}


@app.post("/api/leaves/accrual-plans")
async def create_accrual_plan(
    data: dict = Body(...),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    name = (data.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="name is required")
    if db.query(AccrualPlan).filter(func.lower(AccrualPlan.name) == name.lower()).first():
        raise HTTPException(status_code=409, detail="Plan name already exists")

    plan = AccrualPlan(
        id=generate_id("ap_"),
        name=name,
        description=(data.get("description") or "").strip() or None,
        accrued_gain_time=data.get("accrued_gain_time") or "end_of_period",
        based_on_worked_time=bool(data.get("based_on_worked_time", False)),
        carry_over_time=data.get("carry_over_time") or "start_of_year",
        carry_over_month=data.get("carry_over_month"),
        carry_over_day=data.get("carry_over_day"),
        seniority_from=_normalize_seniority_from(data.get("seniority_from")),
        is_active=data.get("is_active", True),
    )
    db.add(plan)
    db.flush()

    for idx, ms in enumerate(data.get("milestones") or []):
        db.add(AccrualMilestone(**_milestone_create_kwargs(plan.id, ms, idx)))

    db.commit()
    db.refresh(plan)
    return {"success": True, "accrual_plan": _serialize_accrual_plan(plan)}


@app.get("/api/leaves/accrual-plans/{plan_id}")
async def get_accrual_plan(
    plan_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    plan = db.query(AccrualPlan).filter(AccrualPlan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Accrual plan not found")
    return {"accrual_plan": _serialize_accrual_plan(plan)}


@app.patch("/api/leaves/accrual-plans/{plan_id}")
async def update_accrual_plan(
    plan_id: str,
    data: dict = Body(...),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    plan = db.query(AccrualPlan).filter(AccrualPlan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Accrual plan not found")

    for field in (
        "name",
        "description",
        "accrued_gain_time",
        "based_on_worked_time",
        "carry_over_time",
        "carry_over_month",
        "carry_over_day",
        "seniority_from",
        "is_active",
    ):
        if field in data:
            value = data[field]
            if field == "seniority_from":
                value = _normalize_seniority_from(value)
            setattr(plan, field, value)

    if "milestones" in data:
        db.query(AccrualMilestone).filter(AccrualMilestone.plan_id == plan.id).delete()
        for idx, ms in enumerate(data.get("milestones") or []):
            db.add(AccrualMilestone(**_milestone_create_kwargs(plan.id, ms, idx)))

    plan.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(plan)
    return {"success": True, "accrual_plan": _serialize_accrual_plan(plan)}


@app.delete("/api/leaves/accrual-plans/{plan_id}")
async def delete_accrual_plan(
    plan_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    plan = db.query(AccrualPlan).filter(AccrualPlan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Accrual plan not found")
    in_use = (
        db.query(LeaveAllocation)
        .filter(
            LeaveAllocation.accrual_plan_id == plan.id,
            LeaveAllocation.status.in_(_ALLOCATION_ACTIVE_STATUSES),
        )
        .count()
    )
    if in_use:
        raise HTTPException(
            status_code=400,
            detail="Cannot delete a plan linked to validated allocations",
        )
    db.delete(plan)
    db.commit()
    return {"success": True, "message": "Accrual plan deleted"}


# --- Allocations ---

def _get_allocation_or_404(db: Session, alloc_id: str) -> LeaveAllocation:
    allocation = db.query(LeaveAllocation).filter(LeaveAllocation.id == alloc_id).first()
    if not allocation:
        raise HTTPException(status_code=404, detail="Allocation not found")
    # Normalize legacy statuses in-place
    normalized = _normalize_allocation_status(allocation.status)
    if allocation.status != normalized:
        allocation.status = normalized
    return allocation


def _apply_allocation_fields(
    allocation: LeaveAllocation,
    data: dict,
    db: Session,
    *,
    creating: bool = False,
) -> None:
    employee_id = data.get("employee_id") if "employee_id" in data or creating else allocation.employee_id
    leave_type_id = data.get("leave_type_id") if "leave_type_id" in data or creating else allocation.leave_type_id
    start_date = (
        _parse_date(data.get("start_date"))
        if "start_date" in data or creating
        else allocation.start_date
    )
    if creating and (not employee_id or not leave_type_id or not start_date):
        raise HTTPException(
            status_code=400,
            detail="employee_id, leave_type_id and start_date are required",
        )

    emp = db.query(Employee).filter(Employee.id == employee_id).first() if employee_id else None
    lt = db.query(LeaveType).filter(LeaveType.id == leave_type_id).first() if leave_type_id else None
    if creating and (not emp or not lt):
        raise HTTPException(status_code=404, detail="Employee or leave type not found")
    if not creating and "employee_id" in data and not emp:
        raise HTTPException(status_code=404, detail="Employee not found")
    if not creating and "leave_type_id" in data and not lt:
        raise HTTPException(status_code=404, detail="Leave type not found")

    allocation_type = data.get("allocation_type", allocation.allocation_type if not creating else "regular") or "regular"
    accrual_plan_id = data.get("accrual_plan_id") if "accrual_plan_id" in data else (
        None if creating else allocation.accrual_plan_id
    )
    if allocation_type == "accrual":
        if not accrual_plan_id:
            raise HTTPException(
                status_code=400,
                detail="accrual_plan_id is required for accrual allocations",
            )
        if not db.query(AccrualPlan).filter(AccrualPlan.id == accrual_plan_id).first():
            raise HTTPException(status_code=404, detail="Accrual plan not found")
    else:
        accrual_plan_id = None

    if emp is None:
        emp = db.query(Employee).filter(Employee.id == employee_id).first()
    if lt is None:
        lt = db.query(LeaveType).filter(LeaveType.id == leave_type_id).first()

    name = (data.get("name") if "name" in data else None)
    if name is not None:
        name = name.strip()
    if not name:
        name = allocation.name if not creating else f"{lt.name_en} - {emp.full_name}"

    allocation.name = name
    allocation.employee_id = employee_id
    allocation.leave_type_id = leave_type_id
    allocation.allocation_type = allocation_type
    allocation.accrual_plan_id = accrual_plan_id
    if "number_of_days" in data or creating:
        allocation.number_of_days = data.get("number_of_days") or 0
    if "start_date" in data or creating:
        allocation.start_date = start_date
    if "end_date" in data or creating:
        allocation.end_date = _parse_date(data.get("end_date"))
    if "notes" in data or creating:
        allocation.notes = data.get("notes")
    allocation.updated_at = datetime.utcnow()


@app.get("/api/leaves/allocations")
async def list_allocations(
    status: Optional[str] = Query(None),
    employee_id: Optional[str] = Query(None),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    q = db.query(LeaveAllocation)
    if current.role == "employee" and not getattr(current, "is_superuser", False):
        emp = _employee_for_user(db, current)
        if not emp:
            return {"allocations": []}
        q = q.filter(LeaveAllocation.employee_id == emp.id)
    elif employee_id:
        q = q.filter(LeaveAllocation.employee_id == employee_id)
    if status:
        wanted = _normalize_allocation_status(status)
        legacy = [k for k, v in _ALLOCATION_STATUS_LEGACY.items() if v == wanted]
        q = q.filter(LeaveAllocation.status.in_([wanted, *legacy]))
    rows = q.order_by(LeaveAllocation.start_date.desc()).all()
    return {"allocations": [_serialize_allocation(a) for a in rows]}


@app.post("/api/leaves/allocations")
async def create_allocation(
    data: dict = Body(...),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    allocation = LeaveAllocation(
        id=generate_id("la_"),
        name="",
        employee_id="",
        leave_type_id="",
        status="draft",
        start_date=date.today(),
    )
    _apply_allocation_fields(allocation, data, db, creating=True)
    lt = db.query(LeaveType).filter(LeaveType.id == allocation.leave_type_id).first()
    status, stage, activate = initial_allocation_on_create(
        getattr(lt, "allocation_approval", None) if lt else "officer"
    )
    allocation.status = status
    allocation.approval_stage = stage
    db.add(allocation)
    db.flush()
    if activate:
        _activate_allocation(db, allocation)
    db.commit()
    db.refresh(allocation)
    return {"success": True, "allocation": _serialize_allocation(allocation)}


@app.post("/api/leaves/allocations/request")
async def request_allocation(
    data: dict = Body(...),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    """Employee self-service allocation request (gated by LeaveType flag)."""
    emp = _employee_for_user(db, current)
    if not emp:
        raise HTTPException(status_code=404, detail="Employee record not found")

    leave_type_id = data.get("leave_type_id")
    if not leave_type_id:
        raise HTTPException(status_code=400, detail="leave_type_id is required")

    lt = db.query(LeaveType).filter(LeaveType.id == leave_type_id).first()
    if not lt or not getattr(lt, "is_active", True):
        raise HTTPException(status_code=400, detail="Leave type is not available")
    if not getattr(lt, "allow_employee_allocation_request", False):
        raise HTTPException(
            status_code=400,
            detail="This leave type does not allow employee allocation requests",
        )

    allocation_type = (data.get("allocation_type") or "regular").strip().lower()
    if allocation_type not in ("regular", "accrual"):
        raise HTTPException(status_code=400, detail="allocation_type must be regular or accrual")

    payload = {
        "name": data.get("name"),
        "employee_id": emp.id,
        "leave_type_id": leave_type_id,
        "allocation_type": allocation_type,
        "accrual_plan_id": data.get("accrual_plan_id"),
        "number_of_days": data.get("number_of_days") or 0,
        "start_date": data.get("start_date") or date.today().isoformat(),
        "end_date": data.get("end_date"),
        "notes": data.get("notes"),
    }

    allocation = LeaveAllocation(
        id=generate_id("la_"),
        name="",
        employee_id=emp.id,
        leave_type_id=leave_type_id,
        status="pending",
        start_date=date.today(),
    )
    _apply_allocation_fields(allocation, payload, db, creating=True)

    status, stage, activate = initial_allocation_on_employee_request(
        getattr(lt, "allocation_approval", None)
    )
    allocation.status = status
    allocation.approval_stage = stage
    db.add(allocation)
    db.flush()
    if activate:
        _activate_allocation(db, allocation)
    db.commit()
    db.refresh(allocation)
    return {"success": True, "allocation": _serialize_allocation(allocation)}


@app.get("/api/leaves/allocations/{alloc_id}")
async def get_allocation(
    alloc_id: str,
    _current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    allocation = _get_allocation_or_404(db, alloc_id)
    db.commit()
    return {"allocation": _serialize_allocation(allocation)}


@app.patch("/api/leaves/allocations/{alloc_id}")
async def update_allocation(
    alloc_id: str,
    data: dict = Body(...),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    allocation = _get_allocation_or_404(db, alloc_id)
    if _normalize_allocation_status(allocation.status) != "draft":
        raise HTTPException(
            status_code=400,
            detail="Only draft allocations can be edited",
        )
    _apply_allocation_fields(allocation, data, db, creating=False)
    allocation.status = "draft"
    db.commit()
    db.refresh(allocation)
    return {"success": True, "allocation": _serialize_allocation(allocation)}


@app.post("/api/leaves/allocations/{alloc_id}/confirm")
async def confirm_allocation(
    alloc_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    allocation = _get_allocation_or_404(db, alloc_id)
    status = _normalize_allocation_status(allocation.status)
    if status == "confirm":
        return {"success": True, "allocation": _serialize_allocation(allocation)}
    if status != "draft":
        raise HTTPException(
            status_code=400,
            detail=f"Cannot confirm allocation in '{status}' state",
        )
    lt = db.query(LeaveType).filter(LeaveType.id == allocation.leave_type_id).first()
    if not lt:
        raise HTTPException(status_code=404, detail="Leave type not found")
    prepare_allocation_confirm(allocation, lt)
    allocation.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(allocation)
    return {"success": True, "allocation": _serialize_allocation(allocation)}


@app.post("/api/leaves/allocations/{alloc_id}/approve")
async def approve_allocation(
    alloc_id: str,
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    """Advance allocation approval per LeaveType.allocation_approval.

    Credit / accrual is posted only on final validation.
    """
    allocation = _get_allocation_or_404(db, alloc_id)
    status = _normalize_allocation_status(allocation.status)
    if status == "validate":
        return {"success": True, "allocation": _serialize_allocation(allocation)}
    # draft / confirm / pending (employee request → normalized to confirm)
    if status not in ("draft", "confirm"):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot approve allocation in '{status}' state",
        )

    lt = db.query(LeaveType).filter(LeaveType.id == allocation.leave_type_id).first()
    if not lt:
        raise HTTPException(status_code=404, detail="Leave type not found")

    # Ensure both-route starts at approver_pending when approving from draft/confirm
    route = normalize_route(getattr(lt, "allocation_approval", None))
    if route == "both" and not allocation.approval_stage:
        allocation.approval_stage = STAGE_APPROVER

    finalized = apply_allocation_approval_step(db, current, allocation, lt)
    allocation.updated_at = datetime.utcnow()
    if finalized:
        _activate_allocation(db, allocation)
    db.commit()
    db.refresh(allocation)
    return {"success": True, "allocation": _serialize_allocation(allocation)}


@app.post("/api/leaves/allocations/{alloc_id}/refuse")
async def refuse_allocation(
    alloc_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    allocation = _get_allocation_or_404(db, alloc_id)
    status = _normalize_allocation_status(allocation.status)
    if status == "refuse":
        return {"success": True, "allocation": _serialize_allocation(allocation)}
    if status not in ("draft", "confirm"):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot refuse allocation in '{status}' state",
        )
    allocation.status = "refuse"
    allocation.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(allocation)
    return {"success": True, "allocation": _serialize_allocation(allocation)}


@app.post("/api/leaves/allocations/{alloc_id}/cancel")
async def cancel_allocation(
    alloc_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    allocation = _get_allocation_or_404(db, alloc_id)
    status = _normalize_allocation_status(allocation.status)
    if status == "cancel":
        return {"success": True, "allocation": _serialize_allocation(allocation)}
    if status == "validate":
        raise HTTPException(
            status_code=400,
            detail="Cannot cancel a validated allocation",
        )
    allocation.status = "cancel"
    allocation.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(allocation)
    return {"success": True, "allocation": _serialize_allocation(allocation)}


@app.post("/api/leaves/allocations/{alloc_id}/draft")
async def reset_allocation_to_draft(
    alloc_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    allocation = _get_allocation_or_404(db, alloc_id)
    status = _normalize_allocation_status(allocation.status)
    if status == "draft":
        return {"success": True, "allocation": _serialize_allocation(allocation)}
    if status == "validate":
        raise HTTPException(
            status_code=400,
            detail="Cannot reset a validated allocation to draft",
        )
    allocation.status = "draft"
    allocation.approval_stage = None
    allocation.first_approver_id = None
    allocation.second_approver_id = None
    allocation.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(allocation)
    return {"success": True, "allocation": _serialize_allocation(allocation)}


@app.post("/api/leaves/accruals/run")
async def run_accruals(
    data: dict = Body(default={}),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Manually run the accrual engine (cron substitute for local/dev)."""
    as_of = _parse_date(data.get("as_of")) if data.get("as_of") else date.today()
    result = run_all_accruals(db, as_of=as_of)
    return {"success": True, **result}


@app.post("/api/leaves/accruals/carry-over")
async def run_carry_overs(
    data: dict = Body(...),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    from_year = int(data.get("from_year") or (date.today().year - 1))
    to_year = int(data.get("to_year") or date.today().year)
    rows = (
        db.query(LeaveAllocation)
        .filter(
            LeaveAllocation.status.in_(_ALLOCATION_ACTIVE_STATUSES),
            LeaveAllocation.allocation_type == "accrual",
        )
        .all()
    )
    results = [run_carry_over(db, a, from_year, to_year) for a in rows]
    db.commit()
    return {
        "success": True,
        "from_year": from_year,
        "to_year": to_year,
        "results": results,
        "total_carried": sum(r.get("carried", 0) for r in results),
    }


@app.post("/api/leaves/accruals/expire-carried-over")
async def run_expire_carried_over(
    data: dict = Body(default={}),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Manually expire unused carried-over lots past their validity (scheduler substitute)."""
    as_of = _parse_date(data.get("as_of")) if data.get("as_of") else date.today()
    result = expire_carried_over(db, as_of=as_of)
    db.commit()
    return {"success": True, **result}


# --- Requests ---

@app.get("/api/leaves/requests")
async def list_leave_requests(
    status: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    q = db.query(LeaveRequest)
    if not is_officer(current):
        emp = _employee_for_user(db, current)
        if not emp:
            return {"leave_requests": [], "total": 0}
        # Own requests + direct reports (so managers can approve)
        q = q.filter(
            or_(
                LeaveRequest.employee_id == emp.id,
                LeaveRequest.employee_id.in_(
                    db.query(Employee.id).filter(Employee.manager_id == emp.id)
                ),
            )
        )
    if status:
        q = q.filter(LeaveRequest.status == status)
    total = q.count()
    rows = q.order_by(LeaveRequest.submitted_at.desc()).offset(offset).limit(limit).all()
    return {
        "leave_requests": [_serialize_leave_request(r, current, db) for r in rows],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


def _can_view_leave_request(db: Session, current: User, lr: LeaveRequest) -> bool:
    if is_officer(current):
        return True
    emp = _employee_for_user(db, current)
    if not emp:
        return False
    if lr.employee_id == emp.id:
        return True
    return designated_approver_id(db, lr.employee_id) == emp.id


def _deduct_leave_balance(
    db: Session,
    lr: LeaveRequest,
    lt: Optional[LeaveType],
    days: float,
    year: int,
) -> None:
    balance = get_or_create_balance(db, lr.employee_id, lr.leave_type_id, year)
    if float(balance.entitled or 0) == 0 and lt and not getattr(lt, "requires_allocation", True):
        balance.allocated = float(lt.default_days_per_year or 0)
        balance.entitled = float(balance.allocated or 0)
    balance.taken = float(balance.taken or 0) + days
    # Consume carried-over lots FIFO so expiry only removes still-unused carried days
    consume_carried_over(db, lr.employee_id, lr.leave_type_id, year, days)
    balance.updated_at = datetime.utcnow()


@app.get("/api/leaves/requests/preview")
async def preview_leave_request_days(
    leave_type_id: str = Query(...),
    from_date: str = Query(...),
    to_date: Optional[str] = Query(None),
    employee_id: Optional[str] = Query(None),
    half_day_period: Optional[str] = Query(None),
    start_time: Optional[str] = Query(None),
    end_time: Optional[str] = Query(None),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    """Compute requested days without creating a request (working-day calendar)."""
    current_emp = _employee_for_user(db, current)
    target = current_emp
    if employee_id:
        found = db.query(Employee).filter(Employee.id == employee_id).first()
        if not found:
            raise HTTPException(status_code=404, detail="Employee not found")
        if not _can_create_leave_for_employee(current, current_emp, found):
            raise HTTPException(status_code=403, detail="Not allowed to preview for this employee")
        target = found
    if not target:
        raise HTTPException(status_code=404, detail="Employee record not found")

    parsed_from = _parse_date(from_date)
    parsed_to = _parse_date(to_date) if to_date else parsed_from
    if not parsed_from:
        raise HTTPException(status_code=400, detail="from_date is required")
    lt = db.query(LeaveType).filter(LeaveType.id == leave_type_id).first()
    if not lt:
        raise HTTPException(status_code=404, detail="Leave type not found")
    duration_type = (getattr(lt, "duration_type", None) or "day").strip().lower()
    if duration_type in ("half_day", "hours"):
        parsed_to = parsed_from
    if parsed_to is None:
        parsed_to = parsed_from
    try:
        start = parse_time(start_time)
        end = parse_time(end_time)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    days = _compute_request_days(
        db,
        target.id,
        lt,
        parsed_from,
        parsed_to,
        duration_type=duration_type,
        half_day_period=half_day_period,
        start_time=start,
        end_time=end,
    )
    return {
        "days": days,
        "duration_type": duration_type,
        "employee_id": target.id,
        "employee_name": target.full_name,
        "department_name": target.department.name_en if target.department else None,
    }


@app.get("/api/leaves/requests/{lr_id}")
async def get_leave_request(
    lr_id: str,
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    lr = db.query(LeaveRequest).filter(LeaveRequest.id == lr_id).first()
    if not lr:
        raise HTTPException(status_code=404, detail="Leave request not found")
    if not _can_view_leave_request(db, current, lr):
        raise HTTPException(status_code=403, detail="Not allowed")
    return {"leave_request": _serialize_leave_request(lr, current, db)}


def _compute_request_days(
    db: Session,
    employee_id: str,
    lt: LeaveType,
    from_date: date,
    to_date: date,
    *,
    duration_type: Optional[str] = None,
    half_day_period: Optional[str] = None,
    start_time: Any = None,
    end_time: Any = None,
) -> float:
    try:
        return request_duration_days(
            db,
            employee_id,
            lt,
            from_date,
            to_date,
            duration_type=duration_type,
            half_day_period=half_day_period,
            start_time=start_time,
            end_time=end_time,
            hours_per_day=settings.hours_per_day,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def _can_create_leave_for_employee(
    current: User, emp: Optional[Employee], target: Employee
) -> bool:
    if getattr(current, "is_superuser", False) or current.role in ("admin", "manager"):
        return True
    if is_officer(current):
        return True
    return emp is not None and emp.id == target.id


def _resolve_leave_attachment(
    db: Session,
    emp: Employee,
    current: User,
    document_id: Optional[str],
    attachment: Optional[dict],
) -> Optional[EmployeeDocument]:
    """Resolve an existing document_id or create one from attachment metadata."""
    if document_id:
        doc = (
            db.query(EmployeeDocument)
            .filter(
                EmployeeDocument.id == document_id,
                EmployeeDocument.employee_id == emp.id,
            )
            .first()
        )
        if not doc:
            raise HTTPException(
                status_code=400,
                detail="document_id is invalid or does not belong to this employee",
            )
        return doc

    if not attachment or not isinstance(attachment, dict):
        return None

    title = (attachment.get("title") or attachment.get("filename") or "").strip()
    if not title:
        return None

    doc = EmployeeDocument(
        id=generate_id("doc_"),
        employee_id=emp.id,
        document_type=(attachment.get("document_type") or "other").strip() or "other",
        title=title,
        filename=attachment.get("filename"),
        storage_path=attachment.get("storage_path"),
        mime_type=attachment.get("mime_type"),
        notes=attachment.get("notes"),
        uploaded_by=current.id,
    )
    db.add(doc)
    db.flush()
    return doc


@app.post("/api/leaves/requests")
async def create_leave_request(
    data: dict = Body(...),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    current_emp = _employee_for_user(db, current)
    emp = current_emp
    requested_emp_id = (data.get("employee_id") or "").strip() or None
    if requested_emp_id:
        target = db.query(Employee).filter(Employee.id == requested_emp_id).first()
        if not target:
            raise HTTPException(status_code=404, detail="Employee not found")
        if not _can_create_leave_for_employee(current, current_emp, target):
            raise HTTPException(
                status_code=403,
                detail="Not allowed to create a request for this employee",
            )
        emp = target
    if not emp:
        raise HTTPException(status_code=404, detail="Employee record not found")

    leave_type_id = data.get("leave_type_id")
    from_date = _parse_date(data.get("from_date"))
    to_date = _parse_date(data.get("to_date"))
    if not leave_type_id or not from_date:
        raise HTTPException(status_code=400, detail="leave_type_id and from_date are required")

    lt = db.query(LeaveType).filter(LeaveType.id == leave_type_id).first()
    if not lt or not getattr(lt, "is_active", True):
        raise HTTPException(status_code=400, detail="Leave type is not available")

    duration_type = (getattr(lt, "duration_type", None) or "day").strip().lower()
    if duration_type not in ("day", "half_day", "hours"):
        duration_type = "day"

    # Half-day / hours are single-day; default to_date to from_date when omitted
    if to_date is None:
        to_date = from_date
    if duration_type in ("half_day", "hours"):
        to_date = from_date
    if to_date < from_date:
        raise HTTPException(status_code=400, detail="to_date cannot be before from_date")

    half_day_period = (data.get("half_day_period") or "").strip().lower() or None
    start_time = None
    end_time = None
    try:
        start_time = parse_time(data.get("start_time"))
        end_time = parse_time(data.get("end_time"))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    days = _compute_request_days(
        db,
        emp.id,
        lt,
        from_date,
        to_date,
        duration_type=duration_type,
        half_day_period=half_day_period,
        start_time=start_time,
        end_time=end_time,
    )

    if getattr(lt, "requires_allocation", True):
        remaining = available_balance(db, emp.id, leave_type_id, from_date.year)
        if getattr(lt, "allow_negative", False):
            cap = float(getattr(lt, "negative_cap", 0) or 0)
            if remaining - days < -cap:
                raise HTTPException(
                    status_code=400,
                    detail=f"Insufficient balance (remaining {remaining}, negative cap {cap})",
                )
        elif remaining < days:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient leave balance. Remaining: {remaining} day(s).",
            )

    document = _resolve_leave_attachment(
        db,
        emp,
        current,
        data.get("document_id"),
        data.get("attachment"),
    )
    if getattr(lt, "require_supporting_document", False) and document is None:
        raise HTTPException(
            status_code=400,
            detail="A supporting document is required for this leave type",
        )

    status, stage = initial_request_state(getattr(lt, "request_approval", None))
    lr = LeaveRequest(
        id=generate_id("lr_"),
        employee_id=emp.id,
        leave_type_id=leave_type_id,
        from_date=from_date,
        to_date=to_date,
        days=days,
        duration_type=duration_type,
        half_day_period=half_day_period if duration_type == "half_day" else None,
        start_time=start_time if duration_type == "hours" else None,
        end_time=end_time if duration_type == "hours" else None,
        reason=data.get("reason"),
        document_id=document.id if document else None,
        status=status,
        approval_stage=stage,
        decided_at=datetime.utcnow() if status == "approved" else None,
    )
    db.add(lr)
    db.flush()

    if status == "approved":
        _deduct_leave_balance(db, lr, lt, days, from_date.year)

    db.commit()
    db.refresh(lr)
    return {"success": True, "leave_request": _serialize_leave_request(lr, current, db)}


@app.post("/api/leaves/requests/{lr_id}/approve")
async def approve_leave(
    lr_id: str,
    data: dict = Body(default={}),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    lr = db.query(LeaveRequest).filter(LeaveRequest.id == lr_id).first()
    if not lr:
        raise HTTPException(status_code=404, detail="Leave request not found")

    lt = db.query(LeaveType).filter(LeaveType.id == lr.leave_type_id).first()
    if not lt:
        raise HTTPException(status_code=404, detail="Leave type not found")

    year = lr.from_date.year if lr.from_date else datetime.utcnow().year
    # Recompute so deducted amount matches current duration / weekend / holiday rules
    if lr.from_date and lr.to_date:
        days = _compute_request_days(
            db,
            lr.employee_id,
            lt,
            lr.from_date,
            lr.to_date,
            duration_type=getattr(lr, "duration_type", None) or getattr(lt, "duration_type", None),
            half_day_period=getattr(lr, "half_day_period", None),
            start_time=getattr(lr, "start_time", None),
            end_time=getattr(lr, "end_time", None),
        )
        lr.days = days
    else:
        days = float(lr.days or 0)

    if days <= 0:
        raise HTTPException(
            status_code=400,
            detail="Selected range has no working days",
        )

    # Auth + stage advance (balance only on final approval)
    finalized = apply_request_approval_step(db, current, lr, lt)
    lr.approver_note = data.get("note", lr.approver_note)
    lr.updated_at = datetime.utcnow()

    if finalized:
        if getattr(lt, "requires_allocation", True):
            remaining = available_balance(db, lr.employee_id, lr.leave_type_id, year)
            if getattr(lt, "allow_negative", False):
                cap = float(getattr(lt, "negative_cap", 0) or 0)
                if remaining - days < -cap:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Insufficient balance (remaining {remaining}, negative cap {cap})",
                    )
            elif remaining < days:
                raise HTTPException(
                    status_code=400,
                    detail=f"Insufficient leave balance. Remaining: {remaining} day(s).",
                )
        lr.decided_at = datetime.utcnow()
        _deduct_leave_balance(db, lr, lt, days, year)

    db.commit()
    db.refresh(lr)
    return {"success": True, "leave_request": _serialize_leave_request(lr, current, db)}


@app.post("/api/leaves/requests/{lr_id}/reject")
async def reject_leave(
    lr_id: str,
    data: dict = Body(default={}),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    lr = db.query(LeaveRequest).filter(LeaveRequest.id == lr_id).first()
    if not lr:
        raise HTTPException(status_code=404, detail="Leave request not found")
    lt = db.query(LeaveType).filter(LeaveType.id == lr.leave_type_id).first()
    if not lt:
        raise HTTPException(status_code=404, detail="Leave type not found")

    assert_can_decide_request(db, current, lr, lt)
    lr.status = "rejected"
    lr.approval_stage = None
    lr.decided_at = datetime.utcnow()
    lr.approver_note = data.get("note", lr.approver_note)
    approver_emp = _employee_for_user(db, current)
    if approver_emp:
        lr.approver_id = approver_emp.id
    db.commit()
    db.refresh(lr)
    return {"success": True, "leave_request": _serialize_leave_request(lr, current, db)}


@app.get("/api/leaves/balances/me")
async def my_leave_balances(
    year: Optional[int] = Query(None),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    emp = _employee_for_user(db, current)
    if not emp:
        return {"balances": [], "year": year or datetime.utcnow().year}
    year = year or datetime.utcnow().year
    rows = (
        db.query(LeaveBalance)
        .filter(LeaveBalance.employee_id == emp.id, LeaveBalance.year == year)
        .all()
    )
    return {
        "year": year,
        "balances": [_serialize_leave_balance(r) for r in rows],
    }


@app.get("/api/leaves/balances/projection")
async def leave_balance_projection(
    leave_type_id: str = Query(...),
    as_of: str = Query(...),
    employee_id: Optional[str] = Query(None),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    """Read-only projected available balance at a future date (no DB writes)."""
    as_of_date = _parse_date(as_of)
    if not as_of_date:
        raise HTTPException(status_code=400, detail="as_of must be a valid date (YYYY-MM-DD)")

    emp = _employee_for_user(db, current)
    is_admin = getattr(current, "is_superuser", False) or current.role in ("admin", "manager")
    target_employee_id = employee_id
    if target_employee_id:
        if not is_admin and (not emp or emp.id != target_employee_id):
            raise HTTPException(status_code=403, detail="Not allowed to project for another employee")
    else:
        if not emp:
            raise HTTPException(status_code=404, detail="Employee record not found")
        target_employee_id = emp.id

    lt = db.query(LeaveType).filter(LeaveType.id == leave_type_id).first()
    if not lt:
        raise HTTPException(status_code=404, detail="Leave type not found")

    ledger_before = db.query(func.count(AccrualLedger.id)).scalar() or 0

    try:
        result = project_balance(db, target_employee_id, leave_type_id, as_of_date)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    # Ensure read-only: discard any accidental session dirtiness
    if db.new or db.deleted or db.dirty:
        db.rollback()

    ledger_after = db.query(func.count(AccrualLedger.id)).scalar() or 0
    if ledger_after != ledger_before:
        db.rollback()
        raise HTTPException(status_code=500, detail="Projection must not write ledger rows")

    result["leave_type_name"] = lt.name_en
    return {"success": True, "projection": result}


@app.get("/api/leaves/balances")
async def list_leave_balances(
    year: Optional[int] = Query(None),
    employee_id: Optional[str] = Query(None),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    year = year or datetime.utcnow().year
    q = db.query(LeaveBalance).filter(LeaveBalance.year == year)
    if employee_id:
        q = q.filter(LeaveBalance.employee_id == employee_id)
    rows = q.order_by(LeaveBalance.employee_id).all()
    return {"year": year, "balances": [_serialize_leave_balance(r) for r in rows]}


# =============================================================================
# Leave reports (admin / officer)
# =============================================================================

@app.get("/api/leaves/reports/by-employee")
async def leave_report_by_employee(
    year: Optional[int] = Query(None),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Aggregate leave balances by employee for the year (reconciles with /balances)."""
    year = year or datetime.utcnow().year
    rows = (
        db.query(LeaveBalance)
        .filter(LeaveBalance.year == year)
        .order_by(LeaveBalance.employee_id)
        .all()
    )
    by_emp: Dict[str, Dict[str, Any]] = {}
    for bal in rows:
        key = bal.employee_id
        if key not in by_emp:
            by_emp[key] = {
                "employee_id": key,
                "employee_name": bal.employee.full_name if bal.employee else "",
                "year": year,
                "entitled": 0.0,
                "allocated": 0.0,
                "accrued": 0.0,
                "carried_over": 0.0,
                "taken": 0.0,
                "remaining": 0.0,
                "leave_type_count": 0,
            }
        entry = by_emp[key]
        entitled = float(bal.entitled or 0)
        taken = float(bal.taken or 0)
        entry["entitled"] += entitled
        entry["allocated"] += float(getattr(bal, "allocated", 0) or 0)
        entry["accrued"] += float(getattr(bal, "accrued", 0) or 0)
        entry["carried_over"] += float(getattr(bal, "carried_over", 0) or 0)
        entry["taken"] += taken
        entry["remaining"] += entitled - taken
        entry["leave_type_count"] += 1

    items = sorted(by_emp.values(), key=lambda r: (r["employee_name"] or "").lower())
    total = len(items)
    page = items[offset : offset + limit]
    return {
        "year": year,
        "total": total,
        "limit": limit,
        "offset": offset,
        "rows": page,
    }


@app.get("/api/leaves/reports/by-type")
async def leave_report_by_type(
    year: Optional[int] = Query(None),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Aggregate leave balances by leave type for the year."""
    year = year or datetime.utcnow().year
    rows = (
        db.query(LeaveBalance)
        .filter(LeaveBalance.year == year)
        .order_by(LeaveBalance.leave_type_id)
        .all()
    )
    by_type: Dict[str, Dict[str, Any]] = {}
    for bal in rows:
        key = bal.leave_type_id
        if key not in by_type:
            by_type[key] = {
                "leave_type_id": key,
                "leave_type_name": bal.leave_type.name_en if bal.leave_type else "",
                "year": year,
                "entitled": 0.0,
                "allocated": 0.0,
                "accrued": 0.0,
                "carried_over": 0.0,
                "taken": 0.0,
                "remaining": 0.0,
                "employee_count": 0,
            }
        entry = by_type[key]
        entitled = float(bal.entitled or 0)
        taken = float(bal.taken or 0)
        entry["entitled"] += entitled
        entry["allocated"] += float(getattr(bal, "allocated", 0) or 0)
        entry["accrued"] += float(getattr(bal, "accrued", 0) or 0)
        entry["carried_over"] += float(getattr(bal, "carried_over", 0) or 0)
        entry["taken"] += taken
        entry["remaining"] += entitled - taken
        entry["employee_count"] += 1

    items = sorted(by_type.values(), key=lambda r: (r["leave_type_name"] or "").lower())
    total = len(items)
    page = items[offset : offset + limit]
    return {
        "year": year,
        "total": total,
        "limit": limit,
        "offset": offset,
        "rows": page,
    }


@app.get("/api/leaves/reports/balance")
async def leave_report_balance(
    year: Optional[int] = Query(None),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Per employee + leave type balance rows (same figures as /api/leaves/balances)."""
    year = year or datetime.utcnow().year
    q = (
        db.query(LeaveBalance)
        .filter(LeaveBalance.year == year)
        .order_by(LeaveBalance.employee_id, LeaveBalance.leave_type_id)
    )
    total = q.count()
    rows = q.offset(offset).limit(limit).all()
    return {
        "year": year,
        "total": total,
        "limit": limit,
        "offset": offset,
        "rows": [_serialize_leave_balance(r) for r in rows],
    }


# =============================================================================
# Payroll
# =============================================================================

@app.get("/api/payroll/payslips/me")
async def my_payslips(
    limit: int = Query(24, ge=1, le=200),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    emp = _employee_for_user(db, current)
    if not emp:
        return {"payslips": []}
    rows = (
        db.query(Payslip)
        .filter(Payslip.employee_id == emp.id)
        .order_by(Payslip.period_end.desc())
        .limit(limit)
        .all()
    )
    return {"payslips": [_serialize_payslip(p) for p in rows]}


@app.get("/api/payroll/payslips")
async def list_payslips(
    employee_id: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    q = db.query(Payslip)
    if employee_id:
        q = q.filter(Payslip.employee_id == employee_id)
    total = q.count()
    rows = q.order_by(Payslip.period_end.desc()).offset(offset).limit(limit).all()
    return {
        "payslips": [_serialize_payslip(p) for p in rows],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@app.get("/api/payroll/payslips/{ps_id}")
async def get_payslip(
    ps_id: str,
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    p = db.query(Payslip).filter(Payslip.id == ps_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Payslip not found")
    # Employees can only see their own; admins/managers see anything.
    if current.role == "employee":
        emp = _employee_for_user(db, current)
        if not emp or emp.id != p.employee_id:
            raise HTTPException(status_code=403, detail="Not allowed")
    return {"payslip": _serialize_payslip(p)}


@app.post("/api/payroll/payslips")
async def create_payslip(
    data: dict = Body(...),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    employee_id = data.get("employee_id")
    period_start = _parse_date(data.get("period_start"))
    period_end = _parse_date(data.get("period_end"))
    if not employee_id or not period_start or not period_end:
        raise HTTPException(
            status_code=400,
            detail="employee_id, period_start and period_end are required",
        )
    p = Payslip(
        id=generate_id("ps_"),
        employee_id=employee_id,
        period_start=period_start,
        period_end=period_end,
        gross=data.get("gross", 0),
        deductions=data.get("deductions", 0),
        net=data.get("net", 0),
        currency=data.get("currency", "USD"),
        status=data.get("status", "draft"),
        pdf_url=data.get("pdf_url"),
        notes=data.get("notes"),
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    return {"success": True, "payslip": _serialize_payslip(p)}


# =============================================================================
# Documents
# =============================================================================

@app.get("/api/documents/me")
async def my_documents(
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    emp = _employee_for_user(db, current)
    if not emp:
        return {"documents": []}
    rows = (
        db.query(EmployeeDocument)
        .filter(EmployeeDocument.employee_id == emp.id)
        .order_by(EmployeeDocument.uploaded_at.desc())
        .all()
    )
    return {"documents": [_serialize_document(d) for d in rows]}


@app.get("/api/documents")
async def list_documents(
    employee_id: Optional[str] = Query(None),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    q = db.query(EmployeeDocument)
    if employee_id:
        q = q.filter(EmployeeDocument.employee_id == employee_id)
    rows = q.order_by(EmployeeDocument.uploaded_at.desc()).all()
    return {"documents": [_serialize_document(d) for d in rows]}


@app.post("/api/documents")
async def create_document(
    data: dict = Body(...),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if not data.get("employee_id") or not data.get("title") or not data.get("document_type"):
        raise HTTPException(
            status_code=400,
            detail="employee_id, title and document_type are required",
        )
    d = EmployeeDocument(
        id=generate_id("doc_"),
        employee_id=data["employee_id"],
        document_type=data["document_type"],
        title=data["title"],
        filename=data.get("filename"),
        storage_path=data.get("storage_path"),
        mime_type=data.get("mime_type"),
        notes=data.get("notes"),
        uploaded_by=admin.id,
    )
    db.add(d)
    db.commit()
    db.refresh(d)
    return {"success": True, "document": _serialize_document(d)}


@app.post("/api/documents/upload")
async def upload_document(
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
    document_type: str = Form("other"),
    notes: Optional[str] = Form(None),
    employee_id: Optional[str] = Form(None),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    """Upload a file and create an EmployeeDocument (same model as /api/documents)."""
    emp = _employee_for_user(db, current)
    target_employee_id = emp.id if emp else None
    if employee_id and employee_id != target_employee_id:
        if current.role not in ("admin", "manager") and not getattr(current, "is_superuser", False):
            raise HTTPException(status_code=403, detail="Not allowed to upload for another employee")
        target = db.query(Employee).filter(Employee.id == employee_id).first()
        if not target:
            raise HTTPException(status_code=404, detail="Employee not found")
        target_employee_id = target.id
    if not target_employee_id:
        raise HTTPException(status_code=404, detail="Employee record not found")

    original_name = (file.filename or "attachment").strip() or "attachment"
    safe_name = "".join(c if c.isalnum() or c in "._- " else "_" for c in original_name)[:180]
    stored_name = f"{generate_id('file_')}_{safe_name}"
    dest = _UPLOAD_DIR / stored_name
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    dest.write_bytes(content)

    doc_title = (title or original_name).strip() or original_name
    d = EmployeeDocument(
        id=generate_id("doc_"),
        employee_id=target_employee_id,
        document_type=(document_type or "other").strip() or "other",
        title=doc_title,
        filename=original_name,
        storage_path=str(dest),
        mime_type=file.content_type,
        notes=notes,
        uploaded_by=current.id,
    )
    db.add(d)
    db.commit()
    db.refresh(d)
    return {"success": True, "document": _serialize_document(d)}


@app.get("/api/documents/{doc_id}/file")
async def download_document_file(
    doc_id: str,
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    d = db.query(EmployeeDocument).filter(EmployeeDocument.id == doc_id).first()
    if not d:
        raise HTTPException(status_code=404, detail="Document not found")
    emp = _employee_for_user(db, current)
    is_owner = emp is not None and d.employee_id == emp.id
    is_admin = current.role in ("admin", "manager") or getattr(current, "is_superuser", False)
    if not is_owner and not is_admin:
        raise HTTPException(status_code=403, detail="Not allowed to access this document")
    if not d.storage_path:
        raise HTTPException(status_code=404, detail="File not stored for this document")
    path = Path(d.storage_path)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Stored file not found")
    return FileResponse(
        path,
        media_type=d.mime_type or "application/octet-stream",
        filename=d.filename or path.name,
    )


@app.delete("/api/documents/{doc_id}")
async def delete_document(
    doc_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    d = db.query(EmployeeDocument).filter(EmployeeDocument.id == doc_id).first()
    if not d:
        raise HTTPException(status_code=404, detail="Document not found")
    db.delete(d)
    db.commit()
    return {"success": True, "message": "Document deleted"}


# =============================================================================
# Announcements
# =============================================================================

@app.get("/api/announcements")
async def list_announcements(
    limit: int = Query(20, ge=1, le=100),
    _current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(Announcement)
        .order_by(Announcement.published_at.desc())
        .limit(limit)
        .all()
    )
    return {"announcements": [_serialize_announcement(a) for a in rows]}


@app.post("/api/announcements")
async def create_announcement(
    data: dict = Body(...),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if not data.get("title_en") or not data.get("body_en"):
        raise HTTPException(status_code=400, detail="title_en and body_en are required")
    a = Announcement(
        id=generate_id("ann_"),
        title_en=data["title_en"],
        title_ar=data.get("title_ar"),
        body_en=data["body_en"],
        body_ar=data.get("body_ar"),
        audience=data.get("audience", "all"),
        author_id=admin.id,
    )
    db.add(a)
    db.commit()
    db.refresh(a)
    return {"success": True, "announcement": _serialize_announcement(a)}


@app.get("/api/announcements/{ann_id}")
async def get_announcement(
    ann_id: str,
    _current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    a = db.query(Announcement).filter(Announcement.id == ann_id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Announcement not found")
    return {"announcement": _serialize_announcement(a)}


@app.patch("/api/announcements/{ann_id}")
async def update_announcement(
    ann_id: str,
    data: dict = Body(...),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    a = db.query(Announcement).filter(Announcement.id == ann_id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Announcement not found")
    for field in ("title_en", "title_ar", "body_en", "body_ar", "audience"):
        if field in data:
            setattr(a, field, data[field])
    db.commit()
    db.refresh(a)
    return {"success": True, "announcement": _serialize_announcement(a)}


@app.delete("/api/announcements/{ann_id}")
async def delete_announcement(
    ann_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    a = db.query(Announcement).filter(Announcement.id == ann_id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Announcement not found")
    db.delete(a)
    db.commit()
    return {"success": True, "message": "Announcement deleted"}


# =============================================================================
# Dashboard
# =============================================================================

@app.get("/api/dashboard")
async def get_dashboard(
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    emp = _employee_for_user(db, current)
    today = date.today()
    is_admin = current.role in ("admin", "manager")

    if is_admin:
        total_employees = db.query(func.count(Employee.id)).scalar() or 0
        active_employees = (
            db.query(func.count(Employee.id)).filter(Employee.status == "active").scalar() or 0
        )
        on_leave_today = (
            db.query(func.count(LeaveRequest.id))
            .filter(
                LeaveRequest.status == "approved",
                LeaveRequest.from_date <= today,
                LeaveRequest.to_date >= today,
            )
            .scalar()
            or 0
        )
        pending_leaves = (
            db.query(func.count(LeaveRequest.id))
            .filter(LeaveRequest.status == "pending")
            .scalar()
            or 0
        )
        present_today = (
            db.query(func.count(Attendance.id))
            .filter(Attendance.date == today, Attendance.check_in.isnot(None))
            .scalar()
            or 0
        )
        stats = {
            "total_employees": total_employees,
            "active_employees": active_employees,
            "on_leave_today": on_leave_today,
            "pending_leaves": pending_leaves,
            "present_today": present_today,
        }
    else:
        my_pending = 0
        my_approved = 0
        my_days_taken = 0.0
        if emp:
            my_pending = (
                db.query(func.count(LeaveRequest.id))
                .filter(
                    LeaveRequest.employee_id == emp.id,
                    LeaveRequest.status == "pending",
                )
                .scalar()
                or 0
            )
            my_approved = (
                db.query(func.count(LeaveRequest.id))
                .filter(
                    LeaveRequest.employee_id == emp.id,
                    LeaveRequest.status == "approved",
                )
                .scalar()
                or 0
            )
            year = datetime.utcnow().year
            taken_sum = (
                db.query(func.coalesce(func.sum(LeaveBalance.taken), 0))
                .filter(
                    LeaveBalance.employee_id == emp.id,
                    LeaveBalance.year == year,
                )
                .scalar()
            )
            my_days_taken = float(taken_sum or 0)

        my_att = None
        if emp:
            my_att = (
                db.query(Attendance)
                .filter(Attendance.employee_id == emp.id, Attendance.date == today)
                .first()
            )

        stats = {
            "pending_leaves": my_pending,
            "approved_leaves_this_year": my_approved,
            "days_taken_this_year": my_days_taken,
            "checked_in_today": bool(my_att and my_att.check_in),
            "checked_out_today": bool(my_att and my_att.check_out),
        }

    recent_announcements = (
        db.query(Announcement).order_by(Announcement.published_at.desc()).limit(5).all()
    )

    return {
        "role": current.role,
        "stats": stats,
        "recent_announcements": [_serialize_announcement(a) for a in recent_announcements],
        "today": today.isoformat(),
    }


# =============================================================================
# Startup
# =============================================================================

def _ensure_schema_patches() -> None:
    """Apply lightweight additive patches create_all cannot do (new columns)."""
    from sqlalchemy import text

    patches = [
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_superuser BOOLEAN DEFAULT FALSE",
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
        "ALTER TABLE leave_balances ADD COLUMN IF NOT EXISTS allocated NUMERIC(8,2) DEFAULT 0",
        "ALTER TABLE leave_balances ADD COLUMN IF NOT EXISTS accrued NUMERIC(8,2) DEFAULT 0",
        "ALTER TABLE leave_balances ADD COLUMN IF NOT EXISTS carried_over NUMERIC(8,2) DEFAULT 0",
        # Approval routing columns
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
        # Odoo-style allocation states: pending→confirm, approved→validate, etc.
        "UPDATE leave_allocations SET status = 'confirm' WHERE status = 'pending'",
        "UPDATE leave_allocations SET status = 'validate' WHERE status = 'approved'",
        "UPDATE leave_allocations SET status = 'refuse' WHERE status = 'refused'",
        "UPDATE leave_allocations SET status = 'cancel' WHERE status = 'cancelled'",
    ]
    with engine.begin() as conn:
        for sql in patches:
            conn.execute(text(sql))


@app.on_event("startup")
def _startup():
    logger.info("Starting %s v%s", settings.app.name, settings.app.version)
    # Auto-create tables in debug mode for convenience.
    if settings.debug:
        Base.metadata.create_all(bind=engine)
        try:
            _ensure_schema_patches()
        except Exception as exc:
            logger.warning("Schema patch skipped: %s", exc)
        try:
            db = SessionLocal()
            try:
                _ensure_default_company(db)
                # Promote legacy seeded admin to superuser if none exists yet
                if db.query(User).filter(User.is_superuser.is_(True)).count() == 0:
                    admin = db.query(User).filter(User.email == "admin@hrportal.local").first()
                    if admin:
                        admin.is_superuser = True
                        db.commit()
            finally:
                db.close()
        except Exception as exc:
            logger.warning("Default company/superuser bootstrap skipped: %s", exc)
        logger.info("Ensured all HR tables exist (debug mode)")

    if settings.enable_scheduler:
        try:
            start_scheduler()
        except Exception as exc:
            logger.exception("Failed to start leave scheduler: %s", exc)
    else:
        logger.info("Leave scheduler disabled (ENABLE_SCHEDULER=false)")


@app.on_event("shutdown")
def _shutdown():
    try:
        shutdown_scheduler()
    except Exception as exc:
        logger.warning("Scheduler shutdown skipped: %s", exc)
