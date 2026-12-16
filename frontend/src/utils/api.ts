import { toast } from 'sonner';
import i18n from '@/i18n';
import { z } from 'zod';
import * as Sentry from '@sentry/react';

import type { LoginResponse } from '@/types';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v0';

export class ApiError extends Error {
    status: number;
    detail?: unknown;

    constructor(message: string, status: number, detail?: unknown) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.detail = detail;
    }
}

export interface RequestConfig {
    skipAuthRetry?: boolean;
    suppressAuthExpired?: boolean;
}

let consecutiveFailures = 0;
let refreshPromise: Promise<LoginResponse> | null = null;

async function parseErrorResponse(response: Response): Promise<{ detailMessage: string; rawDetail: unknown }> {
    let detailMessage = response.statusText || `HTTP ${response.status}`;
    let rawDetail: unknown = undefined;

    try {
        const body = await response.json();
        rawDetail = body.detail ?? body.message ?? body.error;

        if (typeof body.detail === 'string') {
            detailMessage = body.detail;
        } else if (Array.isArray(body.detail)) {
            detailMessage = body.detail
                .map((err: Record<string, unknown>) => (typeof err === 'object' && err?.msg ? String(err.msg) : JSON.stringify(err)))
                .join('; ');
        } else if (typeof body.message === 'string') {
            detailMessage = body.message;
        } else if (typeof body.error === 'string') {
            detailMessage = body.error;
        } else if (body.detail && typeof body.detail === 'object') {
            detailMessage = JSON.stringify(body.detail);
        }
    } catch {
        // Response body was not JSON or failed to parse
    }

    return { detailMessage, rawDetail };
}

/**
 * Single-flight refresh coordinator shared by all REST, auth, and streaming requests.
 * Prevents concurrent 401s from triggering Refresh Token Rotation reuse detection.
 */
export async function refreshSessionSingleFlight(): Promise<LoginResponse> {
    if (refreshPromise) {
        return refreshPromise;
    }

    refreshPromise = (async () => {
        const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
        });
        if (!response.ok) {
            const { detailMessage, rawDetail } = await parseErrorResponse(response);
            throw new ApiError(detailMessage, response.status, rawDetail);
        }
        return (await response.json()) as LoginResponse;
    })();

    try {
        return await refreshPromise;
    } finally {
        refreshPromise = null;
    }
}

