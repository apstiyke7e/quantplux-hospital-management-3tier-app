from datetime import datetime, timedelta, timezone


def test_admin_endpoint_rejects_an_invalid_token(client):
    response = client.get(
        "/api/admin/overview",
        headers={"Authorization": "Bearer not-a-valid-token"},
    )

    assert response.status_code == 401


def test_patient_cannot_read_or_modify_another_patients_appointment(client, register_patient):
    owner_headers = register_patient(client, "owner@example.com")
    other_headers = register_patient(client, "other@example.com")
    starts_at = datetime.now(timezone.utc) + timedelta(days=3)
    booked = client.post(
        "/api/appointments",
        headers=owner_headers,
        json={"doctor_id": 1, "starts_at": starts_at.isoformat()},
    )
    appointment_id = booked.json()["id"]

    cancelled = client.delete(f"/api/appointments/{appointment_id}", headers=other_headers)
    rescheduled = client.patch(
        f"/api/appointments/{appointment_id}",
        headers=other_headers,
        json={"starts_at": (starts_at + timedelta(days=1)).isoformat()},
    )

    assert cancelled.status_code == 403
    assert rescheduled.status_code == 403
    assert client.get("/api/appointments", headers=other_headers).json() == []


def test_doctor_slot_cannot_be_booked_twice(client, register_patient):
    owner_headers = register_patient(client, "first@example.com")
    second_headers = register_patient(client, "second@example.com")
    starts_at = (datetime.now(timezone.utc) + timedelta(days=4)).isoformat()
    payload = {"doctor_id": 1, "starts_at": starts_at}

    assert client.post("/api/appointments", headers=owner_headers, json=payload).status_code == 201
    duplicate = client.post("/api/appointments", headers=second_headers, json=payload)

    assert duplicate.status_code == 409
