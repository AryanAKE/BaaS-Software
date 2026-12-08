"""
BaaS — API v1 Router
All endpoint routers are registered here.
"""
from fastapi import APIRouter

from app.api.v1.endpoints import (
    auth, customers, stations, batteries, reservations, subscriptions, transactions, realtime, operator, service_requests
)

api_router = APIRouter()

api_router.include_router(auth.router, prefix="/auth", tags=["Authentication"])
api_router.include_router(customers.router, prefix="/customers", tags=["Customers & Vehicles"])
api_router.include_router(stations.router, prefix="/stations", tags=["Stations"])
api_router.include_router(batteries.router, prefix="/batteries", tags=["Battery Passport"])
api_router.include_router(reservations.router, prefix="/reservations", tags=["Reservations"])
api_router.include_router(subscriptions.router, prefix="/subscriptions", tags=["Subscriptions & Payments"])
api_router.include_router(transactions.router, prefix="/transactions", tags=["Transactions"])
api_router.include_router(realtime.router, prefix="/realtime", tags=["Real-Time WebSockets"])
api_router.include_router(operator.router, prefix="/operator", tags=["Station Operator"])
api_router.include_router(service_requests.router, prefix="/service-requests", tags=["Emergency Delivery"])
