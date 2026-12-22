from datetime import datetime, timedelta, timezone

from app.main import create_token
from app.models import User


def test_patient_can_book_reschedule_cancel_and_review_history(client, register_patient):
    headers = register_patient(client)
    start = datetime.now(timezone.utc) + timedelta(days=5)
    booked = client.post(
        "/api/appointments",
        headers=headers,
        json={"doctor_id": 1, "starts_at": start.isoformat(), "reason": "Annual checkup"},
    )
    assert booked.status_code == 201
    appointment_id = booked.json()["id"]
    assert booked.json()["doctor"]["name"] == "Dr. Test Heart"

    moved = start + timedelta(days=1)
    rescheduled = client.patch(
        f"/api/appointments/{appointment_id}",
        headers=headers,
        json={"starts_at": moved.isoformat()},
    )
    assert rescheduled.status_code == 200
    assert rescheduled.json()["starts_at"].startswith(moved.isoformat()[:19])

    cancelled = client.delete(f"/api/appointments/{appointment_id}", headers=headers)
    assert cancelled.status_code == 200
    history = client.get("/api/appointments", headers=headers)
    assert history.status_code == 200
    assert history.json()[0]["status"] == "cancelled"


def test_appointment_requires_auth_and_future_timezone(client, register_patient):
    unauthenticated = client.post(
        "/api/appointments",
        json={"doctor_id": 1, "starts_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()},
    )
    assert unauthenticated.status_code == 401

    headers = register_patient(client)
    invalid = client.post(
        "/api/appointments",
        headers=headers,
        json={"doctor_id": 1, "starts_at": "2035-01-01T10:00:00"},
    )
    assert invalid.status_code == 422


def test_doctor_search_and_specialty_filter(client):
    response = client.get("/api/doctors?specialization=cardio&search=heart")
    assert response.status_code == 200
    assert [doctor["name"] for doctor in response.json()] == ["Dr. Test Heart"]


def test_admin_can_add_nurses_but_patients_cannot(client, register_patient):
    patient_headers = register_patient(client)
    nurse_data = {
        "full_name": "Jordan Nurse",
        "email": "jordan.nurse@example.com",
        "password": "secure-pass-123",
    }
    assert client.post("/api/admin/nurses", headers=patient_headers, json=nurse_data).status_code == 403

    with client.testing_session() as db:
        admin = User(
            full_name="Test Admin",
            email="admin@example.com",
            password_hash="not-used",
            role="admin",
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
        admin_headers = {"Authorization": f"Bearer {create_token(admin)}"}

    created = client.post("/api/admin/nurses", headers=admin_headers, json=nurse_data)
    assert created.status_code == 201
    assert created.json()["role"] == "nurse"
    assert client.get("/api/admin/overview", headers=admin_headers).json()["counts"]["nurses"] == 1
