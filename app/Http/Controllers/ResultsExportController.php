<?php
namespace App\Http\Controllers;

use App\Support\ResultsData;
use App\Support\ResultsWorkbook;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

class ResultsExportController extends Controller
{
    public function __invoke(Request $request, ResultsData $results, ResultsWorkbook $export)
    {
        abort_unless($request->user()->role === 'administrador', 403);
        $validated = $request->validate(['seccion'=>['required',Rule::in([
            'completo', 'general', 'microredes', 'establecimientos', 'usuarios',
            'variables', 'matriz', 'buen_trato', 'metas',
        ])]]);
        $data = DB::transaction(fn()=> $results->build($request, $validated['seccion']));
        $book = $export->build($data, $validated['seccion']);
        $path = tempnam(sys_get_temp_dir(), 'results-');
        try {
            (new Xlsx($book))->setIncludeCharts(true)->save($path);
        } catch (\Throwable $error) {
            if (is_file($path)) unlink($path);
            throw $error;
        } finally {
            $book->disconnectWorksheets();
        }
        return response()->download($path, 'resultados-'.$validated['seccion'].'-'.now('America/Lima')->format('Ymd-His').'.xlsx',
            ['Content-Type'=>'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Cache-Control'=>'private, no-store'])
            ->deleteFileAfterSend(true);
    }
}
