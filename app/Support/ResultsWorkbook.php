<?php
namespace App\Support;

use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\Style\Fill;

class ResultsWorkbook
{
    private const METRICS = ['Pares válidos', 'Satisfechos', 'Insatisfechos', 'Satisfacción', 'Insatisfacción', 'Estado'];

    public static function metrics(array $row): array
    {
        $metrics = ResultMetrics::fromCounts((int) $row['validos'], (int) $row['satisfechos']);
        return [$metrics['validos'], $metrics['satisfechos'], $metrics['insatisfechos'],
            $metrics['satisfaccion'], $metrics['insatisfaccion'], $metrics['estado']];
    }

    private function sheet(Spreadsheet $book, string $name, array $headers, iterable $rows): void
    {
        $sheet = $book->createSheet()->setTitle($name);
        $sheet->fromArray($headers, null, 'A1');
        $line = 2;
        foreach ($rows as $row) {
            foreach (array_values($row) as $index => $value) {
                if ($value === null) continue;
                $cell = Coordinate::stringFromColumnIndex($index + 1).$line;
                $sheet->setCellValueExplicit($cell, $value, is_int($value) || is_float($value) ? DataType::TYPE_NUMERIC : DataType::TYPE_STRING);
                if (in_array($headers[$index], ['Satisfacción', 'Insatisfacción', 'Porcentaje', 'Avance'], true)) {
                    $sheet->getStyle($cell)->getNumberFormat()->setFormatCode($headers[$index] === 'Avance' ? '0%' : '0.0%');
                }
                $colors = ['Aceptable'=>'E5F3EC', 'En proceso'=>'FFF2D5', 'Por mejorar'=>'FCE4E6', 'Sin datos válidos'=>'EEEEF2'];
                if ($headers[$index] === 'Estado' && isset($colors[$value])) {
                    $sheet->getStyle($cell)->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setARGB('FF'.$colors[$value]);
                }
            }
            $line++;
        }
        $last = Coordinate::stringFromColumnIndex(count($headers));
        $sheet->freezePane('A2');
        $sheet->setAutoFilter('A1:'.$last.max(1, $line - 1));
        $sheet->getStyle('A1:'.$last.'1')->applyFromArray(['font'=>['bold'=>true,'color'=>['argb'=>'FFFFFFFF']], 'fill'=>['fillType'=>Fill::FILL_SOLID,'startColor'=>['argb'=>'FF7650A9']]]);
        $sheet->getStyle('A1:'.$last.max(1, $line - 1))->getAlignment()->setWrapText(true)->setVertical('top');
        foreach ($headers as $index => $header) {
            $sheet->getColumnDimension(Coordinate::stringFromColumnIndex($index + 1))->setWidth(str_contains($header, 'Texto') || $name === 'Resumen' ? 48 : 23);
        }
    }

