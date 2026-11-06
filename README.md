# Battery-as-a-Service (BaaS) Management Platform

**MCA Minor Project — Phase 1: Customer Platform, FastAPI Backend & Battery Simulator**

---

## 1. System Overview

A software-first prototype of a Battery-as-a-Service (BaaS) ecosystem enabling EV owners to:
- Discover swap stations with real-time battery availability.
- Reserve swap capacity atomically without double-booking.
- Manage EV profiles with battery compatibility checks.
- Inspect battery passports with live telemetry (SOC, SOH, voltage, temperature).
- Purchase subscriptions and record simulated pay-per-swap payments.

Hardware equipment (racks, chargers, BMS sensors) is simulated by a dedicated Python background process.

---

## 2. Project Architecture

```
Baas_Platform/
├── backend/
│   ├── app/
│   │   ├── api/v1/endpoints/  # Auth, Customers, Stations, Batteries, Reservations, Subscriptions, Transactions
│   │   ├── core/              # Config (Settings), Database engine, Security (Argon2, JWT)
│   │   ├── models/            # SQLAlchemy 2.0 models (User, Vehicle, Station, Battery, Reservation, Finance, Safety)
│   │   └── main.py            # FastAPI application factory
│   ├── alembic/               # Database versioned migrations
│   ├── scripts/               # Seed data and maintenance scripts
│   ├── simulator/             # Virtual BMS, virtual charger, safety monitor
│   └── tests/                 # Pytest test suites (Milestone 1 & Milestone 2)
├── customer-mobile/           # React Native + Expo (TypeScript) customer Android application scaffold
└── docs/                      # Architecture documentation & diagrams
```

---

## 3. Environment & Prerequisites

- **OS**: Windows 10/11 (PowerShell)
- **Python**: 3.11+
- **Node.js**: v20+ / v22 LTS / v24
- **PostgreSQL**: 18 (Local cluster on port 5433)

---

## 4. Windows PowerShell Setup Guide

### 4.1. Start the PostgreSQL Server

The dedicated local PostgreSQL cluster resides in `d:\Baas_Platform\postgres_data` configured on port **5433**:

```powershell
# Start PostgreSQL daemon in the background
& "C:\Program Files\PostgreSQL\18\bin\postgres.exe" -D "d:\Baas_Platform\postgres_data"
```

To stop the database:
```powershell
& "C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe" stop -D "d:\Baas_Platform\postgres_data" -m fast
```

### 4.2. Configure Python Virtual Environment

```powershell
cd d:\Baas_Platform\backend

# Activate virtual environment
.\.venv\Scripts\Activate.ps1

# Install / update backend dependencies
pip install -r requirements.txt
```

### 4.3. Run Database Migrations (Alembic)

```powershell
cd d:\Baas_Platform\backend

# Apply all migrations to the latest revision
.\.venv\Scripts\alembic.exe upgrade head

# Generate a new migration after model changes (if needed)
.\.venv\Scripts\alembic.exe revision --autogenerate -m "description_of_change"
```

### 4.4. Seed Initial Operational Data

Populates stations, slots, batteries, plans, and the demo customer (`demo@baas.com` / `Demo@1234`):

```powershell
cd d:\Baas_Platform\backend
.\.venv\Scripts\python.exe scripts/seed_data.py
```

### 4.5. Run the FastAPI Backend Server

```powershell
cd d:\Baas_Platform\backend
.\.venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 8000 --reload
```

- **Swagger API Documentation**: http://localhost:8000/docs
- **ReDoc Documentation**: http://localhost:8000/redoc
- **Health Check**: http://localhost:8000/health

### 4.6. Run the Battery Simulator & Fault Injection

Runs as an independent background worker generating synthetic BMS telemetry, CC/CV charging progression, and safety alerts:

```powershell
cd d:\Baas_Platform\backend
.\.venv\Scripts\python.exe simulator/run_simulator.py
```

#### Repeatable Hardware Safety Fault Injection (Viva Demo)

Demonstrates Layer 5 Safety System cutoffs (SRS NFR-SAF-01 & UML Fig 2):

```powershell
# Inject critical over-temperature (> 55°C) -> Flags battery FAULTY, isolates slot to FAULT, emits safety alert
.\.venv\Scripts\python.exe simulator/inject_fault.py --battery BAT-0002 --fault OVER_TEMPERATURE --value 68.5

# Inject over-voltage (> 54.8V)
.\.venv\Scripts\python.exe simulator/inject_fault.py --battery BAT-0003 --fault OVER_VOLTAGE --value 56.2

# Clear fault and restore battery/slot to AVAILABLE
.\.venv\Scripts\python.exe simulator/inject_fault.py --battery BAT-0002 --clear
```

---

## 5. Running Automated Tests

Run all unit, integration, and concurrency tests using `pytest`:

