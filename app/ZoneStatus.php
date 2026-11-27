<?php

namespace App;

/**
 * Operational status of a floorplan zone.
 */
enum ZoneStatus: string
{
    case Operational = 'operational';
    case Restricted = 'restricted';
    case UnderMaintenance = 'under_maintenance';
    case Inactive = 'inactive';
}
