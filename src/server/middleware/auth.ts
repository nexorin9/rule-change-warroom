import { Request, Response, NextFunction } from 'express';

// Role constants
export const Role = {
  MEDICAL_AFFAIRS: 'medical_affairs',
  INSURANCE: 'insurance',
  PHARMACY: 'pharmacy',
  INFO_TECH: 'info_tech',
  ADMIN: 'admin',
} as const;

export type Role = typeof Role[keyof typeof Role];

// Extend Express Request to include role
declare global {
  namespace Express {
    interface Request {
      role?: Role;
      userId?: string;
    }
  }
}

/**
 * Role to URL prefix mapping
 * Each role should only access paths under their own namespace
 */
const ROLE_URL_MAP: Record<Role, string[]> = {
  [Role.MEDICAL_AFFAIRS]: ['/api/v1/reports'],
  [Role.INSURANCE]: ['/api/v1/simulations', '/api/v1/signatures'],
  [Role.PHARMACY]: ['/api/v1/rules'],
  [Role.INFO_TECH]: [
    '/api/v1/rules',
    '/api/v1/simulations',
    '/api/v1/signatures',
    '/api/v1/reports',
    '/api/v1/rule-service',
  ],
  [Role.ADMIN]: ['/api/v1'],
};

// Validation error class
export class AuthError extends Error {
  code = 'UNAUTHORIZED' as const;
  constructor(message: string, public details?: unknown) {
    super(message);
    this.name = 'AuthError';
  }
}

/**
 * API Key validation stub
 * In production, replace with actual API key validation against a key store
 */
function validateApiKey(_apiKey: string): { valid: boolean; role?: Role; userId?: string } {
  // TODO: Replace with actual API key validation
  // Example: query key store database, check Redis cache, etc.
  console.warn('[Auth] API Key validation stub - implement with actual key store');
  return { valid: false };
}

/**
 * JWT validation stub
 * In production, replace with actual JWT verification using jsonwebtoken
 */
function validateJwt(_token: string): { valid: boolean; role?: Role; userId?: string } {
  // TODO: Replace with actual JWT verification
  // Example: jwt.verify(token, secret, { algorithms: ['HS256'] })
  console.warn('[Auth] JWT validation stub - implement with jsonwebtoken');
  return { valid: false };
}

/**
 * Extract credentials from request headers
 */
function extractCredentials(req: Request): { type: 'api_key' | 'jwt' | 'none'; token: string } {
  // Check API Key header first
  const apiKey = req.headers['x-api-key'] as string | undefined;
  if (apiKey) {
    return { type: 'api_key', token: apiKey };
  }

  // Check Authorization header for Bearer token
  const authHeader = req.headers['authorization'] as string | undefined;
  if (authHeader?.startsWith('Bearer ')) {
    return { type: 'jwt', token: authHeader.slice(7) };
  }

  return { type: 'none', token: '' };
}

/**
 * Role-based URL guard middleware
 * Enforces that each role can only access paths under their permitted namespace
 */
export function roleBasedGuard(permittedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const { type, token } = extractCredentials(req);

    // Development mode: allow requests without auth for testing
    if (type === 'none') {
      // Default role for unauthenticated requests in development
      if (process.env.NODE_ENV !== 'production') {
        req.role = permittedRoles.includes(Role.INFO_TECH) ? Role.INFO_TECH : permittedRoles[0];
        req.userId = 'dev-user';
        return next();
      }
      return next(new AuthError('Authentication required: provide X-API-Key or Bearer token'));
    }

    let validation: { valid: boolean; role?: Role; userId?: string };

    if (type === 'api_key') {
      validation = validateApiKey(token);
    } else {
      validation = validateJwt(token);
    }

    if (!validation.valid || !validation.role) {
      return next(new AuthError('Invalid credentials'));
    }

    // Check if the user's role is permitted for this route
    if (!permittedRoles.includes(validation.role) && !permittedRoles.includes(Role.ADMIN)) {
      return next(new AuthError(`Role '${validation.role}' is not permitted for this endpoint`, {
        required: permittedRoles,
        actual: validation.role,
      }));
    }

    // Additional URL path enforcement
    const requestedPath = req.path;
    const allowedPaths = ROLE_URL_MAP[validation.role] || [];
    const hasAccess = allowedPaths.some((prefix) => requestedPath.startsWith(prefix));

    if (!hasAccess && !permittedRoles.includes(Role.ADMIN)) {
      return next(new AuthError(`Role '${validation.role}' is not permitted to access '${requestedPath}'`, {
        required: permittedRoles,
        actual: validation.role,
        path: requestedPath,
      }));
    }

    req.role = validation.role;
    req.userId = validation.userId || 'unknown';

    console.log(`[Auth] Request allowed: role=${validation.role}, path=${requestedPath}`);
    next();
  };
}

/**
 * Pre-configured middleware for medical affairs routes
 */
export const medicalAffairsAuth = roleBasedGuard([Role.MEDICAL_AFFAIRS, Role.ADMIN]);

/**
 * Pre-configured middleware for insurance routes
 */
export const insuranceAuth = roleBasedGuard([Role.INSURANCE, Role.ADMIN]);

/**
 * Pre-configured middleware for pharmacy routes
 */
export const pharmacyAuth = roleBasedGuard([Role.PHARMACY, Role.ADMIN]);

/**
 * Pre-configured middleware for info tech routes
 */
export const infoTechAuth = roleBasedGuard([Role.INFO_TECH, Role.ADMIN]);

/**
 * Pre-configured middleware for admin routes
 */
export const adminAuth = roleBasedGuard([Role.ADMIN]);