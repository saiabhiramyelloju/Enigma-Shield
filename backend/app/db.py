import os, uuid
from datetime import datetime, timezone
from dotenv import load_dotenv
from pathlib import Path
from sqlalchemy import (
    Column as C,
    String as S,
    Boolean,
    ForeignKey,
    DateTime,
    Float,
    Integer,
    JSON,
    UniqueConstraint,
    CheckConstraint,
    create_engine,
)
from sqlalchemy.orm import DeclarativeBase, sessionmaker

load_dotenv(Path(__file__).resolve().parents[2] / ".env")


def now():
    return datetime.now(timezone.utc)


def uid():
    return uuid.uuid4().hex


url = (
    os.getenv("DATABASE_URL")
    or f"postgresql+psycopg://enigma:{os.environ['PG_PASSWORD']}@127.0.0.1:{os.getenv('PG_PORT', '55436')}/postgres"
)
engine = create_engine(
    url,
    connect_args={"options": "-c timezone=UTC"},
    pool_pre_ping=True,
    pool_size=6,
    max_overflow=5,
    hide_parameters=True,
)
Session = sessionmaker(engine, expire_on_commit=False)


def database():
    with Session() as session:
        yield session


class Base(DeclarativeBase):
    pass


class Row(Base):
    __abstract__ = True
    id = C(S(32), primary_key=True, default=uid)
    created_at = C(DateTime(timezone=True), default=now, index=True, nullable=False)


def fk(table):
    return C(
        S(32), ForeignKey(table + ".id", ondelete="CASCADE"), index=True, nullable=False
    )


class User(Row):
    __tablename__ = "users"
    full_name = C(S(80), nullable=False)
    email = C(S(254), unique=True, nullable=False)
    phone = C(S(24))
    password_hash = C(S, nullable=False)
    preferred_theme = C(S, default="system", nullable=False)
    history_enabled = C(Boolean, default=True, nullable=False)
    demo = C(Boolean, default=False, nullable=False)


class Login(Row):
    __tablename__ = "sessions"
    user_id = fk("users")
    token_hash = C(S(64), nullable=False, unique=True)
    expires_at = C(DateTime(timezone=True), nullable=False)
    revoked_at = C(DateTime(timezone=True))


class Connection(Row):
    __tablename__ = "trusted_connections"
    requester_id = fk("users")
    recipient_id = fk("users")
    pair = C(S(65), unique=True, nullable=False)
    relationship = C(S, nullable=False)
    status = C(S, default="Pending", nullable=False)
    accepted_at = C(DateTime(timezone=True))
    __table_args__ = (CheckConstraint("requester_id <> recipient_id"),)


class Analysis(Row):
    __tablename__ = "analyses"
    user_id = fk("users")
    input_type = C(S, nullable=False)
    risk_score = C(Integer, nullable=False)
    risk_level = C(S, nullable=False)
    detected_indicators = C(JSON, nullable=False)
    classifier_result = C(S)
    model_version = C(S)
    processing_time = C(Float)
    acoustic = C(JSON, nullable=True)
    __table_args__ = (CheckConstraint("risk_score between 0 and 100"),)


class Emergency(Row):
    __tablename__ = "emergency_requests"
    user_id = fk("users")
    analysis_id = fk("analyses")
    approved_summary = C(S(240), nullable=False)
    share_report = C(Boolean, nullable=False, default=False, server_default="false")
    required_confirmations = C(Integer, nullable=False)
    request_version = C(S(32), default=uid, nullable=False)
    status = C(S, default="Pending", nullable=False, index=True)
    expires_at = C(DateTime(timezone=True), nullable=False)
    __table_args__ = (CheckConstraint("required_confirmations in (1,2)"),)


class Recipient(Row):
    __tablename__ = "emergency_recipients"
    request_id = fk("emergency_requests")
    connection_id = fk("trusted_connections")
    trusted_user_id = fk("users")
    __table_args__ = (UniqueConstraint("request_id", "trusted_user_id"),)


class Response(Row):
    __tablename__ = "verification_responses"
    request_id = fk("emergency_requests")
    trusted_user_id = fk("users")
    response = C(S, nullable=False)
    request_version = C(S(32), nullable=False)
    responded_at = C(DateTime(timezone=True), default=now, nullable=False)
    __table_args__ = (
        UniqueConstraint("request_id", "trusted_user_id"),
        CheckConstraint("response in ('Confirm','Deny','Unable')"),
    )


class Notification(Row):
    __tablename__ = "notifications"
    user_id = fk("users")
    notification_type = C(S, nullable=False)
    reference_id = C(S)
    is_read = C(Boolean, default=False, nullable=False)


class Resource(Row):
    __tablename__ = "resource_metrics"
    analysis_id = fk("analyses")
    processing_type = C(S)
    inference_used = C(Boolean)
    cpu_time = C(Float)
    elapsed_time = C(Float)
    memory_usage = C(Float)


class Benchmark(Row):
    __tablename__ = "benchmark_runs"
    user_id = fk("users")
    dataset_version = C(S)
    baseline_results = C(JSON)
    adaptive_results = C(JSON)
    environment_metadata = C(JSON)


class Audit(Row):
    __tablename__ = "audit_events"
    user_id = fk("users")
    event_type = C(S, nullable=False)
