<?php

use App\Models\Facility;
use App\Models\Floor;
use App\Models\Machine;
use App\Models\Zone;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->withoutVite();
});

test('the home page opens the lowest floor of the first facility', function () {
    $facility = Facility::factory()->create();
    Floor::factory()->for($facility)->create(['level' => 1]);
    $groundFloor = Floor::factory()->for($facility)->create(['level' => 0]);

    $this->get(route('home'))->assertRedirect(route('floors.show', $groundFloor));
});

test('the home page shows the empty state when no floors exist', function () {
    $this->get(route('home'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('floorplan/editor')
            ->where('floor', null)
            ->where('floors', []));
});

test('the editor renders a floor with its zones, machines and sibling floors', function () {
    $floor = Floor::factory()->create(['name' => 'Ground Floor', 'level' => 0]);
    Floor::factory()->for($floor->facility)->create(['level' => 1]);
    $zone = Zone::factory()->for($floor)->create(['points' => [0, 0, 100, 0, 100, 50, 0, 50]]);
    Machine::factory()->for($floor)->count(2)->create();

    $this->get(route('floors.show', $floor))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('floorplan/editor')
            ->where('facility.id', $floor->facility_id)
            ->has('floors', 2)
            ->where('floors.0.zones_count', 1)
            ->where('floors.0.machines_count', 2)
            ->where('floor.name', 'Ground Floor')
            ->has('floor.zones', 1, fn (Assert $zoneProp) => $zoneProp
                ->where('id', $zone->id)
                ->where('points', [0, 0, 100, 0, 100, 50, 0, 50])
                ->etc())
            ->has('floor.machines', 2));
});

test('a floor can be renamed and resized', function () {
    $floor = Floor::factory()->create(['name' => 'Old', 'width' => 1000]);

    $this->patchJson(route('floors.update', $floor), ['name' => 'Mezzanine', 'width' => 1500])
        ->assertOk()
        ->assertJsonPath('floor.name', 'Mezzanine')
        ->assertJsonPath('floor.width', 1500);

    expect($floor->fresh())
        ->name->toBe('Mezzanine')
        ->width->toBe(1500);
});

test('floor dimensions must stay within bounds', function () {
    $floor = Floor::factory()->create();

    $this->patchJson(route('floors.update', $floor), ['width' => 10])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('width');
});

test('a new floor is added above the current top floor', function () {
    $facility = Facility::factory()->create();
    Floor::factory()->for($facility)->create(['level' => 0]);
    Floor::factory()->for($facility)->create(['level' => 1]);

    $response = $this->post(route('floors.store', $facility), [
        'name' => 'Roof Plant',
        'width' => 800,
        'height' => 600,
    ]);

    $newFloor = $facility->floors()->where('name', 'Roof Plant')->firstOrFail();

    $response->assertRedirect(route('floors.show', $newFloor));
    expect($newFloor->level)->toBe(2);
});

test('the first floor of an empty facility is the ground floor', function () {
    $facility = Facility::factory()->create();

    $this->post(route('floors.store', $facility), [
        'name' => 'Ground',
        'width' => 800,
        'height' => 600,
    ]);

    expect($facility->floors()->sole()->level)->toBe(0);
});
