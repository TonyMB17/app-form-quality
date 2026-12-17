<?php

namespace App\Support;

use Illuminate\Support\Collection;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;

class ResultsWorkbook
{
    private const METRICS = ['Pares válidos', 'Satisfechos', 'Insatisfechos', 'Satisfacción', 'Insatisfacción', 'Estado'];

    public static function metrics(array $row): array
    {
        $metrics = ResultMetrics::fromCounts((int) $row['validos'], (int) $row['satisfechos']);
        return [$metrics['validos'], $metrics['satisfechos'], $metrics['insatisfechos'],
            $metrics['satisfaccion'], $metrics['insatisfaccion'], $metrics['estado']];
    }

    private function sheet(Spreadsheet $book, string $name, array $headers, iterable $rows, string $freeze, ?string $group = null): Worksheet
    {
        $sheet = $book->createSheet()->setTitle($name);
        ResultsSheet::table($sheet, $headers, $rows, $freeze, $group);
        return $sheet;
    }

    public function build(array $data, string $section = 'completo'): Spreadsheet
    {
        $book = new Spreadsheet();
        $book->getDefaultStyle()->getFont()->setSize(10)->getColor()->setRGB('302942');
        $summary = $book->getActiveSheet()->setTitle('Resumen');
        $profile = $data['datos_generales'];
        $questions = collect($data['items'])->keyBy('numero');
        if (in_array($section, ['completo', 'general'], true)) {
            $this->reports($book, $data, $questions);
        }
        if (in_array($section, ['completo', 'usuarios', 'variables'], true)) {
            $this->profile($book, $profile, $data['resumen']['encuestas']);
        }
        if (in_array($section, ['completo', 'matriz'], true)) {
            $this->groups($book, 'Matriz de mejora', $data['dimensiones'], $questions, $data['resumen']['encuestas']);
        }
        if (in_array($section, ['completo', 'buen_trato'], true)) {
            $care = $data['buen_trato'];
            $sheet = $this->groups($book, 'Buen trato', [['nombre' => 'Buen trato'] + $care], $questions, $data['resumen']['encuestas']);
            if ($care['validos']) {
                ResultsSheet::comparison($sheet, 'Buen trato por pregunta', 'G', 'H', 3, 'G');
            }
        }
        $goals = [];
        if (in_array($section, ['completo', 'usuarios', 'metas'], true)) {
            $goals = $this->goals($book, $profile);
        }
        foreach (['microredes', 'establecimientos'] as $mode) {
            if ($section === 'completo' || $section === $mode) {
                $this->territories($book, $data['comparacion'], $questions, $mode === 'microredes', $section === 'completo');
            }
        }
        $this->summary($summary, $data, $goals, array_slice($book->getSheetNames(), 1));
        $book->setActiveSheetIndex(0);
        return $book;
    }

