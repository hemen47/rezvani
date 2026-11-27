import { MousePointerClick, PencilRuler } from 'lucide-react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useMemo } from 'react';
import { Kbd, StatusDot } from '@/components/floorplan/editor-controls';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    MACHINE_STATUSES,
    MACHINE_TYPES,
    UNITS_PER_METRE,
    ZONE_STATUSES,
    ZONE_TYPES,
} from '@/lib/floorplan/constants';
import {
    machineBounds,
    worldToScreen,
    zoneAreaSquareMetres,
    zoneBounds,
} from '@/lib/floorplan/geometry';
import {
    selectMachines,
    selectSortedZones,
    setTool,
    useEditor,
} from '@/lib/floorplan/store';
import { setViewport } from '@/lib/floorplan/viewport';
import { cn } from '@/lib/utils';
import type { MachineStatus } from '@/types/floorplan';

/* ------------------------------------------------------------------ */
/* Status bar                                                          */
/* ------------------------------------------------------------------ */

const TOOL_HINTS = {
    select: 'Click to select · Shift-click to add · Drag empty space to box-select',
    pan: 'Drag to pan the view',
    rect: 'Drag to draw a rectangular zone',
    polygon: 'Click to add corners · Enter to finish',
    machine: 'Click to place equipment',
} as const;

