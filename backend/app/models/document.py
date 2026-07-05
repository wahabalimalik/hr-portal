from datetime import datetime

from sqlalchemy import Column, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import relationship

from ..database import Base


class EmployeeDocument(Base):
    __tablename__ = "employee_documents"

    id = Column(String(50), primary_key=True)
    employee_id = Column(String(50), ForeignKey("employees.id"), nullable=False, index=True)
    document_type = Column(String(50), nullable=False)  # contract, id, cert, other
    title = Column(String(255), nullable=False)
    filename = Column(String(255))
    storage_path = Column(String(500))
    mime_type = Column(String(100))
    notes = Column(Text)
    uploaded_by = Column(String(50), ForeignKey("users.id"), nullable=True)
    uploaded_at = Column(DateTime, default=datetime.utcnow)

    employee = relationship("Employee")
