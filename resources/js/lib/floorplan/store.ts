import { useSyncExternalStore } from 'react';
import { MACHINE_TYPES } from '@/lib/floorplan/constants';
import {
    createId,
    machineBounds,
    normalizeRect,
    boundsIntersect,
    zoneBounds,
} from '@/lib/floorplan/geometry';
import type {
    EditorTool,
    FloorMeta,
    FloorPayload,
    FloorplanDocument,
    Machine,
    MachineType,
    Point,
    SyncStatus,
    Viewport,
    Zone,
} from '@/types/floorplan';

export type LayerVisibility = {
    grid: boolean;
    zones: boolean;
    machines: boolean;
    labels: boolean;
};

export type EditorState = {
    floor: FloorMeta;
    doc: FloorplanDocument;
    past: FloorplanDocument[];
    future: FloorplanDocument[];
    selection: string[];
    /** Index (in point pairs) of the active vertex of the single selected polygon zone. */
    activeVertex: number | null;
    tool: EditorTool;
    machineType: MachineType;
    viewport: Viewport;
    stageSize: { width: number; height: number };
    layers: LayerVisibility;
    snap: boolean;
    pointer: Point | null;
    hoverId: string | null;
    /** True while a drag or transform is in progress (hides helpers that would lag). */
    interacting: boolean;
    /** True while the camera is moving; entity hit graphs are skipped until it settles. */
    viewportMoving: boolean;
    sync: {
        status: SyncStatus;
        lastSavedAt: number | null;
        error: string | null;
    };
};

const HISTORY_LIMIT = 200;
const COALESCE_WINDOW_MS = 1200;

type Listener = () => void;

let state: EditorState = createInitialState({
    id: 0,
    name: '',
    level: 0,
    width: 1000,
    height: 1000,
    zones: [],
    machines: [],
});
const listeners = new Set<Listener>();

let lastCommit: { key: string | null; at: number } = { key: null, at: 0 };
let gestureBase: FloorplanDocument | null = null;
let clipboard: { zones: Zone[]; machines: Machine[] } | null = null;

function createInitialState(floor: FloorPayload): EditorState {
    const { zones, machines, ...meta } = floor;

    return {
        floor: meta,
        doc: documentFromLists(zones, machines),
        past: [],
        future: [],
        selection: [],
        activeVertex: null,
        tool: 'select',
        machineType: 'cnc_mill',
        viewport: { x: 0, y: 0, scale: 1 },
        stageSize: { width: 0, height: 0 },
        layers: { grid: true, zones: true, machines: true, labels: true },
        snap: true,
        pointer: null,
        hoverId: null,
        interacting: false,
        viewportMoving: false,
        sync: { status: 'saved', lastSavedAt: null, error: null },
    };
}

export function documentFromLists(
    zones: Zone[],
    machines: Machine[],
): FloorplanDocument {
    return {
        zones: Object.fromEntries(zones.map((zone) => [zone.id, zone])),
        machines: Object.fromEntries(
            machines.map((machine) => [machine.id, machine]),
        ),
    };
}

export const editorStore = {
    get: (): EditorState => state,
    set: (
        partial:
            | Partial<EditorState>
            | ((current: EditorState) => Partial<EditorState>),
    ): void => {
        const next = typeof partial === 'function' ? partial(state) : partial;
        state = { ...state, ...next };
        listeners.forEach((listener) => listener());
    },
    subscribe: (listener: Listener): (() => void) => {
        listeners.add(listener);

        return () => listeners.delete(listener);
    },
};

/** Subscribe to a slice of editor state. Selectors must return stable references or primitives. */
export function useEditor<T>(selector: (current: EditorState) => T): T {
    return useSyncExternalStore(
        editorStore.subscribe,
        () => selector(state),
        () => selector(state),
    );
}

export function initEditor(
    floor: FloorPayload,
    preferences?: Partial<Pick<EditorState, 'layers' | 'snap'>>,
): void {
    lastCommit = { key: null, at: 0 };
    gestureBase = null;
    state = { ...createInitialState(floor), ...preferences };
    listeners.forEach((listener) => listener());
}

/* ------------------------------------------------------------------ */
/* Derived data                                                        */
/* ------------------------------------------------------------------ */

let sortedZonesCache: { source: Record<string, Zone>; result: Zone[] } | null =
    null;

/** Zones ordered bottom-to-top, memoised on the zones map identity. */
export function selectSortedZones(current: EditorState): Zone[] {
    if (sortedZonesCache?.source !== current.doc.zones) {
        sortedZonesCache = {
            source: current.doc.zones,
            result: Object.values(current.doc.zones).sort(
                (a, b) => a.sort_order - b.sort_order,
            ),
        };
    }

    return sortedZonesCache.result;
}

