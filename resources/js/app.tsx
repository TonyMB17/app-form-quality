import Notifications from './components/Notifications';
import '@fontsource-variable/manrope';
import '../css/app.css';
import { createInertiaApp } from '@inertiajs/react';
import { resolvePageComponent } from 'laravel-vite-plugin/inertia-helpers';
import { createRoot } from 'react-dom/client';

createInertiaApp({
    title: (title) => `${title} · Encuestas de satisfacción`,
    resolve: (name) => resolvePageComponent(`./pages/${name}.tsx`, import.meta.glob('./pages/**/*.tsx')),
    setup({ el, App, props }) {
        createRoot(el).render(<><App {...props} /><Notifications /></>);
    },
    progress: { color: '#8560bd' },
});
