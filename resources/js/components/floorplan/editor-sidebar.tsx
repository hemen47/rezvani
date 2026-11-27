import { Form, router } from '@inertiajs/react';
import {
    Box,
    ChevronRight,
    Eye,
    EyeOff,
    Factory as FactoryIcon,
    Layers,
    Lock,
    Plus,
    Search,
    Tag,
    X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
    FieldLabel,
    PanelSection,
    StatusDot,
    inputClassName,
} from '@/components/floorplan/editor-controls';
import InputError from '@/components/input-error';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { MACHINE_STATUSES, UNITS_PER_METRE } from '@/lib/floorplan/constants';
import { zoneAtPoint } from '@/lib/floorplan/geometry';
import type { LayerVisibility } from '@/lib/floorplan/store';
import {
    editorStore,
    selectMachines,
    selectSortedZones,
    setSelection,
    toggleSelection,
    useEditor,
} from '@/lib/floorplan/store';
import { flush, hasPendingChanges } from '@/lib/floorplan/sync';
import { focusSelection } from '@/lib/floorplan/viewport';
import { cn } from '@/lib/utils';
import { show as showFloor, store as storeFloor } from '@/routes/floors';
import type { Facility, FloorSummary, Machine, Zone } from '@/types/floorplan';

type EditorSidebarProps = {
    facility: Facility;
    floors: FloorSummary[];
};

export function EditorSidebar({ facility, floors }: EditorSidebarProps) {
    return (
        <aside className="flex w-64 shrink-0 flex-col overflow-hidden border-r bg-background">
            <div className="flex items-start gap-2.5 border-b px-4 py-3.5">
                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border bg-muted/50 text-muted-foreground">
                    <FactoryIcon className="size-4" />
                </div>
                <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">
                        {facility.name}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                        {facility.code}
                        {facility.location ? ` · ${facility.location}` : ''}
                    </div>
                </div>
            </div>

            <FloorList facility={facility} floors={floors} />
            <LayerToggles />
            <ObjectExplorer />
        </aside>
    );
}

