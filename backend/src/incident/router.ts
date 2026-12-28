import { Router } from 'express';
import type { Request, Response } from 'express';
import { authenticate, requireOwner, sendError } from './auth.js';
import type { IncidentService } from './service.js';

export function incidentRouter(service: IncidentService): Router {
  const r = Router();

  const handle = (fn: (req: Request, res: Response) => void) => (req: Request, res: Response) => {
    try {
      fn(req, res);
    } catch (e) {
      sendError(res, e);
    }
  };

  const auth = authenticate(service);
  const owner = requireOwner(service);

  // `?after=<seq>` gap-recovery cursor shared by every event feed.
  const afterSeq = (req: Request) => {
    const after = Number(req.query.after);
    return Number.isFinite(after) && after > 0 ? Math.floor(after) : 0;
  };

  // Bootstrap: no session yet — the creator's credential becomes the owner session.
  r.post('/', handle((req, res) => res.status(201).json(service.create(req.body))));

  r.get('/:id', auth, handle((req, res) => res.json(service.get(req.params.id))));

  r.get('/:id/me', auth, handle((req, res) => res.json(service.me(req.params.id, res.locals.participantId))));

  // Join authenticates with the invite token from the body, not a session; the token
  // resolves its own incident (the /join/:token link never carries an incident id).
  r.post('/join', handle((req, res) => res.status(201).json(service.joinByToken(req.body))));

  r.post('/:id/leave', auth, handle((req, res) => {
    service.leave(req.params.id, res.locals.participantId);
    res.json({ ok: true });
  }));

  r.post('/:id/end', auth, owner, handle((req, res) => {
    res.json({ incident: service.end(req.params.id, res.locals.participantId) });
  }));

  r.post('/:id/invites', auth, owner, handle((req, res) => {
    res.status(201).json(service.createInvite(req.params.id, res.locals.participantId, req.body));
  }));

  r.get('/:id/invites', auth, owner, handle((req, res) => {
    res.json({ invites: service.listInvites(req.params.id, res.locals.participantId) });
  }));

  r.delete('/:id/invites/:inviteId', auth, owner, handle((req, res) => {
    service.revokeInvite(req.params.id, res.locals.participantId, req.params.inviteId);
    res.json({ ok: true });
  }));

  // Map annotations (Phase 3 Block 2): membership via `auth`, roles enforced in the service.
  r.get('/:id/annotations', auth, handle((req, res) => {
    res.json(service.listAnnotations(req.params.id, res.locals.participantId, afterSeq(req)));
  }));

  r.post('/:id/annotations', auth, handle((req, res) => {
    res.status(201).json({ annotation: service.createAnnotation(req.params.id, res.locals.participantId, req.body) });
  }));

  r.patch('/:id/annotations/:annotationId', auth, handle((req, res) => {
    res.json({
      annotation: service.updateAnnotation(req.params.id, res.locals.participantId, req.params.annotationId, req.body),
    });
  }));

  r.delete('/:id/annotations/:annotationId', auth, handle((req, res) => {
    res.json(service.deleteAnnotation(req.params.id, res.locals.participantId, req.params.annotationId));
  }));

  // Chat & observations (Phase 3 Block 3): membership via `auth`, open-incident enforced in the service.
  r.get('/:id/messages', auth, handle((req, res) => {
    res.json(service.listMessages(req.params.id, res.locals.participantId, afterSeq(req)));
  }));

  r.post('/:id/messages', auth, handle((req, res) => {
    res.status(201).json({ message: service.sendMessage(req.params.id, res.locals.participantId, req.body) });
  }));

  r.get('/:id/observations', auth, handle((req, res) => {
    res.json(service.listObservations(req.params.id, res.locals.participantId, afterSeq(req)));
  }));

  r.post('/:id/observations', auth, handle((req, res) => {
    res.status(201).json({ observation: service.createObservation(req.params.id, res.locals.participantId, req.body) });
  }));

  return r;
}
