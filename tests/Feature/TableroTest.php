<?php
namespace Tests\Feature;

use App\Models\User;
use Database\Seeders\EncuestaItemsSeeder;
use Database\Seeders\UsuarioPruebaSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Reader\IReader;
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
            ->where('datos_generales.periodo_meta.id', $this->periodo)->where('datos_generales.microredes.0.total', 2)
            ->where('datos_generales.distribuciones.sexo', fn ($rows) => $rows->pluck('total', 'nombre')->get('Sin dato') === 2)
            ->missing('comparacion')
            ->where('encuestas.total', 2)->has('catalogo', 1)->where('items.0.satisfechos', 2)->where('items.1.satisfechos', 2)->where('items.2.satisfechos', 0)
            ->where('items.3.no_aplica', 2)->where('items.4.incompletos', 2)->where('dimensiones.0.validos', 6)->where('dimensiones.1.validos', 0));
        $this->get('/tablero')->assertInertia(fn (AssertableInertia $p) => $p->missing('filtros.version')->where('resumen.encuestas', 2));
        $this->getJson('/tablero/comparacion?modo=establecimientos')->assertOk()
            ->assertJsonCount(1, 'comparacion')->assertJsonPath('comparacion.0.id', $own)
            ->assertJsonPath('comparacion.0.encuestas', 2)->assertJsonCount(22, 'comparacion.0.items')
            ->assertJsonPath('comparacion.0.items.0.validos', 2)->assertJsonPath('comparacion.0.items.0.satisfechos', 2)
            ->assertJsonPath('comparacion.0.items.2.satisfechos', 0)->assertJsonPath('comparacion.0.items.3.validos', 0);
        $other = DB::table('establecimientos')->where('id', '!=', $own)->value('id');
        $this->get('/tablero?eess='.$other)->assertSessionHasErrors('eess');
    }

    public function test_comparison_queries_only_run_on_request_and_are_scoped_to_authorized_facilities(): void
    {
        $user = User::sole();
        $own = $user->establecimiento_id;
        [$second, $empty, $outside] = DB::table('establecimientos')->where('id', '!=', $own)->limit(3)->pluck('id')->all();
        DB::table('establecimientos')->whereIn('id', [$own, $second, $outside])->update(['microred' => 'CENTRO']);
        DB::table('establecimientos')->where('id', $empty)->update(['microred' => 'NORTE']);
        $this->survey($own, 1);
        $otherSurvey = $this->survey($second, 1);
        DB::table('respuestas')->where('encuesta_id', $otherSurvey)->where('item', 1)->update(['percepcion' => '1']);
        $this->survey($outside, 1);

        $url = '/tablero/comparacion?modo=';
        $this->getJson($url.'microredes')->assertForbidden();
        $user->role = 'administrador';
        $user->save();
        $this->actingAs($user);
        $this->getJson($url.'establecimientos')->assertForbidden();
        foreach ([$own, $second, $empty] as $id) {
            DB::table('administrador_establecimiento')->insert(['user_id' => $user->id, 'establecimiento_id' => $id]);
        }
        $this->getJson($url.'invalido')->assertUnprocessable();
        $this->getJson($url.'microredes&eess='.$outside)->assertUnprocessable();
        $this->getJson($url.'establecimientos&digitador=99999')->assertUnprocessable();

        DB::enableQueryLog();
        $territoryQueries = fn () => collect(DB::getQueryLog())->pluck('query')->filter(fn ($sql) => str_contains($sql, 'territorio'));
        $this->get('/tablero')->assertInertia(fn (AssertableInertia $p) => $p->missing('comparacion')->where('resumen.encuestas', 2));
        $download = $this->get('/tablero/excel?seccion=general')->assertOk();
        unlink($download->baseResponse->getFile()->getPathname());
        $this->assertCount(0, $territoryQueries());

        $this->getJson($url.'microredes')->assertOk()->assertJsonCount(2, 'comparacion')
            ->assertJsonPath('comparacion.0.nombre', 'CENTRO')->assertJsonPath('comparacion.0.encuestas', 2)
            ->assertJsonPath('comparacion.0.items.0.validos', 2)->assertJsonPath('comparacion.0.items.0.satisfechos', 1)
            ->assertJsonPath('comparacion.1.nombre', 'NORTE')->assertJsonPath('comparacion.1.encuestas', 0)
            ->assertJsonPath('comparacion.1.items.0.validos', 0)->assertJsonMissingPath('resumen');
        $this->assertCount(2, $territoryQueries());
        DB::disableQueryLog();
        $this->getJson($url.'establecimientos&microred=CENTRO')->assertOk()->assertJsonCount(2, 'comparacion');
        $this->getJson($url.'microredes&eess='.$second)->assertOk()->assertJsonCount(1, 'comparacion')
            ->assertJsonPath('comparacion.0.encuestas', 1)->assertJsonPath('comparacion.0.items.0.satisfechos', 0);

        // Two surveys at the first facility, one at the second. Both export paths must weight by pairs.
        $this->survey($own, 2);
        foreach (['completo', 'microredes', 'establecimientos'] as $section) {
            $download = $this->get('/tablero/excel?microred=CENTRO&seccion='.$section)->assertOk();
            $path = $download->baseResponse->getFile()->getPathname();
            try {
                $book = IOFactory::load($path);
                if ($section !== 'establecimientos') {
                    $networks = $book->getSheetByName('Microredes por pregunta');
                    $this->assertSame(23, $networks->getHighestDataRow());
                    $this->assertSame(3, $networks->getCell('G2')->getValue());
                    $this->assertEqualsWithDelta(2 / 3, $networks->getCell('J2')->getValue(), 1e-12);
                }
                if ($section !== 'microredes') {
                    $this->assertSame(45, $book->getSheetByName('EESS por pregunta')->getHighestDataRow());
                }
                if ($section !== 'completo') {
                    $this->assertSame(3, $book->getSheetCount());
                }
                $book->disconnectWorksheets();
            } finally {
                unlink($path);
            }
        }
    }

    public function test_profile_distributions_include_zero_counts_and_count_each_filtered_survey_once(): void
    {
        $user = User::sole();
        $own = $user->establecimiento_id;
        $first = $this->survey($own, 1);
        $second = $this->survey($own, 2);
        DB::table('encuestas')->where('id', $first)->update(['condicion'=>2, 'sexo'=>2, 'estudios'=>5, 'seguro'=>3, 'paciente'=>2, 'personal'=>6]);
        DB::table('encuestas')->where('id', $second)->update(['condicion'=>1, 'sexo'=>2, 'estudios'=>5, 'seguro'=>1, 'paciente'=>2, 'personal'=>null]);
        $this->survey(DB::table('establecimientos')->where('id', '!=', $own)->value('id'), 1);
        $this->artisan('piloto:administrador', ['--eess' => [DB::table('establecimientos')->where('id', $own)->value('codigo_renipress')]])->assertSuccessful();
        $this->actingAs(User::where('role', 'administrador')->sole());
        $this->get('/tablero?digitador='.$user->id)->assertInertia(fn (AssertableInertia $p) => $p
            ->where('resumen.encuestas', 2)
            ->has('datos_generales.distribuciones', 6)
            ->where('datos_generales.distribuciones', fn ($groups) => $groups->every(fn ($rows) => collect($rows)->sum('total') === 2))
            ->where('datos_generales.distribuciones.sexo', fn ($rows) => $rows->pluck('total', 'nombre')->all() === ['Masculino'=>0, 'Femenino'=>2])
            ->where('datos_generales.distribuciones.seguro', fn ($rows) => $rows->pluck('total', 'nombre')->all() === ['SIS'=>1, 'Ninguno'=>0, 'Otro'=>1])
            ->where('datos_generales.distribuciones.personal', fn ($rows) => $rows->pluck('total', 'nombre')->get('Sin dato') === 1));
    }

    public function test_goals_keep_individual_targets_including_inactive_and_zero_survey_accounts(): void
    {
        $first = User::sole();
        $own = $first->establecimiento_id;
        DB::table('establecimientos')->where('id', $own)->update(['meta_encuestas' => 2]);
        $other = User::create(['name' => 'Zeta prueba', 'dni' => '99000031', 'password' => 'test-password']);
        $other->role = 'digitador';
        $other->establecimiento_id = $own;
        $other->activo = false;
        $other->save();
        foreach (range(1, 3) as $number) {
            $this->survey($own, $number, $first->id);
        }
        $this->artisan('piloto:administrador', ['--eess' => [DB::table('establecimientos')->where('id', $own)->value('codigo_renipress')]])->assertSuccessful();
        $this->actingAs(User::where('role', 'administrador')->sole());
        $this->get('/tablero?periodo='.$this->periodo)->assertInertia(fn (AssertableInertia $p) => $p
            ->has('datos_generales.cuentas', 2)
            ->where('datos_generales.cuentas', function ($accounts) use ($first, $other) {
                $byId = $accounts->keyBy('id');
                return $byId[$first->id]['activo'] && $byId[$first->id]['realizadas'] === 3
                    && !$byId[$other->id]['activo'] && $byId[$other->id]['realizadas'] === 0
                    && $accounts->every(fn ($account) => $account['meta'] === 2);
            }));

        $response = $this->get('/tablero/excel?seccion=metas&periodo='.$this->periodo)->assertOk();
        $path = $response->baseResponse->getFile()->getPathname();
        try {
            $book = IOFactory::load($path);
            $values = array_column($book->getSheet(0)->toArray(null, false, false), 4, 3);
            $this->assertEquals(0.5, $values['Avance conjunto']);
            $this->assertSame(2, $values['Encuestas pendientes']);
            $this->assertSame(1, $values['Encuestas adicionales']);
            $this->assertSame(1, $values['Digitadores con pendientes']);
            $this->assertSame(1, $values['Digitadores con meta alcanzada']);
            $goals = $book->getSheetByName('Digitadores');
            $this->assertSame($other->id, $goals->getCell('A2')->getValue());
            $this->assertSame('Sin avance', $goals->getCell('K2')->getValue());
            $this->assertSame('Inactiva', $goals->getCell('M2')->getValue());
            $this->assertEquals(1.5, $goals->getCell('I3')->getValue());
            $this->assertSame(1, $goals->getCell('L3')->getValue());
            $this->assertSame('Meta alcanzada', $goals->getCell('K3')->getValue());
            $this->assertNotEmpty($goals->getConditionalStyles('I2:I3'));
            $book->disconnectWorksheets();
        } finally {
            unlink($path);
        }
    }

    public function test_excel_without_a_started_period_leaves_progress_and_missing_rates_blank(): void
    {
        $own = User::sole()->establecimiento_id;
        DB::table('periodos')->update(['estado' => 'borrador']);
        $this->artisan('piloto:administrador', ['--eess' => [DB::table('establecimientos')->where('id', $own)->value('codigo_renipress')]])->assertSuccessful();
        $this->actingAs(User::where('role', 'administrador')->sole());
        $response = $this->get('/tablero/excel?seccion=completo')->assertOk();
        $path = $response->baseResponse->getFile()->getPathname();
        try {
            $book = IOFactory::load($path, IReader::LOAD_WITH_CHARTS);
            $goals = $book->getSheetByName('Digitadores');
            $this->assertSame('Sin periodo', $goals->getCell('K2')->getValue());
            foreach (['G2', 'I2', 'J2', 'L2'] as $cell) {
                $this->assertNull($goals->getCell($cell)->getValue());
            }
            $this->assertSame(0, $book->getSheetByName('Dimensiones')->getChartCount());
            $this->assertSame(0, $book->getSheetByName('Buen trato')->getChartCount());
            $this->assertNull($book->getSheetByName('Buen trato')->getCell('H2')->getValue());
            $this->assertSame('Sin datos válidos', $book->getSheetByName('Buen trato')->getCell('I2')->getValue());
            $this->assertStringContainsString('Sin registros', $book->getSheetByName('Perfil de encuestados')->getCell('A2')->getValue());
            $book->disconnectWorksheets();
        } finally {
            unlink($path);
        }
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

    public function test_instrument_matches_report_dimensions_and_buen_trato_subjects(): void
    {
        $items = collect(\App\Support\EncuestaItems::all())->keyBy('numero');
        $this->assertSame([
            'Fiabilidad' => range(1, 5),
            'Capacidad de respuesta' => range(6, 9),
            'Seguridad' => range(10, 13),
            'Empatía' => range(14, 18),
            'Aspectos tangibles' => range(19, 22),
        ], $items->groupBy('dimension')->map(fn ($group) => $group->pluck('numero')->all())->all());

        foreach ([1 => 'sin diferencia', 3 => 'horario publicado', 9 => 'resolvió inmediatamente',
                  10 => 'privacidad', 17 => 'sobre su salud', 22 => 'equipos disponibles'] as $number => $subject) {
            $this->assertStringContainsString($subject, $items[$number]['percepcion']);
        }
        $this->assertStringContainsString('baños limpios', $items[21]['percepcion']);
    }

    public function test_buen_trato_uses_equipment_and_weights_only_valid_pairs_in_scope(): void
    {
        $user = User::sole();
        $own = $user->establecimiento_id;
        $first = $this->survey($own, 1);
        $second = $this->survey($own, 2);
        $this->survey(DB::table('establecimientos')->where('id', '!=', $own)->value('id'), 1);
        DB::table('encuestas')->where('id', $first)->update(['paciente' => 2, 'personal' => 5, 'seguro' => 2]);
        // P01 is satisfied twice, P03 dissatisfied twice, P22 satisfied once (tie).
        // P21 is dissatisfied and must count only in the general and dimension results.
        foreach ([9 => ['No aplica', '7'], 10 => ['7', 'Sin respuesta'], 17 => ['7', null],
                  21 => ['7', '1'], 22 => ['6', '6']] as $number => [$expectation, $perception]) {
            DB::table('respuestas')->where('encuesta_id', $first)->where('item', $number)
                ->update(['expectativa' => $expectation, 'percepcion' => $perception]);
        }
        DB::table('respuestas')->where('encuesta_id', $second)->where('item', 22)->delete();
        $this->artisan('piloto:administrador', ['--eess' => [DB::table('establecimientos')->where('id', $own)->value('codigo_renipress')]])->assertSuccessful();
        $this->actingAs(User::where('role', 'administrador')->sole());
        $this->get('/tablero?digitador='.$user->id)->assertInertia(fn (AssertableInertia $p) => $p
            ->where('buen_trato.preguntas', [1, 3, 9, 10, 17, 22])
            ->where('buen_trato.validos', 5)->where('buen_trato.excluidos', 7)
            ->where('buen_trato.satisfechos', 3)->where('buen_trato.insatisfechos', 2)
            ->where('buen_trato.satisfaccion', 0.6)->where('buen_trato.insatisfaccion', 0.4)
            ->where('buen_trato.estado', 'En proceso')
            ->where('resumen.validos', 8)->where('resumen.satisfechos', 5)
            ->where('dimensiones.4.preguntas', [19, 20, 21, 22])
            ->where('dimensiones.4.satisfaccion', 0.5)
            ->where('items.20.estado', 'Por mejorar')->where('items.21.estado', 'Aceptable')
            ->where('items.8.no_aplica', 1)->where('items.9.sin_respuesta', 1)
            ->where('items.16.estado', 'Sin datos válidos')->where('items.16.satisfaccion', null)
            ->where('datos_generales.distribuciones.paciente', fn ($rows) => $rows->pluck('total', 'nombre')->get('Continuador') === 1)
            ->where('datos_generales.distribuciones.personal', fn ($rows) => $rows->pluck('total', 'nombre')->get('Odontólogo') === 1)
            ->where('datos_generales.distribuciones.seguro', fn ($rows) => $rows->pluck('total', 'nombre')->get('Ninguno') === 1));

        DB::table('respuestas')->whereIn('encuesta_id', [$first, $second])->where('item', '!=', 21)->delete();
        $this->get('/tablero')->assertInertia(fn (AssertableInertia $p) => $p
            ->where('resumen.validos', 1)->where('buen_trato.validos', 0)
            ->where('buen_trato.estado', 'Sin datos válidos')->where('buen_trato.satisfaccion', null)
            ->where('buen_trato.insatisfaccion', null)->where('buen_trato.excluidos', 12));
    }

    public function test_dashboard_and_workbook_match_hand_counted_pairs_beyond_the_first_page(): void
    {
        $digitador = User::sole();
        $own = $digitador->establecimiento_id;
        // Independent fixture: P01 ties, P21 always fails, P22 has just two valid pairs.
        // P04 and P17 exercise legacy or incomplete answers, never a numeric pair.
        foreach (range(1, 16) as $n) {
            $id = DB::table('encuestas')->insertGetId([
                'establecimiento_id' => $own, 'periodo_id' => $this->periodo,
                'user_id' => $digitador->id, 'numero' => $n, 'fecha' => '2026-11-06',
                'sexo' => $n <= 9 ? 1 : 2,
            ]);
            $pairs = [
                1 => ['4', '4'], 2 => ['4', $n <= 8 ? '7' : '1'], 3 => ['4', $n <= 4 ? '7' : '1'],
                4 => ['7', '99'], 9 => ['4', $n <= 3 ? '7' : ($n <= 5 ? '1' : 'Sin respuesta')],
                10 => ['4', $n <= 2 ? '7' : ($n <= 5 ? '1' : 'No aplica')],
                17 => ['7', null], 21 => ['7', '1'], 22 => ['4', $n === 1 ? '7' : ($n === 2 ? '1' : null)],
            ];
            $rows = [];
            foreach (range(1, 22) as $number) {
                [$e, $p] = $pairs[$number] ?? ['No aplica', 'No aplica'];
                $rows[] = ['encuesta_id' => $id, 'item' => $number, 'expectativa' => $e, 'percepcion' => $p];
            }
            DB::table('respuestas')->insert($rows);
        }
        $this->artisan('piloto:administrador', ['--eess' => [DB::table('establecimientos')->where('id', $own)->value('codigo_renipress')]])->assertSuccessful();
        $this->actingAs(User::where('role', 'administrador')->sole());
        $filters = http_build_query(['periodo' => $this->periodo, 'digitador' => $digitador->id, 'eess' => $own]);
        foreach ([1 => 15, 2 => 1] as $page => $size) {
            $this->get('/tablero?'.$filters.'&page='.$page)->assertInertia(fn (AssertableInertia $p) => $p
                ->has('encuestas.data', $size)->where('encuestas.total', 16)
                ->where('resumen.validos', 76)->where('resumen.satisfechos', 34)->where('resumen.excluidos', 276)
                ->where('resumen.satisfaccion', 34 / 76)->where('resumen.estado', 'En proceso')
                ->where('dimensiones.0.satisfaccion', 28 / 48)
                ->where('dimensiones.1.insatisfaccion', 0.4)->where('dimensiones.1.estado', 'En proceso')
                ->where('dimensiones.2.insatisfaccion', 0.6)->where('dimensiones.2.estado', 'En proceso')
                ->where('dimensiones.3.satisfaccion', null)->where('dimensiones.4.satisfaccion', 1 / 18)
                ->where('buen_trato.satisfaccion', 26 / 44)->where('buen_trato.excluidos', 52)
                ->where('datos_generales.distribuciones.sexo.0.total', 9)->where('datos_generales.cuentas.0.realizadas', 16));
        }
        $download = $this->get('/tablero/excel?seccion=completo&'.$filters)->assertOk();
        $path = $download->baseResponse->getFile()->getPathname();
        try {
            $book = IOFactory::load($path);
            $summary = array_column($book->getSheetByName('Resumen')->toArray(null, false, false), 1, 0);
            $this->assertSame(16, $summary['Encuestas']);
            $this->assertSame(276, $summary['Pares excluidos']);
            $this->assertEqualsWithDelta(34 / 76, $summary['Satisfacción'], 1e-12);
            foreach (['Dimensiones' => 'E2', 'Matriz de mejora' => 'G2', 'Microredes' => 'G2', 'Establecimientos' => 'I2'] as $tab => $cell) {
                $this->assertEqualsWithDelta(28 / 48, $book->getSheetByName($tab)->getCell($cell)->getValue(), 1e-12, $tab);
            }
            $this->assertNull($book->getSheetByName('Dimensiones')->getCell('E5')->getValue());
            $this->assertSame('En proceso', $book->getSheetByName('Dimensiones')->getCell('G4')->getValue());
            $this->assertEqualsWithDelta(26 / 44, $book->getSheetByName('Buen trato')->getCell('G2')->getValue(), 1e-12);
            $this->assertSame(16, $book->getSheetByName('Digitadores')->getCell('G2')->getValue());
            $profile = collect($book->getSheetByName('Perfil de encuestados')->toArray(null, false, false));
            $this->assertSame(9 / 16, $profile->firstWhere(1, 'Masculino')[4]);
            $book->disconnectWorksheets();
        } finally {
            unlink($path);
        }
    }

    public function test_official_period_default_and_explicit_scope_match_across_tabs_and_excel(): void
    {
        $this->travelTo(\Carbon\Carbon::parse('2026-12-16 11:00', 'America/Lima'));
        $user = User::sole();
        $own = $user->establecimiento_id;
        $this->survey($own, 1);
        $this->survey($own, 2);
        $official = DB::table('periodos')->insertGetId([
            'nombre' => 'Oficial anterior', 'estado' => 'cerrado', 'oficial' => true,
            'inicio' => '2025-01-01', 'fin' => '2025-01-31', 'abre_at' => '2025-01-01 00:00:00',
        ]);
        foreach (['borrador' => '2026-11-01', 'publicado' => '2027-02-01'] as $state => $date) {
            DB::table('periodos')->insert(['nombre' => $state, 'estado' => $state, 'oficial' => true,
                'inicio' => $date, 'fin' => $date, 'abre_at' => $date.' 00:00:00']);
        }
        $id = $this->survey($own, 3);
        DB::table('encuestas')->where('id', $id)->update(['periodo_id' => $official]);
        $this->artisan('piloto:administrador', ['--eess' => [DB::table('establecimientos')->where('id', $own)->value('codigo_renipress')]])->assertSuccessful();
        $this->actingAs(User::where('role', 'administrador')->sole());
        $this->get('/tablero')->assertInertia(fn (AssertableInertia $p) => $p
            ->where('filtros.periodo', (string) $official)->where('resumen.encuestas', 1)
            ->where('buen_trato.validos', 2)->missing('comparacion')
            ->where('datos_generales.periodo_meta.id', $official)->where('datos_generales.cuentas.0.realizadas', 1)
            ->where('datos_generales.microredes.0.total', 1)->where('encuestas.total', 1));
        $this->getJson('/tablero/comparacion?modo=microredes')->assertOk()->assertJsonPath('comparacion.0.encuestas', 1);
        $query = http_build_query(['periodo' => $this->periodo, 'eess' => $own, 'digitador' => $user->id,
            'microred' => DB::table('establecimientos')->where('id', $own)->value('microred')]);
        $this->getJson('/tablero/comparacion?modo=establecimientos&'.$query)->assertOk()
            ->assertJsonPath('comparacion.0.encuestas', 2)->assertJsonPath('comparacion.0.items.0.validos', 2);
        $this->get('/tablero?'.$query)->assertInertia(fn (AssertableInertia $p) => $p
            ->where('resumen.encuestas', 2)->where('datos_generales.cuentas.0.realizadas', 2)
            ->where('items.0.validos', 2)->where('dimensiones.0.validos', 6)->where('buen_trato.validos', 4));
        $this->get('/tablero?periodo=todos')->assertInertia(fn (AssertableInertia $p) => $p
            ->where('resumen.encuestas', 3)->where('filtros.periodo', 'todos')
            ->where('datos_generales.periodo_meta.id', $this->periodo)->where('datos_generales.cuentas.0.realizadas', 2));
        $this->getJson('/tablero?periodo=99999')->assertUnprocessable();
        $this->getJson('/tablero/excel?seccion=general&periodo=99999')->assertUnprocessable();
        $response = $this->get('/tablero/excel?seccion=general&'.$query)->assertOk();
        $path = $response->baseResponse->getFile()->getPathname();
        try {
            $book = \PhpOffice\PhpSpreadsheet\IOFactory::load($path);
            $rows = $book->getSheetByName('Resumen')->toArray();
            $values = array_column($rows, 1, 0);
            $this->assertSame('Piloto técnico 2026', $values['Alcance temporal']);
            $this->assertEquals(2, $values['Encuestas']);
            $book->disconnectWorksheets();
        } finally {
            unlink($path);
        }
        foreach (['variables' => 'Perfil de encuestados', 'metas' => 'Digitadores',
                  'matriz' => 'Matriz de mejora', 'buen_trato' => 'Buen trato'] as $section => $sheet) {
            $response = $this->get('/tablero/excel?seccion='.$section.'&'.$query)->assertOk();
            $path = $response->baseResponse->getFile()->getPathname();
            try {
                $book = \PhpOffice\PhpSpreadsheet\IOFactory::load($path);
                $this->assertSame(['Resumen', $sheet], $book->getSheetNames());
                if ($section === 'variables') {
                    $rows = collect($book->getSheetByName($sheet)->toArray(null, true, false))->where(0, 'Sexo');
                    $this->assertSame([0, 0, 2], $rows->pluck(2)->all());
                    $this->assertSame([2, 2, 2], $rows->pluck(3)->all());
                    $this->assertEquals([0, 0, 1], $rows->pluck(4)->all());
                }
                $book->disconnectWorksheets();
            } finally {
                unlink($path);
            }
        }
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
            $book = IOFactory::load($path, IReader::LOAD_WITH_CHARTS);
            $this->assertSame(['Resumen', 'Dimensiones', 'Preguntas', 'Perfil de encuestados', 'Matriz de mejora',
                'Buen trato', 'Digitadores', 'Microredes', 'Microredes por pregunta', 'Establecimientos', 'EESS por pregunta'],
                $book->getSheetNames());
            $this->assertSame("sheet://'Buen trato'!A1", $book->getSheet(0)->getCell('D20')->getHyperlink()->getUrl());
            $dimensions = $book->getSheetByName('Dimensiones');
            $this->assertSame('P01, P02, P03, P04, P05', $dimensions->getCell('H2')->getValue());
            $this->assertSame(1, $dimensions->getChartCount());
            $care = $book->getSheetByName('Buen trato');
            $this->assertSame(['P01', 'P03', 'P09', 'P10', 'P17', 'P22'], array_column($care->rangeToArray('A3:A8'), 0));
            $this->assertSame(1, $care->getChartCount());
            $chart = $care->getChartByIndex(0);
            $this->assertFalse($chart->getPlotVisibleOnly());
            $series = $chart->getPlotArea()->getPlotGroupByIndex(0);
            $this->assertStringEndsWith('!$G$3:$G$8', $series->getPlotValuesByIndex(0)->getDataSource());
            $this->assertStringEndsWith('!$H$3:$H$8', $series->getPlotValuesByIndex(1)->getDataSource());
            $matrix = $book->getSheetByName('Matriz de mejora');
            $this->assertSame(28, $matrix->getHighestDataRow());
            $this->assertSame(0, $matrix->getRowDimension(2)->getOutlineLevel());
            $this->assertSame(1, $matrix->getRowDimension(3)->getOutlineLevel());
            $this->assertSame('E5F3EC', $matrix->getStyle('I3')->getFill()->getStartColor()->getRGB());
            $this->assertSame('FCE4E6', $matrix->getStyle('I5')->getFill()->getStartColor()->getRGB());
            $this->assertSame('EEEEF2', $matrix->getStyle('I6')->getFill()->getStartColor()->getRGB());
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
        foreach ([[10,6,'En proceso'],[10,4,'En proceso'],[10000,3999,'Por mejorar'],[10000,6001,'Aceptable'],[0,0,'Sin datos válidos']] as [$valid,$satisfied,$label]) {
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
        $this->get('/tablero')->assertInertia(fn (AssertableInertia $p) => $p->where('resumen.encuestas', 1)->has('catalogo', 1)->missing('comparacion'));
        $this->getJson('/tablero/comparacion?modo=establecimientos')->assertOk()
            ->assertJsonCount(1, 'comparacion')->assertJsonPath('comparacion.0.id', $allowed);
        $this->get('/encuestas')->assertInertia(fn (AssertableInertia $p) => $p->component('Encuestas/Lista', false)->where('es_admin', true)->where('eess', null)->where('encuestas.total', 1));
        $this->get('/encuestas/'.$id)->assertOk();
        $this->get('/encuestas/'.$outside)->assertNotFound();
        $this->get('/encuestas/nueva')->assertForbidden();
        $this->get('/encuestas/'.$id.'/editar')->assertForbidden();
        $this->post('/salir');
        $this->get('/tablero')->assertRedirect('/ingresar');
    }
}
