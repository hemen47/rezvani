import type {
    MachineStatus,
    MachineType,
    ZoneStatus,
    ZoneType,
} from '@/types/floorplan';

/** World units per metre (1 unit = 10 cm). */
export const UNITS_PER_METRE = 10;

/** Minor grid spacing in world units (1 m). */
export const GRID_SIZE = 10;

/** Major grid line every N minor lines (5 m). */
export const MAJOR_GRID_EVERY = 5;

export const MIN_SCALE = 0.05;
export const MAX_SCALE = 8;

export const ZONE_TYPES: Record<ZoneType, { label: string; color: string }> = {
    production: { label: 'Production', color: '#2563eb' },
    cnc: { label: 'CNC Workshop', color: '#4f46e5' },
    assembly: { label: 'Assembly', color: '#7c3aed' },
    raw_storage: { label: 'Raw Material Storage', color: '#d97706' },
    finished_goods: { label: 'Finished Goods', color: '#0d9488' },
    quality_control: { label: 'Quality Control', color: '#16a34a' },
    packaging: { label: 'Packaging', color: '#ea580c' },
    maintenance: { label: 'Maintenance', color: '#475569' },
    shipping: { label: 'Shipping & Receiving', color: '#0284c7' },
    office: { label: 'Office', color: '#64748b' },
};

export const ZONE_STATUSES: Record<
    ZoneStatus,
    { label: string; description: string }
> = {
    operational: { label: 'Operational', description: 'In normal use' },
    restricted: { label: 'Restricted', description: 'Authorised access only' },
    under_maintenance: {
        label: 'Under maintenance',
        description: 'Temporarily unavailable',
    },
    inactive: { label: 'Inactive', description: 'Not in use' },
};

export const MACHINE_TYPES: Record<
    MachineType,
    {
        label: string;
        abbreviation: string;
        codePrefix: string;
        width: number;
        height: number;
    }
> = {
    cnc_mill: {
        label: 'CNC Mill',
        abbreviation: 'MILL',
        codePrefix: 'CNC',
        width: 50,
        height: 40,
    },
    cnc_lathe: {
        label: 'CNC Lathe',
        abbreviation: 'LATHE',
        codePrefix: 'LTH',
        width: 60,
        height: 28,
    },
    robot_arm: {
        label: 'Robot Arm',
        abbreviation: 'ROBOT',
        codePrefix: 'ROB',
        width: 36,
        height: 36,
    },
    conveyor: {
        label: 'Conveyor',
        abbreviation: 'CONV',
        codePrefix: 'CNV',
        width: 200,
        height: 14,
    },
    press: {
        label: 'Press',
        abbreviation: 'PRESS',
        codePrefix: 'PRS',
        width: 60,
        height: 50,
    },
    welder: {
        label: 'Welding Cell',
        abbreviation: 'WELD',
        codePrefix: 'WLD',
        width: 34,
        height: 34,
    },
    injection_molder: {
        label: 'Injection Molder',
        abbreviation: 'INJ',
        codePrefix: 'INJ',
        width: 90,
        height: 40,
    },
    inspection: {
        label: 'Inspection Station',
        abbreviation: 'QC',
        codePrefix: 'QC',
        width: 44,
        height: 44,
    },
    packaging: {
        label: 'Packaging Machine',
        abbreviation: 'PACK',
        codePrefix: 'PKG',
        width: 64,
        height: 44,
    },
    compressor: {
        label: 'Compressor',
        abbreviation: 'AIR',
        codePrefix: 'CMP',
        width: 44,
        height: 34,
    },
};

/** Andon-style status colours: green running, amber idle, blue maintenance, grey offline. */
export const MACHINE_STATUSES: Record<
    MachineStatus,
    { label: string; color: string }
> = {
    running: { label: 'Running', color: '#16a34a' },
    idle: { label: 'Idle', color: '#d97706' },
    maintenance: { label: 'Maintenance', color: '#2563eb' },
    offline: { label: 'Offline', color: '#71717a' },
};

export const ZONE_COLOR_SWATCHES = [
    '#2563eb',
    '#4f46e5',
    '#7c3aed',
    '#c026d3',
    '#dc2626',
    '#ea580c',
    '#d97706',
    '#16a34a',
    '#0d9488',
    '#0284c7',
    '#475569',
    '#94a3b8',
];

export type CanvasTheme = {
    floor: string;
    floorBorder: string;
    gridMinor: string;
    gridMajor: string;
    column: string;
    machineFill: string;
    machineText: string;
    labelText: string;
    labelMuted: string;
    selection: string;
    selectionFill: string;
    handleFill: string;
};

export const CANVAS_THEMES: Record<'light' | 'dark', CanvasTheme> = {
    light: {
        floor: '#ffffff',
        floorBorder: '#334155',
        gridMinor: 'rgba(15, 23, 42, 0.05)',
        gridMajor: 'rgba(15, 23, 42, 0.11)',
        column: '#cbd5e1',
        machineFill: '#ffffff',
        machineText: '#0f172a',
        labelText: '#0f172a',
        labelMuted: '#475569',
        selection: '#0ea5e9',
        selectionFill: 'rgba(14, 165, 233, 0.08)',
        handleFill: '#ffffff',
    },
    dark: {
        floor: '#18181b',
        floorBorder: '#a1a1aa',
        gridMinor: 'rgba(255, 255, 255, 0.04)',
        gridMajor: 'rgba(255, 255, 255, 0.09)',
        column: '#3f3f46',
        machineFill: '#27272a',
        machineText: '#f4f4f5',
        labelText: '#f4f4f5',
        labelMuted: '#a1a1aa',
        selection: '#38bdf8',
        selectionFill: 'rgba(56, 189, 248, 0.1)',
        handleFill: '#18181b',
    },
};
