<?php

namespace App\Http\Controllers;

use App\Http\Requests\SyncFloorRequest;
use App\Models\Floor;
use App\Models\Machine;
use App\Models\Zone;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class FloorSyncController extends Controller
{
    /**
     * Apply a batch of editor changes (upserts and deletes) to a floor atomically.
     *
     * Entities carry client-generated UUIDs, so replaying a batch is idempotent. This lets the
     * editor persist any change, including undo and redo, by diffing its document against the
     * last state the server confirmed.
     */
    public function __invoke(SyncFloorRequest $request, Floor $floor): JsonResponse
    {
        /** @var array{zones: array{upsert: list<array<string, mixed>>, delete: list<string>}, machines: array{upsert: list<array<string, mixed>>, delete: list<string>}} $changes */
        $changes = $request->validated();

        DB::transaction(function () use ($floor, $changes): void {
            if ($changes['zones']['delete'] !== []) {
                $floor->zones()->whereIn('id', $changes['zones']['delete'])->delete();
            }

            if ($changes['machines']['delete'] !== []) {
                $floor->machines()->whereIn('id', $changes['machines']['delete'])->delete();
            }

            if ($changes['zones']['upsert'] !== []) {
                $zoneRows = array_map(fn (array $zone): array => [
                    'id' => $zone['id'],
                    'floor_id' => $floor->id,
                    'name' => $zone['name'],
                    'type' => $zone['type'],
                    'status' => $zone['status'],
                    'shape' => $zone['shape'],
                    'color' => $zone['color'],
                    'x' => $zone['x'],
                    'y' => $zone['y'],
                    'points' => json_encode(array_map('floatval', $zone['points'])),
                    'sort_order' => $zone['sort_order'],
                    'locked' => (bool) $zone['locked'],
                    'notes' => $zone['notes'] ?? null,
                ], $changes['zones']['upsert']);

                Zone::query()->upsert($zoneRows, ['id'], [
                    'name', 'type', 'status', 'shape', 'color', 'x', 'y', 'points', 'sort_order', 'locked', 'notes',
                ]);
            }

            if ($changes['machines']['upsert'] !== []) {
                $machineRows = array_map(fn (array $machine): array => [
                    'id' => $machine['id'],
                    'floor_id' => $floor->id,
                    'name' => $machine['name'],
                    'code' => $machine['code'],
                    'type' => $machine['type'],
                    'status' => $machine['status'],
                    'x' => $machine['x'],
                    'y' => $machine['y'],
                    'width' => $machine['width'],
                    'height' => $machine['height'],
                    'rotation' => $machine['rotation'],
                ], $changes['machines']['upsert']);

                Machine::query()->upsert($machineRows, ['id'], [
                    'name', 'code', 'type', 'status', 'x', 'y', 'width', 'height', 'rotation',
                ]);
            }
        });

        return response()->json(['saved_at' => now()->toIso8601String()]);
    }
}