```powershell
cd d:\Baas_Platform\backend
.\.venv\Scripts\pytest.exe -v
```

To run a specific test suite:
```powershell
# Milestone 1: Foundation, Auth, and Engine
.\.venv\Scripts\pytest.exe tests/test_milestone1.py -v

# Milestone 2: Customer Core Backend (Profiles, EVs, Stations, Batteries, Reservations, Subscriptions, Payments)
.\.venv\Scripts\pytest.exe tests/test_milestone2.py -v

# Milestone 3: Real-Time WebSockets & Battery Simulator
.\.venv\Scripts\pytest.exe tests/test_milestone3.py -v
```

---

## 6. Implemented REST & WebSocket Endpoints (Phase 1)

### Real-Time WebSockets
- `WS /ws?token=<jwt>` or `WS /api/v1/realtime/ws?token=<jwt>` — Authenticated real-time streaming
  - Topics: `station:{id}`, `battery:{uid}`, `user:{user_id}`, `safety.alerts`, `all`
  - Actions: `ping`, `subscribe`, `unsubscribe`
- `GET  /api/v1/realtime/stats` — Connection metrics & active subscriber count
- `POST /api/v1/realtime/broadcast` — Event publisher (for simulator/admin broadcasts)

### Authentication
- `POST /api/v1/auth/register` — Create customer account
- `POST /api/v1/auth/login` — Authenticate and receive JWT access + refresh tokens
- `POST /api/v1/auth/refresh` — Rotate refresh token for a new access token
- `POST /api/v1/auth/logout` — Revoke refresh token
- `GET  /api/v1/auth/me` — Authenticated user identity

### Customer Profile & Vehicles
- `GET   /api/v1/customers/me` — View authenticated customer profile
- `PATCH /api/v1/customers/me` — Update full name, phone number, picture URL
- `GET   /api/v1/customers/me/vehicles` — List customer-owned EVs
- `POST  /api/v1/customers/me/vehicles` — Register a new EV (auto primary logic)
- `GET   /api/v1/customers/me/vehicles/{id}` — Get single vehicle details
- `PATCH /api/v1/customers/me/vehicles/{id}` — Partial update of vehicle details
- `DELETE /api/v1/customers/me/vehicles/{id}` — Delete EV (guarded against active reservations)

### Swap Stations & Availability
- `GET /api/v1/stations` — List active stations with live available capacity metrics
- `GET /api/v1/stations/{id}` — View station details
- `GET /api/v1/stations/{id}/availability` — Slot-by-slot inventory breakdown with battery UID & SOC (supports optional `?target_time=` for slot-specific capacity)

### Battery Passport & Telemetry
- `GET /api/v1/batteries/{identifier}` — Battery passport by UID (e.g. `BAT-0001`) or ID (authorized for owner's vehicle/swap or station inventory; prevents cross-customer IDOR)
- `GET /api/v1/batteries/{identifier}/telemetry` — Time-series telemetry records (SOC, SOH, V, I, Temp) with customer authorization
- `GET /api/v1/batteries/{identifier}/alerts` — Active/historical safety alerts
- `GET /api/v1/batteries/my/current` — Passport of battery installed in customer's EV from last swap

### Reservations (Atomic & Capacity-Locked)
- `POST  /api/v1/reservations` — Atomically book station capacity for a time slot (`SELECT ... FOR UPDATE` with interval overlap tracking and auto-expiry)
- `GET   /api/v1/reservations` — List customer's reservations (optional `?status=` filter)
- `GET   /api/v1/reservations/{id}` — View reservation details
- `POST  /api/v1/reservations/{id}/cancel` — Cancel active reservation (restores capacity)
- `PATCH /api/v1/reservations/{id}/cancel` — Cancel reservation (alternate method)
- `GET   /api/v1/reservations/{id}/swap` — Associated completed swap record
- `GET   /api/v1/reservations/history/all` — Complete swap history for customer

### Subscriptions & Simulated Payments
- `GET  /api/v1/subscriptions/plans` — List active subscription plans
- `GET  /api/v1/subscriptions/my` — Active subscription with remaining swap count
- `GET  /api/v1/subscriptions/history` — Customer's subscription purchase history
- `POST /api/v1/subscriptions/subscribe` — Purchase subscription (simulated payment with failure, idempotency payload validation, and concurrent race serialization)
- `POST /api/v1/subscriptions/pay-per-swap` — Simulated payment for single reservation with duplicate and mismatch protection
- `GET  /api/v1/subscriptions/transactions` — Payment history and transaction receipts
- `GET  /api/v1/transactions/me` — Customer transaction ledger (alias)

---

## 7. Demo Credentials

- **Email**: `demo@baas.com`
- **Password**: `Demo@1234`
- **Primary Vehicle**: Ather 450X (`KA01AB1234`, Battery: `LFP_48V_30AH`)