let machineListCache: {
    source: Record<string, Machine>;
    result: Machine[];
} | null = null;

export function selectMachines(current: EditorState): Machine[] {
    if (machineListCache?.source !== current.doc.machines) {
        machineListCache = {
            source: current.doc.machines,
            result: Object.values(current.doc.machines).sort((a, b) =>
                a.code.localeCompare(b.code, undefined, { numeric: true }),
            ),
        };
    }

    return machineListCache.result;
}

export function isZoneId(id: string): boolean {
    return id in state.doc.zones;
}

/* ------------------------------------------------------------------ */
/* History                                                             */
/* ------------------------------------------------------------------ */

function pruneSelection(selection: string[], doc: FloorplanDocument): string[] {
    return selection.filter((id) => id in doc.zones || id in doc.machines);
}

/**
 * Apply a document change as one undoable step.
 * Edits sharing a `coalesceKey` within a short window merge into one step (e.g. typing a name).
 */
export function commit(
    recipe: (doc: FloorplanDocument) => FloorplanDocument,
    options: { coalesceKey?: string } = {},
): void {
    const nextDoc = recipe(state.doc);

    if (nextDoc === state.doc) {
        return;
    }

    const now = Date.now();
    const coalesce =
        options.coalesceKey !== undefined &&
        lastCommit.key === options.coalesceKey &&
        now - lastCommit.at < COALESCE_WINDOW_MS &&
        state.past.length > 0;

    lastCommit = { key: options.coalesceKey ?? null, at: now };

    editorStore.set((current) => ({
        doc: nextDoc,
        past: coalesce
            ? current.past
            : [...current.past, current.doc].slice(-HISTORY_LIMIT),
        future: [],
        selection: pruneSelection(current.selection, nextDoc),
    }));
}

/**
 * Start a continuous interaction (drag, vertex edit). Intermediate updates are not recorded.
 * `interacting` hides helpers that would lag behind imperatively-moved nodes (vertex handles, tooltips).
 */
export function beginGesture(options: { interacting?: boolean } = {}): void {
    gestureBase = state.doc;

    if (options.interacting) {
        editorStore.set({ interacting: true });
    }
}

export function isGestureActive(): boolean {
    return gestureBase !== null;
}

export function updateGesture(
    recipe: (doc: FloorplanDocument) => FloorplanDocument,
): void {
    if (gestureBase === null) {
        beginGesture();
    }

    editorStore.set((current) => ({ doc: recipe(current.doc) }));
}

/** Finish an interaction, recording a single undo step if anything changed. */
export function endGesture(
    recipe?: (doc: FloorplanDocument) => FloorplanDocument,
): void {
    const base = gestureBase ?? state.doc;
    gestureBase = null;
    lastCommit = { key: null, at: 0 };

    editorStore.set((current) => {
        const doc = recipe ? recipe(current.doc) : current.doc;

        return {
            doc,
            interacting: false,
            past:
                doc === base
                    ? current.past
                    : [...current.past, base].slice(-HISTORY_LIMIT),
            future: doc === base ? current.future : [],
        };
    });
}

export function undo(): void {
    const { past, future, doc } = state;

    if (past.length === 0) {
        return;
    }

    const previous = past[past.length - 1];
    lastCommit = { key: null, at: 0 };
    editorStore.set((current) => ({
        doc: previous,
        past: past.slice(0, -1),
        future: [doc, ...future],
        selection: pruneSelection(current.selection, previous),
        activeVertex: null,
    }));
}

export function redo(): void {
    const { past, future, doc } = state;

    if (future.length === 0) {
        return;
    }

    const next = future[0];
    lastCommit = { key: null, at: 0 };
    editorStore.set((current) => ({
        doc: next,
        past: [...past, doc],
        future: future.slice(1),
        selection: pruneSelection(current.selection, next),
        activeVertex: null,
    }));
}

/* ------------------------------------------------------------------ */
/* Selection & tools                                                   */
/* ------------------------------------------------------------------ */

export function setSelection(ids: string[]): void {
    editorStore.set({ selection: ids, activeVertex: null });
}

export function toggleSelection(id: string): void {
    editorStore.set((current) => ({
        selection: current.selection.includes(id)
            ? current.selection.filter((selected) => selected !== id)
            : [...current.selection, id],
        activeVertex: null,
    }));
}

export function selectAll(): void {
    const ids = [
        ...(state.layers.zones
            ? Object.values(state.doc.zones)
                  .filter((zone) => !zone.locked)
                  .map((zone) => zone.id)
            : []),
        ...(state.layers.machines ? Object.keys(state.doc.machines) : []),
    ];
    setSelection(ids);
}

