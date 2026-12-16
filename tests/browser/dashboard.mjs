import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { chromium, expect } from '@playwright/test';

const totals = { validos: 1, satisfechos: 1, insatisfechos: 0, satisfaccion: 1, insatisfaccion: 0 };
const items = Array.from({length:22}, (_, i) => ({
    ...totals, numero: i+1, dimension: 'Fiabilidad', expectativa: 'Expectativa', percepcion: 'Texto de la pregunta '+(i+1),
}));
const periodos = [{id:2, nombre:'Noviembre', oficial:true}, {id:1, nombre:'Capacitación', oficial:false}];
const props = {
    errors:{}, filtros:{periodo:'2'}, periodos, periodo_seleccionado:'Noviembre',
    catalogo:[{id:1,nombre:'CURAHUASI',microred:'CURAHUASI',codigo_renipress:'00002630'}],
    digitadores:[{id:67,nombre:'Prueba',establecimiento:'CURAHUASI'}],
    resumen:{...totals,encuestas:1,establecimientos:1}, items,
    dimensiones:[{...totals,nombre:'Fiabilidad',preguntas:items.map(i=>i.numero)}],
    buen_trato:{...totals,preguntas:[1,3,9,10,17,22]},
    datos_generales:{cuentas:[], distribuciones:{sexo:[{nombre:'Femenino',total:1}]}, microredes:[], periodo_meta:periodos[0]},
    comparacion:[], encuestas:{data:[],total:0,current_page:1,last_page:1}, actualizado:'12:00',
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
    for(const width of [1280,390]){
        const page=await browser.newPage({viewport:{width,height:850}});
        page.setDefaultTimeout(6000);
        page.on('pageerror', error=>console.error(error.message));
        await page.goto('http://127.0.0.1:5198/tablero');
        await expect(page.getByRole('tab')).toHaveCount(5);
        await expect(page.getByRole('combobox')).toHaveCount(4);
        await page.getByText('Comparación territorial',{exact:true}).first().click();
        await page.getByRole('button',{name:'Establecimientos',exact:true}).click();
        await expect(page.getByRole('heading',{name:'Estadísticas de establecimientos'})).toBeVisible();
        await page.getByRole('button',{name:'Descargar Excel'}).click();
        await expect(page.getByRole('menuitem',{name:'Comparación de establecimientos'})).toBeVisible();
        await page.keyboard.press('Escape');
        await page.getByRole('tab',{name:'Variables de control'}).click();
        await expect(page.getByText('Femenino')).toBeVisible();
        await page.keyboard.press('ArrowRight');
        await expect(page.getByRole('tabpanel').locator('.question-group-row')).toHaveCount(22);
        await page.getByRole('tab',{name:'Buen trato'}).click();
        await expect(page.getByRole('tabpanel').locator('.question-group-row')).toHaveCount(6);
        await expect(page.getByText('Texto de la pregunta 22',{exact:false})).toBeVisible();
        await page.locator('#periodo').fill('capacitacion');
        await page.getByRole('option',{name:'Capacitación'}).click();
        await expect(page.locator('#periodo')).toHaveValue('Capacitación');
        await expect(page.getByRole('tab',{name:'Buen trato'})).toHaveAttribute('aria-selected','true');
        for(const id of ['microred','eess','digitador']){
            await page.locator('#'+id).click();
            await page.getByRole('option').last().click();
            await expect(page).toHaveURL(new RegExp(id+'='));
        }
        await page.getByRole('tab',{name:'Avance de metas'}).click();
        await expect(page.getByRole('heading',{name:'Avance de metas por digitador'})).toBeVisible();
        await page.getByRole('button',{name:'Limpiar filtros'}).click();
        await expect(page).toHaveURL('http://127.0.0.1:5198/tablero?periodo=todos');
        await expect(page.getByRole('button',{name:'Limpiar filtros'})).toBeDisabled();
        for(const tab of await page.getByRole('tab').all()){
            await tab.click();
            expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
        }
        console.log('PASS dashboard navigation and filters '+width);
        await page.close();
    }
} finally {
    await browser.close();
    await server.close();
}
