from sqlalchemy import select
from app.db import Session, User, Connection, now
from app.security import hasher
import os


def seed():
    if os.getenv("DEMO_ENABLED") != "1":
        return
    with Session() as db:
        people = []
        for first in ("Maya", "Ravi", "Nila"):
            email = first.lower() + "@enigma.example"
            u = db.scalar(select(User).where(User.email == email))
            if not u:
                u = User(
                    full_name=first + " Rao",
                    email=email,
                    password_hash=hasher.hash("CircleDemo!26"),
                    demo=True,
                )
                db.add(u)
                db.flush()
            if not u.demo:
                raise ValueError("Demo address already in use")
            people.append(u.id)
        for member, rel in zip(people[1:], ["Brother", "Sister"]):
            pair = ":".join(sorted([people[0], member]))
            if not db.scalar(select(Connection).where(Connection.pair == pair)):
                db.add(
                    Connection(
                        requester_id=people[0],
                        recipient_id=member,
                        relationship=rel,
                        pair=pair,
                        status="Accepted",
                        accepted_at=now(),
                    )
                )
        db.commit()


if __name__ == "__main__":
    seed()
