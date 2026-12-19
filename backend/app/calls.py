"""Ephemeral, authenticated single-process WebRTC signaling for trusted members."""

import asyncio
import json
import os
import time
from collections import defaultdict
from contextlib import suppress
from dataclasses import dataclass, field
from typing import Annotated

from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect

from .db import Connection, Session, User, uid
from .family import other
from .media import availability
from .security import current, lookup, origins

router = APIRouter(prefix="/api")
clients = defaultdict(list)
active = {}
analyzers = {}


@dataclass
class Call:
    id: str
    link: str
    participants: dict
    caller: str
    accepted: bool = False
    requested: set = field(default_factory=set)
    allowed: set = field(default_factory=set)
    ringing: float = field(default_factory=time.monotonic)


def identify(token):
    with Session() as db:
        auth = lookup(db, token)
        return auth.user_id if auth else None


async def authenticate(ws):
    if ws.headers.get("origin") not in origins:
        return None
    return await asyncio.to_thread(identify, ws.cookies.get("shield", ""))


def connection(link, user):
    with Session() as db:
        c = db.get(Connection, link)
        if (
            not c
            or c.status != "Accepted"
            or user not in (c.requester_id, c.recipient_id)
        ):
            return None
        peer = other(c, user)
        return peer, db.get(User, user).full_name, db.get(User, peer).full_name


@router.get("/voice/settings")
def settings(user: Annotated[User, Depends(current)]):
    from .ai.deepfake_detector import REVISION, WEIGHTS

    try:
        config = json.loads(os.getenv("ICE_SERVERS", "[]"))
        if not isinstance(config, list):
            config = []
    except ValueError:
        config = []
    return {
        **availability(),
        "ice": config,
        "revision": REVISION[:12],
        "model_bytes": WEIGHTS.stat().st_size if WEIGHTS.is_file() else 0,
    }


async def emit(ws, kind, **data):
    await asyncio.wait_for(ws.send_json(dict(type=kind, **data)), 4)


async def stop_ai(call, listener):
    call.requested.discard(listener)
    call.allowed.discard(listener)
    monitor = analyzers.get(listener)
    if monitor and monitor[0] == call.id:
        with suppress(Exception):
            await monitor[1].close(1000)


async def finish(call, reason):
    if active.get(call.caller) is not call:
        return
    for person in call.participants:
        active.pop(person, None)
    for person, ws in call.participants.items():
        await stop_ai(call, person)
        with suppress(Exception):
            await emit(ws, "ended", id=call.id, reason=reason)


async def route(ws, person, data):
    kind = data.get("type")
    call = active.get(person)
    if kind == "dial":
        link = data.get("link")
        if not isinstance(link, str) or len(link) != 32:
            return
        target = await asyncio.to_thread(connection, link, person)
        if not target:
            return await emit(
                ws, "error", reason="An accepted trust connection is required."
            )
        peer, name, peer_name = target
        if active.get(person) or active.get(peer) or not clients.get(peer):
            return await emit(
                ws,
                "error",
                reason="Contact offline or busy. Try a saved number independently.",
            )
        receiver = clients[peer][-1]
        call = Call(uid(), link, {person: ws, peer: receiver}, person)
        active[person] = active[peer] = call
        await emit(ws, "ringing", id=call.id, name=peer_name)
        await emit(receiver, "incoming", id=call.id, name=name)
        return
    if not call or call.participants[person] != ws or data.get("id") != call.id:
        return
    peer = next(p for p in call.participants if p != person)
    dest = call.participants[peer]

    async def relay(kind, **msg):
        await emit(dest, kind, id=call.id, **msg)

    if kind == "end":
        return await finish(call, "Call ended")
    if not call.accepted:
        if person == call.caller:
            return
        if kind == "reject":
            return await finish(call, "Call declined")
        if kind == "accept":
            call.accepted = True
            await emit(ws, "accepted", id=call.id, offer=False)
            await relay("accepted", offer=True)
        return
    if kind in ("offer", "answer") and (person == call.caller) == (kind == "offer"):
        sdp = data.get("sdp")
        if isinstance(sdp, str) and len(sdp) < 32000:
            await relay(kind, sdp=sdp)
    elif kind == "ice":
        ice = data.get("ice")
        if isinstance(ice, dict) and len(json.dumps(ice)) < 4000:
            await relay("ice", ice=ice)
    elif kind == "ask" and person not in call.allowed and person not in call.requested:
        call.requested.add(person)
        await relay("ask")
    elif kind in ("grant", "deny") and peer in call.requested:
        call.requested.remove(peer)
        if kind == "grant":
            call.allowed.add(peer)
        await relay(kind)
    elif kind == "revoke":
        await stop_ai(call, peer)
        await relay("revoke")
    elif kind == "release":
        await stop_ai(call, person)
        await relay("release")


@router.websocket("/ws/calls")
async def signals(ws: WebSocket):
    person = await authenticate(ws)
    if not person or len(clients.get(person, [])) >= 5:
        return await ws.close(1008)
    await ws.accept()
    clients[person].append(ws)
    last = time.monotonic()
    count = 0
    try:
        await emit(ws, "ready")
        while True:
            try:
                raw = await asyncio.wait_for(ws.receive_text(), 5)
            except TimeoutError:
                raw = ""
            if len(raw) > 40000:
                break
            if time.monotonic() - last >= 5:
                if await authenticate(ws) != person:
                    break
                call = active.get(person)
                if call and call.participants[person] == ws:
                    if not await asyncio.to_thread(connection, call.link, person):
                        break
                    if not call.accepted and time.monotonic() - call.ringing > 40:
                        await finish(call, "No answer")
                count = 0
                last = time.monotonic()
            if not raw:
                continue
            count += 1
            if count > 100:
                break
            data = json.loads(raw)
            if not isinstance(data, dict):
                break
            if (
                data.get("type") in ("dial", "accept", "grant")
                and await authenticate(ws) != person
            ):
                break
            await route(ws, person, data)
    except (
        WebSocketDisconnect,
        ValueError,
        RuntimeError,
        KeyError,
        TimeoutError,
        OSError,
    ):
        pass
    finally:
        clients[person].remove(ws)
        if not clients[person]:
            clients.pop(person, None)
        call = active.get(person)
        if call and call.participants[person] == ws:
            await finish(call, "Call disconnected")
        with suppress(Exception):
            await ws.close()
