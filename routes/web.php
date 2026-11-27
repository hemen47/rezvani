<?php

use App\Http\Controllers\FloorController;
use App\Http\Controllers\FloorplanController;
use App\Http\Controllers\FloorSyncController;
use Illuminate\Support\Facades\Route;

Route::get('/', [FloorplanController::class, 'index'])->name('home');

Route::get('floors/{floor}', [FloorplanController::class, 'show'])->name('floors.show');
Route::patch('floors/{floor}', [FloorController::class, 'update'])->name('floors.update');
Route::post('floors/{floor}/sync', FloorSyncController::class)->name('floors.sync');
Route::post('facilities/{facility}/floors', [FloorController::class, 'store'])->name('floors.store');

Route::middleware(['auth', 'verified'])->group(function () {
    Route::inertia('dashboard', 'dashboard')->name('dashboard');
});

require __DIR__.'/settings.php';
