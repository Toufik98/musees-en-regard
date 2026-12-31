from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .features import VERSION, router, snapshot

app = FastAPI(
    title="musees-en-regard", version=VERSION, openapi_url="/api/openapi.json", docs_url=None, redoc_url=None,
    servers=[{"url": "/projects/musees-en-regard/"}],
)
app.include_router(router, prefix="/api/v1")


@app.exception_handler(RequestValidationError)
def invalid(_: Request, error: RequestValidationError) -> JSONResponse:
    """Même forme que les autres refus : code, message, paramètre."""
    first = error.errors()[0]
    return JSONResponse({"detail": {"code": "invalid_parameter", "message": first["msg"], "parameter": str(first["loc"][-1])}}, 422)


@app.get("/health")
def health() -> dict:
    """Contrat commun : status, version livrée, instantané de données ou null."""
    return {"status": "ok", "version": VERSION, "data": snapshot()}
