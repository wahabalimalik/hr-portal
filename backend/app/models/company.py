from datetime import datetime

from sqlalchemy import Column, DateTime, String, Text

from ..database import Base


class Company(Base):
    """Single-tenant company branding / settings row."""

    __tablename__ = "companies"

    id = Column(String(50), primary_key=True)
    name = Column(String(255), nullable=False, default="My Company")
    email = Column(String(255))
    phone = Column(String(50))
    website = Column(String(255))
    address = Column(Text)
    logo_url = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def __repr__(self) -> str:
        return f"<Company {self.name}>"
