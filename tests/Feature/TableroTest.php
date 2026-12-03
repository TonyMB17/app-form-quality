<?php
namespace Tests\Feature;

use App\Models\User;
use Database\Seeders\EncuestaItemsSeeder;
use Database\Seeders\UsuarioPruebaSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class TableroTest extends TestCase
{
    use RefreshDatabase;
    private int $periodo;
    protected function setUp(): void
    {
        parent::setUp();
        $this->artisan('establecimientos:importar', ['archivo' => base_path('Listado de Establecimientos.xls')])->assertSuccessful();
        $this->seed([UsuarioPruebaSeeder::class, EncuestaItemsSeeder::class]);
        $this->actingAs(User::sole());
        $this->periodo = DB::table('periodos')->value('id');
    }
    private function survey(int $eess, int $numero, ?int $userId = null): int
    {
        $id = DB::table('encuestas')->insertGetId(['establecimiento_id' => $eess, 'periodo_id' => $this->periodo, 'user_id' => $userId ?? auth()->id(), 'numero' => $numero, 'fecha' => '2026-11-06']);
        foreach (range(1,22) as $i) {
            DB::table('respuestas')->insert(['encuesta_id' => $id, 'item' => $i, 'expectativa' => $i === 4 ? 'No aplica' : ($i >= 5 ? null : '4'), 'percepcion' => $i === 1 ? '7' : ($i === 2 ? '4' : '1')]);
        }
        return $id;
    }
    public function test_counts_gaps_and_filtered_list_share_the_same_scope(): void
    {
        $own = User::sole()->establecimiento_id;
        $this->survey($own, 1);
        $this->survey($own, 2);
        $this->survey(DB::table('establecimientos')->where('id', '!=', $own)->value('id'), 1);
        $this->get('/tablero')->assertForbidden();
        $this->artisan('piloto:administrador', ['--eess' => [DB::table('establecimientos')->where('id', $own)->value('codigo_renipress')]])->assertSuccessful();
        $this->actingAs(User::where('role', 'administrador')->firstOrFail());
        $this->get('/tablero')->assertInertia(fn (AssertableInertia $p) => $p->component('Tablero', false)
            ->where('resumen.encuestas', 2)->where('resumen.establecimientos', 1)->where('resumen.validos', 6)->where('resumen.satisfechos', 4)->where('resumen.excluidos', 38)
            ->has('datos_generales.cuentas', 1)->where('datos_generales.cuentas.0.encuestas', 2)->where('datos_generales.cuentas.0.realizadas', 2)->where('datos_generales.cuentas.0.meta', 5)
            ->where('datos_generales.periodo_meta.id', $this->periodo)->where('datos_generales.microredes.0.total', 2)->where('datos_generales.distribuciones.sexo.0.total', 2)->has('comparacion', 1)->where('comparacion.0.encuestas', 2)->has('comparacion.0.items', 22)->where('comparacion.0.items.0.validos', 2)->where('comparacion.0.items.0.satisfechos', 2)->where('comparacion.0.items.2.satisfechos', 0)->where('comparacion.0.items.3.validos', 0)
            ->where('encuestas.total', 2)->has('catalogo', 1)->where('items.0.satisfechos', 2)->where('items.1.satisfechos', 2)->where('items.2.satisfechos', 0)
            ->where('items.3.no_aplica', 2)->where('items.4.incompletos', 2)->where('dimensiones.0.validos', 6)->where('dimensiones.1.validos', 0));
        $this->get('/tablero')->assertInertia(fn (AssertableInertia $p) => $p->missing('filtros.version')->where('resumen.encuestas', 2));
        $other = DB::table('establecimientos')->where('id', '!=', $own)->value('id');
        $this->get('/tablero?eess='.$other)->assertSessionHasErrors('eess');
    }

    public function test_dashboard_filter_scopes_surveys_to_an_authorized_digitador(): void
    {
        $eess = User::sole()->establecimiento_id;
        $this->survey($eess, 1);
        $otherDigitador = User::create(['name' => 'Zzz digitador alterno', 'dni' => '99000020', 'password' => 'test-password']);
        $otherDigitador->role = 'digitador';
        $otherDigitador->establecimiento_id = $eess;
        $otherDigitador->save();
        $this->survey($eess, 2, $otherDigitador->id);

        $this->artisan('piloto:administrador', ['--eess' => [DB::table('establecimientos')->where('id', $eess)->value('codigo_renipress')]])->assertSuccessful();
        $this->actingAs(User::where('role', 'administrador')->firstOrFail());

        $this->get('/tablero?digitador='.$otherDigitador->id)->assertInertia(fn (AssertableInertia $p) => $p
            ->where('filtros.digitador', (string) $otherDigitador->id)
            ->where('resumen.encuestas', 1)
            ->where('resumen.validos', 3)
            ->where('resumen.satisfechos', 2)
            ->where('encuestas.total', 1)
            ->where('encuestas.data.0.numero', 2)
            ->has('digitadores', 2)
            ->has('datos_generales.cuentas', 1)
            ->where('datos_generales.cuentas.0.id', $otherDigitador->id)
            ->where('datos_generales.cuentas.0.encuestas', 1)
            ->where('datos_generales.cuentas.0.realizadas', 1)
            ->where('datos_generales.cuentas.0.meta', 5));

        $outsideEess = DB::table('establecimientos')->where('id', '!=', $eess)->value('id');
        $outsideDigitador = User::create(['name' => 'Digitador fuera del ámbito', 'dni' => '99000021', 'password' => 'test-password']);
        $outsideDigitador->role = 'digitador';
        $outsideDigitador->establecimiento_id = $outsideEess;
        $outsideDigitador->save();
        $this->get('/tablero?digitador='.$outsideDigitador->id)->assertSessionHasErrors('digitador');
    }

    public function test_excel_is_admin_only_and_contains_authorized_numeric_results(): void
    {
        $user = User::sole();
        $this->get('/tablero/excel?seccion=completo')->assertForbidden();
        $own = $user->establecimiento_id;
        $this->survey($own, 1);
        $other = DB::table('establecimientos')->where('id', '!=', $own)->value('id');
        $this->survey($other, 1);
        $user->role = 'administrador';
        $user->save();
        $this->actingAs($user);
        $this->get('/tablero/excel?seccion=completo')->assertForbidden();
        DB::table('administrador_establecimiento')->insert(['user_id'=>$user->id,'establecimiento_id'=>$own]);
        $this->getJson('/tablero/excel?seccion=invalid')->assertUnprocessable();
        $this->getJson('/tablero/excel?seccion=completo&eess='.$other)->assertUnprocessable();
        DB::table('establecimientos')->where('id',$own)->update(['nombre'=>'=1+1']);
        $response = $this->get('/tablero/excel?seccion=completo')->assertOk();
        $path = $response->baseResponse->getFile()->getPathname();
        try {
            $book = \PhpOffice\PhpSpreadsheet\IOFactory::load($path);
            $this->assertCount(9, $book->getAllSheets());
            $q = $book->getSheetByName('Preguntas');
            $this->assertEquals(1, $q->getCell('E2')->getValue());
            $this->assertEquals(1, $q->getCell('H2')->getValue());
            $this->assertEquals(0, $q->getCell('H4')->getValue());
            $this->assertNull($q->getCell('H5')->getValue());
            $this->assertEquals(1, $q->getCell('K5')->getValue());
            $this->assertSame('s', $book->getSheetByName('Establecimientos')->getCell('A2')->getDataType());
            $this->assertSame('=1+1', $book->getSheetByName('Establecimientos')->getCell('B2')->getValue());
            $this->assertSame('s', $book->getSheetByName('Establecimientos')->getCell('B2')->getDataType());
            $book->disconnectWorksheets();
        } finally { unlink($path); }
        $response = $this->get('/tablero/excel?seccion=microredes')->assertOk();
        $path = $response->baseResponse->getFile()->getPathname();
        try {
            $book = \PhpOffice\PhpSpreadsheet\IOFactory::load($path);
            $this->assertSame(['Resumen','Microredes','Microredes por pregunta'], $book->getSheetNames());
            $book->disconnectWorksheets();
        } finally { unlink($path); }
        $response = $this->get('/tablero/excel?seccion=usuarios&digitador='.$user->id)->assertSessionHasErrors('digitador');
        DB::table('respuestas')->delete();
        DB::table('encuestas')->delete();
        $response = $this->get('/tablero/excel?seccion=general')->assertOk();
        $path = $response->baseResponse->getFile()->getPathname();
        try {
            $book = \PhpOffice\PhpSpreadsheet\IOFactory::load($path);
            $this->assertSame(['Resumen','Dimensiones','Preguntas'], $book->getSheetNames());
            $this->assertNull($book->getSheetByName('Preguntas')->getCell('H2')->getValue());
            $this->assertSame('Sin datos válidos', $book->getSheetByName('Preguntas')->getCell('J2')->getValue());
            $book->disconnectWorksheets();
        } finally { unlink($path); }
        $this->post('/salir');
        $this->get('/tablero/excel?seccion=completo')->assertRedirect('/ingresar');
    }

    public function test_export_semaphore_uses_unrounded_thresholds(): void
    {
        foreach ([[10,6,'En proceso'],[10,4,'En proceso'],[10,3,'Por mejorar'],[10,7,'Aceptable'],[0,0,'Sin datos válidos']] as [$valid,$satisfied,$label]) {
            $this->assertSame($label, \App\Support\ResultsWorkbook::metrics(['validos'=>$valid,'satisfechos'=>$satisfied])[5]);
        }
    }

    public function test_admin_must_have_explicit_scope_and_detail_uses_it(): void
    {
        $user = User::sole();
        $allowed = $user->establecimiento_id;
        $id = $this->survey($allowed, 1);
        $other = DB::table('establecimientos')->where('id', '!=', $allowed)->value('id');
        $outside = $this->survey($other, 1);
        $this->get('/tablero')->assertForbidden();
        $user->role = 'administrador'; $user->save();
        $this->actingAs($user)->get('/tablero')->assertForbidden();
        DB::table('administrador_establecimiento')->insert(['user_id' => $user->id, 'establecimiento_id' => $allowed]);
        $this->get('/tablero')->assertInertia(fn (AssertableInertia $p) => $p->where('resumen.encuestas', 1)->has('catalogo', 1)->has('comparacion', 1)->where('comparacion.0.id', $allowed));
        $this->get('/encuestas')->assertInertia(fn (AssertableInertia $p) => $p->component('Encuestas/Lista', false)->where('es_admin', true)->where('eess', null)->where('encuestas.total', 1));
        $this->get('/encuestas/'.$id)->assertOk();
        $this->get('/encuestas/'.$outside)->assertNotFound();
        $this->get('/encuestas/nueva')->assertForbidden();
        $this->get('/encuestas/'.$id.'/editar')->assertForbidden();
        $this->post('/salir');
        $this->get('/tablero')->assertRedirect('/ingresar');
    }
}
