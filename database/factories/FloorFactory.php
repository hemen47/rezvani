<?php

namespace Database\Factories;

use App\Models\Facility;
use App\Models\Floor;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Floor>
 */
class FloorFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'facility_id' => Facility::factory(),
            'name' => 'Ground Floor',
            'level' => fake()->unique()->numberBetween(0, 1000),
            'width' => 1600,
            'height' => 1000,
        ];
    }
}
