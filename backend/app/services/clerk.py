"""Verify Clerk session tokens against the instance's published keys."""

from dataclasses import dataclass

import jwt

from backend.app.services.errors import ServiceError

ROLES = ("analyst", "viewer")


@dataclass(frozen=True)
class ClerkUser:
    id: str
    role: str


class ClerkVerifier:
    def __init__(self, issuer: str, authorized_parties: list[str]) -> None:
        self.issuer = issuer.rstrip("/")
        self.authorized_parties = authorized_parties
        self.keys = jwt.PyJWKClient(f"{self.issuer}/.well-known/jwks.json", timeout=5)

    def verify(self, token: str) -> ClerkUser:
        refused = ServiceError(401, "authorization_required", "Sign in again to continue.")
        try:
            key = self.keys.get_signing_key_from_jwt(token)
            claims = jwt.decode(
                token,
                key.key,
                algorithms=["RS256"],
                issuer=self.issuer,
                leeway=5,
                options={"require": ["exp", "iat", "sub"], "verify_aud": False},
            )
        except jwt.PyJWKClientConnectionError as error:
            raise ServiceError(
                503, "sign_in_unavailable", "Sign-in cannot be checked right now."
            ) from error
        except jwt.PyJWTError as error:
            raise refused from error
        # Clerk names the site that requested the token. Reject tokens issued to another one.
        party = claims.get("azp")
        if self.authorized_parties and party not in self.authorized_parties:
            raise refused
        role = claims.get("role")
        if role not in ROLES:
            raise ServiceError(403, "role_forbidden", "This account has no audit role.")
        return ClerkUser(str(claims["sub"])[:64], role)
