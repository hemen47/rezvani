import { MAX_SCALE, MIN_SCALE } from '@/lib/floorplan/constants';
import {
    fitViewport,
    machineBounds,
    unionBounds,
    zoneBounds,
    zoomAround,
} from '@/lib/floorplan/geometry';
import { editorStore } from '@/lib/floorplan/store';
import type { Bounds, Viewport } from '@/types/floorplan';

let animationFrame: number | null = null;
let settleTimer: ReturnType<typeof setTimeout> | null = null;

const SETTLE_DELAY_MS = 160;

/** Write the camera and mark it as moving until no update arrives for a short while. */
function writeViewport(viewport: Viewport): void {
    editorStore.set({ viewport, viewportMoving: true });

    if (settleTimer) {
        clearTimeout(settleTimer);
    }

    settleTimer = setTimeout(() => {
        settleTimer = null;
        editorStore.set({ viewportMoving: false });
    }, SETTLE_DELAY_MS);
}

function clampScale(scale: number): number {
    return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

export function setViewport(viewport: Viewport): void {
    if (animationFrame !== null) {
        cancelAnimationFrame(animationFrame);
        animationFrame = null;
    }

    writeViewport({ ...viewport, scale: clampScale(viewport.scale) });
}

/** Smoothly move the camera. Interpolates in log-scale so zooms feel uniform. */
export function animateViewport(target: Viewport, duration = 260): void {
    if (animationFrame !== null) {
        cancelAnimationFrame(animationFrame);
    }

    const start = editorStore.get().viewport;
    const end = { ...target, scale: clampScale(target.scale) };
    const startTime = performance.now();
    const prefersReducedMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
    ).matches;

    if (prefersReducedMotion || duration <= 0) {
        writeViewport(end);

        return;
    }

    const step = (now: number) => {
        const t = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        const scale = Math.exp(
            Math.log(start.scale) +
                (Math.log(end.scale) - Math.log(start.scale)) * eased,
        );

        // Interpolate the world point at the screen centre so the zoom doesn't swing sideways.
        const { width, height } = editorStore.get().stageSize;
        const startCentre = {
            x: (width / 2 - start.x) / start.scale,
            y: (height / 2 - start.y) / start.scale,
        };
        const endCentre = {
            x: (width / 2 - end.x) / end.scale,
            y: (height / 2 - end.y) / end.scale,
        };
        const centre = {
            x: startCentre.x + (endCentre.x - startCentre.x) * eased,
            y: startCentre.y + (endCentre.y - startCentre.y) * eased,
        };

        writeViewport({
            scale,
            x: width / 2 - centre.x * scale,
            y: height / 2 - centre.y * scale,
        });

        animationFrame = t < 1 ? requestAnimationFrame(step) : null;
    };

    animationFrame = requestAnimationFrame(step);
}

export function fitToFloor(animate = true): void {
    const { floor, stageSize } = editorStore.get();
    const target = fitViewport(
        { x: 0, y: 0, width: floor.width, height: floor.height },
        stageSize,
    );

    if (animate) {
        animateViewport(target);
    } else {
        setViewport(target);
    }
}

export function focusBounds(bounds: Bounds, maxScale = 3): void {
    const { stageSize } = editorStore.get();
    animateViewport(fitViewport(bounds, stageSize, 96, maxScale));
}

export function selectionBounds(ids: string[]): Bounds | null {
    const { doc } = editorStore.get();

    return unionBounds(
        ids.flatMap((id) => {
            if (doc.zones[id]) {
                return [zoneBounds(doc.zones[id])];
            }

            if (doc.machines[id]) {
                return [machineBounds(doc.machines[id])];
            }

            return [];
        }),
    );
}

export function focusSelection(): void {
    const bounds = selectionBounds(editorStore.get().selection);

    if (bounds) {
        focusBounds(bounds);
    }
}

/** Zoom by a factor around the centre of the canvas. */
export function zoomBy(factor: number): void {
    const { viewport, stageSize } = editorStore.get();
    animateViewport(
        zoomAround(
            viewport,
            { x: stageSize.width / 2, y: stageSize.height / 2 },
            clampScale(viewport.scale * factor),
        ),
        160,
    );
}

export function zoomTo(scale: number): void {
    const { viewport, stageSize } = editorStore.get();
    animateViewport(
        zoomAround(
            viewport,
            { x: stageSize.width / 2, y: stageSize.height / 2 },
            clampScale(scale),
        ),
        200,
    );
}