function FloorList({ facility, floors }: EditorSidebarProps) {
    const currentFloorId = useEditor((s) => s.floor.id);
    const [dialogOpen, setDialogOpen] = useState(false);

    const openFloor = async (id: number) => {
        if (id === currentFloorId) {
            return;
        }

        await flush();

        if (hasPendingChanges()) {
            toast.error('Changes are still unsaved', {
                description:
                    'Reconnect to save your edits before switching floors.',
            });

            return;
        }

        router.visit(showFloor.url(id));
    };

    return (
        <PanelSection
            title="Floors"
            action={
                <button
                    type="button"
                    onClick={() => setDialogOpen(true)}
                    className="inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                    aria-label="Add floor"
                >
                    <Plus className="size-3.5" />
                </button>
            }
        >
            <ul className="-mx-1.5 space-y-0.5">
                {[...floors].reverse().map((floor) => {
                    const active = floor.id === currentFloorId;

                    return (
                        <li key={floor.id}>
                            <button
                                type="button"
                                onClick={() => void openFloor(floor.id)}
                                className={cn(
                                    'flex w-full items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-accent',
                                    active && 'bg-accent',
                                )}
                            >
                                <span
                                    className={cn(
                                        'flex size-6 shrink-0 items-center justify-center rounded border text-[10px] font-semibold tabular-nums',
                                        active
                                            ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                                            : 'text-muted-foreground',
                                    )}
                                >
                                    {floor.level === 0
                                        ? 'G'
                                        : `L${floor.level}`}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[13px] font-medium">
                                        {floor.name}
                                    </span>
                                    <span className="block text-[11px] text-muted-foreground">
                                        {floor.zones_count} zones ·{' '}
                                        {floor.machines_count} machines
                                    </span>
                                </span>
                            </button>
                        </li>
                    );
                })}
            </ul>

            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent className="sm:max-w-sm">
                    <DialogHeader>
                        <DialogTitle>Add floor</DialogTitle>
                        <DialogDescription>
                            The new floor is added above the current top floor
                            of {facility.name}.
                        </DialogDescription>
                    </DialogHeader>
                    <Form
                        {...storeFloor.form(facility.id)}
                        transform={(data) => ({
                            name: data.name,
                            width: Math.round(
                                Number(data.width) * UNITS_PER_METRE,
                            ),
                            height: Math.round(
                                Number(data.height) * UNITS_PER_METRE,
                            ),
                        })}
                        onBefore={() => {
                            void flush();
                        }}
                        onSuccess={() => setDialogOpen(false)}
                        className="space-y-4"
                    >
                        {({ errors, processing }) => (
                            <>
                                <div>
                                    <FieldLabel htmlFor="floor-name">
                                        Name
                                    </FieldLabel>
                                    <input
                                        id="floor-name"
                                        name="name"
                                        required
                                        defaultValue={`Level ${floors.length}`}
                                        className={inputClassName}
                                    />
                                    <InputError
                                        message={errors.name}
                                        className="mt-1 text-xs"
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <FieldLabel htmlFor="floor-width">
                                            Width (m)
                                        </FieldLabel>
                                        <input
                                            id="floor-width"
                                            name="width"
                                            type="number"
                                            min={10}
                                            max={2000}
                                            required
                                            defaultValue={100}
                                            className={inputClassName}
                                        />
                                        <InputError
                                            message={errors.width}
                                            className="mt-1 text-xs"
                                        />
                                    </div>
                                    <div>
                                        <FieldLabel htmlFor="floor-height">
                                            Depth (m)
                                        </FieldLabel>
                                        <input
                                            id="floor-height"
                                            name="height"
                                            type="number"
                                            min={10}
                                            max={2000}
                                            required
                                            defaultValue={60}
                                            className={inputClassName}
                                        />
                                        <InputError
                                            message={errors.height}
                                            className="mt-1 text-xs"
                                        />
                                    </div>
                                </div>
                                <DialogFooter>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => setDialogOpen(false)}
                                    >
                                        Cancel
                                    </Button>
                                    <Button type="submit" disabled={processing}>
                                        {processing
                                            ? 'Creating…'
                                            : 'Create floor'}
                                    </Button>
                                </DialogFooter>
                            </>
                        )}
                    </Form>
                </DialogContent>
            </Dialog>
        </PanelSection>
    );
}

const LAYER_LABELS: {
    key: keyof LayerVisibility;
    label: string;
    shortcut: string;
}[] = [
    { key: 'zones', label: 'Zones', shortcut: '' },
    { key: 'machines', label: 'Machines', shortcut: '' },
    { key: 'labels', label: 'Labels', shortcut: 'L' },
    { key: 'grid', label: 'Grid', shortcut: 'G' },
];

function LayerToggles() {
    const layers = useEditor((s) => s.layers);

    return (
        <PanelSection title="Layers">
            <ul className="-mx-1.5 grid grid-cols-2 gap-0.5">
                {LAYER_LABELS.map(({ key, label }) => {
                    const visible = layers[key];

                    return (
                        <li key={key}>
                            <button
                                type="button"
                                aria-pressed={visible}
                                onClick={() =>
                                    editorStore.set((s) => ({
                                        layers: {
                                            ...s.layers,
                                            [key]: !s.layers[key],
                                        },
                                    }))
                                }
                                className={cn(
                                    'flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-[13px] transition-colors hover:bg-accent',
                                    !visible && 'text-muted-foreground',
                                )}
                            >
                                {visible ? (
                                    <Eye className="size-3.5 text-muted-foreground" />
                                ) : (
                                    <EyeOff className="size-3.5" />
                                )}
                                {label}
                            </button>
                        </li>
                    );
                })}
            </ul>
        </PanelSection>
    );
}

/** Map each machine to the top-most zone containing its centre. */
function useMachinesByZone(zones: Zone[], machines: Machine[]) {
    return useMemo(() => {
        const byZone = new Map<string, Machine[]>();
        const unassigned: Machine[] = [];

        for (const machine of machines) {
            const zone = zoneAtPoint({ x: machine.x, y: machine.y }, zones);

            if (zone) {
                const list = byZone.get(zone.id) ?? [];
                list.push(machine);
                byZone.set(zone.id, list);
            } else {
                unassigned.push(machine);
            }
        }

        return { byZone, unassigned };
    }, [zones, machines]);
}

