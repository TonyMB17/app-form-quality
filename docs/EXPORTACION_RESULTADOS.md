# Exportación de resultados a Excel

El servicio ResultsData comparte filtros y cálculos entre el tablero y la ruta autenticada `/tablero/excel`. ResultsWorkbook prepara la descarga completa o por sección para administradores.

## Fuentes revisadas

- `app/Support/ResultsData.php`: consultas, filtros, permisos, agregados y selección del periodo de metas.
- `app/Support/AmbitoEncuestas.php`: establecimientos autorizados.
- `app/Support/EncuestaItems.php`: catálogo de preguntas y dimensiones.
- `resources/js/components/ResultsOverview.tsx`: porcentajes y semáforo.
- `resources/js/components/ResultsComparison.tsx`: agrupación territorial ponderada.
- `resources/js/components/RespondentStats.tsx`: perfil de encuestados.
- `resources/js/components/GoalProgress.tsx`: avance individual y resumen de metas.
- `tests/Feature/TableroTest.php`: pruebas existentes de cálculos y ámbito.

El documento histórico `REFERENCIA_EXCEL.md` contiene reglas provisionales antiguas sobre 99 y obligatoriedad. No debe utilizarse para sustituir el comportamiento actual.

## Ámbito y hallazgos

1. El tablero es exclusivo de administradores con establecimientos explícitamente autorizados. La descarga aplicará la misma autorización en el servidor.
2. Periodo, microred, establecimiento y digitador se aplican a las cinco pestañas y a Excel. Los digitadores dependen de su establecimiento actual.
3. Sin parámetro de periodo se abre el último oficial iniciado que no sea borrador, aunque haya finalizado. Si no hay ninguno, se muestran todos. «Limpiar filtros» envía `periodo=todos` e incluye las capacitaciones. El administrador global marca los periodos oficiales en Publicación. La migración solo marca la campaña de noviembre de 2026 si coinciden su nombre y horarios confirmados.
4. Las metas usan la campaña seleccionada. Con todos los periodos se toma la abierta o la última iniciada fuera de borrador. El archivo indica cuál se usó.
5. El establecimiento de una encuesta es el registrado en ella; el establecimiento y la meta del digitador son los actuales de su cuenta. Un traslado puede explicar diferencias. No existe una meta histórica por periodo.
6. El tablero identifica las cuentas inactivas. Tanto el resumen como la exportación las incluyen dentro del ámbito autorizado.
7. Las comparaciones conservan establecimientos sin encuestas dentro del ámbito territorial, incluso con filtro de digitador. Se exportarán con conteos cero y estado sin datos.

## Reglas de cálculo

- Par válido: expectativa y percepción numéricas entre 1 y 7.
- Satisfecho: percepción mayor o igual a expectativa. Insatisfecho: percepción menor.
- Satisfacción = satisfechos / válidos; insatisfacción = insatisfechos / válidos.
- Agregar conteos antes de dividir: nunca promediar porcentajes de preguntas, dimensiones o establecimientos.
- General: sumar los pares de las 22 preguntas; no equivale a un porcentaje de pacientes satisfechos.
- Pares excluidos generales = encuestas × 22 − pares válidos.
- «No aplica»: pares con ese texto en cualquiera de las dos respuestas. «Sin respuesta»: igual criterio para ese texto. Vacíos anteriores: al menos una respuesta NULL.
- Estas tres categorías pueden solaparse en datos históricos y no deben sumarse como si fueran mutuamente excluyentes. Una fila de respuesta ausente tampoco aparece en esos contadores, aunque sí en excluidos generales. No normalizar los datos al exportar.
- Sin pares válidos: porcentajes vacíos y etiqueta «Sin datos válidos», nunca 0 %.
- Semáforo de INSATISFACCIÓN: menos de 40 % Aceptable (verde); de 40 % a 60 % inclusive En proceso (ámbar); más de 60 % Por mejorar (rojo). Clasificar sin redondear, mostrar un decimal.
- Perfil: cantidad de encuestas de la categoría / total de encuestas filtradas; no personas únicas. Valores desconocidos se agrupan como «Sin dato».
- Avance: realizadas del periodo de metas / meta vigente del establecimiento del digitador. Puede superar 100 %. Pendientes = máximo(meta − realizadas, 0). Sin periodo: «Sin periodo» y avance no aplicable. El porcentaje se muestra con un decimal. Si el redondeo confunde un avance pequeño con cero o una meta pendiente o superada con el 100 %, se muestran más decimales.

