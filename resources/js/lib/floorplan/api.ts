export class ApiError extends Error {
    constructor(
        message: string,
        public readonly status: number,
        public readonly errors: Record<string, string[]> = {},
    ) {
        super(message);
        this.name = 'ApiError';
    }

    /** Validation and other client errors will fail again if retried unchanged. */
    get isRetryable(): boolean {
        return this.status === 0 || this.status === 419 || this.status >= 500;
    }
}

function readXsrfToken(): string | null {
    const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);

    return match ? decodeURIComponent(match[1]) : null;
}

/** JSON request against the Laravel app, using the session's XSRF cookie for CSRF protection. */
export async function requestJson<T>(
    url: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body?: unknown,
    signal?: AbortSignal,
): Promise<T> {
    const headers: Record<string, string> = {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
    };
    const xsrfToken = readXsrfToken();

    if (xsrfToken) {
        headers['X-XSRF-TOKEN'] = xsrfToken;
    }

    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }

    let response: Response;

    try {
        response = await fetch(url, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
            credentials: 'same-origin',
            signal,
        });
    } catch {
        throw new ApiError('Network unavailable', 0);
    }

    const payload: unknown = await response.json().catch(() => null);

    if (!response.ok) {
        const data = (payload ?? {}) as {
            message?: string;
            errors?: Record<string, string[]>;
        };

        throw new ApiError(
            data.message ?? `Request failed (${response.status})`,
            response.status,
            data.errors ?? {},
        );
    }

    return payload as T;
}