export async function fetchWithAuth(
    path: string,
    options: RequestInit = {},
    config: RequestConfig = {},
    isRetry = false,
): Promise<Response> {
    const endpoint = '/' + path.split(/[/?]/)[1];
    const startTime = performance.now();

    try {
        const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
        const headers: Record<string, string> = isFormData
            ? { ...(options.headers as Record<string, string>) }
            : { 'Content-Type': 'application/json', ...(options.headers as Record<string, string>) };

        const response = await fetch(`${API_BASE_URL}${path}`, {
            ...options,
            credentials: 'include',
            headers,
        });

        const duration = performance.now() - startTime;

        if (!response.ok) {
            const isAuthEndpoint =
                path.includes('/auth/refresh') ||
                path.includes('/auth/login') ||
                path.includes('/auth/register');

            if (response.status === 401 && !isAuthEndpoint && !isRetry && !config.skipAuthRetry) {
                try {
                    await refreshSessionSingleFlight();
                    return fetchWithAuth(path, options, config, true);
                } catch {
                    // Refresh failed — fall through to error handling and auth:expired
                }
            }

            consecutiveFailures++;
            const { detailMessage, rawDetail } = await parseErrorResponse(response);

            if (response.status === 401) {
                if (!config.suppressAuthExpired) {
                    Sentry.addBreadcrumb({
                        category: 'auth',
                        message: 'Session expired',
                        level: 'warning',
                        data: { endpoint, duration_ms: Math.round(duration) },
                    });
                    window.dispatchEvent(new CustomEvent('auth:expired'));
                }
            } else if (response.status === 403) {
                Sentry.addBreadcrumb({
                    category: 'auth',
                    message: 'Access forbidden',
                    level: 'warning',
                    data: { endpoint, duration_ms: Math.round(duration) },
                });
            } else if (response.status === 429) {
                toast.error(i18n.t('Too many requests — please slow down'));
            }

            if (response.status >= 500) {
                Sentry.captureEvent({
                    message: `Backend 5xx: ${response.status} ${endpoint}`,
                    level: 'error',
                    tags: {
                        endpoint,
                        method: options.method || 'GET',
                        status_code: String(response.status),
                    },
                    extra: {
                        duration_ms: Math.round(duration),
                        consecutive_failures: consecutiveFailures,
                    },
                });
            }

            if (consecutiveFailures >= 3) {
                Sentry.captureEvent({
                    message: `Backend unreachable: ${consecutiveFailures} consecutive failures on ${endpoint}`,
                    level: 'error',
                    tags: {
                        endpoint,
                        method: options.method || 'GET',
                        status_code: String(response.status),
                    },
                    extra: {
                        consecutive_failures: consecutiveFailures,
                        duration_ms: Math.round(duration),
                    },
                });
            }

            throw new ApiError(detailMessage, response.status, rawDetail);
        }

        consecutiveFailures = 0;

        if (duration > 5000) {
            Sentry.addBreadcrumb({
                category: 'performance',
                message: `Slow response: ${endpoint} (${Math.round(duration)}ms)`,
                level: 'warning',
                data: { endpoint, duration_ms: Math.round(duration) },
            });
        }

        return response;
    } catch (error) {
        const duration = performance.now() - startTime;

        if (error instanceof TypeError && error.message === 'Failed to fetch') {
            consecutiveFailures++;
            Sentry.captureEvent({
                message: `Network error fetching ${endpoint}`,
                level: 'error',
                tags: {
                    endpoint,
                    method: options.method || 'GET',
                    error_type: 'network',
                },
                extra: {
                    duration_ms: Math.round(duration),
                    consecutive_failures: consecutiveFailures,
                    api_base_url: API_BASE_URL,
                },
            });

            if (consecutiveFailures >= 3) {
                Sentry.captureEvent({
                    message: `Backend down: ${consecutiveFailures} consecutive network failures`,
                    level: 'fatal',
                    tags: { endpoint },
                    extra: { consecutive_failures: consecutiveFailures },
                });
            }
        }

        if (!(error instanceof ApiError)) {
            consecutiveFailures++;
        }

        throw error;
    }
}

async function request<T>(
    endpoint: string,
    options: RequestInit,
    schema?: z.ZodType<T>,
    config?: RequestConfig,
): Promise<T> {
    const response = await fetchWithAuth(endpoint, options, config);

    if (response.status === 204) {
        return {} as T;
    }

    const data = await response.json();
    if (schema) {
        return schema.parse(data);
    }
    return data as T;
}

export const api = {
    get<T>(endpoint: string, schema?: z.ZodType<T>, config?: RequestConfig): Promise<T> {
        return request<T>(endpoint, { method: 'GET' }, schema, config);
    },

    post<T>(endpoint: string, data: unknown, schema?: z.ZodType<T>, config?: RequestConfig): Promise<T> {
        return request<T>(endpoint, { method: 'POST', body: JSON.stringify(data) }, schema, config);
    },

    put<T>(endpoint: string, data: unknown, schema?: z.ZodType<T>, config?: RequestConfig): Promise<T> {
        return request<T>(endpoint, { method: 'PUT', body: JSON.stringify(data) }, schema, config);
    },

    delete<T>(endpoint: string, schema?: z.ZodType<T>, config?: RequestConfig): Promise<T> {
        return request<T>(endpoint, { method: 'DELETE' }, schema, config);
    },

    patch<T>(endpoint: string, data: unknown, schema?: z.ZodType<T>, config?: RequestConfig): Promise<T> {
        return request<T>(endpoint, { method: 'PATCH', body: JSON.stringify(data) }, schema, config);
    },

    postFormData<T>(endpoint: string, formData: FormData, schema?: z.ZodType<T>, config?: RequestConfig): Promise<T> {
        return request<T>(endpoint, { method: 'POST', body: formData }, schema, config);
    },

    async downloadBlob(endpoint: string, config?: RequestConfig): Promise<{ blob: Blob; filename: string | null }> {
        const response = await fetchWithAuth(endpoint, { method: 'GET' }, config);
        const disposition = response.headers.get('Content-Disposition') || '';
        const match = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
        const filename = match ? decodeURIComponent(match[1]) : null;
        const blob = await response.blob();
        return { blob, filename };
    },
};
