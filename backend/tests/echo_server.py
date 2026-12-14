"""Local browser fixture. All model calls are offline and each run has a new DB."""

import os
import secrets
from uuid import uuid4


def main():
    db = "echo_browser_test_" + uuid4().hex
    os.environ.update(
        DATABASE_NAME=db,
        MONGO_URL="mongodb://localhost:27017",
        ENVIRONMENT="testing",
        USE_MOCK_LLM="true",
        ECHO_ENABLED="true",
        ECHO_PROFILE='{"provider":"mock","model":"mock"}',
        JWT_SECRET_KEY=secrets.token_hex(32),
        SENTRY_DSN="",
    )
    import uvicorn
    from pymongo import MongoClient

    from app.echo.engine import Engine
    from app.main import app

    async def choose(self, prompt: str, *, explain: bool = True) -> str:
        if not explain:
            return '{"candidate":0,"start":0,"end":0}'
        return '{"candidate":0,"start":0,"end":0,"observation":"Both mention working late."}'

    Engine.choose = choose
    try:
        uvicorn.run(app, host="127.0.0.1", port=8000)
    finally:
        with MongoClient("mongodb://localhost:27017") as client:
            client.drop_database(db)


if __name__ == "__main__":
    main()
