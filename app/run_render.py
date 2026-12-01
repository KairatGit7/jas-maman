"""Start the portal using the HTTPS origin and port assigned by Render."""

import os
from urllib.parse import urlsplit

import uvicorn


def main():
    origin = os.environ.get("APP_ORIGIN") or os.environ.get("RENDER_EXTERNAL_URL", "")
    origin = origin.rstrip("/")
    url = urlsplit(origin)
    if url.scheme != "https" or not url.hostname or url.username or url.path or url.query or url.fragment:
        raise SystemExit("Set APP_ORIGIN to the public HTTPS address of the portal.")
    os.environ["APP_ORIGIN"] = origin
    os.environ["COOKIE_SECURE"] = "true"
    os.environ["UPLOAD_STORAGE"] = "database"
    uvicorn.run("app.main:create_portal_app", factory=True, host="0.0.0.0", port=int(os.environ.get("PORT", "10000")))


if __name__ == "__main__":
    main()
