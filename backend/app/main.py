from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware


async def root():
    return {"status": "ok", "service": "default info"}


def run_app() -> FastAPI:
    app = FastAPI(
        title="VRP Model Generator",
        description="Backend for generating runnable OR-Tools Python templates from JSON configs",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    from app.routers import generate

    app.include_router(generate.router, prefix="/model", tags=["generator"])
    app.get("/", tags=["health"])(root)

    return app


app = run_app()