    private function summary(Worksheet $sheet, array $data, array $goals, array $links): void
    {
        $r = $data['resumen'];
        $filter = $data['filtros'];
        $scope = [
            'Generado (hora de Lima)' => $data['actualizado'],
            'Alcance temporal' => $data['periodo_seleccionado'] ?? 'Todos los periodos',
            'Periodos con encuestas' => implode(', ', $data['periodos_incluidos']) ?: 'Sin encuestas',
            'Microred' => $filter['microred'] ?? 'Todas las autorizadas',
            'Establecimiento' => !empty($filter['eess']) ? $data['catalogo']->firstWhere('id', $filter['eess'])->nombre : 'Todos los autorizados',
            'Digitador' => !empty($filter['digitador']) ? $data['digitadores']->firstWhere('id', (int) $filter['digitador'])['nombre'] : 'Todos los autorizados',
            'Periodo de metas' => $data['datos_generales']['periodo_meta']['nombre'] ?? 'Sin periodo',
        ];
        $results = [
            'Encuestas' => $r['encuestas'],
            'Establecimientos con encuestas' => $r['establecimientos'],
            'Pares esperados' => $r['encuestas'] * count($data['items']),
            'Pares excluidos' => $r['excluidos'],
            ...array_combine(self::METRICS, self::metrics($r)),
        ];

        ResultsSheet::setup($sheet);
        $sheet->getPageSetup()->setFitToHeight(1);
        foreach (['A' => 36, 'B' => 42, 'C' => 3, 'D' => 38, 'E' => 23] as $col => $width) {
            $sheet->getColumnDimension($col)->setWidth($width);
        }
        $sheet->getDefaultRowDimension()->setRowHeight(21);
        $sheet->getStyle('A1:E30')->getAlignment()->setWrapText(true)->setVertical('center');
        $sheet->mergeCells('A1:E1')->setCellValue('A1', 'Resultados de satisfacción  ·  Red de Salud Abancay');
        $sheet->getRowDimension(1)->setRowHeight(32);
        ResultsSheet::band($sheet, 'A1:E1');
        $sheet->getStyle('A1')->getFont()->setSize(14);
        $this->block($sheet, 'A', 'B', 3, 'Resultados generales', $results);
        $this->block($sheet, 'A', 'B', 15, 'Filtros y periodo de referencia', $scope);
        if ($goals) {
            $this->block($sheet, 'D', 'E', 3, 'Avance de metas por digitador', $goals);
        }
        $row = $goals ? 15 : 3;
        $sheet->mergeCells("D{$row}:E{$row}")->setCellValue('D'.$row, 'Ir a una hoja');
        ResultsSheet::band($sheet, "D{$row}:E{$row}", 'E8DFF7', '492875');
        foreach ($links as $name) {
            ++$row;
            $sheet->mergeCells("D{$row}:E{$row}")->setCellValue('D'.$row, $name);
            $sheet->getCell('D'.$row)->getHyperlink()->setUrl("sheet://'{$name}'!A1");
            $sheet->getStyle('D'.$row)->getFont()->setUnderline(true)->getColor()->setRGB('654399');
        }
        $notes = [
            'Se comparan pares de respuestas del 1 al 7. Hay satisfacción si la percepción iguala o supera la expectativa.',
            'Se excluyen «No aplica», «Sin respuesta» y vacíos. Pueden coincidir en un mismo par histórico. Sin pares válidos, el porcentaje queda vacío.',
            'Insatisfacción inferior al 40 % • Aceptable      |      Del 40 % al 60 % • En proceso      |      Superior al 60 % • Por mejorar',
        ];
        if ($goals) {
            $notes[] = 'La meta es la vigente del establecimiento actual. Las encuestas adicionales de una persona no compensan los pendientes de otra.';
        }
        if (in_array('Microredes', $links, true) || in_array('Establecimientos', $links, true)) {
            $notes[] = 'El total de encuestas de cada territorio se repite en sus filas. Usa una sola fila por territorio para contar encuestas.';
        }
        $row = max(22, $row) + 2;
        $sheet->mergeCells("A{$row}:E{$row}")->setCellValue('A'.$row, 'Cómo leer los resultados');
        ResultsSheet::band($sheet, "A{$row}:E{$row}", 'E8DFF7', '492875');
        foreach ($notes as $note) {
            ++$row;
            $sheet->mergeCells("A{$row}:E{$row}")->setCellValue('A'.$row, $note);
            $sheet->getRowDimension($row)->setRowHeight(30);
            $sheet->getStyle('A'.$row)->getAlignment()->setWrapText(true)->setVertical('center');
        }
    }

    private function block(Worksheet $sheet, string $left, string $right, int $line, string $title, array $values): void
    {
        $range = $left.$line.':'.$right.$line;
        $sheet->mergeCells($range)->setCellValue($left.$line, $title);
        ResultsSheet::band($sheet, $range, 'E8DFF7', '492875');
        foreach ($values as $label => $value) {
            ++$line;
            $cell = $right.$line;
            $sheet->setCellValue($left.$line, $label);
            ResultsSheet::write($sheet, $cell, $value);
            if (in_array($label, ['Satisfacción', 'Insatisfacción', 'Avance conjunto'], true)) {
                $format = $label === 'Avance conjunto' ? ResultsSheet::progressFormat($value) : '0.0%';
                $sheet->getStyle($cell)->getNumberFormat()->setFormatCode($format);
                $sheet->getStyle($cell)->getFont()->setBold(true);
            }
            if ($label === 'Estado') {
                ResultsSheet::status($sheet, $cell, $value);
            }
            if (is_string($value) && mb_strlen($value) > 32) {
                $sheet->getRowDimension($line)->setRowHeight(min(409, 5 + 15 * ceil(mb_strlen($value) / 32)));
            }
        }
    }

