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

from fastapi import Body, Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.database import Base, engine, get_db
from app.models import (
    Announcement,
    Attendance,
    Department,
    Employee,
    EmployeeDocument,
    LeaveBalance,
    LeaveRequest,
    LeaveType,
    Payslip,
    User,
)
from app.services.email import (
    send_otp_email,
    send_password_reset_email,
)

logger = logging.getLogger(__name__)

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
    if user.role not in ("admin", "manager"):
        raise HTTPException(status_code=403, detail="Admin privileges required")
    return user


def _employee_for_user(db: Session, user: User) -> Optional[Employee]:
    if user.id:
        emp = db.query(Employee).filter(Employee.user_id == user.id).first()
        if emp:
            return emp
    return db.query(Employee).filter(Employee.email == user.email).first()


def _serialize_user(user: User) -> Dict[str, Any]:
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "employee_code": user.employee_code,
        "role": user.role,
        "profile_image": user.profile_image,
    }


def _serialize_employee(emp: Employee) -> Dict[str, Any]:
    return {
        "id": emp.id,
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
        "is_paid": lt.is_paid,
        "color": lt.color,
    }


def _serialize_leave_request(lr: LeaveRequest) -> Dict[str, Any]:
    return {
        "id": lr.id,
        "employee_id": lr.employee_id,
        "employee_name": lr.employee.full_name if lr.employee else "",
        "leave_type_id": lr.leave_type_id,
        "leave_type_name": lr.leave_type.name_en if lr.leave_type else "",
        "from_date": lr.from_date.isoformat() if lr.from_date else None,
        "to_date": lr.to_date.isoformat() if lr.to_date else None,
        "days": float(lr.days or 0),
        "reason": lr.reason,
        "status": lr.status,
        "approver_id": lr.approver_id,
        "approver_note": lr.approver_note,
        "submitted_at": lr.submitted_at.isoformat() if lr.submitted_at else None,
        "decided_at": lr.decided_at.isoformat() if lr.decided_at else None,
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
async def get_company():
    """Branding info for the top-nav. Static for now; replace with a real
    ``company_settings`` row when your product needs multi-tenant branding."""
    return {
        "id": 1,
        "name": settings.app.name.replace(" API", "").strip() or "HR Portal",
        "logo_url": None,
        "logo": None,
        "email": settings.email.from_email,
        "phone": "",
        "website": "",
    }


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

    # Also create a matching User row so the employee can log in.
    user = User(
        id=generate_id("user_"),
        employee_code=emp.employee_code,
        email=emp.email,
        name=emp.full_name,
        password=generate_otp(),  # placeholder; enrollment overwrites
        role=data.get("role") or "employee",
        is_active=True,
        is_activated=False,
    )
    emp.user_id = user.id

    # There is no ORM-level ``relationship()`` between ``User`` and
    # ``Employee`` (only a schema-level ``ForeignKey``), so SQLAlchemy's
    # unit-of-work doesn't necessarily emit the two INSERTs in FK order.
    # Force the user row to land first via an explicit flush; otherwise
    # the ``employees_user_id_fkey`` constraint can fail even though we
    # set ``emp.user_id`` correctly.
    try:
        db.add(user)
        db.flush()
        db.add(emp)
        db.commit()
        db.refresh(emp)
    except IntegrityError as exc:
        db.rollback()
        logger.exception("IntegrityError creating employee: %s", exc)
        # ``exc.orig`` carries the psycopg2 message which is the actionable
        # bit (missing FK, unique violation, etc.).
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
# Leaves
# =============================================================================

@app.get("/api/leaves/types")
async def list_leave_types(
    _current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    types = db.query(LeaveType).order_by(LeaveType.name_en).all()
    return {"leave_types": [_serialize_leave_type(t) for t in types]}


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
    )
    db.add(lt)
    db.commit()
    db.refresh(lt)
    return {"success": True, "leave_type": _serialize_leave_type(lt)}


@app.get("/api/leaves/requests")
async def list_leave_requests(
    status: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    q = db.query(LeaveRequest)
    if current.role == "employee":
        emp = _employee_for_user(db, current)
        if not emp:
            return {"leave_requests": [], "total": 0}
        q = q.filter(LeaveRequest.employee_id == emp.id)
    if status:
        q = q.filter(LeaveRequest.status == status)
    total = q.count()
    rows = q.order_by(LeaveRequest.submitted_at.desc()).offset(offset).limit(limit).all()
    return {
        "leave_requests": [_serialize_leave_request(r) for r in rows],
        "total": total,
        "limit": limit,
        "offset": offset,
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
    # Employees can only see their own.
    if current.role == "employee":
        emp = _employee_for_user(db, current)
        if not emp or lr.employee_id != emp.id:
            raise HTTPException(status_code=403, detail="Not allowed")
    return {"leave_request": _serialize_leave_request(lr)}


@app.post("/api/leaves/requests")
async def create_leave_request(
    data: dict = Body(...),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    emp = _employee_for_user(db, current)
    if not emp:
        raise HTTPException(status_code=404, detail="Employee record not found")

    leave_type_id = data.get("leave_type_id")
    from_date = _parse_date(data.get("from_date"))
    to_date = _parse_date(data.get("to_date"))
    if not leave_type_id or not from_date or not to_date:
        raise HTTPException(status_code=400, detail="leave_type_id, from_date and to_date are required")
    if to_date < from_date:
        raise HTTPException(status_code=400, detail="to_date cannot be before from_date")

    days = (to_date - from_date).days + 1
    lr = LeaveRequest(
        id=generate_id("lr_"),
        employee_id=emp.id,
        leave_type_id=leave_type_id,
        from_date=from_date,
        to_date=to_date,
        days=days,
        reason=data.get("reason"),
        status="pending",
    )
    db.add(lr)
    db.commit()
    db.refresh(lr)
    return {"success": True, "leave_request": _serialize_leave_request(lr)}


@app.post("/api/leaves/requests/{lr_id}/approve")
async def approve_leave(
    lr_id: str,
    data: dict = Body(default={}),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    lr = db.query(LeaveRequest).filter(LeaveRequest.id == lr_id).first()
    if not lr:
        raise HTTPException(status_code=404, detail="Leave request not found")
    lr.status = "approved"
    lr.decided_at = datetime.utcnow()
    lr.approver_note = data.get("note", lr.approver_note)
    approver_emp = _employee_for_user(db, admin)
    if approver_emp:
        lr.approver_id = approver_emp.id

    # Bump the leave balance for this employee/type/year.
    year = lr.from_date.year if lr.from_date else datetime.utcnow().year
    balance = (
        db.query(LeaveBalance)
        .filter(
            LeaveBalance.employee_id == lr.employee_id,
            LeaveBalance.leave_type_id == lr.leave_type_id,
            LeaveBalance.year == year,
        )
        .first()
    )
    if not balance:
        lt = db.query(LeaveType).filter(LeaveType.id == lr.leave_type_id).first()
        balance = LeaveBalance(
            id=generate_id("lb_"),
            employee_id=lr.employee_id,
            leave_type_id=lr.leave_type_id,
            year=year,
            entitled=lt.default_days_per_year if lt else 0,
            taken=0,
        )
        db.add(balance)
    balance.taken = float(balance.taken or 0) + float(lr.days or 0)
    balance.updated_at = datetime.utcnow()

    db.commit()
    db.refresh(lr)
    return {"success": True, "leave_request": _serialize_leave_request(lr)}


@app.post("/api/leaves/requests/{lr_id}/reject")
async def reject_leave(
    lr_id: str,
    data: dict = Body(default={}),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    lr = db.query(LeaveRequest).filter(LeaveRequest.id == lr_id).first()
    if not lr:
        raise HTTPException(status_code=404, detail="Leave request not found")
    lr.status = "rejected"
    lr.decided_at = datetime.utcnow()
    lr.approver_note = data.get("note", lr.approver_note)
    approver_emp = _employee_for_user(db, admin)
    if approver_emp:
        lr.approver_id = approver_emp.id
    db.commit()
    db.refresh(lr)
    return {"success": True, "leave_request": _serialize_leave_request(lr)}


@app.get("/api/leaves/balances/me")
async def my_leave_balances(
    year: Optional[int] = Query(None),
    current: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    emp = _employee_for_user(db, current)
    if not emp:
        return {"balances": []}
    year = year or datetime.utcnow().year
    rows = (
        db.query(LeaveBalance)
        .filter(LeaveBalance.employee_id == emp.id, LeaveBalance.year == year)
        .all()
    )
    return {
        "year": year,
        "balances": [
            {
                "leave_type_id": r.leave_type_id,
                "leave_type_name": r.leave_type.name_en if r.leave_type else "",
                "entitled": float(r.entitled or 0),
                "taken": float(r.taken or 0),
                "remaining": float((r.entitled or 0) - (r.taken or 0)),
            }
            for r in rows
        ],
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

@app.on_event("startup")
def _startup():
    logger.info("Starting %s v%s", settings.app.name, settings.app.version)
    # Auto-create tables in debug mode for convenience.
    if settings.debug:
        Base.metadata.create_all(bind=engine)
        logger.info("Ensured all HR tables exist (debug mode)")
