export type ZoneType =
    | 'production'
    | 'cnc'
    | 'assembly'
    | 'raw_storage'
    | 'finished_goods'
    | 'quality_control'
    | 'packaging'
    | 'maintenance'
    | 'shipping'
    | 'office';

export type ZoneStatus =
    | 'operational'
    | 'restricted'
    | 'under_maintenance'
    | 'inactive';

export type ZoneShape = 'rect' | 'polygon';

export type MachineType =
    | 'cnc_mill'
    | 'cnc_lathe'
    | 'robot_arm'
    | 'conveyor'
    | 'press'
    | 'welder'
    | 'injection_molder'
    | 'inspection'
    | 'packaging'
    | 'compressor';

export type MachineStatus = 'running' | 'idle' | 'maintenance' | 'offline';

/**
 * A floor area. `points` is a flat [x0, y0, x1, y1, ...] list relative to (x, y).
 * All coordinates are world units: 1 unit = 10 cm.
 */
export type Zone = {
    id: string;
    name: string;
    type: ZoneType;
    status: ZoneStatus;
    shape: ZoneShape;
    color: string;
    x: number;
    y: number;
    points: number[];
    sort_order: number;
    locked: boolean;
    notes: string | null;
};

/** A machine footprint. (x, y) is the centre; rotation is in degrees. */
export type Machine = {
    id: string;
    name: string;
    code: string;
    type: MachineType;
    status: MachineStatus;
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
};

export type Facility = {
    id: number;
    name: string;
    code: string;
    location: string | null;
};

export type FloorSummary = {
    id: number;
    name: string;
    level: number;
    zones_count: number;
    machines_count: number;
};

export type FloorMeta = {
    id: number;
    name: string;
    level: number;
    width: number;
    height: number;
};

export type FloorPayload = FloorMeta & {
    zones: Zone[];
    machines: Machine[];
};

export type FloorplanDocument = {
    zones: Record<string, Zone>;
    machines: Record<string, Machine>;
};

export type EditorTool = 'select' | 'pan' | 'rect' | 'polygon' | 'machine';

export type Viewport = { x: number; y: number; scale: number };

export type Point = { x: number; y: number };

export type Bounds = { x: number; y: number; width: number; height: number };

export type SyncStatus = 'saved' | 'pending' | 'saving' | 'error';
