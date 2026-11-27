<?php

namespace App\Models;

use App\MachineStatus;
use App\MachineType;
use Database\Factories\MachineFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * A piece of equipment on a floor. (x, y) is the centre of its footprint; rotation is in degrees.
 *
 * @property string $id
 * @property int $floor_id
 * @property string $name
 * @property string $code
 * @property MachineType $type
 * @property MachineStatus $status
 * @property float $x
 * @property float $y
 * @property float $width
 * @property float $height
 * @property float $rotation
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['id', 'name', 'code', 'type', 'status', 'x', 'y', 'width', 'height', 'rotation'])]
class Machine extends Model
{
    /** @use HasFactory<MachineFactory> */
    use HasFactory, HasUuids;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'type' => MachineType::class,
            'status' => MachineStatus::class,
            'x' => 'float',
            'y' => 'float',
            'width' => 'float',
            'height' => 'float',
            'rotation' => 'float',
        ];
    }

    /**
     * @return BelongsTo<Floor, $this>
     */
    public function floor(): BelongsTo
    {
        return $this->belongsTo(Floor::class);
    }
}
