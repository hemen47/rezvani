<?php

namespace Database\Seeders;

use App\MachineStatus;
use App\MachineType;
use App\Models\Facility;
use App\Models\Floor;
use App\ZoneShape;
use App\ZoneStatus;
use App\ZoneType;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/**
 * Seeds a believable two-floor Rezvani plant. Coordinates are in world units (1 unit = 10 cm).
 */
class RezvaniFactorySeeder extends Seeder
{
    private int $zoneSortOrder = 0;

    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $facility = Facility::query()->updateOrCreate(['code' => 'RZ-P1'], [
            'name' => 'Rezvani Precision Works',
            'location' => 'Plant 1 · Industrial Park North',
        ]);

        $facility->floors()->delete();

        $this->seedGroundFloor($facility->floors()->create([
            'name' => 'Ground Floor · Production Hall',
            'level' => 0,
            'width' => 1600,
            'height' => 1000,
        ]));

        $this->seedMezzanine($facility->floors()->create([
            'name' => 'Mezzanine · Electronics & QA',
            'level' => 1,
            'width' => 1200,
            'height' => 700,
        ]));
    }

    private function seedGroundFloor(Floor $floor): void
    {
        $this->zoneSortOrder = 0;

        $this->rectZone($floor, 'Raw Material Storage', ZoneType::RawMaterialStorage, 40, 40, 300, 380, '#d97706');
        $this->rectZone($floor, 'Receiving Dock', ZoneType::Shipping, 40, 440, 300, 160, '#0284c7');
        $this->rectZone($floor, 'Production Office', ZoneType::Office, 40, 620, 300, 340, '#64748b');
        $this->rectZone($floor, 'CNC Workshop', ZoneType::CncWorkshop, 380, 40, 520, 300, '#4f46e5');
        $this->polygonZone($floor, 'Production Area', ZoneType::Production, 380, 380, [
            0, 0, 520, 0, 520, 180, 300, 180, 300, 340, 0, 340,
        ], '#2563eb');
        $this->rectZone($floor, 'Chemical Store', ZoneType::RawMaterialStorage, 700, 580, 180, 120, '#dc2626', ZoneStatus::Restricted, 'Hazardous materials. Authorised personnel only.');
        $this->rectZone($floor, 'Assembly Area', ZoneType::Assembly, 940, 40, 380, 400, '#7c3aed');
        $this->rectZone($floor, 'Quality Control', ZoneType::QualityControl, 1360, 40, 200, 220, '#16a34a');
        $this->rectZone($floor, 'Maintenance Area', ZoneType::Maintenance, 1360, 300, 200, 140, '#475569', ZoneStatus::UnderMaintenance);
        $this->rectZone($floor, 'Packaging Area', ZoneType::Packaging, 940, 480, 380, 240, '#ea580c');
        $this->rectZone($floor, 'Shipping Dock', ZoneType::Shipping, 380, 760, 580, 200, '#0284c7');
        $this->polygonZone($floor, 'Finished Goods Warehouse', ZoneType::FinishedGoods, 1000, 760, [
            0, 0, 560, 0, 560, 200, 120, 200, 0, 120,
        ], '#0d9488');
        $this->rectZone($floor, 'Future Expansion', ZoneType::Production, 1360, 480, 200, 240, '#94a3b8', ZoneStatus::Inactive);

        $cncStatuses = [MachineStatus::Running, MachineStatus::Running, MachineStatus::Idle, MachineStatus::Running, MachineStatus::Offline];
        foreach ([440, 530, 620, 710, 800] as $index => $x) {
            $this->machine($floor, 'DMG Mori 5-Axis Mill', 'CNC-'.(101 + $index), MachineType::CncMill, $cncStatuses[$index], $x, 120, 50, 40);
        }

        $latheStatuses = [MachineStatus::Running, MachineStatus::Running, MachineStatus::Maintenance, MachineStatus::Idle, MachineStatus::Running];
        foreach ([440, 530, 620, 710, 800] as $index => $x) {
            $this->machine($floor, 'Mazak Turning Center', 'LTH-'.(201 + $index), MachineType::CncLathe, $latheStatuses[$index], $x, 260, 60, 28);
        }

        foreach ([460, 580, 700, 820] as $index => $x) {
            $this->machine($floor, 'Hydraulic Press 200t', 'PRS-'.(301 + $index), MachineType::Press, $index === 2 ? MachineStatus::Idle : MachineStatus::Running, $x, 450, 60, 50);
        }

        foreach ([440, 510, 580] as $index => $x) {
            $this->machine($floor, 'MIG Welding Cell', 'WLD-'.(401 + $index), MachineType::Welder, MachineStatus::Running, $x, 545, 34, 34);
        }

        $this->machine($floor, 'Transfer Conveyor', 'CNV-501', MachineType::Conveyor, MachineStatus::Running, 540, 610, 260, 14);
        $this->machine($floor, 'Engel Injection Molder', 'INJ-601', MachineType::InjectionMolder, MachineStatus::Running, 470, 680, 90, 40);
        $this->machine($floor, 'Engel Injection Molder', 'INJ-602', MachineType::InjectionMolder, MachineStatus::Maintenance, 600, 680, 90, 40);

        $this->machine($floor, 'Assembly Line A', 'CNV-502', MachineType::Conveyor, MachineStatus::Running, 1130, 180, 320, 16);
        foreach ([1010, 1130, 1250] as $index => $x) {
            $this->machine($floor, 'KUKA KR 10 Robot', 'ROB-'.(701 + $index), MachineType::RobotArm, $index === 1 ? MachineStatus::Idle : MachineStatus::Running, $x, 130, 36, 36);
        }
        foreach ([1070, 1190] as $index => $x) {
            $this->machine($floor, 'KUKA KR 10 Robot', 'ROB-'.(704 + $index), MachineType::RobotArm, MachineStatus::Running, $x, 230, 36, 36);
        }

        $this->machine($floor, 'Assembly Line B', 'CNV-503', MachineType::Conveyor, MachineStatus::Idle, 1130, 380, 320, 16);
        foreach ([1020, 1130, 1240] as $index => $x) {
            $this->machine($floor, 'Spot Welder', 'WLD-'.(404 + $index), MachineType::Welder, $index === 2 ? MachineStatus::Offline : MachineStatus::Idle, $x, 330, 34, 34);
        }

        $this->machine($floor, 'Zeiss CMM Contura', 'QC-801', MachineType::Inspection, MachineStatus::Running, 1410, 110, 44, 44);
        $this->machine($floor, 'Zeiss CMM Contura', 'QC-802', MachineType::Inspection, MachineStatus::Idle, 1505, 110, 44, 44);
        $this->machine($floor, 'Vision Inspection', 'QC-803', MachineType::Inspection, MachineStatus::Running, 1410, 200, 44, 34);
        $this->machine($floor, 'Surface Tester', 'QC-804', MachineType::Inspection, MachineStatus::Offline, 1505, 200, 40, 34);

        $this->machine($floor, 'Atlas Copco Compressor', 'CMP-901', MachineType::Compressor, MachineStatus::Maintenance, 1415, 375, 44, 34);
        $this->machine($floor, 'Atlas Copco Compressor', 'CMP-902', MachineType::Compressor, MachineStatus::Running, 1505, 375, 44, 34);

        foreach ([1010, 1130, 1250] as $index => $x) {
            $this->machine($floor, 'Case Packer', 'PKG-'.(1001 + $index), MachineType::Packaging, $index === 0 ? MachineStatus::Idle : MachineStatus::Running, $x, 550, 64, 44);
        }
        $this->machine($floor, 'Outfeed Conveyor', 'CNV-504', MachineType::Conveyor, MachineStatus::Running, 1130, 640, 320, 16);
        $this->machine($floor, 'Palletizer Robot', 'ROB-706', MachineType::RobotArm, MachineStatus::Running, 1010, 690, 40, 40);
        $this->machine($floor, 'Stretch Wrapper', 'PKG-1004', MachineType::Packaging, MachineStatus::Running, 1120, 860, 60, 60);
    }

    private function seedMezzanine(Floor $floor): void
    {
        $this->zoneSortOrder = 0;

        $this->polygonZone($floor, 'Electronics Assembly', ZoneType::Assembly, 40, 40, [
            0, 0, 640, 0, 640, 280, 420, 280, 420, 400, 0, 400,
        ], '#7c3aed');
        $this->rectZone($floor, 'Component Storage', ZoneType::RawMaterialStorage, 720, 40, 220, 280, '#d97706');
        $this->rectZone($floor, 'Metrology Lab', ZoneType::QualityControl, 980, 40, 180, 280, '#16a34a', ZoneStatus::Restricted, 'Climate controlled at 20 °C ± 0.5.');
        $this->rectZone($floor, 'Calibration Bench', ZoneType::Maintenance, 500, 360, 180, 120, '#475569', ZoneStatus::UnderMaintenance);
        $this->rectZone($floor, 'Kitting & Packing', ZoneType::Packaging, 720, 360, 440, 140, '#ea580c');
        $this->rectZone($floor, 'Engineering Office', ZoneType::Office, 40, 480, 640, 180, '#64748b');
        $this->rectZone($floor, 'Outbound Lift Lobby', ZoneType::Shipping, 720, 540, 440, 120, '#0284c7');

        foreach ([0, 1] as $line) {
            $y = 150 + ($line * 120);
            $this->machine($floor, 'SMT Line '.($line + 1).' Conveyor', 'SMT-'.(110 + $line), MachineType::Conveyor, $line === 0 ? MachineStatus::Running : MachineStatus::Idle, 360, $y, 560, 14);
            $this->machine($floor, 'Pick & Place', 'SMT-'.(121 + $line * 2), MachineType::RobotArm, $line === 0 ? MachineStatus::Running : MachineStatus::Idle, 180, $y - 40, 60, 40);
            $this->machine($floor, 'Pick & Place', 'SMT-'.(122 + $line * 2), MachineType::RobotArm, $line === 0 ? MachineStatus::Running : MachineStatus::Maintenance, 300, $y - 40, 60, 40);
            $this->machine($floor, 'Reflow Oven', 'SMT-'.(131 + $line), MachineType::Press, $line === 0 ? MachineStatus::Running : MachineStatus::Idle, 450, $y - 40, 100, 40);
            $this->machine($floor, 'AOI Station', 'SMT-'.(141 + $line), MachineType::Inspection, $line === 0 ? MachineStatus::Running : MachineStatus::Offline, 590, $y - 40, 50, 40);
        }
        $this->machine($floor, 'Selective Solder', 'SOL-151', MachineType::Welder, MachineStatus::Running, 120, 370, 60, 44);
        $this->machine($floor, 'Selective Solder', 'SOL-152', MachineType::Welder, MachineStatus::Idle, 220, 370, 60, 44);
        $this->machine($floor, 'X-Ray Inspection', 'QC-861', MachineType::Inspection, MachineStatus::Running, 1030, 120, 50, 50);
        $this->machine($floor, 'Optical Comparator', 'QC-862', MachineType::Inspection, MachineStatus::Idle, 1110, 120, 40, 40);
        $this->machine($floor, 'CMM Micro', 'QC-863', MachineType::Inspection, MachineStatus::Running, 1070, 240, 50, 50);
        $this->machine($floor, 'Calibration Rig', 'CAL-171', MachineType::Inspection, MachineStatus::Maintenance, 590, 420, 50, 36);
        $this->machine($floor, 'Bagging Machine', 'PKG-1101', MachineType::Packaging, MachineStatus::Running, 820, 430, 60, 40);
        $this->machine($floor, 'Label Printer', 'PKG-1102', MachineType::Packaging, MachineStatus::Running, 940, 430, 40, 30);
        $this->machine($floor, 'Box Erector', 'PKG-1103', MachineType::Packaging, MachineStatus::Offline, 1060, 430, 60, 44);
        $this->machine($floor, 'HVAC Chiller', 'CMP-981', MachineType::Compressor, MachineStatus::Running, 830, 280, 50, 36);
    }

    private function rectZone(
        Floor $floor,
        string $name,
        ZoneType $type,
        float $x,
        float $y,
        float $width,
        float $height,
        string $color,
        ZoneStatus $status = ZoneStatus::Operational,
        ?string $notes = null,
    ): void {
        $floor->zones()->create([
            'id' => (string) Str::uuid(),
            'name' => $name,
            'type' => $type,
            'status' => $status,
            'shape' => ZoneShape::Rect,
            'color' => $color,
            'x' => $x,
            'y' => $y,
            'points' => [0, 0, $width, 0, $width, $height, 0, $height],
            'sort_order' => $this->zoneSortOrder++,
            'notes' => $notes,
        ]);
    }

    /**
     * @param  list<float|int>  $points
     */
    private function polygonZone(Floor $floor, string $name, ZoneType $type, float $x, float $y, array $points, string $color): void
    {
        $floor->zones()->create([
            'id' => (string) Str::uuid(),
            'name' => $name,
            'type' => $type,
            'status' => ZoneStatus::Operational,
            'shape' => ZoneShape::Polygon,
            'color' => $color,
            'x' => $x,
            'y' => $y,
            'points' => $points,
            'sort_order' => $this->zoneSortOrder++,
        ]);
    }

    private function machine(
        Floor $floor,
        string $name,
        string $code,
        MachineType $type,
        MachineStatus $status,
        float $x,
        float $y,
        float $width,
        float $height,
    ): void {
        $floor->machines()->create([
            'id' => (string) Str::uuid(),
            'name' => $name,
            'code' => $code,
            'type' => $type,
            'status' => $status,
            'x' => $x,
            'y' => $y,
            'width' => $width,
            'height' => $height,
            'rotation' => 0,
        ]);
    }
}
