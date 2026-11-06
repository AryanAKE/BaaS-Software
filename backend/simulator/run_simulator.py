"""
BaaS — Battery Simulator Main Loop
Runs as a standalone Python process alongside the FastAPI backend.
Simulates battery telemetry, SOC charging curves, and safety monitoring.

Usage: python simulator/run_simulator.py
"""
import sys
import os
import time
import logging
import signal

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from app.core.config import settings
from app.core.database import SessionLocal
from simulator.virtual_bms import tick_all_batteries

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [SIMULATOR] %(levelname)s: %(message)s",
    datefmt="%H:%M:%S",
)
log = logging.getLogger(__name__)

_running = True
PID_FILE = os.path.join(os.path.dirname(__file__), ".simulator.pid")


def _is_process_running(pid: int) -> bool:
    """Check if a process with given PID is actively running."""
    try:
        os.kill(pid, 0)
        return True
    except (OSError, ProcessLookupError):
        return False


def _acquire_pid() -> bool:
    """Acquire single-instance PID lock to prevent duplicate simulator loops."""
    if os.path.exists(PID_FILE):
        try:
            with open(PID_FILE, "r") as f:
                content = f.read().strip()
                if content.isdigit():
                    old_pid = int(content)
                    if _is_process_running(old_pid):
                        log.warning(f"Another simulator process is already running (PID: {old_pid}). Exiting to prevent duplicate loops.")
                        return False
        except Exception:
            pass

    try:
        with open(PID_FILE, "w") as f:
            f.write(str(os.getpid()))
        return True
    except Exception as e:
        log.warning(f"Could not write PID lock file: {e}")
        return True


def _release_pid():
    """Release single-instance PID lock."""
    try:
        if os.path.exists(PID_FILE):
            os.remove(PID_FILE)
    except Exception:
        pass


def _signal_handler(sig, frame):
    global _running
    log.info("Shutdown signal received. Stopping simulator...")
    _running = False


signal.signal(signal.SIGINT, _signal_handler)
signal.signal(signal.SIGTERM, _signal_handler)


def main():
    if not _acquire_pid():
        return

    tick_interval = settings.SIMULATOR_TICK_SECONDS
    log.info(f"BaaS Battery Simulator started (PID: {os.getpid()}). Tick interval: {tick_interval}s")

    if not settings.SIMULATOR_ENABLED:
        log.warning("SIMULATOR_ENABLED=false — exiting immediately.")
        _release_pid()
        return

    iteration = 0
    try:
        while _running:
            iteration += 1
            try:
                db = SessionLocal()
                try:
                    updates = tick_all_batteries(db, iteration)
                    log.info(f"Tick #{iteration}: updated {updates} battery telemetry records")
                except Exception as db_err:
                    db.rollback()
                    log.error(f"Tick #{iteration} database execution error: {db_err}")
                    time.sleep(2.0)  # Gentle backoff on DB error
                finally:
                    db.close()
            except Exception as conn_err:
                log.error(f"Tick #{iteration} database connection failed: {conn_err}")
                time.sleep(3.0)  # Wait before retrying database connection

            # Sleep in small increments so we can respond quickly to shutdown signals
            for _ in range(tick_interval * 10):
                if not _running:
                    break
                time.sleep(0.1)
    finally:
        _release_pid()
        log.info("Simulator stopped cleanly and released PID lock.")


if __name__ == "__main__":
    main()
