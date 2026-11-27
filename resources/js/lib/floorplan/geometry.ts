import { GRID_SIZE, UNITS_PER_METRE } from '@/lib/floorplan/constants';
import type { Bounds, Machine, Point, Viewport, Zone } from '@/types/floorplan';

export function snapValue(value: number, step: number = GRID_SIZE): number {
    return Math.round(value / step) * step;
}

export function snapPoint(point: Point, step: number = GRID_SIZE): Point {
    return { x: snapValue(point.x, step), y: snapValue(point.y, step) };
}

export function roundTo(value: number, decimals = 2): number {
    const factor = 10 ** decimals;

    return Math.round(value * factor) / factor;
}

export function toMetres(units: number): number {
    return units / UNITS_PER_METRE;
}

export function formatMetres(units: number, decimals = 1): string {
    return `${toMetres(units).toFixed(decimals)} m`;
}

/** Shoelace area of a flat point list, in square world units. */
export function polygonArea(points: number[]): number {
    let sum = 0;

    for (let i = 0; i < points.length; i += 2) {
        const j = (i + 2) % points.length;
        sum += points[i] * points[j + 1] - points[j] * points[i + 1];
    }

    return Math.abs(sum) / 2;
}

export function polygonPerimeter(points: number[]): number {
    let length = 0;

    for (let i = 0; i < points.length; i += 2) {
        const j = (i + 2) % points.length;
        length += Math.hypot(
            points[j] - points[i],
            points[j + 1] - points[i + 1],
        );
    }

    return length;
}

export function zoneAreaSquareMetres(zone: Zone): number {
    return polygonArea(zone.points) / UNITS_PER_METRE ** 2;
}

export function pointsBounds(points: number[]): Bounds {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (let i = 0; i < points.length; i += 2) {
        minX = Math.min(minX, points[i]);
        maxX = Math.max(maxX, points[i]);
        minY = Math.min(minY, points[i + 1]);
        maxY = Math.max(maxY, points[i + 1]);
    }

    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

const zoneBoundsCache = new WeakMap<Zone, Bounds>();
const machineBoundsCache = new WeakMap<Machine, Bounds>();

/** World-space bounds of a zone, memoised per (immutable) zone object. */
export function zoneBounds(zone: Zone): Bounds {
    let bounds = zoneBoundsCache.get(zone);

    if (!bounds) {
        const local = pointsBounds(zone.points);
        bounds = { ...local, x: local.x + zone.x, y: local.y + zone.y };
        zoneBoundsCache.set(zone, bounds);
    }

    return bounds;
}

/** World-space axis-aligned bounds of a (possibly rotated) machine. */
export function machineBounds(machine: Machine): Bounds {
    let bounds = machineBoundsCache.get(machine);

    if (!bounds) {
        const radians = (machine.rotation * Math.PI) / 180;
        const cos = Math.abs(Math.cos(radians));
        const sin = Math.abs(Math.sin(radians));
        const width = machine.width * cos + machine.height * sin;
        const height = machine.width * sin + machine.height * cos;
        bounds = {
            x: machine.x - width / 2,
            y: machine.y - height / 2,
            width,
            height,
        };
        machineBoundsCache.set(machine, bounds);
    }

    return bounds;
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
    return (
        a.x <= b.x + b.width &&
        a.x + a.width >= b.x &&
        a.y <= b.y + b.height &&
        a.y + a.height >= b.y
    );
}

export function unionBounds(list: Bounds[]): Bounds | null {
    if (list.length === 0) {
        return null;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const b of list) {
        minX = Math.min(minX, b.x);
        minY = Math.min(minY, b.y);
        maxX = Math.max(maxX, b.x + b.width);
        maxY = Math.max(maxY, b.y + b.height);
    }

    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function normalizeRect(a: Point, b: Point): Bounds {
    return {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(b.x - a.x),
        height: Math.abs(b.y - a.y),
    };
}

/** Ray-casting point-in-polygon test with points relative to (originX, originY). */
export function pointInPolygon(
    point: Point,
    points: number[],
    originX = 0,
    originY = 0,
): boolean {
    let inside = false;
    const px = point.x - originX;
    const py = point.y - originY;

    for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
        const xi = points[i];
        const yi = points[i + 1];
        const xj = points[j];
        const yj = points[j + 1];

        if (
            yi > py !== yj > py &&
            px < ((xj - xi) * (py - yi)) / (yj - yi) + xi
        ) {
            inside = !inside;
        }
    }

    return inside;
}

/** Find the top-most zone containing a point (zones are ordered bottom to top). */
export function zoneAtPoint(
    point: Point,
    zonesBottomToTop: Zone[],
): Zone | null {
    for (let i = zonesBottomToTop.length - 1; i >= 0; i--) {
        const zone = zonesBottomToTop[i];

        if (
            boundsIntersect(zoneBounds(zone), {
                x: point.x,
                y: point.y,
                width: 0,
                height: 0,
            }) &&
            pointInPolygon(point, zone.points, zone.x, zone.y)
        ) {
            return zone;
        }
    }

    return null;
}

/** Visual centre for a zone label: bbox centre, or a vertex-average fallback when that falls outside a concave shape. */
export function zoneLabelAnchor(zone: Zone): Point {
    const bounds = pointsBounds(zone.points);
    const centre = {
        x: bounds.x + bounds.width / 2,
        y: bounds.y + bounds.height / 2,
    };

    if (pointInPolygon(centre, zone.points)) {
        return centre;
    }

    let best = centre;
    let bestScore = -Infinity;

    for (let i = 0; i < zone.points.length; i += 2) {
        const j = (i + 2) % zone.points.length;
        const k = (i + 4) % zone.points.length;
        const candidate = {
            x: (zone.points[i] + zone.points[j] + zone.points[k]) / 3,
            y:
                (zone.points[i + 1] + zone.points[j + 1] + zone.points[k + 1]) /
                3,
        };

        if (!pointInPolygon(candidate, zone.points)) {
            continue;
        }

        const score = -Math.hypot(
            candidate.x - centre.x,
            candidate.y - centre.y,
        );

        if (score > bestScore) {
            bestScore = score;
            best = candidate;
        }
    }

    return best;
}

/** Rebase a polygon so (x, y) is its bounding-box origin. Keeps world positions identical. */
export function normalizeZoneGeometry(
    x: number,
    y: number,
    points: number[],
): { x: number; y: number; points: number[] } {
    const bounds = pointsBounds(points);

    return {
        x: roundTo(x + bounds.x),
        y: roundTo(y + bounds.y),
        points: points.map((value, index) =>
            roundTo(value - (index % 2 === 0 ? bounds.x : bounds.y)),
        ),
    };
}

export function rectPoints(width: number, height: number): number[] {
    return [0, 0, width, 0, width, height, 0, height];
}

/** Constrain the segment from `anchor` to `point` to multiples of 45°. */
export function constrainAngle(anchor: Point, point: Point): Point {
    const dx = point.x - anchor.x;
    const dy = point.y - anchor.y;
    const length = Math.hypot(dx, dy);
    const angle =
        Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);

    return {
        x: anchor.x + Math.cos(angle) * length,
        y: anchor.y + Math.sin(angle) * length,
    };
}

