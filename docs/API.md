# API guide

See [local OpenAPI](http://127.0.0.1:8000/docs) for schemas. Prefix routes with /api. Use the same origin through the frontend proxy. Send X-Shield with value 1 on writes. Store the HttpOnly shield cookie in the browser. For authenticated writes also send X-CSRF with the session token returned in the csrf field from login, registration or auth/me. This CSRF value stays in memory. Swagger's default requests do not inject these headers automatically.

| Method | Route | Behavior |
|---|---|---|
| POST | /auth/register, /auth/login, /auth/logout | Create or close sessions |
| GET | /auth/me, /health | Current user or public health |
| PATCH, POST | /auth/profile, /auth/password | Update profile or change password and revoke sessions |
| DELETE | /auth/sessions, /auth/account | Revoke all sessions or delete with password |
| GET | /dashboard | Account-specific statistics |
| POST | /analyze/image, /analyze/audio | Multipart file to editable text |
| POST | /analyze/text | JSON text and input_type of Text, Image or Audio |
| GET | /analyses, /analyses/{id} | Owned metadata |
| DELETE | /analyses/{id} | Delete assessment and related requests |
| GET, POST | /analyses/{id}/report | PDF without transcript or with owner-supplied text |
| GET, POST | /contacts, /contacts/invite | List or invite by email and relationship |
| POST, DELETE | /contacts/{id}/accept or /decline, /contacts/{id} | Recipient decision or removal |
| GET | /emergencies, /emergencies/{id} | Authorized summaries and verification state |
| POST | /emergencies | Owned analysis_id and approved summary |
| POST | /emergencies/{id}/respond, /emergencies/{id}/cancel | Send version and Confirm, Deny or Unable as response, or cancel as owner |
| GET, PATCH | /notifications, /notifications/{id}/read | Latest 100 notices and mark read |
| GET | /sustainability, /benchmarks/{id} | Saved compute and comparison results |
| POST | /benchmarks | Measure both pipelines |
| GET, PATCH | /privacy | Capabilities and preferences |
| DELETE, GET | /privacy/history, /privacy/export | Clear or export saved metadata |
| GET | /voice/settings | Available models and ICE configuration |
| GET | /benchmarks/audio/reference | Recorded paired benchmark medians |
| WS | /ws/calls | Authenticated trusted-contact signaling and analysis consent |
| WS | /ws/protection | Microphone or authorized incoming PCM to live assessments |
| WS | /ws/notifications | Same-origin authenticated refresh hints and heartbeat |

Audio extraction and live assessments include an acoustic object and a 30-minute owner-bound acoustic_receipt. Include that receipt in an Audio submission to /analyze/text for reports. See [protocol details](VOICE_PROTECTION.md).

Errors carry a detail string. Invalid or expired credentials return 401. Access checks use 403 or 404. Conflicts and duplicates use 409, payload limits 413, validation 422, throttling 429 and missing dependencies 503. PDF responses use application/pdf. Client dates are localized for display.
