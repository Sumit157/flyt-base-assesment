import type { NextFunction, Request, Response } from 'express';
import { INCIDENT_ERRORS } from '@cockpit/protocol';
import { HttpError } from './service.js';
import type { IncidentService } from './service.js';
import { IncidentClosedError } from './store.js';

/** Maps service/store errors to the JSON error contract; never echoes tokens or payloads. */
export function sendError(res: Response, e: unknown): void {
  if (e instanceof HttpError) {
    res.status(e.status).json({ error: e.code });
    return;
  }
  if (e instanceof IncidentClosedError) {
    res.status(403).json({ error: INCIDENT_ERRORS.INCIDENT_CLOSED });
    return;
  }
  console.error('[backend] incident error:', e instanceof Error ? e.message : e);
  res.status(500).json({ error: INCIDENT_ERRORS.STORE_ERROR });
}

function bearerCredential(req: Request): string {
  const header = req.headers.authorization;
  return typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : '';
}

/** 401 unknown/revoked session; 403 valid session of a different incident (ADR-004). */
export function authenticate(service: IncidentService) {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      const ref = service.resolveSession(req.params.id, bearerCredential(req));
      res.locals.participantId = ref.participantId as string;
      next();
    } catch (e) {
      sendError(res, e);
    }
  };
}

export function requireOwner(service: IncidentService) {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      if (!service.isOwner(req.params.id, res.locals.participantId as string)) {
        throw new HttpError(403, INCIDENT_ERRORS.OWNER_REQUIRED);
      }
      next();
    } catch (e) {
      sendError(res, e);
    }
  };
}
