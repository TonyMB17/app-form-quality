import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { chromium, expect } from '@playwright/test';

const groups = [
    ['Fiabilidad', [1,2,3,4,5]],
    ['Capacidad de respuesta', [6,7,8,9]],
    ['Seguridad', [10,11,12,13]],
    ['Empatía', [14,15,16,17,18]],
    ['Aspectos tangibles', [19,20,21,22]],
];
function metrics(validos, satisfechos) {
    return {validos, satisfechos, insatisfechos:validos-satisfechos,
        satisfaccion:validos ? satisfechos/validos : null,
        insatisfaccion:validos ? (validos-satisfechos)/validos : null};
}
const carePrompts = {
    1:'¿Usted fue atendido sin diferencia alguna en relación a otras personas?',
    3:'¿Su atención se realizó según el horario publicado en el establecimiento de salud?',
    9:'¿Cuando usted presentó algún problema o dificultad se resolvió inmediatamente?',
    10:'¿Durante su atención en el consultorio se respetó su privacidad?',
    17:'¿Usted comprendió la explicación que le brindó el médico u otro profesional sobre su salud o resultado de su atención?',
    22:'¿El consultorio donde fue atendido contó con equipos disponibles y los materiales necesarios para su atención?',
};
function report(encuestas, {noValidPairs=false, equipmentPairs=0}={}) {
    const items = groups.flatMap(([dimension, numbers])=>numbers.map(numero=>{
        const valid = noValidPairs ? 0 : numero===22 ? equipmentPairs :
            numero===5 || numero>=19 ? 0 : numero===6 ? encuestas/2 : encuestas;
        const satisfied = [10,6,4,0,0,4,7,9,10,2,1,5,3,7,8,7,9,10,0,0,0,0][numero-1];
        return {...metrics(valid, valid ? satisfied : 0), dimension, numero,
            expectativa:'Expectativa '+numero,
            percepcion:carePrompts[numero] ?? 'Texto de la pregunta '+numero,
            no_aplica:encuestas-valid, sin_respuesta:0, incompletos:0};
    }));
    function aggregate(rows) {
        const valid = rows.reduce((sum,i)=>sum+i.validos,0);
        return {...metrics(valid,rows.reduce((sum,i)=>sum+i.satisfechos,0)), excluidos:encuestas*rows.length-valid};
    }
    const group = preguntas=>({preguntas,...aggregate(items.filter(i=>preguntas.includes(i.numero)))});
    return {items, resumen:{...aggregate(items),encuestas,establecimientos:encuestas ? 1 : 0},
        dimensiones:groups.map(([nombre,numbers])=>({nombre,...group(numbers)})),
        buen_trato:group([1,3,9,10,17,22])};
}
const periodos = [{id:2, nombre:'Noviembre', oficial:true}, {id:1, nombre:'Capacitación', oficial:false}];
const buckets = counts=>Object.entries(counts).map(([nombre,total])=>({nombre,total}));
const accounts = [
    {id:67,nombre:'Ana Torres',establecimiento:'Curahuasi',microred:'Curahuasi',activo:true,meta:5,realizadas:5,encuestas:8},
    {id:68,nombre:'Rosa Díaz',establecimiento:'Curahuasi',microred:'Curahuasi',activo:true,meta:5,realizadas:0,encuestas:0},
    {id:69,nombre:'Luis Salas',establecimiento:'Tamburco',microred:'Abancay',activo:true,meta:3,realizadas:1,encuestas:2},
    {id:70,nombre:'María Rojas',establecimiento:'Centenario',microred:'Abancay',activo:false,meta:2,realizadas:4,encuestas:4},
];
const profile = {
    cuentas:accounts, periodo_meta:periodos[0],
    distribuciones:{
        condicion:buckets({Usuario:8,'Acompañante':2}),
        sexo:buckets({Masculino:4,Femenino:6}),
        paciente:buckets({Nuevo:3,Continuador:7}),
        seguro:buckets({SIS:9,Ninguno:0,Otro:1}),
        estudios:buckets({Analfabeto:1,Primaria:2,Secundaria:4,'Superior técnico':2,'Superior universitario':1}),
        personal:buckets({'Médico':5,Obstetra:1,Enfermera:2,'Psicólogo':0,'Odontólogo':1,Otros:0,'Sin dato':1}),
    },
    microredes:buckets({ABANCAY:3,CURAHUASI:7}),
};
const props = {
    errors:{}, filtros:{periodo:'2'}, periodos, periodo_seleccionado:'Noviembre',
    catalogo:[{id:1,nombre:'CURAHUASI',microred:'CURAHUASI',codigo_renipress:'00002630'}],
    digitadores:[{id:67,nombre:'Prueba',establecimiento:'CURAHUASI'}],
    ...report(10),
    datos_generales:profile,
    encuestas:{data:[],total:0,current_page:1,last_page:1}, actualizado:'12:00',
};
const manifest=JSON.parse(readFileSync('public/build/manifest.json','utf8'));
const app=manifest['resources/js/app.tsx'];
const server=createServer((req,res)=>{
    const url = new URL(req.url,'http://127.0.0.1:5198');
    if (/^\/assets\/[a-zA-Z0-9_.-]+$/.test(url.pathname)) {
        res.setHeader('Content-Type',url.pathname.endsWith('.js')?'text/javascript':url.pathname.endsWith('.css')?'text/css':'font/woff2');
        res.end(readFileSync('public/build'+url.pathname));
        return;
    }
    if(url.pathname!=='/tablero'){res.writeHead(404);res.end();return;}
    const page = { component:'Tablero', url:url.pathname+url.search, props:{...props}, version:'test' };
    if(req.headers['x-inertia']){
        page.props.filtros=Object.fromEntries(url.searchParams);
        if(page.props.filtros.periodo==='1') {
            Object.assign(page.props,report(0));
            const scope=accounts.filter(a=>!page.props.filtros.digitador || a.id===Number(page.props.filtros.digitador));
            page.props.datos_generales={...profile, distribuciones:{}, microredes:[], periodo_meta:periodos[1],
                cuentas:scope.map(a=>({...a,realizadas:0,encuestas:0}))};
        } else if (page.props.filtros.microred) Object.assign(page.props,report(10,{noValidPairs:true}));
        else if (page.props.filtros.eess) Object.assign(page.props,report(10,{equipmentPairs:5}));
        page.props.periodo_seleccionado=periodos.find(p=>String(p.id)===page.props.filtros.periodo)?.nombre ?? null;
        res.setHeader('X-Inertia','true');
        res.setHeader('Content-Type','application/json');
        res.end(JSON.stringify(page));
        return;
    }
    res.setHeader('Content-Type','text/html');
    const html = `<html><head><meta charset=utf-8><link rel="stylesheet" href="/${app.css[0]}"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="app" data-page='${JSON.stringify(page)}'></div><script type="module" src="/${app.file}"></script></body></html>`;
    res.end(html);
});
await new Promise(resolve=>server.listen(5198,'127.0.0.1',resolve));
const browser = await chromium.launch(process.env.BROWSER_CHANNEL ? {channel:process.env.BROWSER_CHANNEL} : {});
try {
    for(const width of [1280,820,390,360]){
        const page=await browser.newPage({viewport:{width,height:850},hasTouch:width<500});
        page.setDefaultTimeout(6000);
        const errors=[];
        page.on('pageerror', error=>errors.push(error.message));
        const requests=[];
        if(width===1280) await page.clock.install();
        await page.route('**/tablero/comparacion?*', async route=>{
            const params = Object.fromEntries(new URL(route.request().url()).searchParams);
            requests.push(params);
            if(requests.length===1) return route.fulfill({status:503});
            const facility=params.modo==='establecimientos';
            await route.fulfill({json:{comparacion:[{
                id:facility ? 1 : 'CURAHUASI', nombre:'CURAHUASI', microred:'CURAHUASI', codigo:facility ? '00002630' : null,
                encuestas:params.digitador ? 3 : 10, items:props.items,
            }]}});
        });
        await page.goto('http://127.0.0.1:5198/tablero?periodo=2');
        await expect(page.getByRole('tab')).toHaveCount(5);
        await expect(page.getByRole('combobox')).toHaveCount(4);
        const overview = page.locator('.report-overview');
        const dimensions = overview.locator('.report-dimension');
        await expect(dimensions).toHaveCount(5);
        await expect(overview.locator('.report-kpis strong')).toHaveText(['10','1','61.8 %','38.2 %']);
        const chart=overview.getByRole('region',{name:'Satisfacción por dimensión'});
        const bars=chart.locator('.recharts-bar-rectangle');
        await expect(bars).toHaveCount(4);
        await expect(chart.locator('svg text').filter({hasText:/[a-z]/i})).toHaveText([
            'Fiabilidad',/Capacidad de\s*respuesta/,'Seguridad','Empatía',
        ]);
        await expect(chart.locator('.recharts-label-list text')).toHaveText(['50.0 %','85.7 %','27.5 %','82.0 %']);
        const firstBar=await bars.first().boundingBox();
        const secondBar=await bars.nth(1).boundingBox();
        expect(secondBar.y).toBeGreaterThan(firstBar.y);
        expect(secondBar.width / firstBar.width).toBeCloseTo((30 / 35) / 0.5, 1);
        if(width<500) await bars.nth(1).tap();
        else await bars.nth(1).hover();
        const tooltip=chart.getByRole('tooltip');
        await expect(tooltip).toContainText('Capacidad de respuesta');
        await expect(tooltip).toContainText('85.7 % de satisfacción');
        await expect(tooltip).toContainText('30 de 35 pares válidos');
        await expect(tooltip).toContainText('Aceptable');
        expect(await tooltip.evaluate(el=>el.getBoundingClientRect().left>=0 && el.getBoundingClientRect().right<=innerWidth)).toBe(true);
        await chart.getByRole('heading').click();
        await expect(dimensions.first().locator('summary .report-chart')).toHaveAccessibleName(/50.0 % \(20 pares\).*50.0 % \(20 pares\)/);
        await expect(dimensions.last().locator('summary .report-empty-bar')).toBeVisible();
        if(process.env.REPORT_PREVIEW) {
            await overview.evaluate(element=>element.scrollIntoView());
            await page.screenshot({path:process.env.REPORT_PREVIEW+width+'.png'});
        }
        for(const [index,[name,numbers]] of groups.entries()){
            const dimension = dimensions.nth(index);
            const summary = dimension.locator('summary');
            await expect(summary).toContainText(name);
            if(width<500) await summary.tap();
            else await summary.press('Enter');
            const rows = dimension.locator('.report-question');
            await expect(rows.first()).toBeVisible();
            await expect(rows.locator('button')).toHaveText(numbers.map(n=>'P'+String(n).padStart(2,'0')));
            if(index===0){
                await expect(rows.locator('.result-badge')).toHaveText([/Aceptable/,/En proceso/,/En proceso/,/Por mejorar/,/Sin datos válidos/]);
                await expect(rows.last()).toContainText('No aplica 10');
                if(process.env.REPORT_PREVIEW) await dimension.screenshot({animations:'disabled',path:process.env.REPORT_PREVIEW+width+'-detail.png'});
                const code=page.getByRole('button',{name:'Ver pregunta P01'});
                await code.click();
                await expect(page.getByRole('note')).toContainText('Expectativa 1');
                await code.press('Escape');
                await expect(page.getByRole('note')).toHaveCount(0);
            }
            expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
            await summary.click();
            await expect(rows.first()).toBeHidden();
        }
        const comparison=page.locator('.territory-disclosure');
        const toggle=comparison.locator('summary').first();
        const refresh=page.getByRole('button',{name:'Actualizar ahora'});
        async function automaticRefresh(){
            const refreshed=page.waitForResponse(response=>new URL(response.url()).pathname==='/tablero');
            await page.clock.fastForward(31000);
            await refreshed;
            await expect(refresh).toBeEnabled();
        }
        if(width===1280) await automaticRefresh();
        await refresh.click();
        await expect(refresh).toBeEnabled();
        expect(requests).toHaveLength(0);
        await toggle.click();
        await expect(comparison.getByRole('alert')).toContainText('No se pudo cargar');
        await comparison.getByRole('button',{name:'Reintentar'}).click();
        await expect(comparison.getByRole('heading',{name:'Estadísticas de microredes'})).toBeVisible();
        expect(requests).toEqual(Array(2).fill({modo:'microredes',periodo:'2'}));
        expect((await comparison.boundingBox()).width).toBe((await overview.boundingBox()).width);
        await page.getByRole('button',{name:'Establecimientos',exact:true}).click();
        await expect(page.getByRole('heading',{name:'Estadísticas de establecimientos'})).toBeVisible();
        await expect(comparison.getByRole('heading',{name:'00002630 · CURAHUASI'})).toBeVisible();
        expect(requests[2]).toEqual({modo:'establecimientos',periodo:'2'});
        await comparison.getByRole('button',{name:'Preguntas',exact:true}).click();
        await comparison.getByText('Ver las 22 preguntas').click();
        await expect(comparison.locator('.comparison-cell')).toHaveCount(22);
        expect(requests).toHaveLength(3);
        await refresh.click();
        await expect.poll(()=>requests.length).toBe(4);
        await expect(comparison.locator('.territory-details')).toHaveAttribute('open','');
        await page.locator('#digitador').click();
        await page.getByRole('option').last().click();
        await expect(comparison.locator('.territory-count')).toHaveText('3 encuestas');
        expect(requests[4]).toEqual({modo:'establecimientos',periodo:'2',digitador:'67'});
        await page.getByRole('button',{name:'Descargar Excel'}).click();
        await expect(page.getByRole('menuitem',{name:'Comparación de establecimientos'})).toBeVisible();
        await page.keyboard.press('Escape');
        await toggle.click();
        await expect(comparison.locator('.comparison-results')).toHaveCount(0);
        await page.locator('#digitador').click();
        await page.getByRole('option').first().click();
        await expect(page).toHaveURL('http://127.0.0.1:5198/tablero?periodo=2');
        await refresh.click();
        await expect(refresh).toBeEnabled();
        expect(requests).toHaveLength(5);
        await page.getByRole('tab',{name:'Variables de control'}).click();
        const variables=page.getByRole('tab',{name:'Variables de control'});
        const panel=page.getByRole('tabpanel');
        await expect(panel.getByRole('heading',{name:'Perfil de las personas encuestadas'})).toBeVisible();
        await expect(panel.locator('.profile-sample')).toContainText('10 encuestas');
        await expect(panel.getByRole('article')).toHaveCount(6);
        const sex=panel.getByRole('article',{name:'Sexo'});
        await expect(sex.getByRole('listitem').last()).toContainText(/Femenino.*6 encuestas.*60\.0 %/);
        await expect(sex.locator('.profile-stack span').last()).toHaveAttribute('style',/width: 60%/);
        await expect(panel.getByText('Ninguno',{exact:true}).locator('..')).toContainText('0.0 %');
        await expect(panel.getByText('Sin dato',{exact:true}).locator('..')).toContainText('10.0 %');
        const network=panel.locator('.profile-networks summary');
        if(width<500) await network.tap();
        else await network.press('Enter');
        const distribution=panel.locator('.profile-networks li');
        await expect(distribution.first()).toContainText(/CURAHUASI.*70\.0 %/);
        await expect(distribution.last()).toContainText(/ABANCAY.*30\.0 %/);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
        const extraWidth={1280:1440,820:1024,390:768,360:320}[width];
        await page.setViewportSize({width:extraWidth,height:850});
        expect(await page.locator('.survey-profile').evaluate(el=>el.scrollWidth<=el.clientWidth && el.getBoundingClientRect().right<=innerWidth)).toBe(true);
        if(process.env.REPORT_PREVIEW) {
            await page.locator('.survey-profile').evaluate(el=>el.scrollIntoView());
            await page.screenshot({animations:'disabled',path:process.env.REPORT_PREVIEW+extraWidth+'-profile.png'});
        }
        await page.setViewportSize({width,height:850});
        await network.click();
        await expect(distribution.first()).toBeHidden();
        await variables.press('ArrowRight');
        const matrix=panel.locator('.improvement-matrix');
        const levels=matrix.getByRole('group',{name:'Filtrar preguntas por estado'});
        const matrixRows=matrix.getByRole('listitem');
        await expect(matrixRows).toHaveCount(22);
        await expect(levels.locator('strong')).toHaveText(['4','3','10','5']);
        await expect(matrix.locator('.matrix-overall')).toContainText('38.2 %');
        for(const [name,numbers] of groups) {
            const group=matrix.getByRole('article',{name});
            await expect(group.getByRole('heading')).toHaveText(name);
            await expect(group.getByRole('button')).toHaveText(numbers.map(n=>'P'+String(n).padStart(2,'0')));
        }
        const reliability=matrix.getByRole('article',{name:'Fiabilidad'});
        const subtotal=reliability.locator('header');
        await expect(subtotal.locator('.matrix-score')).toContainText(/50\.0 %.*20 de 40/);
        await expect(subtotal.locator('.result-badge')).toContainText('En proceso');
        await expect(reliability.locator('li .result-badge')).toHaveText([/Aceptable/,/En proceso/,/En proceso/,/Por mejorar/,/Sin datos válidos/]);
        await expect(reliability.locator('li .matrix-score strong')).toHaveText(['0.0 %','40.0 %','60.0 %','100.0 %','—']);
        await expect(reliability.getByRole('listitem').last().locator('.matrix-track')).toHaveCount(0);
        for(const screenWidth of [width,extraWidth]){
            await page.setViewportSize({width:screenWidth,height:850});
            expect(await matrix.evaluate(el=>el.scrollWidth<=el.clientWidth && el.getBoundingClientRect().right<=innerWidth)).toBe(true);
            if(process.env.REPORT_PREVIEW) {
                await matrix.evaluate(el=>el.scrollIntoView());
                await page.screenshot({animations:'disabled',path:process.env.REPORT_PREVIEW+screenWidth+'-matrix.png'});
            }
        }
        await page.setViewportSize({width,height:850});
        const priority=levels.getByRole('button',{name:/Por mejorar/});
        if(width<500) await priority.tap();
        else await priority.press('Enter');
        await expect(priority).toHaveAttribute('aria-pressed','true');
        await expect(matrix.getByRole('article')).toHaveCount(2);
        await expect(matrixRows.getByRole('button')).toHaveText(['P04','P10','P11','P13']);
        await expect(subtotal.locator('.matrix-score')).toContainText(/50\.0 %.*20 de 40/);
        const question=matrix.getByRole('button',{name:'Ver pregunta P04'});
        await question.click();
        await expect(page.getByRole('note')).toContainText('Expectativa 4');
        await question.press('Escape');
        await levels.getByRole('button',{name:/En proceso/}).click();
        await expect(matrixRows.getByRole('button')).toHaveText(['P02','P03','P12']);
        await levels.getByRole('button',{name:/Sin datos válidos/}).click();
        await expect(matrixRows.getByRole('button')).toHaveText(['P05','P19','P20','P21','P22']);
        await priority.click();
        await page.locator('#microred').click();
        await page.getByRole('option').last().click();
        await expect(matrix.getByRole('status')).toContainText('Ninguna pregunta está en «Por mejorar»');
        await expect(matrixRows).toHaveCount(0);
        await matrix.getByRole('button',{name:'Ver todas'}).click();
        await expect(matrixRows).toHaveCount(22);
        await expect(matrix.locator('.matrix-track')).toHaveCount(0);
        await expect(levels.locator('strong')).toHaveText(['0','0','0','22']);
        await page.locator('#microred').click();
        await page.getByRole('option').first().click();
        await expect(levels.locator('strong')).toHaveText(['4','3','10','5']);
        await page.getByRole('tab',{name:'Buen trato'}).click();
        const care=panel.locator('.good-care');
        const rows=care.getByRole('listitem');
        const original=['P01','P03','P09','P10','P17','P22'];
        await expect(rows.getByRole('button')).toHaveText(original);
        await expect(rows.locator('.care-question strong')).toHaveText(['Fiabilidad','Fiabilidad','Capacidad de respuesta','Seguridad','Empatía','Aspectos tangibles']);
        await expect(rows.locator('.result-badge')).toHaveText([/Aceptable/,/En proceso/,/Aceptable/,/Por mejorar/,/Aceptable/,/Sin datos válidos/]);
        await expect(care.locator('.care-total')).toContainText('50 pares válidos · 10 excluidos');
        await expect(care.locator('.care-total .report-chart')).toHaveAccessibleName(/70.0 % \(35 pares\).*30.0 % \(15 pares\)/);
        await expect(rows.last().locator('.report-empty-bar')).toBeVisible();
        await expect(rows.last().locator('.report-track')).toHaveCount(0);
        for(const screenWidth of [width,extraWidth]){
            await page.setViewportSize({width:screenWidth,height:850});
            expect(await care.evaluate(el=>el.scrollWidth<=el.clientWidth && el.getBoundingClientRect().right<=innerWidth)).toBe(true);
            if(process.env.REPORT_PREVIEW) {
                await care.evaluate(el=>el.scrollIntoView());
                await page.screenshot({animations:'disabled',path:process.env.REPORT_PREVIEW+screenWidth+'-care.png'});
            }
        }
        await page.setViewportSize({width,height:850});
        const priorityCare=care.getByRole('button',{name:'Mayor insatisfacción'});
        if(width<500) await priorityCare.tap();
        else await priorityCare.press('Enter');
        await expect(rows.getByRole('button')).toHaveText(['P10','P03','P17','P01','P09','P22']);
        await page.locator('#eess').click();
        await page.getByRole('option').last().click();
        await expect(rows.first().getByRole('button')).toHaveText('P22');
        await expect(rows.first().locator('.report-negative')).toContainText('100.0 % (5)');
        await expect(rows.first().locator('.result-badge')).toContainText('Por mejorar');
        await expect(care.locator('.care-total .report-positive')).toContainText('63.6 % (35)');
        await expect(care.locator('.care-total')).toContainText('55 pares válidos · 5 excluidos');
        const p22=care.getByRole('button',{name:'Ver pregunta P22'});
        await p22.click();
        await expect(page.getByRole('note')).toContainText('equipos disponibles');
        await p22.press('Escape');
        await care.getByRole('button',{name:'Orden original'}).click();
        await expect(rows.getByRole('button')).toHaveText(original);
        await page.locator('#microred').click();
        await page.getByRole('option').last().click();
        await expect(care.locator('.report-empty-bar')).toHaveCount(7);
        await expect(care.locator('.report-track')).toHaveCount(0);
        await expect(priorityCare).toHaveCount(0);
        await page.locator('#periodo').fill('capacitacion');
        await page.getByRole('option',{name:'Capacitación'}).click();
        await expect(page.locator('#periodo')).toHaveValue('Capacitación');
        await expect(page.getByRole('tab',{name:'Buen trato'})).toHaveAttribute('aria-selected','true');
        await expect(care.getByRole('status')).toContainText('No hay encuestas');
        await expect(rows).toHaveCount(0);
        await page.getByRole('tab',{name:'Matriz de mejora'}).click();
        await expect(matrix.getByRole('status')).toContainText('No hay encuestas');
        await expect(matrixRows).toHaveCount(0);
        await variables.click();
        await expect(panel.getByRole('status')).toContainText('No hay encuestas');
        await expect(panel.locator('.profile-stack,.profile-meter')).toHaveCount(0);
        await page.getByRole('tab',{name:'Reportes'}).click();
        await expect(overview.getByRole('status')).toContainText('No hay encuestas');
        await expect(chart).toHaveCount(0);
        await expect(overview.locator('.report-kpis strong')).toHaveText(['0','0','—','—']);
        await expect(overview.locator('.report-track')).toHaveCount(0);
        for(const id of ['microred','eess','digitador']){
            await page.locator('#'+id).click();
            await page.getByRole('option').last().click();
            await expect(page).toHaveURL(new RegExp(id+'='));
        }
        await page.getByRole('tab',{name:'Avance de metas'}).click();
        await expect(page.getByRole('heading',{name:'Avance de metas por digitador'})).toBeVisible();
        const goals=page.locator('.goals-panel');
        const people=goals.getByRole('listitem');
        const names=people.locator('.goals-person strong');
        const summary=goals.getByRole('group',{name:'Resumen del avance de metas'});
        const goalFilters=goals.getByRole('group',{name:'Filtrar digitadores por avance'});
        await expect(goals.locator('.goals-intro')).toContainText('Capacitación');
        await expect(names).toHaveText(['Ana Torres']);
        await expect(summary.locator('strong')).toHaveText(['0 %','5','0 de 1','0']);
        await goalFilters.getByRole('button',{name:/Meta alcanzada/}).click();
        await expect(goals.getByRole('status')).toContainText('No hay digitadores en este grupo');
        await goalFilters.getByRole('button',{name:/Todos/}).click();
        await page.getByRole('button',{name:'Limpiar filtros'}).click();
        await expect(page).toHaveURL('http://127.0.0.1:5198/tablero?periodo=todos');
        await expect(page.getByRole('button',{name:'Limpiar filtros'})).toBeDisabled();
        await expect(goals.locator('.goals-period')).toContainText('Noviembre');
        await expect(summary.locator('strong')).toHaveText(['53.3 %','7','2 de 4','10']);
        await expect(summary).toContainText('8 de 15 requeridas');
        await expect(names).toHaveText(['Rosa Díaz','Luis Salas','Ana Torres','María Rojas']);
        await expect(people.locator('.goals-pending strong')).toHaveText(['5','2','0','0']);
        await expect(people.last()).toContainText('Cuenta inactiva');
        await expect(people.last()).toContainText('200 %');
        await expect(people.last()).toContainText('+2 adicionales');
        await expect(people.last().getByRole('progressbar')).toHaveAttribute('aria-valuenow','2');
        await expect(people.last().getByRole('progressbar')).toHaveAttribute('aria-valuetext','4 de 2 encuestas');
        for(const screenWidth of [width,extraWidth]){
            await page.setViewportSize({width:screenWidth,height:850});
            expect(await goals.evaluate(el=>el.scrollWidth<=el.clientWidth && el.getBoundingClientRect().right<=innerWidth)).toBe(true);
            if(process.env.REPORT_PREVIEW){
                await goals.evaluate(el=>el.scrollIntoView());
                await page.screenshot({animations:'disabled',path:process.env.REPORT_PREVIEW+screenWidth+'-goals.png'});
            }
        }
        await page.setViewportSize({width,height:850});
        const pending=goalFilters.getByRole('button',{name:/Con pendientes/});
        if(width<500) await pending.tap();
        else await pending.press('Enter');
        await expect(names).toHaveText(['Rosa Díaz','Luis Salas']);
        await expect(summary.locator('strong')).toHaveText(['53.3 %','7','2 de 4','10']);
        await refresh.click();
        await expect(refresh).toBeEnabled();
        await expect(pending).toHaveAttribute('aria-pressed','true');
        await expect(names).toHaveText(['Rosa Díaz','Luis Salas']);
        await goals.getByRole('combobox').selectOption('name');
        await expect(names).toHaveText(['Luis Salas','Rosa Díaz']);
        await goalFilters.getByRole('button',{name:/Sin avance/}).click();
        await expect(names).toHaveText(['Rosa Díaz']);
        await goalFilters.getByRole('button',{name:/En curso/}).click();
        await expect(names).toHaveText(['Luis Salas']);
        await goalFilters.getByRole('button',{name:/Meta alcanzada/}).click();
        await expect(names).toHaveText(['Ana Torres','María Rojas']);
        for(const tab of await page.getByRole('tab').all()){
            await tab.click();
            expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
        }
        expect(requests).toHaveLength(5);
        if(width===1280){
            await page.getByRole('tab',{name:'Reportes'}).click();
            await toggle.click();
            await expect(comparison.locator('.territory-card')).toHaveCount(1);
            await automaticRefresh();
            await expect.poll(()=>requests.length).toBe(7);
            expect(requests[6]).toEqual({modo:'establecimientos',periodo:'todos'});
            await variables.click();
            await automaticRefresh();
            expect(requests).toHaveLength(7);
        }
        expect(errors).toEqual([]);
        console.log('PASS dashboard charts, navigation, filters and on-demand comparisons '+width);
        await page.close();
    }
} finally {
    await browser.close();
    await server.close();
}
