<?php

namespace App\Http\Controllers;

use App\Models\Facility;
use App\Models\Floor;
use App\Models\Machine;
use App\Models\Zone;
use Illuminate\Http\RedirectResponse;
use Inertia\Inertia;
use Inertia\Response;

class FloorplanController extends Controller
{
    /**
     * Open the editor on the first floor of the first facility, or show the empty state.
     */
    public function index(): RedirectResponse|Response
    {
        $firstFloor = Floor::query()->orderBy('facility_id')->orderBy('level')->first();

        if ($firstFloor !== null) {
            return to_route('floors.show', $firstFloor);
        }

        return Inertia::render('floorplan/editor', [
            'facility' => Facility::query()->first()?->only('id', 'name', 'code', 'location'),
            'floors' => [],
            'floor' => null,
        ]);
    }

    /**
     * Show the floorplan editor for a floor.
     */
    public function show(Floor $floor): Response
    {
        $facility = $floor->facility;

        return Inertia::render('floorplan/editor', [
            'facility' => $facility->only('id', 'name', 'code', 'location'),
            'floors' => $facility->floors()
                ->withCount(['zones', 'machines'])
                ->get()
                ->map(fn (Floor $sibling): array => [
                    ...$sibling->only('id', 'name', 'level'),
                    'zones_count' => $sibling->zones_count,
                    'machines_count' => $sibling->machines_count,
                ]),
            'floor' => [
                ...$floor->only('id', 'name', 'level', 'width', 'height'),
                'zones' => $floor->zones()
                    ->orderBy('sort_order')
                    ->get()
                    ->map(fn (Zone $zone): array => $zone->only(
                        'id', 'name', 'type', 'status', 'shape', 'color', 'x', 'y', 'points', 'sort_order', 'locked', 'notes',
                    )),
                'machines' => $floor->machines()
                    ->orderBy('code')
                    ->get()
                    ->map(fn (Machine $machine): array => $machine->only(
                        'id', 'name', 'code', 'type', 'status', 'x', 'y', 'width', 'height', 'rotation',
                    )),
            ],
        ]);
    }
}
