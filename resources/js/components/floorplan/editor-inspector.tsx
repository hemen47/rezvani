import {
    ArrowDownToLine,
    ArrowUpToLine,
    Copy,
    Crosshair,
    Hexagon,
    Lock,
    MapPin,
    RotateCw,
    Trash2,
    Unlock,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
    FieldLabel,
    NumberField,
    PanelSection,
    StatusDot,
    inputClassName,
} from '@/components/floorplan/editor-controls';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { requestJson } from '@/lib/floorplan/api';
import {
    MACHINE_STATUSES,
    MACHINE_TYPES,
    UNITS_PER_METRE,
    ZONE_COLOR_SWATCHES,
    ZONE_STATUSES,
    ZONE_TYPES,
} from '@/lib/floorplan/constants';
import {
    pointsBounds,
    polygonArea,
    polygonPerimeter,
    rectPoints,
    roundTo,
    zoneAreaSquareMetres,
    zoneAtPoint,
} from '@/lib/floorplan/geometry';
import {
    convertZoneToPolygon,
    deleteSelection,
    duplicateSelection,
    editorStore,
    reorderZone,
    selectMachines,
    selectSortedZones,
    setSelection,
    updateMachine,
    updateSelectedMachines,
    updateZone,
    useEditor,
} from '@/lib/floorplan/store';
import { focusSelection } from '@/lib/floorplan/viewport';
import { cn } from '@/lib/utils';
import { update as updateFloorRoute } from '@/routes/floors';
import type {
    FloorMeta,
    Machine,
    MachineStatus,
    MachineType,
    Zone,
    ZoneStatus,
    ZoneType,
} from '@/types/floorplan';

const toMetres = (units: number) => units / UNITS_PER_METRE;
const toUnits = (metres: number) => roundTo(metres * UNITS_PER_METRE);

export function EditorInspector() {
    const selection = useEditor((s) => s.selection);
    const zone = useEditor((s) =>
        s.selection.length === 1 ? s.doc.zones[s.selection[0]] : undefined,
    );
    const machine = useEditor((s) =>
        s.selection.length === 1 ? s.doc.machines[s.selection[0]] : undefined,
    );

    return (
        <aside className="flex w-72 shrink-0 flex-col overflow-y-auto border-l bg-background">
            {selection.length === 0 && <FloorInspector />}
            {zone && <ZoneInspector key={zone.id} zone={zone} />}
            {machine && <MachineInspector key={machine.id} machine={machine} />}
            {selection.length > 1 && <MultiInspector />}
        </aside>
    );
}

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

function InspectorHeader({
    icon,
    eyebrow,
    title,
}: {
    icon: ReactNode;
    eyebrow: string;
    title: string;
}) {
    return (
        <div className="flex items-center gap-3 border-b px-4 py-3.5">
            {icon}
            <div className="min-w-0">
                <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                    {eyebrow}
                </div>
                <div className="truncate text-sm font-semibold">{title}</div>
            </div>
        </div>
    );
}

function ActionButton({
    icon,
    children,
    onClick,
    destructive = false,
    disabled = false,
}: {
    icon: ReactNode;
    children: ReactNode;
    onClick: () => void;
    destructive?: boolean;
    disabled?: boolean;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            className={cn(
                'flex h-8 items-center gap-2 rounded-md border px-2.5 text-xs font-medium shadow-xs transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-3.5 [&_svg]:text-muted-foreground',
                destructive &&
                    'text-red-600 hover:border-red-500/30 hover:bg-red-500/5 dark:text-red-400 [&_svg]:text-current',
            )}
        >
            {icon}
            {children}
        </button>
    );
}

function TextField({
    id,
    label,
    value,
    onChange,
    multiline = false,
    placeholder,
}: {
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    multiline?: boolean;
    placeholder?: string;
}) {
    return (
        <div>
            <FieldLabel htmlFor={id}>{label}</FieldLabel>
            {multiline ? (
                <textarea
                    id={id}
                    value={value}
                    placeholder={placeholder}
                    onChange={(event) => onChange(event.target.value)}
                    rows={3}
                    className={cn(inputClassName, 'h-auto resize-none py-1.5')}
                />
            ) : (
                <input
                    id={id}
                    value={value}
                    placeholder={placeholder}
                    onChange={(event) => onChange(event.target.value)}
                    className={inputClassName}
                />
            )}
        </div>
    );
}