## Correspondencia con el aplicativo de consulta externa

La etapa 1 del rediseño usa los subtotales de «Reportes (Tabla)» (filas 454–481) y la clasificación de «matriz de mejora». Las cinco dimensiones abarcan P01–P05, P06–P09, P10–P13, P14–P18 y P19–P22 respectivamente. El catálogo del formulario es la fuente de la numeración.

«RESULT.BUEN TRATO» (filas 7–13) corresponde a P01, P03, P09, P10, P17 y P22. La fila 12 rotula P21, pero su texto trata sobre equipos y materiales. Se acordó usar P22 del instrumento vigente. P21 sigue contando en Aspectos tangibles y en el total general. Se recalculan los porcentajes con los conteos de cada pregunta y del grupo, ya que G13 e I13 de la plantilla apuntan a una sola fila de la matriz.

El indicador transversal usa hasta seis pares por encuesta. Sus pares ya forman parte del resultado general y se cuentan una sola vez en él. El servidor entrega los códigos en `buen_trato.preguntas` para consultar los textos y resultados en `items` por número. La pestaña y la hoja de Buen trato usan estos mismos códigos.

El perfil incluye también tipo de paciente y personal que realizó la atención. Se respetan los códigos vigentes de seguro (1 SIS, 2 Ninguno, 3 Otro). La categoría SOAT de la plantilla no se puede inferir de los datos existentes.

## Hojas y columnas

Todas las hojas respetan los filtros globales. RENIPRESS y códigos de pregunta se escriben como texto para conservar los ceros iniciales. El archivo excluye contraseñas, DNI, fotografías y registros individuales de pacientes.

El resumen abre el libro con los indicadores generales, los filtros, la fecha de corte y un índice de enlaces internos. Cuando se incluye Digitadores, también presenta las metas del periodo. La descarga completa sigue este orden.

| Hoja | Una fila por | Columnas |
| --- | --- | --- |
| Resumen | Indicador o metadato | Fecha/hora Lima, filtros y sus nombres, alcance temporal, periodos incluidos, periodo de metas, encuestas, establecimientos con encuestas, pares esperados/válidos/excluidos, satisfechos, insatisfechos, satisfacción, insatisfacción, estado y metodología |
| Dimensiones | Dimensión | Dimensión, válidos, satisfechos, insatisfechos, satisfacción, insatisfacción, estado, códigos de pregunta, pares excluidos |
| Preguntas | Pregunta | Código P01–P22, dimensión, texto de expectativa, texto de percepción, válidos, satisfechos, insatisfechos, satisfacción, insatisfacción, estado, No aplica, Sin respuesta, vacíos anteriores |
| Perfil de encuestados | Variable y categoría | Condición, sexo, tipo de paciente, seguro, estudios, personal y microred de atención. Cada fila indica cantidad, total de encuestas filtradas y porcentaje |
| Matriz de mejora | Dimensión o pregunta | Cinco subtotales con sus preguntas, texto de percepción, conteos, porcentajes, estado y pares excluidos |
| Buen trato | Grupo o pregunta | Total y seis preguntas con sus dimensiones, texto de percepción, conteos, porcentajes, estado y pares excluidos |
| Digitadores | Cuenta digitadora | ID, nombre, establecimiento y microred actuales, encuestas en los filtros, periodo de metas, realizadas en el periodo, meta vigente, avance, pendientes, estado de avance, adicionales y estado de cuenta |
| Microredes | Microred y dimensión | Microred, encuestas de la microred, dimensión, válidos, satisfechos, insatisfechos, satisfacción, insatisfacción, estado |
| Microredes por pregunta | Microred y pregunta | Microred, encuestas, código, dimensión, textos de expectativa/percepción, válidos, satisfechos, insatisfechos, satisfacción, insatisfacción, estado |
| Establecimientos | Establecimiento y dimensión | RENIPRESS, establecimiento, microred, encuestas del establecimiento, dimensión, válidos, satisfechos, insatisfechos, satisfacción, insatisfacción, estado |
| EESS por pregunta | Establecimiento y pregunta | RENIPRESS, establecimiento, microred, encuestas, código, dimensión, textos de expectativa/percepción, válidos, satisfechos, insatisfechos, satisfacción, insatisfacción, estado |

