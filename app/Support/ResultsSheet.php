<?php

namespace App\Support;

use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Chart\Chart;
use PhpOffice\PhpSpreadsheet\Chart\DataSeries;
use PhpOffice\PhpSpreadsheet\Chart\DataSeriesValues;
use PhpOffice\PhpSpreadsheet\Chart\Legend;
use PhpOffice\PhpSpreadsheet\Chart\PlotArea;
use PhpOffice\PhpSpreadsheet\Chart\Title;
use PhpOffice\PhpSpreadsheet\Style\Conditional;
use PhpOffice\PhpSpreadsheet\Style\ConditionalFormatting\ConditionalDataBar;
use PhpOffice\PhpSpreadsheet\Style\ConditionalFormatting\ConditionalFormatValueObject;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Worksheet\PageSetup;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;

final class ResultsSheet
{
    private const WIDTHS = [
        'Código' => 13, 'ID' => 10, 'RENIPRESS' => 17, 'Dimensión' => 28, 'Dimensión o grupo' => 28,
        'Texto expectativa' => 46, 'Texto percepción' => 46, 'Texto de la pregunta' => 55,
        'Nombre' => 34, 'Estado' => 22, 'Variable' => 32, 'Categoría' => 31,
        'Establecimiento' => 33, 'Establecimiento actual' => 33, 'Microred' => 26, 'Microred actual' => 26,
        'Periodo de metas' => 30, 'Porcentaje' => 24, 'Avance' => 22, 'Preguntas' => 32,
    ];

    public static function setup(Worksheet $sheet): void
    {
        $sheet->setShowGridlines(false);
        $sheet->getTabColor()->setRGB('7650A9');
        $sheet->getPageSetup()->setOrientation(PageSetup::ORIENTATION_LANDSCAPE)
            ->setPaperSize(PageSetup::PAPERSIZE_A4)->setFitToWidth(1)->setFitToHeight(0)
            ->setRowsToRepeatAtTop([1, 1]);
        $sheet->getHeaderFooter()->setOddFooter('&LRed de Salud Abancay&C&A&R&P / &N');
    }

    public static function write(Worksheet $sheet, string $cell, mixed $value): void
    {
        if ($value !== null) {
            $type = is_int($value) || is_float($value) ? DataType::TYPE_NUMERIC : DataType::TYPE_STRING;
            $sheet->setCellValueExplicit($cell, $value, $type);
        }
    }

    public static function band(Worksheet $sheet, string $range, string $background = '654399', string $text = 'FFFFFF'): void
    {
        $sheet->getStyle($range)->applyFromArray([
            'font' => ['bold' => true, 'color' => ['rgb' => $text]],
            'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['rgb' => $background]],
        ]);
    }

    public static function status(Worksheet $sheet, string $cell, string $state): void
    {
        [$background, $text] = match ($state) {
            'Aceptable', 'Meta alcanzada' => ['E5F3EC', '116642'],
            'En proceso', 'En curso' => ['FFF2D5', '854A06'],
            'Por mejorar', 'Sin avance' => ['FCE4E6', '9B2338'],
            default => ['EEEEF2', '555364'],
        };
        self::band($sheet, $cell, $background, $text);
    }

    private static function bars(Worksheet $sheet, string $range, string $color): void
    {
        $bar = (new ConditionalDataBar())->setShowValue(true)->setColor('FF'.$color)
            ->setMinimumConditionalFormatValueObject(new ConditionalFormatValueObject('num', 0))
            ->setMaximumConditionalFormatValueObject(new ConditionalFormatValueObject('num', 1));
        $rule = (new Conditional())->setConditionType(Conditional::CONDITION_DATABAR)->setDataBar($bar);
        $sheet->getStyle($range)->setConditionalStyles([$rule]);
    }

    public static function progressFormat(?float $ratio): string
    {
        // Keep a small pending balance or excess visible near the display thresholds.
        if ($ratio !== null && $ratio > 0 && $ratio !== 1.0 && in_array(round($ratio, 3), [0.0, 1.0], true)) {
            return '0.0#####%';
        }
        return '0.0%';
    }

