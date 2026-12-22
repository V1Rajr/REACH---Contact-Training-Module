import type { Role } from './types';

// Keep session token strictly in memory (never in localStorage or sessionStorage)
let inMemoryToken: string | null = null;
let inMemoryPreviewRole: Role | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setPreviewRoleHeader(role: Role | null): void {
  inMemoryPreviewRole = role;
}

export class ApiClientError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    skipAuth?: boolean;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (!options.skipAuth && inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  if (!options.skipAuth && inMemoryPreviewRole && inMemoryPreviewRole !== 'super_admin') {
    headers['X-Preview-Role'] = inMemoryPreviewRole;
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const message =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    const details =
      typeof data === 'object' && data && 'details' in data
        ? (data as { details: unknown }).details
        : undefined;
    throw new ApiClientError(res.status, message, details);
  }
  return data as T;
}
