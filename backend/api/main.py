
import os
import sys
import uuid
import subprocess
from pathlib import Path
from datetime import datetime, timezone
from typing import Optional

from fastapi import FastAPI, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import select, func

# Existing NimbleVault database and model
from app.core.database import engine, Base, AsyncSessionLocal
from app.models.video import VideoJob, VideoJobSchema

BACKEND_DIR = Path(__file__).resolve().parents[1]
SCRIPTS_DIR = BACKEND_DIR / "scripts"

app = FastAPI(
    title="NimbleVault API",
    description="API for the NimbleVault video automation platform",
    version="1.0.0",
)

# Local React development URL
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Temporary in-memory execution tracking.
# Use a persistent task queue for production.
runs = {}


class PipelineRequest(BaseModel):
    folder_id: str = Field(min_length=5, max_length=200)
    dry_run: bool = True


def run_script(run_id: str, arguments: list[str]):
    """Run an existing NimbleVault CLI script."""
    runs[run_id]["status"] = "RUNNING"
    runs[run_id]["started_at"] = datetime.now(
        timezone.utc
    ).isoformat()

    try:
        result = subprocess.run(
            [sys.executable, *arguments],
            cwd=BACKEND_DIR,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=60 * 60,
        )

        runs[run_id]["output"] = (
            result.stdout or ""
        )[-20000:]

        runs[run_id]["errors"] = (
            result.stderr or ""
        )[-10000:]

        runs[run_id]["status"] = (
            "COMPLETED"
            if result.returncode == 0
            else "FAILED"
        )

        runs[run_id]["return_code"] = result.returncode

    except subprocess.TimeoutExpired:
        runs[run_id]["status"] = "FAILED"
        runs[run_id]["errors"] = "Pipeline timed out."

    except Exception as exc:
        runs[run_id]["status"] = "FAILED"
        runs[run_id]["errors"] = str(exc)

    runs[run_id]["finished_at"] = datetime.now(
        timezone.utc
    ).isoformat()


def create_run(arguments: list[str]) -> str:
    run_id = str(uuid.uuid4())

    runs[run_id] = {
        "id": run_id,
        "status": "QUEUED",
        "output": "",
        "errors": "",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }

    return run_id


@app.on_event("startup")
async def startup():
    # Import the existing model before creating its database table.
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)


@app.get("/")
async def root():
    return {
        "name": "NimbleVault API",
        "status": "online",
        "docs": "/docs",
    }


@app.get("/api/health")
async def health():
    return {
        "status": "healthy",
        "service": "NimbleVault API",
    }


@app.get("/api/dashboard")
async def dashboard():
    async with AsyncSessionLocal() as session:
        result = await session.execute(
            select(VideoJob)
        )
        jobs = result.scalars().all()

    total = len(jobs)

    return {
        "total_videos": total,
        "completed": sum(
            j.status == "COMPLETED" for j in jobs
        ),
        "pending": sum(
            j.status == "PENDING" for j in jobs
        ),
        "failed": sum(
            j.status == "FAILED" for j in jobs
        ),
        "processing": sum(
            j.status in [
                "DOWNLOADING",
                "TITLING",
                "UPLOADING",
            ]
            for j in jobs
        ),
    }


@app.get("/api/jobs")
async def get_jobs():
    async with AsyncSessionLocal() as session:
        result = await session.execute(
            select(VideoJob).order_by(
                VideoJob.created_at.desc()
            )
        )
        jobs = result.scalars().all()

    return [
        VideoJobSchema.model_validate(job).model_dump(
            mode="json"
        )
        for job in jobs
    ]


@app.get("/api/runs/{run_id}")
async def get_run(run_id: str):
    run = runs.get(run_id)

    if not run:
        raise HTTPException(
            status_code=404,
            detail="Run not found",
        )

    return run


@app.post("/api/pipeline/demo")
async def start_demo(background_tasks: BackgroundTasks):
    run_id = create_run([])

    background_tasks.add_task(
        run_script,
        run_id,
        ["scripts/demo.py"],
    )

    return {
        "message": "Demo started",
        "run_id": run_id,
    }


@app.post("/api/pipeline/scan")
async def scan_drive(
    request: PipelineRequest,
    background_tasks: BackgroundTasks,
):
    run_id = create_run([])

    background_tasks.add_task(
        run_script,
        run_id,
        [
            "scripts/run_pipeline.py",
            "--folder-id",
            request.folder_id,
            "--scan-only",
        ],
    )

    return {
        "message": "Google Drive scan started",
        "run_id": run_id,
    }


@app.post("/api/pipeline/run")
async def run_pipeline(
    request: PipelineRequest,
    background_tasks: BackgroundTasks,
):
    # Live uploads are disabled until explicitly enabled
    # in the server environment.
    if not request.dry_run:
        if os.getenv(
            "NIMBLEVAULT_ALLOW_LIVE_UPLOADS", "false"
        ).lower() != "true":
            raise HTTPException(
                status_code=403,
                detail="Live uploads are disabled on this server.",
            )

    arguments = [
        "scripts/run_pipeline.py",
        "--folder-id",
        request.folder_id,
    ]

    if request.dry_run:
        arguments.append("--dry-run")

    run_id = create_run(arguments)

    background_tasks.add_task(
        run_script,
        run_id,
        arguments,
    )

    return {
        "message": "Pipeline started",
        "run_id": run_id,
        "dry_run": request.dry_run,
    }


@app.get("/api/runs")
async def get_runs():
    return list(runs.values())[::-1]
