import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium, expect } from '@playwright/test';

const server = await createServer({
    configFile: false, appType: 'custom', plugins: [react()], server: { host: '127.0.0.1', port: 5199, strictPort: true },
});
server.middlewares.use('/__download_test', async (req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(await server.transformIndexHtml('/__download_test', '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module" src="/tests/browser/download.fixture.tsx"></script></body></html>'));
});
await server.listen();
const browser = await chromium.launch(process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {});
try {
    for (const width of [1280, 390]) {
        const page = await browser.newPage({ viewport: { width, height: 850 }, reducedMotion: 'reduce' });
        await page.goto('http://127.0.0.1:5199/__download_test');
        const trigger = page.getByRole('button', { name: 'Descargar Excel' });
        await expect(trigger).toBeVisible();
        await expect(trigger).toHaveCSS('color', 'rgb(255, 255, 255)');
        await trigger.click();
        await expect(page.getByRole('menu')).toBeVisible();
        await page.getByRole('button', { name: 'Control externo' }).click();
        await expect(page.getByRole('menu')).toHaveCount(0);
        await trigger.focus();
        await page.keyboard.press('ArrowDown');
        await expect(page.getByRole('menuitem', { name: 'Reporte completo' })).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(page.getByRole('menuitem', { name: 'Sección actual' })).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(trigger).toBeFocused();
        await expect(page.getByRole('menu')).toHaveCount(0);
        const before = await trigger.boundingBox();
        let calls = 0;
        await page.route('**/tablero/excel?**', async route => {
            calls++;
            expect(new URL(route.request().url()).searchParams.get('digitador')).toBe('67');
            await new Promise(resolve => setTimeout(resolve, 500));
            await route.fulfill({ status: 200, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body: 'mock workbook' });
        });
        await trigger.click();
        const downloaded = page.waitForEvent('download');
        await page.getByRole('menuitem', { name: 'Sección actual' }).click();
        await expect(page.getByRole('menu')).toHaveCount(0);
        const busy = page.getByRole('button', { name: 'Preparando Excel…' });
        await expect(busy).toHaveAttribute('aria-disabled','true');
        await busy.click();
        await downloaded;
        await expect(page.getByText('Archivo preparado', { exact: true })).toBeVisible();
        expect(calls).toBe(1);
        expect(await trigger.boundingBox()).toEqual(before);
        await expect(page.locator('[data-sonner-toast]')).toHaveCount(1);
        await page.getByRole('button', { name: 'Cerrar notificación' }).click();
        await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
        await page.unroute('**/tablero/excel?**');
        for (const [status, type] of [[500, 'error'], [429, 'warning']]) {
            await page.route('**/tablero/excel?**', route => route.fulfill({ status, body: '{}' }));
            await trigger.click();
            await page.getByRole('menuitem', { name: 'Reporte completo' }).click();
            await expect(page.locator('[data-sonner-toast][data-type="'+type+'"]')).toBeVisible();
            expect(await trigger.boundingBox()).toEqual(before);
            await page.getByRole('button', { name: 'Cerrar notificación' }).click();
            await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
            await page.unroute('**/tablero/excel?**');
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.close();
        console.log('PASS download menu, keyboard, toast feedback and stable layout: '+width+'px');
    }
} finally {
    await browser.close();
    await server.close();
}