    private function reports(Spreadsheet $book, array $data, Collection $questions): void
    {
        $dimensions = $this->sheet($book, 'Dimensiones', ['Dimensión', ...self::METRICS, 'Preguntas', 'Pares excluidos'],
            $data['dimensiones']->map(fn ($d) => [$d['nombre'], ...self::metrics($d),
                implode(', ', array_map(fn ($n) => sprintf('P%02d', $n), $d['preguntas'])), $d['excluidos']]), 'B2');
        if ($data['resumen']['validos']) {
            ResultsSheet::comparison($dimensions, 'Resultados por dimensión', 'E', 'F', 2, 'H');
        }
        $this->sheet($book, 'Preguntas',
            ['Código', 'Dimensión', 'Texto expectativa', 'Texto percepción', ...self::METRICS, 'No aplica', 'Sin respuesta', 'Vacíos anteriores'],
            $questions->map(fn ($q) => [sprintf('P%02d', $q['numero']), $q['dimension'], $q['expectativa'], $q['percepcion'],
                ...self::metrics($q), $q['no_aplica'], $q['sin_respuesta'], $q['incompletos']]), 'C2', 'Dimensión');
    }

    private function profile(Spreadsheet $book, array $profile, int $total): void
    {
        $labels = ['condicion' => 'Condición del encuestado', 'sexo' => 'Sexo', 'paciente' => 'Tipo de paciente',
            'seguro' => 'Tipo de seguro', 'estudios' => 'Nivel de estudios', 'personal' => 'Personal que realizó la atención',
            'microred' => 'Microred de atención'];
        $groups = $profile['distribuciones'] + ['microred' => $profile['microredes']->sortByDesc('total')];
        $rows = [];
        foreach ($labels as $key => $label) {
            foreach ($groups[$key] as $bucket) {
                $bucket = (array) $bucket;
                $rows[] = [$label, $bucket['nombre'] ?? 'Sin dato', $bucket['total'], $total, $total ? $bucket['total'] / $total : null];
            }
        }
        $this->sheet($book, 'Perfil de encuestados', ['Variable', 'Categoría', 'Cantidad', 'Total encuestas', 'Porcentaje'],
            $rows, 'B2', 'Variable');
    }

    private function groups(Spreadsheet $book, string $name, iterable $groups, Collection $questions, int $surveys): Worksheet
    {
        $rows = [];
        foreach ($groups as $group) {
            $rows[] = ['Total', $group['nombre'], null, ...self::metrics($group), $group['excluidos']];
            foreach ($group['preguntas'] as $number) {
                $q = $questions[$number];
                $rows[] = [sprintf('P%02d', $number), $q['dimension'], $q['percepcion'], ...self::metrics($q), $surveys - $q['validos']];
            }
        }
        return $this->sheet($book, $name, ['Código', 'Dimensión o grupo', 'Texto de la pregunta', ...self::METRICS, 'Pares excluidos'],
            $rows, 'C2');
    }

