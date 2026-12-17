from functools import lru_cache
from typing import Any

import jwt
from fastapi import Depends, Header, HTTPException, status
from jwt import PyJWKClient

from app.core.config import Settings, get_settings
from app.domain.models import Profile, Role
from app.services.repository import Repository, RepositoryError, get_repository

ASYMMETRIC_ALGORITHMS = {"RS256", "RS384", "RS512", "ES256", "ES384", "ES512", "EdDSA"}


@lru_cache(maxsize=8)
def _jwks_client(url: str) -> PyJWKClient:
    return PyJWKClient(url, cache_keys=True, lifespan=3600)


def verify_supabase_token(token: str, settings: Settings) -> dict[str, Any]:
    """Verify legacy HS256 or current asymmetric Supabase Auth JWTs."""
    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token") from exc

    algorithm = str(header.get("alg") or "")
    common: dict[str, Any] = {"audience": "authenticated"}
    if settings.supabase_jwt_issuer:
        common["issuer"] = settings.supabase_jwt_issuer

    try:
        if algorithm == "HS256":
            if not settings.supabase_jwt_secret:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Supabase JWT verification is not configured",
                )
            return jwt.decode(token, settings.supabase_jwt_secret, algorithms=["HS256"], **common)
        if algorithm in ASYMMETRIC_ALGORITHMS:
            if not settings.supabase_jwks_url:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Supabase JWKS verification is not configured",
                )
            signing_key = _jwks_client(settings.supabase_jwks_url).get_signing_key_from_jwt(token)
            return jwt.decode(token, signing_key.key, algorithms=[algorithm], **common)
    except HTTPException:
        raise
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token") from exc
    except Exception as exc:  # JWKS network/key lookup failure: fail closed.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase JWT verification is unavailable",
        ) from exc

    raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Unsupported token algorithm")


def current_profile(
    authorization: str | None = Header(default=None),
    x_dev_user: str | None = Header(default=None),
    x_dev_role: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
    repository: Repository = Depends(get_repository),
) -> Profile:
    """
    Auth boundary.

    Dev auth is accepted only when explicitly enabled outside
    production/staging. Production requires a Supabase Auth JWT verified by
    legacy HS256 secret or the project's JWKS endpoint.
    """
    settings.validate()
    if settings.allow_dev_auth and not settings.is_production and x_dev_user:
        profile = repository.profile_for(x_dev_user)
        if x_dev_role:
            try:
                # Copy so a dev-role header cannot permanently mutate the
                # shared in-memory profile for later requests.
                profile = profile.model_copy(update={"role": Role(x_dev_role)})
            except ValueError as exc:
                raise HTTPException(status_code=400, detail="Invalid dev role") from exc
        return profile

    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    token = authorization.split(" ", 1)[1].strip()
    claims = verify_supabase_token(token, settings)
    user_id = claims.get("sub")
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token has no subject")
    try:
        return repository.profile_for(str(user_id), claims.get("email"))
    except RepositoryError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Profile storage is unavailable",
        ) from exc


def require_admin(profile: Profile = Depends(current_profile)) -> Profile:
    if profile.role != Role.admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin role required")
    return profile