Dimensiones y Buen trato incluyen gráficos de barras apiladas vinculados a las celdas de satisfacción e insatisfacción. El gráfico de Buen trato excluye el total del grupo. Si no hay pares válidos en toda la sección, se omite el gráfico. Las barras de celda de insatisfacción, perfil y metas usan una escala del 0 al 100 %. El valor numérico conserva la precisión original aunque supere el 100 %.

La matriz y Buen trato permiten contraer el detalle por grupo. Los totales quedan encima de sus preguntas. En las tablas planas, los autofiltros permiten explorar las filas descargadas sin recalcular el resumen. El número de encuestas de cada territorio se repite en sus filas. Para obtener el total se usa una sola fila por entidad o la hoja Resumen.

## Descarga por sección

Cada descarga contiene la hoja Resumen con los filtros y el periodo de metas.

| Pestaña | Hojas adicionales |
| --- | --- |
| Reportes | Dimensiones y Preguntas |
| Variables de control | Perfil de encuestados |
| Matriz de mejora | Matriz de mejora con cinco subtotales y 22 preguntas |
| Buen trato | Buen trato con el total y sus seis preguntas |
| Avance de metas | Digitadores |

La comparación territorial desplegada en Reportes habilita su propia opción en el menú Excel. El reporte completo contiene once hojas, incluidas las cuatro territoriales. Los subtotales de grupo de Matriz y Buen trato se identifican como «Total» y no se deben sumar con sus preguntas.

Exportar todas las filas autorizadas, no solo las tarjetas visibles o la página de 15 encuestas. El cambio visual Dimensiones/Preguntas no es un filtro de datos: la descarga territorial incluirá ambas hojas.

## Avance de metas

El avance individual divide las encuestas realizadas en el periodo de metas entre la meta vigente. Puede superar el 100 %. Para calcular el avance conjunto se suma el menor valor entre lo realizado y la meta de cada digitador y se divide el resultado entre la suma de metas. Las encuestas adicionales se muestran por separado. Los pendientes se suman por digitador con un mínimo de cero.

El estado «Sin avance» indica cero registros. «En curso» corresponde a una meta parcialmente cubierta y «Meta alcanzada» incluye las metas superadas. El filtro «Con pendientes» reúne los dos primeros estados. El archivo ordena primero por mayor cantidad de pendientes y luego por menor avance. El orden y el estado seleccionados en la lista mantienen intactos los totales y la descarga de Excel.

## Implementación

El tablero omite la comparación territorial en la carga inicial. Al desplegar la sección en Reportes, el navegador consulta `GET /tablero/comparacion` con `modo=microredes` o `modo=establecimientos` y los filtros globales. La consulta valida el ámbito de la cuenta administradora y devuelve los conteos de las 22 preguntas para el nivel solicitado. Las dimensiones se calculan con estos mismos conteos. Solo se actualiza la comparación mientras está abierta en la pestaña activa.

El Excel solicita los datos directamente al servidor. Las descargas de una sola sección territorial agregan por el nivel solicitado. El informe completo reutiliza los conteos por establecimiento para obtener los de microred. Las demás descargas omiten esas consultas.

La lista paginada se omite al generar el archivo.

Obtener todos los datos de cada archivo con una lectura consistente. Calcular al solicitar la descarga: si entran encuestas después de la última actualización visible, el archivo puede ser más reciente; registrar su fecha de corte.

Almacenar porcentajes como proporciones numéricas con formato de Excel. Conservar precisión y redondear solo la presentación. Escribir textos explícitamente como texto, sin interpretar fórmulas. Una exportación sin resultados tendrá encabezados, conteos y mensajes de ausencia de datos.

## Validaciones de la exportación

- Coincidencia entre servicio, propiedades del tablero y celdas exportadas.
- Permisos y filtros combinados, incluidas cuentas ajenas al ámbito.
- P=E, P>E, P<E; No aplica, Sin respuesta, NULL y categorías históricas solapadas.
- Cero pares válidos y límites de semáforo 40 % y 60 %.
- Agregación ponderada con entidades de tamaños distintos.
- Todos los periodos frente al periodo de metas; cuentas trasladadas/inactivas, cero encuestas y metas superadas.
- Catálogo completo de 22 preguntas, textos oficiales y dimensiones sin alteraciones.
- Descarga completa y por sección sin truncamiento por paginación.
