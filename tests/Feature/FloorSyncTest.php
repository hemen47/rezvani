<?php

use App\MachineStatus;
use App\Models\Floor;
use App\Models\Machine;
use App\Models\Zone;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

/**
 * @param  array<string, mixed>  $overrides
 * @return array<string, mixed>
 */
function zonePayload(array $overrides = []): array
{
    return [
        'id' => (string) Str::uuid(),
        'name' => 'CNC Workshop',
        'type' => 'cnc',
        'status' => 'operational',
        'shape' => 'rect',
        'color' => '#4f46e5',
        'x' => 120,
        'y' => 40.5,
        'points' => [0, 0, 200, 0, 200, 100, 0, 100],
        'sort_order' => 3,
        'locked' => false,
        'notes' => null,
        ...$overrides,
    ];
}

/**
 * @param  array<string, mixed>  $overrides
 * @return array<string, mixed>
 */
function machinePayload(array $overrides = []): array
{
    return [
        'id' => (string) Str::uuid(),
        'name' => 'DMG Mori Mill',
        'code' => 'CNC-101',
        'type' => 'cnc_mill',
        'status' => 'running',
        'x' => 300,
        'y' => 200,
        'width' => 50,
        'height' => 40,
        'rotation' => 90,
        ...$overrides,
    ];
}

/**
 * @param  array{upsert?: list<array<string, mixed>>, delete?: list<string>}  $zones
 * @param  array{upsert?: list<array<string, mixed>>, delete?: list<string>}  $machines
 * @return array<string, mixed>
 */
function changeSet(array $zones = [], array $machines = []): array
{
    return [
        'zones' => ['upsert' => $zones['upsert'] ?? [], 'delete' => $zones['delete'] ?? []],
        'machines' => ['upsert' => $machines['upsert'] ?? [], 'delete' => $machines['delete'] ?? []],
    ];
}

test('new zones and machines are created with client-generated ids', function () {
    $floor = Floor::factory()->create();
    $zone = zonePayload();
    $machine = machinePayload();

    $this->postJson(route('floors.sync', $floor), changeSet(['upsert' => [$zone]], ['upsert' => [$machine]]))
        ->assertOk()
        ->assertJsonStructure(['saved_at']);

    $storedZone = Zone::query()->findOrFail($zone['id']);
    expect($storedZone)
        ->floor_id->toBe($floor->id)
        ->x->toBe(120.0)
        ->y->toBe(40.5)
        ->points->toEqual([0, 0, 200, 0, 200, 100, 0, 100]);

    expect(Machine::query()->findOrFail($machine['id']))
        ->floor_id->toBe($floor->id)
        ->status->toBe(MachineStatus::Running)
        ->rotation->toBe(90.0);
});

test('existing entities are updated in place and replaying a batch is idempotent', function () {
    $floor = Floor::factory()->create();
    $zone = Zone::factory()->for($floor)->create(['name' => 'Old name']);
    $payload = changeSet(['upsert' => [zonePayload(['id' => $zone->id, 'name' => 'Assembly'])]]);

    $this->postJson(route('floors.sync', $floor), $payload)->assertOk();
    $this->postJson(route('floors.sync', $floor), $payload)->assertOk();

    expect(Zone::query()->count())->toBe(1)
        ->and($zone->fresh()->name)->toBe('Assembly');
});

test('deleted ids are removed from the floor', function () {
    $floor = Floor::factory()->create();
    $zone = Zone::factory()->for($floor)->create();
    $machine = Machine::factory()->for($floor)->create();
    $keptMachine = Machine::factory()->for($floor)->create();

    $this->postJson(route('floors.sync', $floor), changeSet(['delete' => [$zone->id]], ['delete' => [$machine->id]]))
        ->assertOk();

    expect(Zone::query()->find($zone->id))->toBeNull()
        ->and(Machine::query()->find($machine->id))->toBeNull()
        ->and(Machine::query()->find($keptMachine->id))->not->toBeNull();
});

test('deletes cannot remove entities that belong to another floor', function () {
    $floor = Floor::factory()->create();
    $otherMachine = Machine::factory()->create();

    $this->postJson(route('floors.sync', $floor), changeSet(machines: ['delete' => [$otherMachine->id]]))
        ->assertOk();

    expect(Machine::query()->find($otherMachine->id))->not->toBeNull();
});

test('upserts cannot take over entities that belong to another floor', function () {
    $floor = Floor::factory()->create();
    $otherZone = Zone::factory()->create(['name' => 'Original']);

    $this->postJson(route('floors.sync', $floor), changeSet(['upsert' => [zonePayload(['id' => $otherZone->id])]]))
        ->assertUnprocessable()
        ->assertJsonValidationErrors('zones.upsert');

    expect($otherZone->fresh())
        ->name->toBe('Original')
        ->floor_id->not->toBe($floor->id);
});

test('invalid geometry and values are rejected without partial writes', function (array $zoneOverrides, string $errorKey) {
    $floor = Floor::factory()->create();
    $validMachine = machinePayload();

    $this->postJson(route('floors.sync', $floor), changeSet(
        ['upsert' => [zonePayload($zoneOverrides)]],
        ['upsert' => [$validMachine]],
    ))
        ->assertUnprocessable()
        ->assertJsonValidationErrors($errorKey);

    expect(Machine::query()->find($validMachine['id']))->toBeNull();
})->with([
    'odd number of coordinates' => [['points' => [0, 0, 10, 0, 10, 10, 5]], 'zones.upsert.0.points'],
    'fewer than three points' => [['points' => [0, 0, 10, 10]], 'zones.upsert.0.points'],
    'unknown zone type' => [['type' => 'spaceport'], 'zones.upsert.0.type'],
    'malformed colour' => [['color' => 'blue'], 'zones.upsert.0.color'],
    'non-uuid id' => [['id' => '42'], 'zones.upsert.0.id'],
]);

test('machine status must be a known status', function () {
    $floor = Floor::factory()->create();

    $this->postJson(route('floors.sync', $floor), changeSet(machines: ['upsert' => [machinePayload(['status' => 'exploded'])]]))
        ->assertUnprocessable()
        ->assertJsonValidationErrors('machines.upsert.0.status');
});

test('the change set must include both entity groups', function () {
    $floor = Floor::factory()->create();

    $this->postJson(route('floors.sync', $floor), ['zones' => ['upsert' => [], 'delete' => []]])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('machines');
});
