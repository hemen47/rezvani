<?php

namespace Database\Factories;

use App\MachineStatus;
use App\MachineType;
use App\Models\Floor;
use App\Models\Machine;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Machine>
 */
class MachineFactory extends Factory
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
            'name' => fake()->bothify('Machine ##'),
            'code' => fake()->bothify('MC-###'),
            'type' => fake()->randomElement(MachineType::cases()),
            'status' => fake()->randomElement(MachineStatus::cases()),
            'x' => fake()->numberBetween(50, 1500),
            'y' => fake()->numberBetween(50, 900),
            'width' => 40,
            'height' => 30,
            'rotation' => 0,
        ];
    }
}