function SelectField<T extends string>({
    id,
    label,
    value,
    options,
    onChange,
}: {
    id: string;
    label: string;
    value: T;
    options: { value: T; label: string; color?: string }[];
    onChange: (value: T) => void;
}) {
    return (
        <div>
            <FieldLabel htmlFor={id}>{label}</FieldLabel>
            <Select value={value} onValueChange={(next) => onChange(next as T)}>
                <SelectTrigger id={id} className="h-8 w-full text-sm">
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    {options.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                            <span className="flex items-center gap-2">
                                {option.color && (
                                    <StatusDot color={option.color} />
                                )}
                                {option.label}
                            </span>
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
    );
}

function ReadOnlyStat({ label, value }: { label: string; value: string }) {
    return (
        <div className="rounded-md bg-muted/60 px-2.5 py-1.5">
            <div className="text-[11px] text-muted-foreground">{label}</div>
            <div className="text-sm font-medium tabular-nums">{value}</div>
        </div>
    );
}

function MachineStatusPicker({
    value,
    onChange,
}: {
    value: MachineStatus | null;
    onChange: (status: MachineStatus) => void;
}) {
    return (
        <div className="grid grid-cols-2 gap-1.5">
            {(Object.keys(MACHINE_STATUSES) as MachineStatus[]).map(
                (status) => {
                    const meta = MACHINE_STATUSES[status];
                    const active = value === status;

                    return (
                        <button
                            key={status}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onChange(status)}
                            className={cn(
                                'flex h-8 items-center gap-2 rounded-md border px-2.5 text-xs font-medium transition-colors hover:bg-accent',
                                active && 'border-transparent ring-2',
                            )}
                            style={
                                active
                                    ? {
                                          backgroundColor: `${meta.color}14`,
                                          ['--tw-ring-color' as string]:
                                              meta.color,
                                      }
                                    : undefined
                            }
                        >
                            <StatusDot color={meta.color} />
                            {meta.label}
                        </button>
                    );
                },
            )}
        </div>
    );
}

/* ------------------------------------------------------------------ */
/* Floor (nothing selected)                                            */
/* ------------------------------------------------------------------ */

async function saveFloor(patch: Partial<FloorMeta>): Promise<void> {
    const previous = editorStore.get().floor;
    editorStore.set({ floor: { ...previous, ...patch } });

    try {
        await requestJson(updateFloorRoute.url(previous.id), 'PATCH', patch);
    } catch (error) {
        editorStore.set({ floor: previous });
        toast.error('Could not update floor', {
            description: error instanceof Error ? error.message : undefined,
        });
    }
}

