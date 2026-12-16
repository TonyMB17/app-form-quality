# Exportación de resultados a Excel

Fecha: 2026-12-03. Etapa 1: revisión del código y definición del contenido.
Implementación local completada: servicio compartido ResultsData, generador ResultsWorkbook y ruta autenticada /tablero/excel. Botón exclusivo de administradores con reporte completo o sección actual. Pendiente despliegue y comprobación visual en producción.

## Fuentes revisadas

- `app/Http/Controllers/TableroController.php`: consultas, filtros, permisos, agregados y selección del periodo de metas.
- `app/Support/AmbitoEncuestas.php`: establecimientos autorizados.
- `app/Support/EncuestaItems.php`: catálogo de preguntas y dimensiones.
- `resources/js/components/ResultsOverview.tsx`: porcentajes y semáforo.
- `resources/js/components/ResultsComparison.tsx`: agrupación territorial ponderada.
- `resources/js/components/RespondentStats.tsx`: perfil y avance de metas.
- `tests/Feature/TableroTest.php`: pruebas existentes de cálculos y ámbito.

El documento histórico `REFERENCIA_EXCEL.md` contiene reglas provisionales antiguas sobre 99 y obligatoriedad. No debe utilizarse para sustituir el comportamiento actual.

## Ámbito y hallazgos

1. El tablero es exclusivo de administradores con establecimientos explícitamente autorizados. La descarga aplicará la misma autorización en el servidor.
2. Los filtros actuales son microred, establecimiento y digitador. Las opciones de digitador dependen de su establecimiento actual. No hay filtro de periodo en el tablero actual.
3. Los resultados incluyen todos los periodos: cerrar un periodo no excluye sus encuestas. El reporte indicará «Todos los periodos» y enumerará los periodos efectivamente incluidos. No debe llamarse «oficial» automáticamente.
4. Las metas usan el primer periodo abierto o, si no existe, el más reciente por apertura e ID, incluso si es borrador o cerrado. Se conservará esta regla para coincidir con pantalla, identificando el periodo de metas por separado. Incorporar selección de periodo o exclusión de campañas es un cambio posterior.
5. El establecimiento de una encuesta es el registrado en ella; el establecimiento y la meta del digitador son los actuales de su cuenta. Un traslado puede explicar diferencias. No existe una meta histórica por periodo.
6. No se filtran las cuentas inactivas en la lista actual de digitadores. Se conservarán en la exportación.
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
- Avance: realizadas del periodo de metas / meta vigente del establecimiento del digitador. Puede superar 100 %. Pendientes = máximo(meta − realizadas, 0). Sin periodo: «Sin periodo» y avance no aplicable. Mostrar el porcentaje con cero decimales, como el tablero.

## Correspondencia con el aplicativo de consulta externa

La etapa 1 del rediseño usa los subtotales de «Reportes (Tabla)» (filas 454–481) y la clasificación de «matriz de mejora». Las cinco dimensiones abarcan P01–P05, P06–P09, P10–P13, P14–P18 y P19–P22 respectivamente. El catálogo del formulario es la fuente de la numeración.

«RESULT.BUEN TRATO» (filas 7–13) corresponde a P01, P03, P09, P10, P17 y P22. La fila 12 rotula P21, pero su texto trata sobre equipos y materiales. Se acordó usar P22 del instrumento vigente. P21 sigue contando en Aspectos tangibles y en el total general. Se recalculan los porcentajes con los conteos de cada pregunta y del grupo, ya que G13 e I13 de la plantilla apuntan a una sola fila de la matriz.

El indicador transversal usa hasta seis pares por encuesta. Sus pares ya forman parte del resultado general y se cuentan una sola vez en él. El servidor entrega los códigos en `buen_trato.preguntas` para consultar los textos y resultados en `items` por número. La pestaña y la hoja específica de Buen trato corresponden a etapas posteriores.

El perfil incluye también tipo de paciente y personal que realizó la atención. Se respetan los códigos vigentes de seguro (1 SIS, 2 Ninguno, 3 Otro). La categoría SOAT de la plantilla no se puede inferir de los datos existentes.

## Hojas y columnas

Todas las hojas respetarán los mismos filtros. RENIPRESS y códigos de pregunta se escribirán como texto para conservar ceros iniciales. No se incluirán contraseñas, DNI, fotografías ni registros individuales de pacientes.

