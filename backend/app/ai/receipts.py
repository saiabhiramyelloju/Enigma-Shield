"""Bind ephemeral audio metadata to its authenticated owner, without saving audio."""

import base64
import hmac
import json
import time

from ..security import require, secret


def issue(uid, acoustic):
    data = json.dumps(
        [uid, int(time.time()), acoustic], separators=(",", ":"), allow_nan=False
    ).encode()
    return base64.urlsafe_b64encode(
        hmac.digest(secret, b"voice:" + data, "sha256") + data
    ).decode()


def verify(uid, token):
    if not token:
        return None
    try:
        packet = base64.urlsafe_b64decode(token)
        tag, data = packet[:32], packet[32:]
        if hmac.compare_digest(tag, hmac.digest(secret, b"voice:" + data, "sha256")):
            owner, created, assessment = json.loads(data)
            if owner == uid and 0 <= time.time() - created < 1800:
                return assessment
    except (ValueError, TypeError):
        pass
    require(
        False, "Audio assessment expired or invalid. Check the recording again.", 422
    )
