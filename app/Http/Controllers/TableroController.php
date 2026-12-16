<?php
namespace App\Http\Controllers;

use App\Support\ResultsData;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;

class TableroController extends Controller
{
    public function index(Request $request, ResultsData $results)
    {
        return Inertia::render('Tablero', $results->build($request));
    }

    public function comparison(Request $request, ResultsData $results): JsonResponse
    {
        return response()->json(['comparacion' => $results->comparison($request)])
            ->header('Cache-Control', 'private, no-store');
    }
}
