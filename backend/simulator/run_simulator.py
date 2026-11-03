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


def _signal_handler(sig, frame):
    global _running
    log.info("Shutdown signal received. Stopping simulator...")
    _running = False


signal.signal(signal.SIGINT, _signal_handler)
signal.signal(signal.SIGTERM, _signal_handler)


def main():
    tick_interval = settings.SIMULATOR_TICK_SECONDS
    log.info(f"BaaS Battery Simulator started. Tick interval: {tick_interval}s")

    if not settings.SIMULATOR_ENABLED:
        log.warning("SIMULATOR_ENABLED=false — exiting immediately.")
        return

    iteration = 0
    while _running:
        iteration += 1
        try:
            db = SessionLocal()
            try:
                updates = tick_all_batteries(db, iteration)
                log.info(f"Tick #{iteration}: updated {updates} battery telemetry records")
            finally:
                db.close()
        except Exception as e:
            log.error(f"Tick #{iteration} error: {e}", exc_info=True)

        # Sleep in small increments so we can respond to shutdown signal
        for _ in range(tick_interval * 10):
            if not _running:
                break
            time.sleep(0.1)

    log.info("Simulator stopped cleanly.")


if __name__ == "__main__":
    main()
