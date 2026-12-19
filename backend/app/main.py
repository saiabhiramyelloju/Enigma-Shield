import asyncio, os
from collections import defaultdict
from contextlib import asynccontextmanager, suppress
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from sqlalchemy import event, text
from sqlalchemy.exc import IntegrityError
from . import analysis, security, family, mail, calls, live
from .db import Session
from .media import MAX

channels = defaultdict(set)
loop = None


def wake(uid):
    if os.getenv("SMTP_ENABLED") == "1":
        loop.run_in_executor(None, mail.deliver, uid)
    for q in channels.get(uid, ()):
        if q.empty():
            q.put_nowait("refresh")


@event.listens_for(Session, "after_commit")
def dispatch(db):
    if loop and not loop.is_closed():
        for uid in db.info.pop("notify", set()):
            loop.call_soon_threadsafe(wake, uid)


def sweep():
    with Session() as db:
        family.expire(db)


async def timer():
    while True:
        try:
            await asyncio.to_thread(sweep)
        except Exception:
            import logging

            logging.warning("Verification expiry sweep delayed. Retrying shortly.")
        await asyncio.sleep(5)


@asynccontextmanager
async def life(app):
    global loop
    loop = asyncio.get_running_loop()
    task = asyncio.create_task(timer())
    yield
    task.cancel()
    with suppress(asyncio.CancelledError):
        await task


app = FastAPI(title="Enigma Shield", lifespan=life)
for r in [security.router, family.router, analysis.router, calls.router, live.router]:
    app.include_router(r)


@app.exception_handler(IntegrityError)
async def conflict(request, exc):
    return JSONResponse({"detail": "Already recorded or no longer available."}, 409)


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    err = exc.errors()[0]
    return JSONResponse({"detail": f"{err['loc'][-1]}: {err['msg']}"}, 422)


@app.middleware("http")
async def guard(req: Request, call_next):
    invalid_origin = (
        req.headers.get("origin") and req.headers.get("origin") not in security.origins
    )
    length = req.headers.get("content-length", "")
    if req.method not in ("GET", "HEAD") and (
        invalid_origin or req.headers.get("x-shield") != "1"
    ):
        res = JSONResponse(
            {"detail": "Invalid request origin or missing Shield header."}, 403
        )
    elif (req.method in ("POST", "PATCH") and not length.isdecimal()) or (
        length.isdecimal() and int(length) > MAX + 32768
    ):
        res = JSONResponse({"detail": "Missing or excessive request length."}, 413)
    else:
        res = await call_next(req)
    res.headers.update(
        {
            "Cache-Control": "no-store, private",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
            "X-Frame-Options": "DENY",
        }
    )
    if req.url.path.startswith("/api"):
        res.headers["Content-Security-Policy"] = (
            "default-src 'none'; frame-ancestors 'none'"
        )
    return res


@app.get("/api/health")
def health():
    with Session() as db:
        db.execute(text("select 1"))
    return {"status": "ok", "demo": os.getenv("DEMO_ENABLED") == "1"}


def identify(token):
    with Session() as db:
        login = security.lookup(db, token)
        return login.user_id if login else None


@app.websocket("/api/ws/notifications")
async def socket(ws: WebSocket):
    token = ws.cookies.get("shield", "")
    uid = await asyncio.to_thread(identify, token)
    if not uid or ws.headers.get("origin") not in security.origins:
        await ws.close(1008)
        return
    q = asyncio.Queue(maxsize=1)
    channels[uid].add(q)
    try:
        await ws.accept()
        while True:
            try:
                msg = await asyncio.wait_for(q.get(), 25)
            except asyncio.TimeoutError:
                msg = "ping"
            if not await asyncio.to_thread(identify, token):
                await ws.close(1008)
                break
            await ws.send_text(msg)
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        channels[uid].discard(q)
        if not channels[uid]:
            channels.pop(uid, None)