    private function goals(Spreadsheet $book, array $profile): array
    {
        $period = $profile['periodo_meta']['nombre'] ?? null;
        $accounts = $profile['cuentas']->map(function ($u) use ($period) {
            $u['pending'] = $period !== null ? max(0, $u['meta'] - $u['realizadas']) : null;
            $u['extra'] = $period !== null ? max(0, $u['realizadas'] - $u['meta']) : null;
            $u['ratio'] = $period !== null && $u['meta'] ? $u['realizadas'] / $u['meta'] : null;
            $u['status'] = match (true) {
                $period === null => 'Sin periodo',
                $u['pending'] === 0 => 'Meta alcanzada',
                $u['realizadas'] === 0 => 'Sin avance',
                default => 'En curso',
            };
            return $u;
        })->sortBy([['pending', 'desc'], ['ratio', 'asc']]);

        $this->sheet($book, 'Digitadores', ['ID', 'Nombre', 'Establecimiento actual', 'Microred actual', 'Encuestas en filtros',
            'Periodo de metas', 'Realizadas en periodo', 'Meta vigente', 'Avance', 'Pendientes', 'Estado', 'Adicionales', 'Cuenta'],
            $accounts->map(fn ($u) => [$u['id'], $u['nombre'], $u['establecimiento'], $u['microred'], $u['encuestas'],
                $period ?? 'Sin periodo', $period !== null ? $u['realizadas'] : null, $u['meta'], $u['ratio'], $u['pending'],
                $u['status'], $u['extra'], $u['activo'] ? 'Activa' : 'Inactiva']), 'C2');

        if ($period === null || $accounts->isEmpty()) {
            return ['Digitadores' => $accounts->count(), 'Estado' => $period === null ? 'Sin periodo' : 'Sin digitadores'];
        }
        $target = $accounts->sum('meta');
        $pending = $accounts->sum('pending');
        $reached = $accounts->where('pending', 0)->count();
        return [
            'Avance conjunto' => $target ? ($target - $pending) / $target : null,
            'Meta total' => $target,
            'Encuestas realizadas en el periodo' => $accounts->sum('realizadas'),
            'Encuestas que cubren la meta' => $target - $pending,
            'Encuestas pendientes' => $pending,
            'Encuestas adicionales' => $accounts->sum('extra'),
            'Digitadores' => $accounts->count(),
            'Digitadores con meta alcanzada' => $reached,
            'Digitadores con pendientes' => $accounts->count() - $reached,
            'Digitadores sin avance' => $accounts->where('realizadas', 0)->count(),
        ];
    }

    private function territories(Spreadsheet $book, Collection $territories, Collection $questions, bool $networks, bool $complete): void
    {
        // The complete workbook reuses the facility totals for both levels.
        if ($networks && $complete) {
            $territories = $territories->groupBy('microred')->map(function ($members, $name) {
                $items = $members->flatMap(fn ($m) => $m['items'])->groupBy('numero')->map(fn ($parts, $number) => [
                    'numero' => $number, 'dimension' => $parts->first()['dimension'],
                    'validos' => $parts->sum('validos'), 'satisfechos' => $parts->sum('satisfechos'),
                ]);
                return ['nombre' => $name ?: 'Sin microred', 'encuestas' => $members->sum('encuestas'), 'items' => $items];
            });
        }
        $dims = $items = [];
        foreach ($territories as $t) {
            $prefix = $networks ? [$t['nombre'], $t['encuestas']] : [(string) $t['codigo'], $t['nombre'], $t['microred'], $t['encuestas']];
            foreach (collect($t['items'])->groupBy('dimension') as $name => $parts) {
                $dims[] = [...$prefix, $name, ...self::metrics(['validos' => $parts->sum('validos'), 'satisfechos' => $parts->sum('satisfechos')])];
            }
            foreach ($t['items'] as $item) {
                $q = $questions[$item['numero']];
                $items[] = [...$prefix, sprintf('P%02d', $q['numero']), $q['dimension'], $q['expectativa'], $q['percepcion'], ...self::metrics($item)];
            }
        }
        $headers = $networks ? ['Microred', 'Encuestas (no sumar)'] : ['RENIPRESS', 'Establecimiento', 'Microred', 'Encuestas (no sumar)'];
        $freeze = $networks ? 'B2' : 'C2';
        $this->sheet($book, $networks ? 'Microredes' : 'Establecimientos', [...$headers, 'Dimensión', ...self::METRICS], $dims, $freeze, $headers[0]);
        $this->sheet($book, $networks ? 'Microredes por pregunta' : 'EESS por pregunta',
            [...$headers, 'Código', 'Dimensión', 'Texto expectativa', 'Texto percepción', ...self::METRICS], $items, $freeze, 'Dimensión');
    }
}
