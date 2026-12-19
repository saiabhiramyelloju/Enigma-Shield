# Local operation and phone access

The tested path is Windows, Python 3.12.12, Node 24.22.1, PostgreSQL 17.12, FastAPI 0.168.3, SQLAlchemy 2, scikit-learn 1.10.0 and Vite 7.3.8. Use the lockfiles and [setup commands](../README.md). The npm package provides the local PostgreSQL binaries, identified by its wrapper version 17.12.0-beta.19. No global database installation is required.

The .env file contains WEB_HOST, WEB_PORT, API_PORT, PG_PORT, APP_SECRET, PG_PASSWORD, ML_THRESHOLD, SECURE_COOKIES, DEMO_ENABLED and SMTP_ENABLED. Defaults use 127.0.0.1 with web port 5173, API port 8000 and PostgreSQL port 55436. Change PG_PORT only while the local cluster is stopped. Set DATABASE_URL to a PostgreSQL SQLAlchemy URL with the psycopg driver to use a separate, preconfigured database. Setup will migrate the selected database. Use a dedicated database.

## Independent devices

Three separate browser profiles are the quickest demo. Ordinary tabs share a session and multiple private tabs can share one too. Live Protection requires trusted HTTPS on a LAN. See [voice setup](VOICE_PROTECTION.md). For a text-only trusted Wi-Fi demonstration with fictional data, stop the app and set WEB_HOST to the laptop's private IPv4 address and PUBLIC_ORIGIN to the corresponding exact web origin, for example `http://192.168.1.20:5173`. Restart and open that same URL on all devices. Use your actual address from ipconfig. Only expose the frontend on a private, trusted network. Keep API and database listeners on loopback. Restore WEB_HOST=127.0.0.1 and remove the extra origin afterward. Plain LAN HTTP lacks transport protection. Use a trusted HTTPS reverse proxy for private content or PWA installation.

For an authorized USB-connected Android device, an alternative is `adb -s SERIAL reverse tcp:5173 tcp:5173`, then open `http://localhost:5173` on that device. Select the intended serial first. Remove the forwarding with `adb -s SERIAL reverse --remove tcp:5173`. This option needs an authorized device and was not exercised.

## Install and share

Use a compatible browser on localhost or trusted HTTPS. On HTTPS enable SECURE_COOKIES=1 and set PUBLIC_ORIGIN to the exact HTTPS origin. Forward the WebSocket upgrade for all /api/ws/ routes. Serve the production build at the origin root. Open it once online and use the browser's Install app command. After asset caching, disconnect and open Analyze to check local screening. Server analysis, reports and family responses require connectivity.

On supported Android browsers share selected fictional text, a PNG or a short supported recording from another app. Choose Enigma Shield, then Open for review. Confirm that no network assessment starts until explicitly submitted. Check Discard and refresh behavior. Share targets vary by browser and source app. Manual paste and upload remain available. Chromium form handoff was tested. Native Android share-sheet registration was not.

## Containers

With Docker Compose installed, first stop the Windows or Linux demo web services. From the project root run the following. The dependency-free configure script creates secrets only if .env is missing.

```sh
python scripts/configure.py
docker compose up --build
```

The deployment uses an internal PostgreSQL 17 service and named volume, a non-root FastAPI process with native Tesseract, and nginx serving the production build with an HTTP and WebSocket proxy. Published ports bind to loopback. Use `docker compose down` to stop without deleting the volume. The container does not include optional audio models. Compose and Linux setup were authored but not executed on the Windows host. Do not deploy this demo publicly.
