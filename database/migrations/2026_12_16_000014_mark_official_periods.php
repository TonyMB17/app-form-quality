<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('periodos', function (Blueprint $table) {
            $table->boolean('oficial')->default(false);
        });

        // Only the previously confirmed campaign. Other periods require explicit designation.
        DB::table('periodos')->where('nombre', 'Periodo oficial - Noviembre 2026')
            ->where('abre_at', '2026-11-19 00:00:00')->where('cierra_at', '2026-12-01 00:00:00')
            ->update(['oficial' => true]);
    }

    public function down(): void
    {
        Schema::table('periodos', fn (Blueprint $table) => $table->dropColumn('oficial'));
    }
};
