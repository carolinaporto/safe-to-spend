import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend import http_security
from backend.config import get_settings
from backend.logging_config import configure_logging
from backend.routers import (
    access,
    accounts,
    admin,
    auth,
    backup,
    budgets,
    categories,
    connections,
    dashboard,
    feedback,
    fx,
    health,
    imports,
    income,
    merchant_rules,
    meta,
    people,
    plan,
    plan_config,
    recurring_rules,
    transactions,
    transfers,
)
from backend.tenancy import TenancyError

configure_logging()
logger = logging.getLogger(__name__)
settings = get_settings()

app = FastAPI(
    title="safe-to-spend",
    version="0.1.0",
    # Don't publish interactive docs or the schema — it just maps the attack
    # surface for a single-user private app.
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)

# Order matters: the hardening middleware is added last, so it runs first
# (outermost) and its headers land on every response, including CORS pre-flight.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Timezone"],
)
http_security.install(app)


@app.exception_handler(TenancyError)
def _cross_user_write(_request: Request, exc: TenancyError) -> JSONResponse:
    """Last line of defence (backend.tenancy): a write that references another
    user's row. Answer like any unknown id, and log it: a router let an id
    through that it should have looked up first."""
    logger.warning("tenancy guard blocked a write: %s", exc)
    return JSONResponse(status_code=404, content={"detail": "Not found"})


app.include_router(health.router)
app.include_router(meta.router)
app.include_router(auth.router)
app.include_router(access.router)
app.include_router(admin.router)
app.include_router(fx.router)
app.include_router(accounts.router)
app.include_router(categories.router)
app.include_router(transactions.router)
app.include_router(dashboard.router)
app.include_router(budgets.router)
app.include_router(plan_config.router)
app.include_router(plan.router)
app.include_router(merchant_rules.router)
app.include_router(imports.router)
app.include_router(connections.router)
app.include_router(connections.cron_router)
app.include_router(transfers.router)
app.include_router(people.router)
app.include_router(recurring_rules.router)
app.include_router(income.router)
app.include_router(backup.router)
app.include_router(feedback.router)
app.include_router(feedback.admin)
