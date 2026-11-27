<?php

namespace App\Http\Requests;

use App\MachineStatus;
use App\MachineType;
use App\Models\Floor;
use App\Models\Machine;
use App\Models\Zone;
use App\ZoneShape;
use App\ZoneStatus;
use App\ZoneType;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * A batch of editor changes for one floor: entities to upsert and IDs to delete.
 */
class SyncFloorRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'zones' => ['present', 'array:upsert,delete'],
            'zones.upsert' => ['present', 'array', 'max:2000'],
            'zones.upsert.*.id' => ['required', 'uuid', 'distinct'],
            'zones.upsert.*.name' => ['required', 'string', 'max:120'],
            'zones.upsert.*.type' => ['required', Rule::enum(ZoneType::class)],
            'zones.upsert.*.status' => ['required', Rule::enum(ZoneStatus::class)],
            'zones.upsert.*.shape' => ['required', Rule::enum(ZoneShape::class)],
            'zones.upsert.*.color' => ['required', 'string', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'zones.upsert.*.x' => ['required', 'numeric'],
            'zones.upsert.*.y' => ['required', 'numeric'],
            'zones.upsert.*.points' => ['required', 'array', 'min:6', 'max:2000'],
            'zones.upsert.*.points.*' => ['required', 'numeric'],
            'zones.upsert.*.sort_order' => ['required', 'integer'],
            'zones.upsert.*.locked' => ['required', 'boolean'],
            'zones.upsert.*.notes' => ['nullable', 'string', 'max:2000'],
            'zones.delete' => ['present', 'array', 'max:2000'],
            'zones.delete.*' => ['uuid'],

            'machines' => ['present', 'array:upsert,delete'],
            'machines.upsert' => ['present', 'array', 'max:5000'],
            'machines.upsert.*.id' => ['required', 'uuid', 'distinct'],
            'machines.upsert.*.name' => ['required', 'string', 'max:120'],
            'machines.upsert.*.code' => ['required', 'string', 'max:32'],
            'machines.upsert.*.type' => ['required', Rule::enum(MachineType::class)],
            'machines.upsert.*.status' => ['required', Rule::enum(MachineStatus::class)],
            'machines.upsert.*.x' => ['required', 'numeric'],
            'machines.upsert.*.y' => ['required', 'numeric'],
            'machines.upsert.*.width' => ['required', 'numeric', 'min:1', 'max:10000'],
            'machines.upsert.*.height' => ['required', 'numeric', 'min:1', 'max:10000'],
            'machines.upsert.*.rotation' => ['required', 'numeric', 'between:-360,360'],
            'machines.delete' => ['present', 'array', 'max:5000'],
            'machines.delete.*' => ['uuid'],
        ];
    }

    /**
     * Get the "after" validation callables for the request.
     *
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                if ($validator->errors()->isNotEmpty()) {
                    return;
                }

                foreach ($this->input('zones.upsert', []) as $index => $zone) {
                    if (count($zone['points']) % 2 !== 0) {
                        $validator->errors()->add("zones.upsert.{$index}.points", 'Points must be a list of x, y pairs.');
                    }
                }

                $this->ensureIdsBelongToFloor($validator, Zone::class, 'zones');
                $this->ensureIdsBelongToFloor($validator, Machine::class, 'machines');
            },
        ];
    }

    /**
     * Reject upserts that would move an existing entity from another floor onto this one.
     *
     * @param  class-string<Zone|Machine>  $modelClass
     */
    private function ensureIdsBelongToFloor(Validator $validator, string $modelClass, string $key): void
    {
        /** @var Floor $floor */
        $floor = $this->route('floor');

        $ids = array_column($this->input("{$key}.upsert", []), 'id');

        if ($ids === []) {
            return;
        }

        $foreignIdExists = $modelClass::query()
            ->whereIn('id', $ids)
            ->where('floor_id', '!=', $floor->id)
            ->exists();

        if ($foreignIdExists) {
            $validator->errors()->add("{$key}.upsert", 'One or more items belong to a different floor.');
        }
    }
}
