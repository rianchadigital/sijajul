import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/auth-security.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  authUid?: string;
  authEmail?: string;
  authName?: string;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  // Try server-signed custom session token first
  if (token.startsWith('sij.')) {
    const session = verifySessionToken(token);
    if (!session) {
      res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
      return;
    }
    req.authUid = session.uid;
    req.authEmail = session.email;
    req.authName = session.name;
    next();
    return;
  }

  // Otherwise verify Firebase ID token
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    req.authUid = decoded.uid;
    req.authEmail = decoded.email || '';
    req.authName = (decoded['name'] as string | undefined) || '';
    next();
    return;
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
    return;
  }
};