function formatRelativeTime(timestamp: number | null): string {
    if (!timestamp) {
        return 'No changes yet';
    }

    const seconds = Math.round((Date.now() - timestamp) / 1000);

    return seconds < 5
        ? 'Saved just now'
        : `Saved at ${new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export function EditorStatusBar() {
    const pointer = useEditor((s) => s.pointer);
    const tool = useEditor((s) => s.tool);
    const selectionCount = useEditor((s) => s.selection.length);
    const scale = useEditor((s) => s.viewport.scale);
    const zones = useEditor(selectSortedZones);
    const machines = useEditor(selectMachines);
    const sync = useEditor((s) => s.sync);
    const snap = useEditor((s) => s.snap);

    const statusCounts = useMemo(() => {
        const counts: Record<MachineStatus, number> = {
            running: 0,
            idle: 0,
            maintenance: 0,
            offline: 0,
        };

        for (const machine of machines) {
            counts[machine.status]++;
        }

        return counts;
    }, [machines]);

    const syncText = {
        saved: formatRelativeTime(sync.lastSavedAt),
        pending: 'Unsaved changes',
        saving: 'Saving…',
        error: sync.error ?? 'Save failed',
    }[sync.status];

    return (
        <footer className="flex h-7 shrink-0 items-center gap-4 border-t bg-background px-3 text-[11px] text-muted-foreground">
            <span className="w-36 tabular-nums">
                {pointer
                    ? `X ${(pointer.x / UNITS_PER_METRE).toFixed(1)} m   Y ${(pointer.y / UNITS_PER_METRE).toFixed(1)} m`
                    : '—'}
            </span>
            <span className="hidden truncate lg:inline">
                {selectionCount > 0 ? `${selectionCount} selected · ` : ''}
                {TOOL_HINTS[tool]}
            </span>
            <span className="flex-1" />
            <span className="hidden items-center gap-3 md:flex">
                {(Object.keys(statusCounts) as MachineStatus[]).map(
                    (status) => (
                        <span
                            key={status}
                            className="flex items-center gap-1.5"
                            title={MACHINE_STATUSES[status].label}
                        >
                            <StatusDot
                                color={MACHINE_STATUSES[status].color}
                                className="size-1.5"
                            />
                            <span className="tabular-nums">
                                {statusCounts[status]}
                            </span>
                            <span className="hidden xl:inline">
                                {MACHINE_STATUSES[status].label.toLowerCase()}
                            </span>
                        </span>
                    ),
                )}
            </span>
            <span className="tabular-nums">
                {zones.length} zones · {machines.length} machines
            </span>
            <span>Snap {snap ? '1 m' : 'off'}</span>
            <span className="w-10 text-right tabular-nums">
                {Math.round(scale * 100)}%
            </span>
            <span
                className={cn(
                    'flex items-center gap-1.5',
                    sync.status === 'error' && 'text-red-600 dark:text-red-400',
                )}
            >
                <span
                    className={cn(
                        'size-1.5 rounded-full',
                        sync.status === 'saved' && 'bg-emerald-500',
                        sync.status === 'pending' && 'bg-amber-500',
                        sync.status === 'saving' && 'animate-pulse bg-sky-500',
                        sync.status === 'error' && 'bg-red-500',
                    )}
                />
                {syncText}
            </span>
        </footer>
    );
}

/* ------------------------------------------------------------------ */
/* Hover card                                                          */
/* ------------------------------------------------------------------ */

/** Lightweight HTML card that follows the hovered machine or zone on the canvas. */
export function HoverCard() {
    const hoverId = useEditor((s) => s.hoverId);
    const machine = useEditor((s) =>
        s.hoverId ? s.doc.machines[s.hoverId] : undefined,
    );
    const zone = useEditor((s) =>
        s.hoverId ? s.doc.zones[s.hoverId] : undefined,
    );
    const viewport = useEditor((s) => s.viewport);
    const stageSize = useEditor((s) => s.stageSize);
    const interacting = useEditor((s) => s.interacting);
    const tool = useEditor((s) => s.tool);
    const selected = useEditor((s) =>
        s.hoverId ? s.selection.includes(s.hoverId) : false,
    );

    const bounds = machine
        ? machineBounds(machine)
        : zone
          ? zoneBounds(zone)
          : null;

    if (!hoverId || interacting || tool !== 'select' || selected || !bounds) {
        return null;
    }

    const anchor = worldToScreen(
        { x: bounds.x + bounds.width / 2, y: bounds.y },
        viewport,
    );
    const left = Math.min(Math.max(anchor.x, 110), stageSize.width - 110);
    const top = Math.max(anchor.y - 8, 70);

    return (
        <div
            className="pointer-events-none absolute z-10 w-52 -translate-x-1/2 -translate-y-full rounded-lg border bg-popover/95 px-3 py-2 text-xs shadow-lg backdrop-blur"
            style={{ left, top }}
        >
            {machine ? (
                <>
                    <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold">
                            {machine.name}
                        </span>
                        <span className="text-[10px] text-muted-foreground tabular-nums">
                            {machine.code}
                        </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-muted-foreground">
                        <span>{MACHINE_TYPES[machine.type].label}</span>
                        <span
                            className="flex items-center gap-1.5 font-medium"
                            style={{
                                color: MACHINE_STATUSES[machine.status].color,
                            }}
                        >
                            <StatusDot
                                color={MACHINE_STATUSES[machine.status].color}
                            />
                            {MACHINE_STATUSES[machine.status].label}
                        </span>
                    </div>
                </>
            ) : zone ? (
                <>
                    <div className="truncate font-semibold">{zone.name}</div>
                    <div className="mt-1 flex items-center justify-between text-muted-foreground">
                        <span>{ZONE_TYPES[zone.type].label}</span>
                        <span className="tabular-nums">
                            {Math.round(
                                zoneAreaSquareMetres(zone),
                            ).toLocaleString()}{' '}
                            m²
                        </span>
                    </div>
                    {zone.status !== 'operational' && (
                        <div className="mt-1 font-medium text-amber-600 dark:text-amber-400">
                            {ZONE_STATUSES[zone.status].label}
                        </div>
                    )}
                </>
            ) : null}
        </div>
    );
}

/* ------------------------------------------------------------------ */
/* Minimap                                                             */
/* ------------------------------------------------------------------ */

const MINIMAP_WIDTH = 184;

export function Minimap() {
    const floor = useEditor((s) => s.floor);
    const zones = useEditor(selectSortedZones);
    const machines = useEditor(selectMachines);
    const viewport = useEditor((s) => s.viewport);
    const stageSize = useEditor((s) => s.stageSize);
    const showZones = useEditor((s) => s.layers.zones);
    const showMachines = useEditor((s) => s.layers.machines);

    const ratio = MINIMAP_WIDTH / floor.width;
    const height = floor.height * ratio;

    const view = {
        x: (-viewport.x / viewport.scale) * ratio,
        y: (-viewport.y / viewport.scale) * ratio,
        width: (stageSize.width / viewport.scale) * ratio,
        height: (stageSize.height / viewport.scale) * ratio,
    };

    const zoneShapes = useMemo(
        () =>
            zones.map((zone) => (
                <polygon
                    key={zone.id}
                    points={zone.points
                        .reduce<string[]>((pairs, value, index) => {
                            if (index % 2 === 0) {
                                pairs.push(
                                    `${(zone.x + value) * ratio},${(zone.y + zone.points[index + 1]) * ratio}`,
                                );
                            }

                            return pairs;
                        }, [])
                        .join(' ')}
                    fill={`${zone.color}40`}
                    stroke={zone.color}
                    strokeWidth={0.75}
                />
            )),
        [zones, ratio],
    );

    const centreOn = (event: ReactPointerEvent<SVGSVGElement>) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const worldX = (event.clientX - rect.left) / ratio;
        const worldY = (event.clientY - rect.top) / ratio;
        setViewport({
            scale: viewport.scale,
            x: stageSize.width / 2 - worldX * viewport.scale,
            y: stageSize.height / 2 - worldY * viewport.scale,
        });
    };

    return (
        <div className="absolute right-3 bottom-3 z-10 hidden overflow-hidden rounded-lg border bg-background/90 p-1.5 shadow-md backdrop-blur md:block">
            <svg
                width={MINIMAP_WIDTH}
                height={height}
                className="block cursor-pointer touch-none"
                onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    centreOn(event);
                }}
                onPointerMove={(event) => {
                    if (event.buttons === 1) {
                        centreOn(event);
                    }
                }}
                aria-label="Minimap: click or drag to navigate"
                role="img"
            >
                <rect
                    width={MINIMAP_WIDTH}
                    height={height}
                    className="fill-muted"
                />
                {showZones && zoneShapes}
                {showMachines &&
                    machines.map((machine) => (
                        <rect
                            key={machine.id}
                            x={(machine.x - machine.width / 2) * ratio}
                            y={(machine.y - machine.height / 2) * ratio}
                            width={Math.max(machine.width * ratio, 1)}
                            height={Math.max(machine.height * ratio, 1)}
                            fill={MACHINE_STATUSES[machine.status].color}
                        />
                    ))}
                <rect
                    {...view}
                    fill="rgba(14,165,233,0.08)"
                    stroke="#0ea5e9"
                    strokeWidth={1.25}
                    rx={2}
                />
            </svg>
        </div>
    );
}

/* ------------------------------------------------------------------ */
/* Empty floor hint                                                    */
/* ------------------------------------------------------------------ */

export function EmptyFloorHint() {
    const isEmpty = useEditor(
        (s) =>
            Object.keys(s.doc.zones).length === 0 &&
            Object.keys(s.doc.machines).length === 0,
    );
    const tool = useEditor((s) => s.tool);

    if (!isEmpty || tool !== 'select') {
        return null;
    }

    return (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <div className="pointer-events-auto w-80 rounded-xl border bg-background/95 p-5 text-center shadow-lg backdrop-blur">
                <div className="mx-auto mb-3 flex size-10 items-center justify-center rounded-full bg-sky-500/10 text-sky-600">
                    <PencilRuler className="size-5" />
                </div>
                <h3 className="text-sm font-semibold">This floor is empty</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Start by outlining production areas, then place equipment
                    inside them.
                </p>
                <div className="mt-4 flex justify-center gap-2">
                    <button
                        type="button"
                        onClick={() => setTool('rect')}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-zinc-900 px-3 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
                    >
                        Draw a zone{' '}
                        <Kbd className="border-white/20 bg-white/10 text-inherit dark:border-zinc-300 dark:bg-zinc-100">
                            R
                        </Kbd>
                    </button>
                    <button
                        type="button"
                        onClick={() => setTool('machine')}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium hover:bg-accent"
                    >
                        <MousePointerClick className="size-3.5" /> Place machine
                    </button>
                </div>
            </div>
        </div>
    );
}

/* ------------------------------------------------------------------ */
/* Shortcuts                                                           */
/* ------------------------------------------------------------------ */

const SHORTCUT_GROUPS: { title: string; items: [string, string[]][] }[] = [
    {
        title: 'Tools',
        items: [
            ['Select', ['V']],
            ['Pan', ['H']],
            ['Pan temporarily', ['Space', 'Drag']],
            ['Rectangle zone', ['R']],
            ['Polygon zone', ['P']],
            ['Place machine', ['M']],
        ],
    },
    {
        title: 'Edit',
        items: [
            ['Undo', ['Ctrl', 'Z']],
            ['Redo', ['Ctrl', 'Shift', 'Z']],
            ['Duplicate', ['Ctrl', 'D']],
            ['Copy / Paste', ['Ctrl', 'C / V']],
            ['Select all', ['Ctrl', 'A']],
            ['Delete selection or point', ['Del']],
            ['Nudge 10 cm / 1 m', ['←↑→↓', 'Shift']],
            ['Bring forward / back', [']', '[']],
            ['Deselect / cancel', ['Esc']],
        ],
    },
    {
        title: 'View',
        items: [
            ['Zoom', ['Scroll']],
            ['Zoom in / out', ['+', '−']],
            ['Fit floor', ['Shift', '1']],
            ['Zoom to selection', ['Shift', '2']],
            ['Zoom 100%', ['0']],
            ['Toggle grid', ['G']],
            ['Toggle snapping', ['Shift', 'G']],
            ['Toggle labels', ['L']],
        ],
    },
];

export function ShortcutsDialog({
    open,
    onOpenChange,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Keyboard shortcuts</DialogTitle>
                    <DialogDescription>
                        Drawing: hold Shift for 45° angles, Alt to bypass
                        snapping. Touch: one finger pans empty space, two
                        fingers pinch to zoom.
                    </DialogDescription>
                </DialogHeader>
                <div className="grid gap-6 sm:grid-cols-3">
                    {SHORTCUT_GROUPS.map((group) => (
                        <div key={group.title}>
                            <h4 className="mb-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                                {group.title}
                            </h4>
                            <ul className="space-y-1.5">
                                {group.items.map(([label, keys]) => (
                                    <li
                                        key={label}
                                        className="flex items-center justify-between gap-2 text-xs"
                                    >
                                        <span>{label}</span>
                                        <span className="flex shrink-0 gap-0.5">
                                            {keys.map((key) => (
                                                <Kbd key={key}>{key}</Kbd>
                                            ))}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </div>
            </DialogContent>
        </Dialog>
    );
}