function ObjectExplorer() {
    const zones = useEditor(selectSortedZones);
    const machines = useEditor(selectMachines);
    const selection = useEditor((s) => s.selection);
    const [query, setQuery] = useState('');
    const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
    const { byZone, unassigned } = useMachinesByZone(zones, machines);
    const listRef = useRef<HTMLDivElement>(null);

    const selectedSet = useMemo(() => new Set(selection), [selection]);
    const normalizedQuery = query.trim().toLowerCase();
    const matches = (text: string) =>
        text.toLowerCase().includes(normalizedQuery);
    const machineMatches = (machine: Machine) =>
        normalizedQuery === '' ||
        matches(machine.name) ||
        matches(machine.code);

    // Keep the selected row visible when selection changes from the canvas.
    useEffect(() => {
        if (selection.length !== 1) {
            return;
        }

        listRef.current
            ?.querySelector(`[data-id="${selection[0]}"]`)
            ?.scrollIntoView({ block: 'nearest' });
    }, [selection]);

    const handleSelect = (id: string, additive: boolean) => {
        if (additive) {
            toggleSelection(id);
        } else {
            setSelection([id]);
        }
    };

    const toggleCollapsed = (id: string) =>
        setCollapsed((current) => {
            const next = new Set(current);

            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }

            return next;
        });

    const topFirstZones = [...zones].reverse();
    const visibleZones = topFirstZones.filter(
        (zone) =>
            normalizedQuery === '' ||
            matches(zone.name) ||
            (byZone.get(zone.id) ?? []).some(machineMatches),
    );
    const visibleUnassigned = unassigned.filter(machineMatches);

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <div className="px-4 pt-3.5 pb-2">
                <div className="mb-2.5 flex h-5 items-center justify-between">
                    <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                        Objects
                    </h3>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                        {zones.length} · {machines.length}
                    </span>
                </div>
                <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    <input
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Search zones & machines"
                        aria-label="Search zones and machines"
                        className={cn(inputClassName, 'h-7 pr-7 pl-7 text-xs')}
                    />
                    {query && (
                        <button
                            type="button"
                            onClick={() => setQuery('')}
                            aria-label="Clear search"
                            className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                        >
                            <X className="size-3" />
                        </button>
                    )}
                </div>
            </div>

            <div
                ref={listRef}
                className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3"
            >
                {visibleZones.length === 0 &&
                    visibleUnassigned.length === 0 && (
                        <div className="px-2 py-8 text-center text-xs text-muted-foreground">
                            {normalizedQuery
                                ? 'No objects match your search.'
                                : 'No zones or machines on this floor yet.'}
                        </div>
                    )}

                <ul className="space-y-px">
                    {visibleZones.map((zone) => {
                        const zoneMachines = (byZone.get(zone.id) ?? []).filter(
                            machineMatches,
                        );
                        const isCollapsed =
                            collapsed.has(zone.id) && normalizedQuery === '';

                        return (
                            <li key={zone.id}>
                                <ExplorerRow
                                    id={zone.id}
                                    selected={selectedSet.has(zone.id)}
                                    onSelect={handleSelect}
                                    leading={
                                        <button
                                            type="button"
                                            aria-label={
                                                isCollapsed
                                                    ? 'Expand'
                                                    : 'Collapse'
                                            }
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                toggleCollapsed(zone.id);
                                            }}
                                            className={cn(
                                                'flex size-4 items-center justify-center rounded text-muted-foreground hover:text-foreground',
                                                zoneMachines.length === 0 &&
                                                    'invisible',
                                            )}
                                        >
                                            <ChevronRight
                                                className={cn(
                                                    'size-3 transition-transform',
                                                    !isCollapsed && 'rotate-90',
                                                )}
                                            />
                                        </button>
                                    }
                                    icon={
                                        <span
                                            className="size-3 shrink-0 rounded-[3px] border"
                                            style={{
                                                backgroundColor: `${zone.color}33`,
                                                borderColor: zone.color,
                                            }}
                                        />
                                    }
                                    label={zone.name}
                                    trailing={
                                        <>
                                            {zone.locked && (
                                                <Lock className="size-3 text-muted-foreground" />
                                            )}
                                            {zoneMachines.length > 0 && (
                                                <span className="text-[11px] text-muted-foreground tabular-nums">
                                                    {zoneMachines.length}
                                                </span>
                                            )}
                                        </>
                                    }
                                />
                                {!isCollapsed && zoneMachines.length > 0 && (
                                    <ul className="space-y-px">
                                        {zoneMachines.map((machine) => (
                                            <li key={machine.id}>
                                                <MachineRow
                                                    machine={machine}
                                                    selected={selectedSet.has(
                                                        machine.id,
                                                    )}
                                                    onSelect={handleSelect}
                                                />
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </li>
                        );
                    })}
                </ul>

                {visibleUnassigned.length > 0 && (
                    <div className="mt-3">
                        <div className="flex items-center gap-1.5 px-2 pb-1 text-[11px] font-medium text-muted-foreground">
                            <Box className="size-3" /> Outside zones
                        </div>
                        <ul className="space-y-px">
                            {visibleUnassigned.map((machine) => (
                                <li key={machine.id}>
                                    <MachineRow
                                        machine={machine}
                                        selected={selectedSet.has(machine.id)}
                                        onSelect={handleSelect}
                                        flat
                                    />
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </div>
            <div className="flex items-center gap-1.5 border-t px-4 py-2 text-[11px] text-muted-foreground">
                <Layers className="size-3" /> Double-click an item to zoom to it
            </div>
        </div>
    );
}

function MachineRow({
    machine,
    selected,
    onSelect,
    flat = false,
}: {
    machine: Machine;
    selected: boolean;
    onSelect: (id: string, additive: boolean) => void;
    flat?: boolean;
}) {
    return (
        <ExplorerRow
            id={machine.id}
            selected={selected}
            onSelect={onSelect}
            indent={!flat}
            icon={<StatusDot color={MACHINE_STATUSES[machine.status].color} />}
            label={machine.name}
            trailing={
                <span className="flex items-center gap-0.5 text-[10px] text-muted-foreground tabular-nums">
                    <Tag className="size-2.5" />
                    {machine.code}
                </span>
            }
        />
    );
}

function ExplorerRow({
    id,
    selected,
    onSelect,
    leading,
    icon,
    label,
    trailing,
    indent = false,
}: {
    id: string;
    selected: boolean;
    onSelect: (id: string, additive: boolean) => void;
    leading?: ReactNode;
    icon: ReactNode;
    label: string;
    trailing?: ReactNode;
    indent?: boolean;
}) {
    const isHovered = useEditor((s) => s.hoverId === id);

    return (
        <div
            role="button"
            tabIndex={0}
            data-id={id}
            aria-selected={selected}
            onClick={(event) =>
                onSelect(id, event.shiftKey || event.metaKey || event.ctrlKey)
            }
            onDoubleClick={() => {
                setSelection([id]);
                focusSelection();
            }}
            onKeyDown={(event) => {
                if (event.key === 'Enter') {
                    onSelect(id, false);
                }
            }}
            onMouseEnter={() => editorStore.set({ hoverId: id })}
            onMouseLeave={() => {
                if (editorStore.get().hoverId === id) {
                    editorStore.set({ hoverId: null });
                }
            }}
            className={cn(
                'group flex h-7 cursor-default items-center gap-1.5 rounded-md pr-2 text-[13px] outline-none select-none focus-visible:ring-2 focus-visible:ring-sky-500/40',
                indent ? 'pl-7' : 'pl-1',
                selected
                    ? 'bg-sky-500/12 text-sky-900 dark:text-sky-100'
                    : isHovered
                      ? 'bg-accent'
                      : 'hover:bg-accent',
            )}
        >
            {leading}
            {icon}
            <span className="min-w-0 flex-1 truncate">{label}</span>
            {trailing}
        </div>
    );
}
