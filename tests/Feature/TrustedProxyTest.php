<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

test('honours forwarded https headers from the reverse proxy', function () {
    Route::get('/_proxy-check', fn (Request $request) => [
        'secure' => $request->isSecure(),
        'url' => url('/dashboard'),
    ]);

    $response = $this->withServerVariables(['REMOTE_ADDR' => '172.18.0.1'])
        ->withHeaders([
            'X-Forwarded-Proto' => 'https',
            'X-Forwarded-Host' => 'rezvani.coolgards.com',
            'X-Forwarded-Port' => '443',
        ])
        ->get('/_proxy-check');

    $response->assertOk()->assertExactJson([
        'secure' => true,
        'url' => 'https://rezvani.coolgards.com/dashboard',
    ]);
});
