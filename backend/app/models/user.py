from datetime import datetime

from sqlalchemy import Boolean, Column, DateTime, String, Text

from ..database import Base


class User(Base):
    """
    Portal user account. Every employee is authenticated through this table.

    Two-phase enrollment mirrors the customer-portal flow:

    1. HR/admin pre-creates an ``employee_code`` + email row (``is_activated=False``).
    2. Employee calls ``/api/auth/signup-request`` with (email, employee_code);
       an 8-char OTP is generated, stored as ``password`` and mailed out.
    3. Employee logs in with the OTP, is redirected to ``/set-password``, and
       picks their real password (``is_activated=True``).
    """

    __tablename__ = "users"

    id = Column(String(50), primary_key=True)
    employee_code = Column(String(50), unique=True, nullable=False, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password = Column(String(255), nullable=False)
    name = Column(String(255), nullable=False)
    role = Column(String(50), default="employee")  # employee | manager | admin
    profile_image = Column(Text)
    is_active = Column(Boolean, default=True)
    is_activated = Column(Boolean, default=False)  # True once user sets own password
    # Superusers bypass access groups and receive every menu.
    is_superuser = Column(Boolean, default=False)
    otp_expires_at = Column(DateTime, nullable=True)
    password_reset_token = Column(String(255), nullable=True, index=True)
    password_reset_expires_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def __repr__(self) -> str:
        return f"<User {self.email} ({self.employee_code})>"
