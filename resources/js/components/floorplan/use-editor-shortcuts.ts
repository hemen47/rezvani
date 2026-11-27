import { useEffect } from 'react';
import { toast } from 'sonner';
import { roundTo } from '@/lib/floorplan/geometry';
import {
    copySelection,
    deleteActiveVertex,
    deleteSelection,
    duplicateSelection,
    editorStore,
    moveSelection,
    pasteClipboard,
    redo,
    reorderZone,
    selectAll,
    setSelection,
    setTool,
    undo,
    updateZone,
} from '@/lib/floorplan/store';
import {
    fitToFloor,
    focusSelection,
    zoomBy,
    zoomTo,
} from '@/lib/floorplan/viewport';

function isTypingTarget(target: EventTarget | null): boolean {
    const element = target as HTMLElement | null;

    return (
        element?.isContentEditable === true ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(element?.tagName ?? '') ||
        element?.closest('[role="dialog"], [role="menu"], [role="listbox"]') !==
            null
    );
}

/** Nudge the active polygon vertex, or the whole selection. */
function nudge(dx: number, dy: number): void {
    const { selection, activeVertex, doc } = editorStore.get();
    const zone = selection.length === 1 ? doc.zones[selection[0]] : undefined;

    if (
        zone &&
        activeVertex !== null &&
        zone.shape === 'polygon' &&
        !zone.locked
    ) {
        const points = [...zone.points];
        points[activeVertex * 2] = roundTo(points[activeVertex * 2] + dx);
        points[activeVertex * 2 + 1] = roundTo(
            points[activeVertex * 2 + 1] + dy,
        );
        updateZone(
            zone.id,
            { points },
            `vertex-nudge:${zone.id}:${activeVertex}`,
        );

        return;
    }

    moveSelection(dx, dy);
}

export function useEditorShortcuts(onShowShortcuts: () => void): void {
    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented || isTypingTarget(event.target)) {
                return;
            }

            const mod = event.ctrlKey || event.metaKey;
            const key = event.key.toLowerCase();
            const { selection, activeVertex, tool } = editorStore.get();

            if (mod) {
                const handled = (() => {
                    switch (key) {
                        case 'z':
                            if (event.shiftKey) {
                                redo();
                            } else {
                                undo();
                            }

                            return true;
                        case 'y':
                            redo();

                            return true;
                        case 'd':
                            duplicateSelection();

                            return true;
                        case 'a':
                            selectAll();

                            return true;
                        case 'c': {
                            const count = copySelection();

                            if (count > 0) {
                                toast(
                                    `Copied ${count} item${count === 1 ? '' : 's'}`,
                                    { duration: 1500 },
                                );
                            }

                            return count > 0;
                        }
                        case 'v':
                            return pasteClipboard() > 0;
                        case '0':
                            zoomTo(1);

                            return true;
                        case '=':
                        case '+':
                            zoomBy(1.25);

                            return true;
                        case '-':
                            zoomBy(1 / 1.25);

                            return true;
                        default:
                            return false;
                    }
                })();

                if (handled) {
                    event.preventDefault();
                }

                return;
            }

            if (event.altKey) {
                return;
            }

            const step = event.shiftKey ? 10 : 1;

            switch (event.key) {
                case 'ArrowLeft':
                    event.preventDefault();
                    nudge(-step, 0);

                    return;
                case 'ArrowRight':
                    event.preventDefault();
                    nudge(step, 0);

                    return;
                case 'ArrowUp':
                    event.preventDefault();
                    nudge(0, -step);

                    return;
                case 'ArrowDown':
                    event.preventDefault();
                    nudge(0, step);

                    return;
                case 'Delete':
                case 'Backspace':
                    event.preventDefault();

                    if (!(activeVertex !== null && deleteActiveVertex())) {
                        deleteSelection();
                    }

                    return;
                case 'Escape':
                    if (activeVertex !== null) {
                        editorStore.set({ activeVertex: null });
                    } else if (tool !== 'select') {
                        setTool('select');
                    } else {
                        setSelection([]);
                    }

                    return;
                case '!':
                    fitToFloor();

                    return;
                case '@':
                    focusSelection();

                    return;
                case '?':
                    onShowShortcuts();

                    return;
                case ']':
                case '[':
                    if (
                        selection.length === 1 &&
                        editorStore.get().doc.zones[selection[0]]
                    ) {
                        reorderZone(
                            selection[0],
                            event.key === ']' ? 'front' : 'back',
                        );
                    }

                    return;
                case '+':
                case '=':
                    zoomBy(1.25);

                    return;
                case '-':
                    zoomBy(1 / 1.25);

                    return;
                case '0':
                    zoomTo(1);

                    return;
            }

            // Shift+1 / Shift+2 arrive as '!' / '@' on US layouts; use the physical key as a fallback.
            if (event.shiftKey && event.code === 'Digit1') {
                fitToFloor();

                return;
            }

            if (event.shiftKey && event.code === 'Digit2') {
                focusSelection();

                return;
            }

            switch (key) {
                case 'v':
                    setTool('select');
                    break;
                case 'h':
                    setTool('pan');
                    break;
                case 'r':
                    setTool('rect');
                    break;
                case 'p':
                    setTool('polygon');
                    break;
                case 'm':
                    setTool('machine');
                    break;
                case 'f':
                    focusSelection();
                    break;
                case 'g':
                    if (event.shiftKey) {
                        editorStore.set((s) => ({ snap: !s.snap }));
                    } else {
                        editorStore.set((s) => ({
                            layers: { ...s.layers, grid: !s.layers.grid },
                        }));
                    }

                    break;
                case 'l':
                    editorStore.set((s) => ({
                        layers: { ...s.layers, labels: !s.layers.labels },
                    }));
                    break;
            }
        };

        window.addEventListener('keydown', handleKeyDown);

        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [onShowShortcuts]);
}
