<?php
namespace Database\Seeders;

use App\Support\EncuestaItems;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class EncuestaItemsSeeder extends Seeder
{
    public function run(): void
    {
        foreach (EncuestaItems::all() as $item) {
            DB::table('items')->updateOrInsert(['numero' => $item['numero']], ['dimension' => $item['dimension']]);
        }
        if (app()->environment(['local', 'testing'])) {
            DB::table('periodos')->insertOrIgnore(['nombre' => 'Piloto técnico 2026', 'inicio' => '2026-01-01', 'fin' => '2026-12-31', 'habilitado' => true, 'estado' => 'publicado', 'abre_at' => '2026-01-01 00:00:00', 'cierra_at' => '2027-01-01 00:00:00']);
        }
    }
}
