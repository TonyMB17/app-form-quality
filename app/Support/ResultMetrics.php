<?php

namespace App\Support;

final class ResultMetrics
{
    // The workbook labels equipment as P21. In the current instrument it is P22.
    public const BUEN_TRATO = [1, 3, 9, 10, 17, 22];

    /** Rates are fractions. Round only when displaying them. */
    public static function fromCounts(int $valid, int $satisfied): array
    {
        $unsatisfied = $valid - $satisfied;

        return [
            'validos' => $valid,
            'satisfechos' => $satisfied,
            'insatisfechos' => $unsatisfied,
            'satisfaccion' => $valid ? $satisfied / $valid : null,
            'insatisfaccion' => $valid ? $unsatisfied / $valid : null,
            'estado' => match (true) {
                $valid === 0 => 'Sin datos válidos',
                100 * $unsatisfied > 60 * $valid => 'Por mejorar',
                100 * $unsatisfied >= 40 * $valid => 'En proceso',
                default => 'Aceptable',
            },
        ];
    }

    public static function aggregate(array $items, int $surveys): array
    {
        $valid = array_sum(array_column($items, 'validos'));

        return self::fromCounts($valid, array_sum(array_column($items, 'satisfechos'))) + [
            'excluidos' => $surveys * count($items) - $valid,
        ];
    }

    public static function buenTrato(array $items, int $surveys): array
    {
        $byNumber = array_column($items, null, 'numero');
        $selected = array_map(fn (int $number) => $byNumber[$number], self::BUEN_TRATO);

        return ['preguntas' => self::BUEN_TRATO] + self::aggregate($selected, $surveys);
    }
}
