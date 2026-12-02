import { UserRole } from '@prisma/client';

/** User context derived from the access token; tenant_id is never taken from the request. */
export interface AuthenticatedUser {
  id: string;
  tenantId: string;
  role: UserRole;
  name: string;
  email: string | null;
}

export interface AccessTokenPayload {
  sub: string;
  tid: string;
  role: UserRole;
  typ: 'access';
}