export function selectInRect(a: Point, b: Point, additive: boolean): void {
    const rect = normalizeRect(a, b);
    const hits: string[] = [];

    if (state.layers.zones) {
        for (const zone of Object.values(state.doc.zones)) {
            if (!zone.locked && boundsIntersect(rect, zoneBounds(zone))) {
                hits.push(zone.id);
            }
        }
    }

    if (state.layers.machines) {
        for (const machine of Object.values(state.doc.machines)) {
            if (boundsIntersect(rect, machineBounds(machine))) {
                hits.push(machine.id);
            }
        }
    }

    // Prefer machines when a marquee catches both: grabbing a zone by accident is the common annoyance.
    const machineHits = hits.filter((id) => id in state.doc.machines);
    const result = machineHits.length > 0 && !additive ? machineHits : hits;

    setSelection(
        additive
            ? Array.from(new Set([...state.selection, ...result]))
            : result,
    );
}

export function setTool(tool: EditorTool): void {
    editorStore.set((current) => ({
        tool,
        selection: tool === 'select' || tool === 'pan' ? current.selection : [],
        activeVertex: null,
        // Entity layers stop listening outside the select tool, so no mouseleave will clear this.
        hoverId: null,
    }));
}

/* ------------------------------------------------------------------ */
/* Document operations                                                 */
/* ------------------------------------------------------------------ */

export function updateZone(
    id: string,
    patch: Partial<Zone>,
    coalesceKey?: string,
): void {
    commit(
        (doc) =>
            doc.zones[id]
                ? {
                      ...doc,
                      zones: {
                          ...doc.zones,
                          [id]: { ...doc.zones[id], ...patch },
                      },
                  }
                : doc,
        { coalesceKey },
    );
}

export function updateMachine(
    id: string,
    patch: Partial<Machine>,
    coalesceKey?: string,
): void {
    commit(
        (doc) =>
            doc.machines[id]
                ? {
                      ...doc,
                      machines: {
                          ...doc.machines,
                          [id]: { ...doc.machines[id], ...patch },
                      },
                  }
                : doc,
        { coalesceKey },
    );
}

/** Apply the same patch to every selected machine (bulk status changes etc.). */
export function updateSelectedMachines(patch: Partial<Machine>): void {
    commit((doc) => {
        const machines = { ...doc.machines };

        for (const id of state.selection) {
            if (machines[id]) {
                machines[id] = { ...machines[id], ...patch };
            }
        }

        return { ...doc, machines };
    });
}

export function nextZoneSortOrder(doc: FloorplanDocument = state.doc): number {
    return (
        Object.values(doc.zones).reduce(
            (max, zone) => Math.max(max, zone.sort_order),
            -1,
        ) + 1
    );
}

export function nextZoneName(): string {
    const used = new Set(
        Object.values(state.doc.zones).map((zone) => zone.name),
    );
    let index = 1;

    while (used.has(`Zone ${index}`)) {
        index++;
    }

    return `Zone ${index}`;
}

export function nextMachineCode(
    type: MachineType,
    taken: Set<string> = new Set(),
): string {
    const prefix = MACHINE_TYPES[type].codePrefix;
    const pattern = new RegExp(`^${prefix}-(\\d+)$`);
    let max = 0;

    for (const machine of Object.values(state.doc.machines)) {
        const match = pattern.exec(machine.code);

        if (match) {
            max = Math.max(max, Number(match[1]));
        }
    }

    let next = max + 1;

    while (taken.has(`${prefix}-${next}`)) {
        next++;
    }

    return `${prefix}-${next}`;
}

export function addZone(zone: Zone): void {
    commit((doc) => ({ ...doc, zones: { ...doc.zones, [zone.id]: zone } }));
    editorStore.set({
        selection: [zone.id],
        activeVertex: null,
        tool: 'select',
    });
}

export function addMachine(machine: Machine): void {
    commit((doc) => ({
        ...doc,
        machines: { ...doc.machines, [machine.id]: machine },
    }));
    editorStore.set({
        selection: [machine.id],
        activeVertex: null,
        tool: 'select',
    });
}

export function deleteSelection(): void {
    const ids = new Set(state.selection);

    if (ids.size === 0) {
        return;
    }

    commit((doc) => ({
        zones: Object.fromEntries(
            Object.entries(doc.zones).filter(
                ([id, zone]) => !ids.has(id) || zone.locked,
            ),
        ),
        machines: Object.fromEntries(
            Object.entries(doc.machines).filter(([id]) => !ids.has(id)),
        ),
    }));
}