function FloorInspector() {
    const floor = useEditor((s) => s.floor);
    const zones = useEditor(selectSortedZones);
    const machines = useEditor(selectMachines);
    const [name, setName] = useState(floor.name);

    useEffect(() => setName(floor.name), [floor.name]);

    const zoneArea = zones.reduce(
        (sum, zone) => sum + zoneAreaSquareMetres(zone),
        0,
    );
    const floorArea = toMetres(floor.width) * toMetres(floor.height);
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

    const commitName = () => {
        const trimmed = name.trim();

        if (trimmed && trimmed !== floor.name) {
            void saveFloor({ name: trimmed });
        } else {
            setName(floor.name);
        }
    };

    return (
        <>
            <InspectorHeader
                icon={
                    <div className="flex size-9 items-center justify-center rounded-md border bg-muted/50 text-xs font-semibold text-muted-foreground">
                        {floor.level === 0 ? 'G' : `L${floor.level}`}
                    </div>
                }
                eyebrow="Floor"
                title={floor.name}
            />

            <PanelSection title="Properties">
                <div className="space-y-3">
                    <div>
                        <FieldLabel htmlFor="floor-name-input">Name</FieldLabel>
                        <input
                            id="floor-name-input"
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                            onBlur={commitName}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                    event.currentTarget.blur();
                                }
                            }}
                            className={inputClassName}
                        />
                    </div>
                    <div>
                        <FieldLabel>Dimensions</FieldLabel>
                        <div className="grid grid-cols-2 gap-2">
                            <NumberField
                                label="W"
                                suffix="m"
                                value={toMetres(floor.width)}
                                min={10}
                                max={2000}
                                precision={0}
                                onCommit={(value) =>
                                    void saveFloor({
                                        width: Math.round(toUnits(value)),
                                    })
                                }
                            />
                            <NumberField
                                label="D"
                                suffix="m"
                                value={toMetres(floor.height)}
                                min={10}
                                max={2000}
                                precision={0}
                                onCommit={(value) =>
                                    void saveFloor({
                                        height: Math.round(toUnits(value)),
                                    })
                                }
                            />
                        </div>
                    </div>
                </div>
            </PanelSection>

            <PanelSection title="Overview">
                <div className="grid grid-cols-2 gap-2">
                    <ReadOnlyStat label="Zones" value={String(zones.length)} />
                    <ReadOnlyStat
                        label="Machines"
                        value={String(machines.length)}
                    />
                    <ReadOnlyStat
                        label="Floor area"
                        value={`${Math.round(floorArea).toLocaleString()} m²`}
                    />
                    <ReadOnlyStat
                        label="Zoned"
                        value={`${floorArea > 0 ? Math.round((zoneArea / floorArea) * 100) : 0}%`}
                    />
                </div>
            </PanelSection>

            <PanelSection title="Equipment status">
                {machines.length > 0 && (
                    <div className="mb-3 flex h-2 overflow-hidden rounded-full bg-muted">
                        {(Object.keys(statusCounts) as MachineStatus[]).map(
                            (status) => (
                                <div
                                    key={status}
                                    style={{
                                        width: `${(statusCounts[status] / machines.length) * 100}%`,
                                        backgroundColor:
                                            MACHINE_STATUSES[status].color,
                                    }}
                                />
                            ),
                        )}
                    </div>
                )}
                <ul className="space-y-1.5">
                    {(Object.keys(statusCounts) as MachineStatus[]).map(
                        (status) => (
                            <li
                                key={status}
                                className="flex items-center gap-2 text-[13px]"
                            >
                                <StatusDot
                                    color={MACHINE_STATUSES[status].color}
                                />
                                <span className="flex-1">
                                    {MACHINE_STATUSES[status].label}
                                </span>
                                <span className="text-muted-foreground tabular-nums">
                                    {statusCounts[status]}
                                </span>
                            </li>
                        ),
                    )}
                </ul>
            </PanelSection>

            <PanelSection title="Zone status legend">
                <ul className="space-y-2 text-[13px]">
                    <LegendRow
                        swatch="bg-sky-500/20 border-sky-600"
                        label="Operational"
                    />
                    <LegendRow
                        swatch="border-dashed border-sky-600 bg-[repeating-linear-gradient(135deg,#0284c733_0_3px,transparent_3px_6px)]"
                        label="Restricted"
                    />
                    <LegendRow
                        swatch="border-dashed border-sky-600 bg-[repeating-linear-gradient(135deg,#f59e0b55_0_3px,transparent_3px_6px)]"
                        label="Under maintenance"
                    />
                    <LegendRow
                        swatch="border-dashed border-slate-400 bg-slate-400/10"
                        label="Inactive"
                    />
                </ul>
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                    Select a zone or machine on the canvas to edit it. Hold{' '}
                    <b>Space</b> and drag to pan, scroll to zoom.
                </p>
            </PanelSection>
        </>
    );
}

function LegendRow({ swatch, label }: { swatch: string; label: string }) {
    return (
        <li className="flex items-center gap-2.5">
            <span className={cn('h-3 w-5 rounded-[3px] border', swatch)} />
            {label}
        </li>
    );
}

/* ------------------------------------------------------------------ */
/* Zone                                                                */
/* ------------------------------------------------------------------ */

