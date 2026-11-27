<?php

namespace App;

/**
 * Geometry kind of a zone; rectangles stay axis-aligned while polygons allow free vertex editing.
 */
enum ZoneShape: string
{
    case Rect = 'rect';
    case Polygon = 'polygon';
}