export function moveSelection(dx: number, dy: number): void {
    const ids = new Set(state.selection);

    if (ids.size === 0 || (dx === 0 && dy === 0)) {
        return;
    }

    commit((doc) => translateEntities(doc, ids, dx, dy), {
        coalesceKey: `nudge:${[...ids].join(',')}`,
    });
}

export function translateEntities(
    doc: FloorplanDocument,
    ids: Set<string>,
    dx: number,
    dy: number,
): FloorplanDocument {
    const zones = { ...doc.zones };
    const machines = { ...doc.machines };

    for (const id of ids) {
        if (zones[id] && !zones[id].locked) {
            zones[id] = {
                ...zones[id],
                x: zones[id].x + dx,
                y: zones[id].y + dy,
            };
        } else if (machines[id]) {
            machines[id] = {
                ...machines[id],
                x: machines[id].x + dx,
                y: machines[id].y + dy,
            };
        }
    }

    return { zones, machines };
}

export function copySelection(): number {
    const zones = state.selection
        .map((id) => state.doc.zones[id])
        .filter((zone): zone is Zone => zone !== undefined);
    const machines = state.selection
        .map((id) => state.doc.machines[id])
        .filter((machine): machine is Machine => machine !== undefined);

    if (zones.length + machines.length === 0) {
        return 0;
    }

    clipboard = { zones, machines };

    return zones.length + machines.length;
}

/** Insert copies of the given entities offset by (dx, dy) and select them. */
function insertCopies(
    source: { zones: Zone[]; machines: Machine[] },
    offset: number,
): void {
    const newIds: string[] = [];
    const takenCodes = new Set<string>();

    commit((doc) => {
        const zones = { ...doc.zones };
        const machines = { ...doc.machines };
        let sortOrder = nextZoneSortOrder(doc);

        for (const zone of source.zones) {
            const id = createId();
            zones[id] = {
                ...zone,
                id,
                name: `${zone.name} copy`,
                x: zone.x + offset,
                y: zone.y + offset,
                sort_order: sortOrder++,
                locked: false,
            };
            newIds.push(id);
        }

        for (const machine of source.machines) {
            const id = createId();
            const code = nextMachineCode(machine.type, takenCodes);
            takenCodes.add(code);
            machines[id] = {
                ...machine,
                id,
                code,
                x: machine.x + offset,
                y: machine.y + offset,
            };
            newIds.push(id);
        }

        return { zones, machines };
    });

    editorStore.set({ selection: newIds, activeVertex: null, tool: 'select' });
}

export function pasteClipboard(): number {
    if (!clipboard) {
        return 0;
    }

    insertCopies(clipboard, 20);
    // Shift the clipboard so repeated pastes cascade instead of stacking.
    clipboard = {
        zones: clipboard.zones.map((zone) => ({
            ...zone,
            x: zone.x + 20,
            y: zone.y + 20,
        })),
        machines: clipboard.machines.map((machine) => ({
            ...machine,
            x: machine.x + 20,
            y: machine.y + 20,
        })),
    };

    return clipboard.zones.length + clipboard.machines.length;
}

export function duplicateSelection(): void {
    const zones = state.selection
        .map((id) => state.doc.zones[id])
        .filter((zone): zone is Zone => zone !== undefined);
    const machines = state.selection
        .map((id) => state.doc.machines[id])
        .filter((machine): machine is Machine => machine !== undefined);

    if (zones.length + machines.length > 0) {
        insertCopies({ zones, machines }, 20);
    }
}

export function reorderZone(id: string, direction: 'front' | 'back'): void {
    commit((doc) => {
        const zone = doc.zones[id];

        if (!zone) {
            return doc;
        }

        const orders = Object.values(doc.zones).map((item) => item.sort_order);
        const sortOrder =
            direction === 'front'
                ? Math.max(...orders) + 1
                : Math.min(...orders) - 1;

        return {
            ...doc,
            zones: { ...doc.zones, [id]: { ...zone, sort_order: sortOrder } },
        };
    });
}

export function deleteActiveVertex(): boolean {
    const zoneId = state.selection[0];
    const zone = zoneId ? state.doc.zones[zoneId] : undefined;
    const vertex = state.activeVertex;

    if (!zone || vertex === null || zone.points.length <= 6) {
        return false;
    }

    const points = zone.points.filter(
        (_, index) => index !== vertex * 2 && index !== vertex * 2 + 1,
    );
    updateZone(zone.id, { points });
    editorStore.set({ activeVertex: null });

    return true;
}

export function convertZoneToPolygon(id: string): void {
    updateZone(id, { shape: 'polygon' });
}
