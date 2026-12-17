import jwt
from fastapi import Depends, Header, HTTPException, status

from app.core.config import Settings, get_settings
from app.domain.models import Profile, Role
from app.services.repository import repository


def current_profile(
    authorization: str | None = Header(default=None),
    x_dev_user: str | None = Header(default=None),
    x_dev_role: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
) -> Profile:
    """
    Auth boundary.

    Local development may explicitly enable ALLOW_DEV_AUTH=true. Production
    requires a Supabase-issued JWT verified with SUPABASE_JWT_SECRET. Newer
    Supabase projects may use asymmetric keys; replace this verifier with the
    project's JWKS endpoint before launch if applicable.
    """
    if settings.allow_dev_auth and x_dev_user:
        profile = repository.profile_for(x_dev_user)
        if x_dev_role:
            try:
                profile.role = Role(x_dev_role)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail="Invalid dev role") from exc
        return profile

    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    if not settings.supabase_jwt_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase JWT verification is not configured",
        )
    token = authorization.split(" ", 1)[1]
    try:
        claims = jwt.decode(
            token,
            settings.supabase_jwt_secret,
            algorithms=["HS256"],
            audience="authenticated",
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token") from exc
    user_id = claims.get("sub")
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token has no subject")
    return repository.profile_for(str(user_id), claims.get("email"))


def require_admin(profile: Profile = Depends(current_profile)) -> Profile:
    if profile.role != Role.admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin role required")
    return profile
