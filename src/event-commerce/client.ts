import { getAuthHeaders } from '../services/api';
import { CommerceError } from './types';
import type { CommerceRequest } from './types';

const API = import.meta.env.VITE_EVENTS_API_URL || import.meta.env.VITE_API_URL || 'https://566n5qz7te.execute-api.us-east-2.amazonaws.com';
export function commerceClient(organizationId: string, campusId?: string): CommerceRequest {
  return async <T,>(path: string, body?: unknown): Promise<T> => {
    const headers = await getAuthHeaders();
    if (!headers.Authorization) throw new CommerceError('Entre com sua conta para continuar.', 401);
    const params = new URLSearchParams({ organization_id: organizationId });
    if (campusId && campusId !== 'all') params.set('campus_id', campusId);
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 25000);
    try {
      const response = await fetch(`${API}${path}${path.includes('?') ? '&' : '?'}${params}`, {
        method: body === undefined ? 'GET' : 'POST', headers: { ...headers, 'x-organization-id': organizationId, ...(campusId && campusId !== 'all' ? { 'x-campus-id': campusId } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok) throw new CommerceError(result.message || 'Não foi possível concluir. Tente novamente.', response.status, result.code || result.error);
      return (result.data ?? result) as T;
    } finally { clearTimeout(timeout); }
  };
}