| Hoja | Una fila por | Columnas |
| --- | --- | --- |
| Resumen | Indicador o metadato | Fecha/hora Lima, filtros y sus nombres, alcance temporal, periodos incluidos, periodo de metas, encuestas, establecimientos con encuestas, pares esperados/válidos/excluidos, satisfechos, insatisfechos, satisfacción, insatisfacción, estado y metodología |
| Dimensiones | Dimensión | Dimensión, válidos, satisfechos, insatisfechos, satisfacción, insatisfacción, estado |
| Preguntas | Pregunta | Código P01–P22, dimensión, texto de expectativa, texto de percepción, válidos, satisfechos, insatisfechos, satisfacción, insatisfacción, estado, No aplica, Sin respuesta, vacíos anteriores |
| Microredes | Microred y dimensión | Microred, encuestas de la microred, dimensión, válidos, satisfechos, insatisfechos, satisfacción, insatisfacción, estado |
| Microredes por pregunta | Microred y pregunta | Microred, encuestas, código, dimensión, textos de expectativa/percepción, válidos, satisfechos, insatisfechos, satisfacción, insatisfacción, estado |
| Establecimientos | Establecimiento y dimensión | RENIPRESS, establecimiento, microred, encuestas del establecimiento, dimensión, válidos, satisfechos, insatisfechos, satisfacción, insatisfacción, estado |
| EESS por pregunta | Establecimiento y pregunta | RENIPRESS, establecimiento, microred, encuestas, código, dimensión, textos de expectativa/percepción, válidos, satisfechos, insatisfechos, satisfacción, insatisfacción, estado |
| Digitadores | Cuenta digitadora | ID de cuenta, nombre, establecimiento actual, microred actual, encuestas en los filtros (todos los periodos), periodo de metas, realizadas en ese periodo, meta vigente, avance, pendientes, estado |
| Perfil de encuestados | Variable y categoría | Variable (microred, condición, sexo, estudios, seguro, tipo de paciente, personal), categoría, cantidad, total de encuestas filtradas, porcentaje |

Las encuestas de una entidad se repiten en sus filas de dimensiones/preguntas como referencia: advertir que esa columna NO se suma entre filas. Para totales usar Resumen o una sola fila por entidad. No incluir subtotales mezclados con las filas de detalle.

## Descarga por sección

Siempre incluir Resumen para preservar el contexto del archivo:

- General: Resumen, Dimensiones, Preguntas.
- Microredes: Resumen, Microredes, Microredes por pregunta.
- Establecimientos: Resumen, Establecimientos, EESS por pregunta.
- Datos generales: Resumen, Digitadores, Perfil de encuestados.
- Reporte completo: las nueve hojas anteriores.

Exportar todas las filas autorizadas, no solo las tarjetas visibles o la página de 15 encuestas. El cambio visual Dimensiones/Preguntas no es un filtro de datos: la descarga territorial incluirá ambas hojas.

## Implementación siguiente

Extraer las consultas y reglas a un servicio compartido por tablero y exportador, conservando el contrato de Inertia. Centralizar los agregados territoriales y la clasificación para evitar implementar una segunda versión en el exportador. Separar datos estadísticos de la lista paginada de encuestas.

Obtener todos los datos de cada archivo con una lectura consistente. Calcular al solicitar la descarga: si entran encuestas después de la última actualización visible, el archivo puede ser más reciente; registrar su fecha de corte.

Almacenar porcentajes como proporciones numéricas con formato de Excel. Conservar precisión y redondear solo la presentación. Escribir textos explícitamente como texto, sin interpretar fórmulas. Una exportación sin resultados tendrá encabezados, conteos y mensajes de ausencia de datos.

## Validaciones previstas para implementación

- Coincidencia entre servicio, propiedades del tablero y celdas exportadas.
- Permisos y filtros combinados, incluidas cuentas ajenas al ámbito.
- P=E, P>E, P<E; No aplica, Sin respuesta, NULL y categorías históricas solapadas.
- Cero pares válidos y límites de semáforo 40 % y 60 %.
- Agregación ponderada con entidades de tamaños distintos.
- Todos los periodos frente al periodo de metas; cuentas trasladadas/inactivas, cero encuestas y metas superadas.
- Catálogo completo de 22 preguntas, textos oficiales y dimensiones sin alteraciones.
- Descarga completa y por sección sin truncamiento por paginación.

Validación local: suite de 44 pruebas (844 aserciones) y compilación TypeScript/Vite correctas. Las pruebas abren el XLSX generado y comprueban hojas, cifras, celdas numéricas, códigos como texto, ausencia de fórmulas inyectadas, datos vacíos, límites del semáforo y autorización del servidor. Los datos actuales de producción no se modificaron.
