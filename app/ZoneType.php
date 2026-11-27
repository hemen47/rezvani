<?php

namespace App;

/**
 * Functional purpose of a floorplan zone.
 */
enum ZoneType: string
{
    case Production = 'production';
    case CncWorkshop = 'cnc';
    case Assembly = 'assembly';
    case RawMaterialStorage = 'raw_storage';
    case FinishedGoods = 'finished_goods';
    case QualityControl = 'quality_control';
    case Packaging = 'packaging';
    case Maintenance = 'maintenance';
    case Shipping = 'shipping';
    case Office = 'office';
}
