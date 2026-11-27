import { toast } from 'sonner';
import { ApiError, requestJson } from '@/lib/floorplan/api';
import { editorStore } from '@/lib/floorplan/store';
import { sync as syncRoute } from '@/routes/floors';
import type { FloorplanDocument, Machine, Zone } from '@/types/floorplan';

/**
 * Persistence strategy
 * --------------------
 * The editor is optimistic: every change is applied locally first. The sync engine keeps the
 * last document the server confirmed (`confirmed`) and, after a short debounce, sends the diff
 * between it and the current document as one batch of upserts and deletes. Because entities use
 * client-generated UUIDs, any document state, including ones reached by undo/redo, can be
 * persisted the same way.
 *
 * - Network/server errors keep local changes and retry with exponential backoff.
 * - Validation errors cannot succeed on retry, so the document rolls back to the confirmed state.
 */

export type ChangeSet = {
    zones: { upsert: Zone[]; delete: string[] };
    machines: { upsert: Machine[]; delete: string[] };
};

const DEBOUNCE_MS = 600;
const MAX_RETRY_MS = 30_000;

let floorId: number | null = null;
let confirmed: FloorplanDocument | null = null;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryDelay = 1000;
let inFlight: Promise<void> | null = null;
let unsubscribe: (() => void) | null = null;
let errorToastId: string | number | null = null;

function diffRecords<T>(
    previous: Record<string, T>,
    next: Record<string, T>,
): { upsert: T[]; delete: string[] } {
    const upsert: T[] = [];
    const deleted: string[] = [];

    for (const id in next) {
        // Entities are immutable: an identity change means the entity changed.
        if (previous[id] !== next[id]) {
            upsert.push(next[id]);
        }
    }

    for (const id in previous) {
        if (!(id in next)) {
            deleted.push(id);
        }
    }

    return { upsert, delete: deleted };
}

export function diffDocuments(
    previous: FloorplanDocument,
    next: FloorplanDocument,
): ChangeSet {
    return {
        zones: diffRecords(previous.zones, next.zones),
        machines: diffRecords(previous.machines, next.machines),
    };
}

export function isEmptyChangeSet(changes: ChangeSet): boolean {
    return (
        changes.zones.upsert.length === 0 &&
        changes.zones.delete.length === 0 &&
        changes.machines.upsert.length === 0 &&
        changes.machines.delete.length === 0
    );
}

function setStatus(
    status: 'saved' | 'pending' | 'saving' | 'error',
    error: string | null = null,
): void {
    const current = editorStore.get().sync;
    editorStore.set({
        sync: {
            status,
            error,
            lastSavedAt: status === 'saved' ? Date.now() : current.lastSavedAt,
        },
    });
}

/** The store is shared across floors, so only compare it while it still holds this session's floor. */
function belongsToSession(): boolean {
    return floorId !== null && editorStore.get().floor.id === floorId;
}

function hasUnsavedChanges(): boolean {
    return (
        belongsToSession() &&
        confirmed !== null &&
        editorStore.get().doc !== confirmed
    );
}

function schedule(delay = DEBOUNCE_MS): void {
    if (debounceTimer) {
        clearTimeout(debounceTimer);
    }

    debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void flush();
    }, delay);
}

async function send(): Promise<void> {
    const base = confirmed;
    const targetFloorId = floorId;

    if (targetFloorId === null || base === null || !belongsToSession()) {
        return;
    }

    const snapshot = editorStore.get().doc;
    const changes = diffDocuments(base, snapshot);

    if (isEmptyChangeSet(changes)) {
        confirmed = snapshot;
        setStatus('saved');

        return;
    }

    setStatus('saving');

    try {
        await requestJson(syncRoute.url(targetFloorId), 'POST', changes);

        // The editor moved on to another floor while this request was in flight.
        if (floorId !== targetFloorId) {
            return;
        }

        confirmed = snapshot;
        retryDelay = 1000;

        if (errorToastId !== null) {
            toast.success('Connection restored', {
                id: errorToastId,
                description: 'All changes are saved.',
                duration: 4000,
            });
            errorToastId = null;
        }

        if (editorStore.get().doc !== snapshot) {
            setStatus('pending');
            schedule();
        } else {
            setStatus('saved');
        }
    } catch (error) {
        if (floorId !== targetFloorId) {
            return;
        }

        const apiError =
            error instanceof ApiError ? error : new ApiError(String(error), 0);

        if (apiError.isRetryable) {
            setStatus('error', 'Unable to reach the server. Retrying…');
            errorToastId ??= toast.error('Changes not saved yet', {
                description:
                    'Your edits are kept locally and will be retried automatically.',
                duration: Infinity,
            });
            if (retryTimer) {
                clearTimeout(retryTimer);
            }
            retryTimer = setTimeout(() => {
                retryTimer = null;
                void flush();
            }, retryDelay);
            retryDelay = Math.min(retryDelay * 2, MAX_RETRY_MS);

            return;
        }

        // The server rejected the data: revert to the last confirmed document.
        const rejected = base;
        editorStore.set((current) => ({
            doc: rejected,
            past: [...current.past, current.doc],
            future: [],
            selection: current.selection.filter(
                (id) => id in rejected.zones || id in rejected.machines,
            ),
        }));
        setStatus('saved');
        toast.error('Change rejected by the server', {
            description:
                Object.values(apiError.errors)[0]?.[0] ?? apiError.message,
        });
    }
}

/** Send pending changes now. Concurrent calls share the in-flight request, then re-check. */
export async function flush(): Promise<void> {
    if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
    }

    while (inFlight) {
        await inFlight;
    }

    if (!hasUnsavedChanges()) {
        return;
    }

    inFlight = send().finally(() => {
        inFlight = null;
    });
    await inFlight;
}

/** True when local edits have not been confirmed by the server yet. */
export function hasPendingChanges(): boolean {
    return hasUnsavedChanges();
}

function handleBeforeUnload(event: BeforeUnloadEvent): void {
    if (hasUnsavedChanges()) {
        event.preventDefault();
    }
}

/** Start syncing the current editor document for a floor. Returns a cleanup function. */
export function startSync(id: number): () => void {
    stopSync();
    floorId = id;
    confirmed = editorStore.get().doc;
    retryDelay = 1000;

    let lastDoc = confirmed;
    unsubscribe = editorStore.subscribe(() => {
        const { doc, interacting } = editorStore.get();

        if (doc === lastDoc) {
            return;
        }

        lastDoc = doc;

        if (editorStore.get().sync.status !== 'error') {
            setStatus('pending');
        }

        // Don't hammer the server mid-drag; the gesture end triggers a save.
        schedule(interacting ? DEBOUNCE_MS * 2 : DEBOUNCE_MS);
    });

    window.addEventListener('beforeunload', handleBeforeUnload);

    return stopSync;
}

function stopSync(): void {
    // No flush here: by the time React runs this cleanup the store may already hold the next
    // floor. Navigation flushes explicitly first, and beforeunload guards full page exits.
    unsubscribe?.();
    unsubscribe = null;
    floorId = null;
    confirmed = null;

    if (errorToastId !== null) {
        toast.dismiss(errorToastId);
        errorToastId = null;
    }

    if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
    }

    if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
    }

    window.removeEventListener('beforeunload', handleBeforeUnload);
}
