<?php

namespace App;

/**
 * Operational status reported for a machine.
 */
enum MachineStatus: string
{
    case Running = 'running';
    case Idle = 'idle';
    case Maintenance = 'maintenance';
    case Offline = 'offline';
}
