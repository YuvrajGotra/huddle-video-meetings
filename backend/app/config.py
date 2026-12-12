import os
from pathlib import Path


BACKEND_DIR = Path(__file__).resolve().parents[1]
DATABASE_PATH = Path(
    os.environ.get("HUDDLE_DB_PATH", str(BACKEND_DIR / "data" / "huddle.sqlite3"))
)
DEFAULT_ORIGINS = ("http://localhost:3000", "http://127.0.0.1:3000")
EXTRA_ORIGINS = tuple(
    origin.strip().rstrip("/")
    for origin in os.environ.get("HUDDLE_ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
)
ALLOWED_ORIGINS = (*DEFAULT_ORIGINS, *EXTRA_ORIGINS)
TRUST_LOCAL_PROXY = os.environ.get("HUDDLE_TRUST_LOCAL_PROXY") == "1"
