from datetime import datetime, timedelta, timezone

import pytest
from pydantic import ValidationError

from app.schemas import AppointmentCreate, RegisterInput


def test_appointment_requires_future_timezone_aware_datetime():
    future = datetime.now(timezone.utc) + timedelta(days=1)
    appointment = AppointmentCreate(doctor_id=1, starts_at=future, reason="Checkup")

    assert appointment.starts_at == future
    with pytest.raises(ValidationError, match="must include a timezone"):
        AppointmentCreate(doctor_id=1, starts_at=future.replace(tzinfo=None))
    with pytest.raises(ValidationError, match="must be in the future"):
        AppointmentCreate(doctor_id=1, starts_at=datetime.now(timezone.utc) - timedelta(days=1))


def test_registration_restricts_roles_and_requires_secure_password():
    with pytest.raises(ValidationError):
        RegisterInput(
            full_name="Taylor Patient",
            email="taylor@example.com",
            password="short",
        )
    with pytest.raises(ValidationError):
        RegisterInput(
            full_name="Taylor Patient",
            email="taylor@example.com",
            password="secure-pass-123",
            role="admin",
        )
