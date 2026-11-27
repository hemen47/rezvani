import { Head, router } from '@inertiajs/react';
import { Factory as FactoryIcon, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { FloorplanCanvas } from '@/components/floorplan/canvas/floorplan-canvas';
import { EditorInspector } from '@/components/floorplan/editor-inspector';
import {
    EditorStatusBar,
    EmptyFloorHint,
    HoverCard,
    Minimap,
    ShortcutsDialog,
} from '@/components/floorplan/editor-overlays';
import { EditorSidebar } from '@/components/floorplan/editor-sidebar';
import { EditorToolbar } from '@/components/floorplan/editor-toolbar';
import { useEditorShortcuts } from '@/components/floorplan/use-editor-shortcuts';
import type { EditorState } from '@/lib/floorplan/store';
import { editorStore, initEditor } from '@/lib/floorplan/store';
import { startSync } from '@/lib/floorplan/sync';
import type { Facility, FloorPayload, FloorSummary } from '@/types/floorplan';

type EditorPageProps = {
    facility: Facility | null;
    floors: FloorSummary[];
    floor: FloorPayload | null;
};

const PREFERENCES_KEY = 'rezvani.floorplan.preferences';

type Preferences = Pick<EditorState, 'layers' | 'snap'>;

function readPreferences(): Partial<Preferences> {
    try {
        const raw = localStorage.getItem(PREFERENCES_KEY);

        return raw ? (JSON.parse(raw) as Partial<Preferences>) : {};
    } catch {
        return {};
    }
}

function usePersistedPreferences(): void {
    useEffect(() => {
        let previous: Preferences | null = null;

        return editorStore.subscribe(() => {
            const { layers, snap } = editorStore.get();

            if (previous?.layers === layers && previous.snap === snap) {
                return;
            }

            previous = { layers, snap };

            try {
                localStorage.setItem(PREFERENCES_KEY, JSON.stringify(previous));
            } catch {
                // Storage can be unavailable (private mode); preferences are a convenience only.
            }
        });
    }, []);
}

function useNavigationState(): boolean {
    const [navigating, setNavigating] = useState(false);

    useEffect(() => {
        const removeStart = router.on('start', () => setNavigating(true));
        const removeFinish = router.on('finish', () => setNavigating(false));

        return () => {
            removeStart();
            removeFinish();
        };
    }, []);

    return navigating;
}

export default function FloorplanEditorPage({
    facility,
    floors,
    floor,
}: EditorPageProps) {
    if (!facility || !floor) {
        return <NoFloorsState />;
    }

    return (
        <FloorplanEditor
            key={floor.id}
            facility={facility}
            floors={floors}
            floor={floor}
        />
    );
}

function FloorplanEditor({
    facility,
    floors,
    floor,
}: {
    facility: Facility;
    floors: FloorSummary[];
    floor: FloorPayload;
}) {
    // Initialise the store synchronously so the first render already shows this floor.
    useState(() => {
        initEditor(floor, readPreferences());

        return true;
    });

    const [shortcutsOpen, setShortcutsOpen] = useState(false);
    const showShortcuts = useCallback(() => setShortcutsOpen(true), []);
    const navigating = useNavigationState();

    useEffect(() => startSync(floor.id), [floor.id]);
    useEditorShortcuts(showShortcuts);
    usePersistedPreferences();

    return (
        <>
            <Head title={`${floor.name} · Floorplan`} />
            <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
                <EditorToolbar onShowShortcuts={showShortcuts} />
                <div className="flex min-h-0 flex-1">
                    <EditorSidebar facility={facility} floors={floors} />
                    <main className="relative min-w-0 flex-1 overflow-hidden bg-zinc-100 bg-[radial-gradient(circle,rgb(0_0_0/0.07)_1px,transparent_1px)] [background-size:16px_16px] dark:bg-zinc-950 dark:bg-[radial-gradient(circle,rgb(255_255_255/0.05)_1px,transparent_1px)]">
                        <FloorplanCanvas />
                        <HoverCard />
                        <Minimap />
                        <EmptyFloorHint />
                        {navigating && (
                            <div className="absolute inset-0 z-30 flex items-center justify-center bg-background/50 backdrop-blur-[2px]">
                                <div className="flex items-center gap-2 rounded-full border bg-background px-4 py-2 text-sm shadow-md">
                                    <Loader2 className="size-4 animate-spin text-sky-600" />
                                    Loading floor…
                                </div>
                            </div>
                        )}
                    </main>
                    <EditorInspector />
                </div>
                <EditorStatusBar />
            </div>
            <ShortcutsDialog
                open={shortcutsOpen}
                onOpenChange={setShortcutsOpen}
            />
        </>
    );
}

function NoFloorsState() {
    return (
        <>
            <Head title="Floorplan" />
            <div className="flex min-h-dvh items-center justify-center bg-zinc-100 p-6 dark:bg-zinc-950">
                <div className="w-full max-w-md rounded-xl border bg-background p-8 text-center shadow-sm">
                    <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-sky-500/10 text-sky-600">
                        <FactoryIcon className="size-6" />
                    </div>
                    <h1 className="text-lg font-semibold">No floorplans yet</h1>
                    <p className="mt-2 text-sm text-muted-foreground">
                        Seed the demo facility to get started:
                    </p>
                    <code className="mt-3 inline-block rounded-md bg-muted px-3 py-1.5 text-xs">
                        php artisan db:seed --class=RezvaniFactorySeeder
                    </code>
                </div>
            </div>
        </>
    );
}
