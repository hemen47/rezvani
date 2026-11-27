<?php

namespace App;

/**
 * Kind of equipment placed on a floor.
 */
enum MachineType: string
{
    case CncMill = 'cnc_mill';
    case CncLathe = 'cnc_lathe';
    case RobotArm = 'robot_arm';
    case Conveyor = 'conveyor';
    case Press = 'press';
    case Welder = 'welder';
    case InjectionMolder = 'injection_molder';
    case Inspection = 'inspection';
    case Packaging = 'packaging';
    case Compressor = 'compressor';
}
