<?php

use App\Http\Controllers\DashBoardController;
use App\Http\Controllers\SwmDashboardController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::post('dashboard', function (Request $request) {
    $request->merge(["dashboard"=>"dashboard"]);
    return($request->all());
});

Route::middleware(['auth:sanctum',"expireBearerToken","setUlb"])->group(function () {
    Route::controller(DashBoardController::class)->group(function(){
        Route::prefix("/swm")->group(function(){
            Route::post("demand-collection-due","swmDemandCollectionCurrentYear");
            Route::post("monthly-collection","monthlyCollection");
            Route::post("applied-consumer","appliedConnectionCurrentYear");
            Route::post("rfidmap-not-map","totalRFIDMapNotMap");
        });
    });

    // Role-aware operations dashboard (menu permission + ward scope enforced in controller)
    Route::controller(SwmDashboardController::class)->group(function(){
        Route::post("access","access");
        Route::prefix("/swm")->group(function(){
            Route::post("overview","overview");
            Route::post("ward-performance","wardPerformance");
            Route::post("team-performance","teamPerformance");
        });
    });
});

