"""Local production launcher. No writes or source changes inside backend/."""
import argparse
import os
from pathlib import Path

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

DIST = Path(__file__).resolve().parent / "frontend" / "dist"
POLICY = ("default-src 'self'; connect-src 'self'; script-src 'self'; "
          "style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
          "font-src 'self'; media-src 'none'; object-src 'none'; base-uri 'none'")


def demo(static=False):
    if not (DIST / "index.html").is_file():
        raise SystemExit("Build frontend/dist first with npm run build inside frontend.")
    if static:
        app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    else:
        # Disable OpenVINO usage analytics before importing the runtime.
        os.environ["OPENVINO_TELEMETRY_OPTOUT"] = "1"
        from backend.main import app

    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/", include_in_schema=False)
    @app.get("/dev/renderer", include_in_schema=False)
    @app.get("/dev/sliders", include_in_schema=False)
    def index(request: Request):
        if static and "static" not in request.query_params:
            return RedirectResponse(request.url.path + "?static=1")
        return FileResponse(DIST / "index.html", headers={
            "Content-Security-Policy": POLICY,
            "Cache-Control": "no-store",
        })

    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--static", action="store_true", help="Skip OpenVINO and serve the browser simulation")
    args = parser.parse_args()
    port = 4173 if args.static else 8000
    print(f"Open http://127.0.0.1:{port}/")
    uvicorn.run(demo(args.static), host="127.0.0.1", port=port, ws="none")

