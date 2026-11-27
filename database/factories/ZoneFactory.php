<?php

namespace Database\Factories;

use App\Models\Floor;
use App\Models\Zone;
use App\ZoneShape;
use App\ZoneStatus;
use App\ZoneType;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Zone>
 */
class ZoneFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'floor_id' => Floor::factory(),
            'name' => fake()->words(2, true),
            'type' => fake()->randomElement(ZoneType::cases()),
            'status' => ZoneStatus::Operational,
            'shape' => ZoneShape::Rect,
            'color' => '#3b82f6',
            'x' => fake()->numberBetween(0, 800),
            'y' => fake()->numberBetween(0, 500),
            'points' => [0, 0, 200, 0, 200, 150, 0, 150],
            'sort_order' => 0,
            'locked' => false,
        ];
    }
}