    public function build(array $data, string $section = 'completo'): Spreadsheet
    {
        $book = new Spreadsheet();
        $book->removeSheetByIndex(0);
        $r = $data['resumen'];
        $profile = $data['datos_generales'];
        $filter = $data['filtros'];
        $summary = [
            ['Generado (America/Lima)', $data['actualizado']],
            ['Alcance temporal', $data['periodo_seleccionado'] ?? 'Todos los periodos'],
            ['Periodos con encuestas', implode('; ', $data['periodos_incluidos']) ?: 'Sin encuestas'],
            ['Microred', $filter['microred'] ?? 'Todas las autorizadas'],
            ['Establecimiento', !empty($filter['eess']) ? $data['catalogo']->firstWhere('id', $filter['eess'])->nombre : 'Todos los autorizados'],
            ['Digitador', !empty($filter['digitador']) ? $data['digitadores']->firstWhere('id', (int) $filter['digitador'])['nombre'] : 'Todos los autorizados'],
            ['Periodo de metas', $profile['periodo_meta']['nombre'] ?? 'Sin periodo'],
            ['Encuestas', $r['encuestas']], ['Establecimientos con encuestas', $r['establecimientos']],
            ['Pares esperados', $r['encuestas'] * 22], ['Pares excluidos', $r['excluidos']],
        ];
        foreach (array_combine(self::METRICS, self::metrics($r)) as $label => $value) {
            $summary[] = [$label, $value];
        }
        $summary[] = ['Criterio', 'Válidos: ambas respuestas 1–7. Satisfecho: percepción >= expectativa. Agregación por pares, no por personas.'];
        $summary[] = ['Semáforo de insatisfacción', '<40% Aceptable; 40–60% En proceso; >60% Por mejorar. Sin válidos: porcentaje vacío.'];
        $summary[] = ['Exclusiones', 'No aplica, Sin respuesta y vacíos se excluyen. Sus contadores pueden solaparse en datos históricos.'];
        $summary[] = ['Totales territoriales', 'La cantidad de encuestas se repite por dimensión/pregunta: no sumar esa columna entre filas de una misma entidad.'];
        $summary[] = ['Metas', 'Meta vigente del establecimiento actual. Al consultar todos los periodos se mide el avance del abierto o del último iniciado fuera de borrador.'];
        $this->sheet($book, 'Resumen', ['Concepto','Valor'], $summary);
        foreach ($summary as $index => $row) {
            if (in_array($row[0], ['Satisfacción', 'Insatisfacción'], true)) {
                $book->getSheetByName('Resumen')->getStyle('B'.($index + 2))->getNumberFormat()->setFormatCode('0.0%');
            }
        }
        $questions = collect($data['items'])->keyBy('numero');
        if (in_array($section, ['completo','general'])) {
            $this->sheet($book, 'Dimensiones', ['Dimensión', ...self::METRICS], $data['dimensiones']->map(fn($d)=>[$d['nombre'], ...self::metrics($d)]));
            $rows = [];
            foreach ($questions as $q) $rows[] = [sprintf('P%02d',$q['numero']),$q['dimension'],$q['expectativa'],$q['percepcion'],...self::metrics($q),$q['no_aplica'],$q['sin_respuesta'],$q['incompletos']];
            $this->sheet($book, 'Preguntas', ['Código','Dimensión','Texto expectativa','Texto percepción',...self::METRICS,'No aplica','Sin respuesta','Vacíos anteriores'], $rows);
        }
        foreach (['microredes','establecimientos'] as $mode) {
            if (!in_array($section, ['completo',$mode])) continue;
            $territories = $data['comparacion'];
            // The complete workbook reuses the facility totals for both levels.
            if ($mode === 'microredes' && $section === 'completo') {
                $territories = $territories->groupBy('microred')->map(function($members,$name) use ($questions) {
                    $items = [];
                    foreach ($questions as $q) {
                        $parts = $members->flatMap(fn($m)=>$m['items'])->where('numero',$q['numero']);
                        $items[] = ['numero'=>$q['numero'],'dimension'=>$q['dimension'],'validos'=>$parts->sum('validos'),'satisfechos'=>$parts->sum('satisfechos')];
                    }
                    return ['nombre'=>$name ?: 'Sin microred','encuestas'=>$members->sum('encuestas'),'items'=>$items];
                });
            }
            $dims = $items = [];
            foreach ($territories as $t) {
                $prefix = $mode === 'microredes' ? [$t['nombre'],$t['encuestas']] : [(string)$t['codigo'],$t['nombre'],$t['microred'],$t['encuestas']];
                foreach (collect($t['items'])->groupBy('dimension') as $name => $parts) $dims[] = [...$prefix,$name,...self::metrics(['validos'=>$parts->sum('validos'),'satisfechos'=>$parts->sum('satisfechos')])];
                foreach ($t['items'] as $item) {
                    $q = $questions[$item['numero']];
                    $items[] = [...$prefix,sprintf('P%02d',$q['numero']),$q['dimension'],$q['expectativa'],$q['percepcion'],...self::metrics($item)];
                }
            }
            $headers = $mode === 'microredes' ? ['Microred','Encuestas (no sumar)'] : ['RENIPRESS','Establecimiento','Microred','Encuestas (no sumar)'];
            $this->sheet($book, $mode === 'microredes' ? 'Microredes' : 'Establecimientos', [...$headers,'Dimensión',...self::METRICS], $dims);
            $this->sheet($book, $mode === 'microredes' ? 'Microredes por pregunta' : 'EESS por pregunta', [...$headers,'Código','Dimensión','Texto expectativa','Texto percepción',...self::METRICS], $items);
        }
        foreach (['matriz', 'buen_trato'] as $groupSection) {
            if ($section !== 'completo' && $section !== $groupSection) continue;
            $goodCare = $groupSection === 'buen_trato';
            $groups = $goodCare ? [['nombre' => 'Buen trato'] + $data['buen_trato']] : $data['dimensiones'];
            $rows = [];
            foreach ($groups as $group) {
                $rows[] = ['Total', $group['nombre'], null, ...self::metrics($group)];
                foreach ($group['preguntas'] as $number) {
                    $q = $questions[$number];
                    $rows[] = [sprintf('P%02d', $number), $q['dimension'], $q['percepcion'], ...self::metrics($q)];
                }
            }
            $this->sheet($book, $goodCare ? 'Buen trato' : 'Matriz de mejora',
                ['Código', 'Dimensión o grupo', 'Texto de la pregunta', ...self::METRICS], $rows);
        }
        if (in_array($section,['completo','usuarios','metas'])) {
            $rows = [];
            foreach ($profile['cuentas'] as $u) {
                $hasPeriod = $profile['periodo_meta'] !== null;
                $rows[] = [$u['id'],$u['nombre'],$u['establecimiento'],$u['microred'],$u['encuestas'],$profile['periodo_meta']['nombre'] ?? 'Sin periodo',$hasPeriod ? $u['realizadas'] : null,$u['meta'],$hasPeriod && $u['meta'] ? $u['realizadas']/$u['meta'] : null,$hasPeriod ? max(0,$u['meta']-$u['realizadas']) : null,!$hasPeriod ? 'Sin periodo' : ($u['realizadas'] >= $u['meta'] ? 'Meta alcanzada' : ($u['realizadas'] ? 'En curso' : 'Sin avance'))];
            }
            $this->sheet($book,'Digitadores',['ID','Nombre','Establecimiento actual','Microred actual','Encuestas en filtros','Periodo de metas','Realizadas en periodo','Meta vigente','Avance','Pendientes','Estado'],$rows);
        }
        if (in_array($section,['completo','usuarios','variables'])) {
            $rows = [];
            $labels = ['condicion'=>'Condición','sexo'=>'Sexo','estudios'=>'Nivel de estudios','seguro'=>'Tipo de seguro',
                'paciente'=>'Tipo de paciente','personal'=>'Personal que realizó la atención'];
            foreach (['Microred'=>$profile['microredes'],...$profile['distribuciones']] as $variable=>$buckets) {
                foreach ($buckets as $bucket) {
                    $bucket = (array)$bucket;
                    $rows[] = [$labels[$variable] ?? $variable,$bucket['nombre'],$bucket['total'],$r['encuestas'],$r['encuestas'] ? $bucket['total']/$r['encuestas'] : null];
                }
            }
            $this->sheet($book,'Perfil de encuestados',['Variable','Categoría','Cantidad','Total encuestas','Porcentaje'],$rows);
        }
        $book->setActiveSheetIndex(0);
        return $book;
    }
}