function ZoneInspector({ zone }: { zone: Zone }) {
    const activeVertex = useEditor((s) => s.activeVertex);
    const machines = useEditor(selectMachines);
    const zones = useEditor(selectSortedZones);
    const bounds = pointsBounds(zone.points);
    const isRect = zone.shape === 'rect';
    const locked = zone.locked;

    const machinesInside = useMemo(
        () =>
            machines.filter(
                (machine) =>
                    zoneAtPoint({ x: machine.x, y: machine.y }, zones)?.id ===
                    zone.id,
            ),
        [machines, zones, zone.id],
    );

    const resize = (width: number | null, height: number | null) => {
        if (isRect) {
            updateZone(zone.id, {
                points: rectPoints(
                    width ?? bounds.width,
                    height ?? bounds.height,
                ),
            });

            return;
        }

        const scaleX =
            width === null || bounds.width === 0 ? 1 : width / bounds.width;
        const scaleY =
            height === null || bounds.height === 0 ? 1 : height / bounds.height;
        updateZone(zone.id, {
            points: zone.points.map((value, index) =>
                roundTo(index % 2 === 0 ? value * scaleX : value * scaleY),
            ),
        });
    };

    const moveVertex = (axis: 0 | 1, worldValue: number) => {
        if (activeVertex === null) {
            return;
        }

        const points = [...zone.points];
        points[activeVertex * 2 + axis] = roundTo(
            worldValue - (axis === 0 ? zone.x : zone.y),
        );
        updateZone(zone.id, { points });
    };

    const vertexIsValid =
        activeVertex !== null && activeVertex * 2 < zone.points.length;

    return (
        <>
            <InspectorHeader
                icon={
                    <div
                        className="size-9 shrink-0 rounded-md border-2"
                        style={{
                            borderColor: zone.color,
                            backgroundColor: `${zone.color}22`,
                        }}
                    />
                }
                eyebrow={`${isRect ? 'Rectangle' : 'Polygon'} zone`}
                title={zone.name}
            />

            <PanelSection
                title="Properties"
                action={
                    <button
                        type="button"
                        onClick={() => updateZone(zone.id, { locked: !locked })}
                        className={cn(
                            'inline-flex h-5 items-center gap-1 rounded px-1.5 text-[11px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground',
                            locked && 'text-amber-600 dark:text-amber-400',
                        )}
                    >
                        {locked ? (
                            <Lock className="size-3" />
                        ) : (
                            <Unlock className="size-3" />
                        )}
                        {locked ? 'Locked' : 'Lock'}
                    </button>
                }
            >
                <div className="space-y-3">
                    <TextField
                        id="zone-name"
                        label="Name"
                        value={zone.name}
                        onChange={(name) =>
                            updateZone(
                                zone.id,
                                { name },
                                `zone-name:${zone.id}`,
                            )
                        }
                    />
                    <SelectField<ZoneType>
                        id="zone-type"
                        label="Type"
                        value={zone.type}
                        options={(Object.keys(ZONE_TYPES) as ZoneType[]).map(
                            (type) => ({
                                value: type,
                                label: ZONE_TYPES[type].label,
                                color: ZONE_TYPES[type].color,
                            }),
                        )}
                        onChange={(type) => {
                            // Follow the type's colour unless the user picked a custom one.
                            const usesTypeColor =
                                zone.color === ZONE_TYPES[zone.type].color;
                            updateZone(zone.id, {
                                type,
                                ...(usesTypeColor
                                    ? { color: ZONE_TYPES[type].color }
                                    : {}),
                            });
                        }}
                    />
                    <SelectField<ZoneStatus>
                        id="zone-status"
                        label="Status"
                        value={zone.status}
                        options={(
                            Object.keys(ZONE_STATUSES) as ZoneStatus[]
                        ).map((status) => ({
                            value: status,
                            label: ZONE_STATUSES[status].label,
                        }))}
                        onChange={(status) => updateZone(zone.id, { status })}
                    />
                    <div>
                        <FieldLabel>Colour</FieldLabel>
                        <div className="flex flex-wrap gap-1.5">
                            {ZONE_COLOR_SWATCHES.map((color) => (
                                <button
                                    key={color}
                                    type="button"
                                    aria-label={`Colour ${color}`}
                                    onClick={() =>
                                        updateZone(zone.id, { color })
                                    }
                                    className={cn(
                                        'size-5 rounded-full ring-offset-2 ring-offset-background transition-transform hover:scale-110',
                                        zone.color.toLowerCase() === color &&
                                            'ring-2 ring-foreground/60',
                                    )}
                                    style={{ backgroundColor: color }}
                                />
                            ))}
                            <label
                                className="relative size-5 cursor-pointer overflow-hidden rounded-full border bg-[conic-gradient(red,yellow,lime,aqua,blue,magenta,red)]"
                                title="Custom colour"
                            >
                                <input
                                    type="color"
                                    value={zone.color}
                                    onChange={(event) =>
                                        updateZone(
                                            zone.id,
                                            { color: event.target.value },
                                            `zone-color:${zone.id}`,
                                        )
                                    }
                                    className="absolute inset-0 cursor-pointer opacity-0"
                                />
                            </label>
                        </div>
                    </div>
                </div>
            </PanelSection>

            <PanelSection title="Geometry">
                <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                        <NumberField
                            label="X"
                            suffix="m"
                            value={toMetres(zone.x + bounds.x)}
                            step={0.1}
                            disabled={locked}
                            onCommit={(value) =>
                                updateZone(zone.id, {
                                    x: toUnits(value) - bounds.x,
                                })
                            }
                        />
                        <NumberField
                            label="Y"
                            suffix="m"
                            value={toMetres(zone.y + bounds.y)}
                            step={0.1}
                            disabled={locked}
                            onCommit={(value) =>
                                updateZone(zone.id, {
                                    y: toUnits(value) - bounds.y,
                                })
                            }
                        />
                        <NumberField
                            label="W"
                            suffix="m"
                            value={toMetres(bounds.width)}
                            min={1}
                            step={0.5}
                            disabled={locked}
                            onCommit={(value) => resize(toUnits(value), null)}
                        />
                        <NumberField
                            label="H"
                            suffix="m"
                            value={toMetres(bounds.height)}
                            min={1}
                            step={0.5}
                            disabled={locked}
                            onCommit={(value) => resize(null, toUnits(value))}
                        />
                    </div>

                    {!isRect && (
                        <div className="rounded-md border border-dashed p-2.5">
                            <div className="mb-2 flex items-center justify-between text-xs">
                                <span className="font-medium">
                                    {vertexIsValid
                                        ? `Point ${activeVertex + 1}`
                                        : 'Points'}
                                </span>
                                <span className="text-muted-foreground">
                                    {zone.points.length / 2} vertices
                                </span>
                            </div>
                            {vertexIsValid ? (
                                <div className="grid grid-cols-2 gap-2">
                                    <NumberField
                                        label="X"
                                        suffix="m"
                                        step={0.1}
                                        value={toMetres(
                                            zone.x +
                                                zone.points[activeVertex * 2],
                                        )}
                                        onCommit={(value) =>
                                            moveVertex(0, toUnits(value))
                                        }
                                    />
                                    <NumberField
                                        label="Y"
                                        suffix="m"
                                        step={0.1}
                                        value={toMetres(
                                            zone.y +
                                                zone.points[
                                                    activeVertex * 2 + 1
                                                ],
                                        )}
                                        onCommit={(value) =>
                                            moveVertex(1, toUnits(value))
                                        }
                                    />
                                </div>
                            ) : (
                                <p className="text-xs leading-relaxed text-muted-foreground">
                                    Drag a point to reshape. Drag a ◆ midpoint
                                    to add a point, double-click a point or
                                    press Delete to remove it.
                                </p>
                            )}
                        </div>
                    )}

                    <div className="grid grid-cols-2 gap-2 pt-1">
                        <ReadOnlyStat
                            label="Area"
                            value={`${Math.round(polygonArea(zone.points) / UNITS_PER_METRE ** 2).toLocaleString()} m²`}
                        />
                        <ReadOnlyStat
                            label="Perimeter"
                            value={`${toMetres(polygonPerimeter(zone.points)).toFixed(1)} m`}
                        />
                    </div>
                </div>
            </PanelSection>

            <PanelSection title={`Equipment (${machinesInside.length})`}>
                {machinesInside.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                        No machines placed in this zone.
                    </p>
                ) : (
                    <ul className="-mx-1.5 space-y-px">
                        {machinesInside.map((machine) => (
                            <li key={machine.id}>
                                <button
                                    type="button"
                                    onClick={() => setSelection([machine.id])}
                                    className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-[13px] hover:bg-accent"
                                >
                                    <StatusDot
                                        color={
                                            MACHINE_STATUSES[machine.status]
                                                .color
                                        }
                                    />
                                    <span className="min-w-0 flex-1 truncate">
                                        {machine.name}
                                    </span>
                                    <span className="text-[11px] text-muted-foreground tabular-nums">
                                        {machine.code}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </PanelSection>

            <PanelSection title="Notes">
                <TextField
                    id="zone-notes"
                    label="Notes"
                    value={zone.notes ?? ''}
                    placeholder="Access rules, hazards, shift info…"
                    multiline
                    onChange={(notes) =>
                        updateZone(
                            zone.id,
                            { notes: notes === '' ? null : notes },
                            `zone-notes:${zone.id}`,
                        )
                    }
                />
            </PanelSection>

            <PanelSection title="Actions">
                <div className="grid grid-cols-2 gap-1.5">
                    <ActionButton
                        icon={<ArrowUpToLine />}
                        onClick={() => reorderZone(zone.id, 'front')}
                    >
                        Bring to front
                    </ActionButton>
                    <ActionButton
                        icon={<ArrowDownToLine />}
                        onClick={() => reorderZone(zone.id, 'back')}
                    >
                        Send to back
                    </ActionButton>
                    <ActionButton icon={<Copy />} onClick={duplicateSelection}>
                        Duplicate
                    </ActionButton>
                    <ActionButton icon={<Crosshair />} onClick={focusSelection}>
                        Zoom to
                    </ActionButton>
                    {isRect && (
                        <ActionButton
                            icon={<Hexagon />}
                            onClick={() => convertZoneToPolygon(zone.id)}
                            disabled={locked}
                        >
                            To polygon
                        </ActionButton>
                    )}
                    <ActionButton
                        icon={<Trash2 />}
                        onClick={deleteSelection}
                        destructive
                        disabled={locked}
                    >
                        Delete
                    </ActionButton>
                </div>
            </PanelSection>
        </>
    );
}

/* ------------------------------------------------------------------ */
/* Machine                                                             */
/* ------------------------------------------------------------------ */

function MachineInspector({ machine }: { machine: Machine }) {
    const zones = useEditor(selectSortedZones);
    const location = zoneAtPoint({ x: machine.x, y: machine.y }, zones);
    const status = MACHINE_STATUSES[machine.status];

    return (
        <>
            <InspectorHeader
                icon={
                    <div
                        className="relative flex size-9 shrink-0 items-center justify-center rounded-md border bg-background text-[9px] font-bold tracking-tight"
                        style={{ borderColor: status.color }}
                    >
                        {MACHINE_TYPES[machine.type].abbreviation}
                        <StatusDot
                            color={status.color}
                            className="absolute -top-1 -right-1 size-2.5 ring-2 ring-background"
                        />
                    </div>
                }
                eyebrow={`${MACHINE_TYPES[machine.type].label} · ${machine.code}`}
                title={machine.name}
            />

            <PanelSection title="Operational status">
                <MachineStatusPicker
                    value={machine.status}
                    onChange={(next) =>
                        updateMachine(machine.id, { status: next })
                    }
                />
                <div className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <MapPin className="size-3.5" />
                    {location ? (
                        <span>
                            Located in{' '}
                            <span className="font-medium text-foreground">
                                {location.name}
                            </span>
                        </span>
                    ) : (
                        <span>Not inside any zone</span>
                    )}
                </div>
            </PanelSection>

            <PanelSection title="Properties">
                <div className="space-y-3">
                    <TextField
                        id="machine-name"
                        label="Name"
                        value={machine.name}
                        onChange={(name) =>
                            updateMachine(
                                machine.id,
                                { name },
                                `machine-name:${machine.id}`,
                            )
                        }
                    />
                    <TextField
                        id="machine-code"
                        label="Asset code"
                        value={machine.code}
                        onChange={(code) =>
                            updateMachine(
                                machine.id,
                                { code: code.toUpperCase().slice(0, 32) },
                                `machine-code:${machine.id}`,
                            )
                        }
                    />
                    <SelectField<MachineType>
                        id="machine-type"
                        label="Type"
                        value={machine.type}
                        options={(
                            Object.keys(MACHINE_TYPES) as MachineType[]
                        ).map((type) => ({
                            value: type,
                            label: MACHINE_TYPES[type].label,
                        }))}
                        onChange={(type) => updateMachine(machine.id, { type })}
                    />
                </div>
            </PanelSection>

            <PanelSection title="Placement">
                <div className="grid grid-cols-2 gap-2">
                    <NumberField
                        label="X"
                        suffix="m"
                        step={0.1}
                        value={toMetres(machine.x)}
                        onCommit={(value) =>
                            updateMachine(machine.id, { x: toUnits(value) })
                        }
                    />
                    <NumberField
                        label="Y"
                        suffix="m"
                        step={0.1}
                        value={toMetres(machine.y)}
                        onCommit={(value) =>
                            updateMachine(machine.id, { y: toUnits(value) })
                        }
                    />
                    <NumberField
                        label="W"
                        suffix="m"
                        step={0.1}
                        min={0.5}
                        value={toMetres(machine.width)}
                        onCommit={(value) =>
                            updateMachine(machine.id, { width: toUnits(value) })
                        }
                    />
                    <NumberField
                        label="D"
                        suffix="m"
                        step={0.1}
                        min={0.5}
                        value={toMetres(machine.height)}
                        onCommit={(value) =>
                            updateMachine(machine.id, {
                                height: toUnits(value),
                            })
                        }
                    />
                    <NumberField
                        label="R"
                        suffix="°"
                        step={15}
                        min={-180}
                        max={180}
                        precision={1}
                        value={machine.rotation}
                        onCommit={(value) =>
                            updateMachine(machine.id, { rotation: value })
                        }
                    />
                    <button
                        type="button"
                        onClick={() => {
                            const next = machine.rotation + 90;
                            updateMachine(machine.id, {
                                rotation: next > 180 ? next - 360 : next,
                            });
                        }}
                        className="flex h-8 items-center justify-center gap-1.5 rounded-md border text-xs font-medium shadow-xs hover:bg-accent"
                    >
                        <RotateCw className="size-3.5 text-muted-foreground" />{' '}
                        Rotate 90°
                    </button>
                </div>
            </PanelSection>

            <PanelSection title="Actions">
                <div className="grid grid-cols-2 gap-1.5">
                    <ActionButton icon={<Copy />} onClick={duplicateSelection}>
                        Duplicate
                    </ActionButton>
                    <ActionButton icon={<Crosshair />} onClick={focusSelection}>
                        Zoom to
                    </ActionButton>
                    <ActionButton
                        icon={<Trash2 />}
                        onClick={deleteSelection}
                        destructive
                    >
                        Delete
                    </ActionButton>
                </div>
            </PanelSection>
        </>
    );
}

/* ------------------------------------------------------------------ */
/* Multiple selection                                                  */
/* ------------------------------------------------------------------ */

function MultiInspector() {
    const selection = useEditor((s) => s.selection);
    const doc = useEditor((s) => s.doc);
    const zoneCount = selection.filter((id) => id in doc.zones).length;
    const selectedMachines = selection
        .map((id) => doc.machines[id])
        .filter((machine): machine is Machine => machine !== undefined);
    const sharedStatus =
        selectedMachines.length > 0 &&
        selectedMachines.every(
            (machine) => machine.status === selectedMachines[0].status,
        )
            ? selectedMachines[0].status
            : null;

    return (
        <>
            <InspectorHeader
                icon={
                    <div className="flex size-9 items-center justify-center rounded-md border bg-sky-500/10 text-sm font-semibold text-sky-700 tabular-nums dark:text-sky-300">
                        {selection.length}
                    </div>
                }
                eyebrow="Multiple selection"
                title={[
                    zoneCount > 0
                        ? `${zoneCount} zone${zoneCount === 1 ? '' : 's'}`
                        : null,
                    selectedMachines.length > 0
                        ? `${selectedMachines.length} machine${selectedMachines.length === 1 ? '' : 's'}`
                        : null,
                ]
                    .filter(Boolean)
                    .join(' · ')}
            />

            {selectedMachines.length > 0 && (
                <PanelSection title="Set machine status">
                    <MachineStatusPicker
                        value={sharedStatus}
                        onChange={(status) =>
                            updateSelectedMachines({ status })
                        }
                    />
                </PanelSection>
            )}

            <PanelSection title="Actions">
                <div className="grid grid-cols-2 gap-1.5">
                    <ActionButton icon={<Copy />} onClick={duplicateSelection}>
                        Duplicate
                    </ActionButton>
                    <ActionButton icon={<Crosshair />} onClick={focusSelection}>
                        Zoom to
                    </ActionButton>
                    <ActionButton
                        icon={<Trash2 />}
                        onClick={deleteSelection}
                        destructive
                    >
                        Delete all
                    </ActionButton>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                    Drag any selected item to move the group. Arrow keys nudge
                    by 10 cm, Shift + arrow by 1 m.
                </p>
            </PanelSection>
        </>
    );
}