    public static function table(Worksheet $sheet, array $headers, iterable $rows, string $freeze, ?string $group = null): void
    {
        self::setup($sheet);
        $sheet->fromArray($headers, null, 'A1');
        $sheet->freezePane($freeze);
        $last = Coordinate::stringFromColumnIndex(count($headers));
        self::band($sheet, "A1:{$last}1");
        $sheet->getRowDimension(1)->setRowHeight(36);
        $columns = $widths = [];
        foreach ($headers as $i => $header) {
            $columns[$i] = Coordinate::stringFromColumnIndex($i + 1);
            $widths[$i] = self::WIDTHS[$header] ?? 17;
            $sheet->getColumnDimension($columns[$i])->setWidth($widths[$i]);
        }

        $groupIndex = $group ? array_search($group, $headers, true) : false;
        $outlined = in_array($sheet->getTitle(), ['Matriz de mejora', 'Buen trato'], true);
        if ($outlined) {
            $sheet->setShowSummaryBelow(false);
        }
        $previous = null;
        $shaded = false;
        $line = 1;
        foreach ($rows as $row) {
            ++$line;
            $range = "A{$line}:{$last}{$line}";
            if ($groupIndex !== false && $row[$groupIndex] !== $previous) {
                $previous = $row[$groupIndex];
                $shaded = !$shaded;
            }
            if ($outlined && $row[0] === 'Total') {
                self::band($sheet, $range, 'E8DFF7', '492875');
            } elseif ($outlined) {
                $sheet->getRowDimension($line)->setOutlineLevel(1);
            } elseif ($groupIndex !== false ? $shaded : $line % 2 === 0) {
                $sheet->getStyle($range)->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setRGB('F6F3FB');
            }

            $height = 22;
            foreach ($row as $i => $value) {
                $cell = $columns[$i].$line;
                self::write($sheet, $cell, $value);
                if ($headers[$i] === 'Estado') {
                    self::status($sheet, $cell, $value);
                } elseif ($headers[$i] === 'Avance') {
                    $sheet->getStyle($cell)->getNumberFormat()->setFormatCode(self::progressFormat($value));
                }
                if (is_string($value)) {
                    $height = max($height, 5 + 15 * ceil(mb_strlen($value) / ($widths[$i] * 0.8)));
                }
            }
            $sheet->getRowDimension($line)->setRowHeight(min(409, $height));
        }
        if ($line === 1) {
            $sheet->setCellValue('A2', 'Sin registros para los filtros seleccionados.')->mergeCells("A2:{$last}2");
            $line = 2;
        } elseif (!$outlined) {
            $sheet->setAutoFilter("A1:{$last}{$line}");
        }
        $sheet->getStyle("A1:{$last}{$line}")->getAlignment()->setWrapText(true)->setVertical('center');
        foreach ($headers as $i => $header) {
            $range = $columns[$i].'2:'.$columns[$i].$line;
            if (!isset(self::WIDTHS[$header]) || in_array($header, ['ID', 'Código', 'RENIPRESS', 'Estado'], true)) {
                $sheet->getStyle($range)->getAlignment()->setHorizontal('center');
            }
            if ($header === 'RENIPRESS') {
                $sheet->getStyle($range)->getNumberFormat()->setFormatCode('@');
            }
            if (in_array($header, ['Satisfacción', 'Insatisfacción', 'Porcentaje', 'Avance'], true)) {
                if ($header !== 'Avance') {
                    $sheet->getStyle($range)->getNumberFormat()->setFormatCode('0.0%');
                }
                if ($header !== 'Satisfacción') {
                    self::bars($sheet, $range, $header === 'Insatisfacción' ? 'F2A5AE' : 'BAA3E9');
                }
            }
            if (in_array($header, ['Código', 'Variable', 'Dimensión', 'Pendientes'], true)) {
                $sheet->getStyle($range)->getFont()->setBold(true);
            }
        }
    }

    public static function comparison(Worksheet $sheet, string $title, string $positive, string $negative, int $start, string $end): void
    {
        $last = $sheet->getHighestDataRow();
        $count = $last - $start + 1;
        $source = "'".$sheet->getTitle()."'!";
        $categories = new DataSeriesValues('String', $source.'$A$'.$start.':$A$'.$last, null, $count);
        $labels = $values = [];
        foreach ([$positive => '248361', $negative => 'D45669'] as $column => $color) {
            $ref = $source.'$'.$column.'$';
            $labels[] = new DataSeriesValues('String', $ref.'1', null, 1);
            $values[] = new DataSeriesValues('Number', $ref.$start.':$'.$column.'$'.$last, '0.0%', $count, fillColor: $color);
        }
        $series = new DataSeries(DataSeries::TYPE_BARCHART, DataSeries::GROUPING_STACKED, [0, 1],
            $labels, [$categories], $values, DataSeries::DIRECTION_BAR);
        $chart = new Chart('Comparacion', new Title($title), new Legend(Legend::POSITION_BOTTOM), new PlotArea(null, [$series]));
        // Collapsing the question outline must not hide the underlying series.
        $chart->setPlotVisibleOnly($sheet->getRowDimension($start)->getOutlineLevel() === 0);
        $axis = $chart->getChartAxisY();
        $axis->setAxisNumberProperties('0%');
        $axis->setAxisOption('minimum', 0);
        $axis->setAxisOption('maximum', 1);
        $axis->setAxisOption('major_unit', 0.2);
        $chart->setTopLeftPosition('A'.($last + 2))->setBottomRightPosition($end.($last + 20));
        $sheet->addChart($chart);
    }
}
