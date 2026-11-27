<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreFloorRequest;
use App\Http\Requests\UpdateFloorRequest;
use App\Models\Facility;
use App\Models\Floor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;

class FloorController extends Controller
{
    /**
     * Add a new floor above the current top floor and open it in the editor.
     */
    public function store(StoreFloorRequest $request, Facility $facility): RedirectResponse
    {
        $topLevel = $facility->floors()->max('level');

        $floor = $facility->floors()->create([
            ...$request->validated(),
            'level' => $topLevel === null ? 0 : ((int) $topLevel) + 1,
        ]);

        return to_route('floors.show', $floor);
    }

    /**
     * Update a floor's name or dimensions.
     */
    public function update(UpdateFloorRequest $request, Floor $floor): JsonResponse
    {
        $floor->update($request->validated());

        return response()->json([
            'floor' => $floor->only('id', 'name', 'level', 'width', 'height'),
        ]);
    }
}
