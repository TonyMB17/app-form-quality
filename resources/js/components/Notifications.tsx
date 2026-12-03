import { Toaster } from 'sonner';

export default function Notifications() {
    return <Toaster position="top-right" richColors closeButton theme="light"
        offset={24} mobileOffset={16} duration={5000}
        containerAriaLabel="Notificaciones"
        toastOptions={{ closeButtonAriaLabel: 'Cerrar notificación' }} />;
}
