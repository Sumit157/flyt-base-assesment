import type {
  CreateIncidentRequest,
  CreateIncidentResponse,
  CreateInviteRequest,
  CreateInviteResponse,
  IncidentView,
  JoinIncidentRequest,
  JoinIncidentResponse,
  MeResponse,
  InviteListResponse,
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
