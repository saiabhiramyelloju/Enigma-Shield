import uuid
import pytest
from sqlalchemy import text
from fastapi.testclient import TestClient
from app.db import Base, Session, engine
from app.main import app
from app.security import hits


@pytest.fixture(scope="session", autouse=True)
def isolated():
    schema = "qa_" + uuid.uuid4().hex
    with engine.begin() as c:
        c.execute(text(f"CREATE SCHEMA {schema}"))
    isolated_engine = engine.execution_options(schema_translate_map={None: schema})
    Session.configure(bind=isolated_engine)
    Base.metadata.create_all(isolated_engine)
    try:
        yield
    finally:
        Session.configure(bind=engine)
        with engine.begin() as c:
            c.execute(text(f"DROP SCHEMA {schema} CASCADE"))


@pytest.fixture
def accounts():
    hits.clear()
    clients = []

    def register():
        c = TestClient(app, headers={"X-Shield": "1"})
        c.email = uuid.uuid4().hex + "@example.com"
        r = c.post(
            "/api/auth/register",
            json={
                "email": c.email,
                "full_name": "Sample Member",
                "password": "FakeOnly!26",
                "confirm": "FakeOnly!26",
            },
        )
        assert r.status_code == 201, r.text
        c.uid = r.json()["id"]
        c.headers["X-CSRF"] = r.json()["csrf"]
        clients.append(c)
        return c

    yield register
    for c in clients:
        c.close()
