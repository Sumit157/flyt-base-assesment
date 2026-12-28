import type {
  Annotation,
  AnnotationListResponse,
  CreateAnnotationRequest,
  CreateIncidentRequest,
  CreateIncidentResponse,
  CreateInviteRequest,
  CreateInviteResponse,
  CreateObservationRequest,
  EventListResponse,
  IncidentMessage,
  IncidentObservation,
  IncidentView,
  JoinIncidentRequest,
  JoinIncidentResponse,
  MeResponse,
  InviteListResponse,
  SendMessageRequest,
  UpdateAnnotationRequest,
} from '@cockpit/protocol';
import { apiFetch } from './client';

export function createIncident(body: CreateIncidentRequest) {
  return apiFetch<CreateIncidentResponse>('/api/incidents', { method: 'POST', body });
}

export function joinIncident(body: JoinIncidentRequest) {
  return apiFetch<JoinIncidentResponse>('/api/incidents/join', { method: 'POST', body });
}

export function getIncident(incidentId: string, credential: string) {
  return apiFetch<IncidentView>(`/api/incidents/${incidentId}`, { token: credential });
}

export function getMe(incidentId: string, credential: string) {
  return apiFetch<MeResponse>(`/api/incidents/${incidentId}/me`, { token: credential });
}

export function listInvites(incidentId: string, credential: string) {
  return apiFetch<InviteListResponse>(`/api/incidents/${incidentId}/invites`, { token: credential });
}

export function createInvite(incidentId: string, credential: string, body: CreateInviteRequest) {
  return apiFetch<CreateInviteResponse>(`/api/incidents/${incidentId}/invites`, { method: 'POST', body, token: credential });
}

export function revokeInvite(incidentId: string, credential: string, inviteId: string) {
  return apiFetch<{ ok: boolean }>(`/api/incidents/${incidentId}/invites/${inviteId}`, { method: 'DELETE', token: credential });
}

export function leaveIncident(incidentId: string, credential: string) {
  return apiFetch<{ ok: boolean }>(`/api/incidents/${incidentId}/leave`, { method: 'POST', token: credential });
}

export function endIncident(incidentId: string, credential: string) {
  return apiFetch<{ incident: IncidentView['incident'] }>(`/api/incidents/${incidentId}/end`, { method: 'POST', token: credential });
}

// --- Map annotations (Phase 3 Block 2) ---

export function listAnnotations(incidentId: string, credential: string, after = 0) {
  return apiFetch<AnnotationListResponse>(`/api/incidents/${incidentId}/annotations?after=${after}`, { token: credential });
}

export function createAnnotation(incidentId: string, credential: string, body: CreateAnnotationRequest) {
  return apiFetch<{ annotation: Annotation }>(`/api/incidents/${incidentId}/annotations`, { method: 'POST', body, token: credential });
}

export function updateAnnotation(incidentId: string, credential: string, annotationId: string, body: UpdateAnnotationRequest) {
  return apiFetch<{ annotation: Annotation }>(`/api/incidents/${incidentId}/annotations/${annotationId}`, {
    method: 'PATCH',
    body,
    token: credential,
  });
}

export function deleteAnnotation(incidentId: string, credential: string, annotationId: string) {
  return apiFetch<{ id: string }>(`/api/incidents/${incidentId}/annotations/${annotationId}`, { method: 'DELETE', token: credential });
}

// --- Chat & observations (Phase 3 Block 3) ---

export function listMessages(incidentId: string, credential: string, after = 0) {
  return apiFetch<EventListResponse>(`/api/incidents/${incidentId}/messages?after=${after}`, { token: credential });
}

export function sendMessage(incidentId: string, credential: string, body: SendMessageRequest) {
  return apiFetch<{ message: IncidentMessage }>(`/api/incidents/${incidentId}/messages`, { method: 'POST', body, token: credential });
}

export function listObservations(incidentId: string, credential: string, after = 0) {
  return apiFetch<EventListResponse>(`/api/incidents/${incidentId}/observations?after=${after}`, { token: credential });
}

export function createObservation(incidentId: string, credential: string, body: CreateObservationRequest) {
  return apiFetch<{ observation: IncidentObservation }>(`/api/incidents/${incidentId}/observations`, {
    method: 'POST',
    body,
    token: credential,
  });
}
