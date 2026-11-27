import {
    ChevronDown,
    Cloud,
    CloudAlert,
    Copy,
    Grid3x3,
    Hand,
    Hexagon,
    Keyboard,
    Loader2,
    Magnet,
    Maximize,
    Minus,
    Moon,
    MousePointer2,
    Plus,
    Redo2,
    Square,
    Sun,
    Trash2,
    Undo2,
    Cog,
} from 'lucide-react';
import { ToolButton } from '@/components/floorplan/editor-controls';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuSeparator,
    DropdownMenuShortcut,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAppearance } from '@/hooks/use-appearance';
import { MACHINE_TYPES } from '@/lib/floorplan/constants';
import {
    deleteSelection,
    duplicateSelection,
    editorStore,
    redo,
    setTool,
    undo,
    useEditor,
} from '@/lib/floorplan/store';
import { flush } from '@/lib/floorplan/sync';
import { fitToFloor, zoomBy, zoomTo } from '@/lib/floorplan/viewport';
import { cn } from '@/lib/utils';
import type { MachineType } from '@/types/floorplan';

function Divider() {
    return <div className="mx-1.5 h-5 w-px bg-border" aria-hidden />;
}

export function EditorToolbar({
    onShowShortcuts,
}: {
    onShowShortcuts: () => void;
}) {
    const tool = useEditor((s) => s.tool);
    const machineType = useEditor((s) => s.machineType);
    const canUndo = useEditor((s) => s.past.length > 0);
    const canRedo = useEditor((s) => s.future.length > 0);
    const hasSelection = useEditor((s) => s.selection.length > 0);
    const showGrid = useEditor((s) => s.layers.grid);
    const snap = useEditor((s) => s.snap);
    const scale = useEditor((s) => s.viewport.scale);
    const { resolvedAppearance, updateAppearance } = useAppearance();

    return (
        <header className="relative z-20 flex h-12 shrink-0 items-center gap-0.5 border-b bg-background px-2">
            <div className="flex items-center gap-2.5 pr-3 pl-1.5">
                <div className="flex size-7 items-center justify-center rounded-md bg-zinc-900 text-white shadow-sm dark:bg-white dark:text-zinc-900">
                    <Cog className="size-4" strokeWidth={2.25} />
                </div>
                <div className="hidden leading-tight sm:block">
                    <div className="text-sm font-semibold tracking-tight">
                        Rezvani
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                        Floorplan Studio
                    </div>
                </div>
            </div>

            <Divider />

            <div
                role="toolbar"
                aria-label="Tools"
                className="flex items-center gap-0.5"
            >
                <ToolButton
                    label="Select"
                    shortcut="V"
                    active={tool === 'select'}
                    onClick={() => setTool('select')}
                >
                    <MousePointer2 />
                </ToolButton>
                <ToolButton
                    label="Pan"
                    shortcut="H"
                    active={tool === 'pan'}
                    onClick={() => setTool('pan')}
                >
                    <Hand />
                </ToolButton>

                <Divider />

                <ToolButton
                    label="Rectangle zone"
                    shortcut="R"
                    active={tool === 'rect'}
                    onClick={() => setTool('rect')}
                >
                    <Square />
                </ToolButton>
                <ToolButton
                    label="Polygon zone"
                    shortcut="P"
                    active={tool === 'polygon'}
                    onClick={() => setTool('polygon')}
                >
                    <Hexagon />
                </ToolButton>

                <div
                    className={cn(
                        'flex items-center rounded-md',
                        tool === 'machine' && 'bg-sky-500/12',
                    )}
                >
                    <ToolButton
                        label={`Place ${MACHINE_TYPES[machineType].label}`}
                        shortcut="M"
                        active={tool === 'machine'}
                        onClick={() => setTool('machine')}
                        className="w-auto gap-1.5 px-2 text-xs font-medium"
                    >
                        <Plus />
                        <span className="hidden lg:inline">
                            {MACHINE_TYPES[machineType].label}
                        </span>
                    </ToolButton>
                    <DropdownMenu>
                        <DropdownMenuTrigger
                            aria-label="Choose machine type"
                            className="inline-flex h-8 w-5 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground"
                        >
                            <ChevronDown className="size-3.5" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-52">
                            <DropdownMenuLabel className="text-xs text-muted-foreground">
                                Equipment type
                            </DropdownMenuLabel>
                            <DropdownMenuRadioGroup
                                value={machineType}
                                onValueChange={(value) => {
                                    editorStore.set({
                                        machineType: value as MachineType,
                                    });
                                    setTool('machine');
                                }}
                            >
                                {(
                                    Object.keys(MACHINE_TYPES) as MachineType[]
                                ).map((type) => (
                                    <DropdownMenuRadioItem
                                        key={type}
                                        value={type}
                                    >
                                        {MACHINE_TYPES[type].label}
                                        <span className="ml-auto text-[10px] text-muted-foreground">
                                            {MACHINE_TYPES[type].codePrefix}
                                        </span>
                                    </DropdownMenuRadioItem>
                                ))}
                            </DropdownMenuRadioGroup>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>

                <Divider />

                <ToolButton
                    label="Undo"
                    shortcut="Ctrl+Z"
                    disabled={!canUndo}
                    onClick={undo}
                >
                    <Undo2 />
                </ToolButton>
                <ToolButton
                    label="Redo"
                    shortcut="Ctrl+Shift+Z"
                    disabled={!canRedo}
                    onClick={redo}
                >
                    <Redo2 />
                </ToolButton>

                <Divider />

                <ToolButton
                    label="Duplicate"
                    shortcut="Ctrl+D"
                    disabled={!hasSelection}
                    onClick={duplicateSelection}
                >
                    <Copy />
                </ToolButton>
                <ToolButton
                    label="Delete"
                    shortcut="Del"
                    disabled={!hasSelection}
                    onClick={deleteSelection}
                    className="hover:text-red-600"
                >
                    <Trash2 />
                </ToolButton>
            </div>

            <div className="flex-1" />

            <div className="flex items-center gap-0.5">
                <ToolButton
                    label={showGrid ? 'Hide grid' : 'Show grid'}
                    shortcut="G"
                    active={showGrid}
                    onClick={() =>
                        editorStore.set((s) => ({
                            layers: { ...s.layers, grid: !s.layers.grid },
                        }))
                    }
                >
                    <Grid3x3 />
                </ToolButton>
                <ToolButton
                    label={snap ? 'Disable snapping' : 'Snap to grid (1 m)'}
                    shortcut="Shift+G"
                    active={snap}
                    onClick={() => editorStore.set((s) => ({ snap: !s.snap }))}
                >
                    <Magnet />
                </ToolButton>

                <Divider />

                <ToolButton
                    label="Zoom out"
                    shortcut="-"
                    onClick={() => zoomBy(1 / 1.25)}
                >
                    <Minus />
                </ToolButton>
                <DropdownMenu>
                    <DropdownMenuTrigger className="h-8 w-14 rounded-md text-xs font-medium tabular-nums outline-none hover:bg-accent">
                        {Math.round(scale * 100)}%
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="center" className="w-44">
                        <DropdownMenuItem onSelect={() => fitToFloor()}>
                            Fit floor
                            <DropdownMenuShortcut>⇧1</DropdownMenuShortcut>
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {[0.25, 0.5, 1, 2, 4].map((level) => (
                            <DropdownMenuItem
                                key={level}
                                onSelect={() => zoomTo(level)}
                            >
                                {level * 100}%
                                {level === 1 && (
                                    <DropdownMenuShortcut>
                                        0
                                    </DropdownMenuShortcut>
                                )}
                            </DropdownMenuItem>
                        ))}
                    </DropdownMenuContent>
                </DropdownMenu>
                <ToolButton
                    label="Zoom in"
                    shortcut="+"
                    onClick={() => zoomBy(1.25)}
                >
                    <Plus />
                </ToolButton>
                <ToolButton
                    label="Fit floor to screen"
                    shortcut="Shift+1"
                    onClick={() => fitToFloor()}
                >
                    <Maximize />
                </ToolButton>

                <Divider />

                <SaveIndicator />

                <Divider />

                <ToolButton
                    label={
                        resolvedAppearance === 'dark'
                            ? 'Light mode'
                            : 'Dark mode'
                    }
                    onClick={() =>
                        updateAppearance(
                            resolvedAppearance === 'dark' ? 'light' : 'dark',
                        )
                    }
                >
                    {resolvedAppearance === 'dark' ? <Sun /> : <Moon />}
                </ToolButton>
                <ToolButton
                    label="Keyboard shortcuts"
                    shortcut="?"
                    onClick={onShowShortcuts}
                >
                    <Keyboard />
                </ToolButton>
            </div>
        </header>
    );
}

function SaveIndicator() {
    const sync = useEditor((s) => s.sync);

    const content = {
        saved: {
            icon: <Cloud className="size-3.5" />,
            text: 'Saved',
            className: 'text-muted-foreground',
        },
        pending: {
            icon: <Cloud className="size-3.5" />,
            text: 'Unsaved',
            className: 'text-muted-foreground',
        },
        saving: {
            icon: <Loader2 className="size-3.5 animate-spin" />,
            text: 'Saving…',
            className: 'text-muted-foreground',
        },
        error: {
            icon: <CloudAlert className="size-3.5" />,
            text: 'Retry',
            className: 'text-red-600 dark:text-red-400 hover:bg-red-500/10',
        },
    }[sync.status];

    return (
        <button
            type="button"
            onClick={() => void flush()}
            title={
                sync.error ??
                'Changes are saved automatically. Click to save now.'
            }
            className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors hover:bg-accent',
                content.className,
            )}
        >
            {content.icon}
            <span className="hidden md:inline">{content.text}</span>
        </button>
    );
}
