from fastapi.testclient import TestClient


def _signup_user(
    client: TestClient,
    email: str = "researcher@example.edu",
    password: str = "StrongPass1!",
    user_type: str = "researcher",
    name: str = "Dr. Ada Lovelace",
):
    return client.post(
        "/api/v1/auth/signup",
        json={
            "name": name,
            "email": email,
            "password": password,
            "user_type": user_type,
        },
    )


def test_health_endpoint(client: TestClient):
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "healthy"
    assert body["database"]["pgvector_version"] is not None


def test_signup_rejects_weak_password(client: TestClient):
    resp = _signup_user(client, password="weakpassword")
    assert resp.status_code == 400
    detail = resp.json()["detail"]
    assert "errors" in detail
    assert len(detail["errors"]) >= 2


def test_signup_login_refresh_rotation_and_logout(client: TestClient):
    # Signup
    signup_resp = _signup_user(client)
    assert signup_resp.status_code == 201
    data = signup_resp.json()
    assert data["token_type"] == "bearer"
    assert data["user"]["email"] == "researcher@example.edu"
    assert data["user"]["user_type"] == "researcher"
    assert data["user"]["has_completed_onboarding"] is False
    assert "ds_refresh_token" in signup_resp.cookies

    first_refresh_cookie = signup_resp.cookies.get("ds_refresh_token")
    access_token = data["access_token"]

    # Duplicate email rejected
    dup_resp = _signup_user(client)
    assert dup_resp.status_code == 409

    # /me works with bearer
    me_resp = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {access_token}"})
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "researcher@example.edu"

    # /me rejects unauthenticated
    unauth = client.get("/api/v1/auth/me")
    assert unauth.status_code == 401

    # Refresh rotates refresh token
    refresh_resp = client.post("/api/v1/auth/refresh")
    assert refresh_resp.status_code == 200
    second_refresh_cookie = refresh_resp.cookies.get("ds_refresh_token")
    assert second_refresh_cookie is not None
    assert second_refresh_cookie != first_refresh_cookie

    # Replaying revoked first refresh token fails
    replay_resp = client.post(
        "/api/v1/auth/refresh", cookies={"ds_refresh_token": first_refresh_cookie}
    )
    assert replay_resp.status_code == 401

    # Logout revokes active session
    logout_resp = client.post(
        "/api/v1/auth/logout", cookies={"ds_refresh_token": second_refresh_cookie}
    )
    assert logout_resp.status_code == 204

    post_logout_refresh = client.post(
        "/api/v1/auth/refresh", cookies={"ds_refresh_token": second_refresh_cookie}
    )
    assert post_logout_refresh.status_code == 401

    # Login with valid vs invalid password
    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "researcher@example.edu", "password": "WrongPassword1!"},
    )
    assert bad_login.status_code == 401

    good_login = client.post(
        "/api/v1/auth/login",
        json={"email": "researcher@example.edu", "password": "StrongPass1!"},
    )
    assert good_login.status_code == 200
    assert good_login.json()["user"]["email"] == "researcher@example.edu"


def test_two_step_onboarding_and_profile_update(client: TestClient):
    signup_resp = _signup_user(client, email="student@example.edu", user_type="general")
    token = signup_resp.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Step 1 rejects <2 valid stations
    bad_step1 = client.post(
        "/api/v1/auth/onboarding",
        headers=headers,
        json={
            "stations": ["Machine Learning"],
            "has_completed_onboarding": True,
            "has_selected_topics": False,
        },
    )
    assert bad_step1.status_code == 400

    # Step 1 succeeds with >=2 canonical domains
    step1 = client.post(
        "/api/v1/auth/onboarding",
        headers=headers,
        json={
            "stations": ["Machine Learning", "Quantum Computing", "Bioinformatics"],
            "has_completed_onboarding": True,
            "has_selected_topics": False,
        },
    )
    assert step1.status_code == 200
    assert step1.json()["has_completed_onboarding"] is True
    assert step1.json()["has_selected_topics"] is False
    assert step1.json()["stations"] == [
        "Machine Learning",
        "Quantum Computing",
        "Bioinformatics",
    ]

    # Step 2 saves granular focus tags
    step2 = client.post(
        "/api/v1/auth/onboarding",
        headers=headers,
        json={
            "focus_tags": ["Transformers", "Quantum Error Correction", "Genomics"],
            "has_completed_onboarding": True,
            "has_selected_topics": True,
        },
    )
    assert step2.status_code == 200
    assert step2.json()["has_selected_topics"] is True
    assert "Transformers" in step2.json()["focus_tags"]

    # Update profile via /users/me (no IDOR user_id path parameter)
    upd = client.put(
        "/api/v1/users/me",
        headers=headers,
        json={
            "title": "PhD Candidate",
            "institution": "MIT",
            "focus_tags": ["Transformers", "Graph Neural Networks"],
        },
    )
    assert upd.status_code == 200
    assert upd.json()["title"] == "PhD Candidate"
    assert upd.json()["institution"] == "MIT"
    assert upd.json()["focus_tags"] == ["Transformers", "Graph Neural Networks"]