export function screenToWorld(screen: Point, viewport: Viewport): Point {
    return {
        x: (screen.x - viewport.x) / viewport.scale,
        y: (screen.y - viewport.y) / viewport.scale,
    };
}

export function worldToScreen(world: Point, viewport: Viewport): Point {
    return {
        x: world.x * viewport.scale + viewport.x,
        y: world.y * viewport.scale + viewport.y,
    };
}

/** Viewport that fits `bounds` into a stage of the given size with padding (in screen px). */
export function fitViewport(
    bounds: Bounds,
    stage: { width: number; height: number },
    padding = 48,
    maxScale = 4,
): Viewport {
    const availableWidth = Math.max(stage.width - padding * 2, 1);
    const availableHeight = Math.max(stage.height - padding * 2, 1);
    const scale = Math.min(
        availableWidth / Math.max(bounds.width, 1),
        availableHeight / Math.max(bounds.height, 1),
        maxScale,
    );

    return {
        scale,
        x: stage.width / 2 - (bounds.x + bounds.width / 2) * scale,
        y: stage.height / 2 - (bounds.y + bounds.height / 2) * scale,
    };
}

/** Zoom around a fixed screen point, so the world point under it stays put. */
export function zoomAround(
    viewport: Viewport,
    screenPoint: Point,
    nextScale: number,
): Viewport {
    const world = screenToWorld(screenPoint, viewport);

    return {
        scale: nextScale,
        x: screenPoint.x - world.x * nextScale,
        y: screenPoint.y - world.y * nextScale,
    };
}

/** RFC 4122 v4 UUID. `crypto.randomUUID` only exists in secure contexts, so fall back to getRandomValues. */
export function createId(): string {
    if (typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }

    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) =>
        byte.toString(16).padStart(2, '0'),
    ).join('');

    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
