// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import QRCode from 'qrcode';
import { KorteProvider } from '../context/KorteContext';
import { Configuracion } from './Configuracion';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const STORAGE_KEY = 'korte_app_state_v1';

describe('Configuracion - perfil público y enlace personalizado (A6.1)', () => {
    let host;
    let root;

    function mount(initialState) {
        if (initialState !== undefined) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(initialState));
        }
        act(() => {
            root.render(
                <KorteProvider>
                    <Configuracion />
                </KorteProvider>
            );
        });
    }

    function setField(selector, value) {
        const element = host.querySelector(selector);
        if (!element) throw new Error(`No se encontró el campo: ${selector}`);
        const prototype = element instanceof HTMLTextAreaElement
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(prototype, 'value').set;
        act(() => {
            setter.call(element, value);
            element.dispatchEvent(new Event('input', { bubbles: true }));
            element.dispatchEvent(new Event('change', { bubbles: true }));
        });
    }

    function clickButton(label) {
        const button = [...host.querySelectorAll('button')].find(
            (item) => item.textContent.trim() === label
        );
        if (!button) throw new Error(`No se encontró el botón: ${label}`);
        return act(() => button.click());
    }

    function submitForm() {
        act(() => {
            host.querySelector('form').dispatchEvent(
                new Event('submit', { bubbles: true, cancelable: true })
            );
        });
    }

    beforeEach(() => {
        localStorage.clear();
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        Reflect.deleteProperty(navigator, 'clipboard');
        act(() => root.unmount());
        host.remove();
        localStorage.clear();
    });

    it('actualiza el perfil público completo y muestra el enlace personalizado', () => {
        mount();

        setField('#shop-name', 'Barbería El Clásico');
        setField('#shop-description', 'Especialistas en fade y barba.');
        setField('#shop-slug', 'el-clasico');
        setField('#shop-whatsapp', '8095550199');
        setField('#shop-address', 'Calle Duarte #10');
        setField('#shop-logo-url', 'https://cdn.ejemplo.com/logo.png');
        setField('#shop-photo-url', 'https://cdn.ejemplo.com/local.jpg');
        setField('#shop-photo-alt', 'Interior del local');
        clickButton('Agregar foto');

        submitForm();

        expect(host.querySelector('[role="status"]').textContent).toContain(
            'Perfil público de la barbería guardado correctamente.'
        );
        expect(host.querySelector('.config-url-box').textContent).toContain('/reservar/el-clasico');

        const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY));
        expect(persisted.shop).toEqual({
            name: 'Barbería El Clásico',
            slug: 'el-clasico',
            description: 'Especialistas en fade y barba.',
            logoUrl: 'https://cdn.ejemplo.com/logo.png',
            photos: [{ url: 'https://cdn.ejemplo.com/local.jpg', alt: 'Interior del local', storagePath: null }],
            whatsappPhone: '+18095550199',
            address: 'Calle Duarte #10',
        });
    });

    it('conserva el slug publicado al editar el nombre comercial', () => {
        mount({
            shop: {
                name: 'Barbería Inicial',
                slug: 'mi-enlace-fijo',
                whatsappPhone: '+18095550100',
                address: 'RD',
            },
        });

        setField('#shop-name', 'Barbería Renovada');
        submitForm();

        const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY));
        expect(persisted.shop.name).toBe('Barbería Renovada');
        expect(persisted.shop.slug).toBe('mi-enlace-fijo');
        expect(host.querySelector('#shop-slug').value).toBe('mi-enlace-fijo');
        expect(host.querySelector('.config-url-box').textContent).toContain('/reservar/mi-enlace-fijo');
    });

    it('valida slug y rechaza imágenes incrustadas data: sin guardar en localStorage', () => {
        mount();
        const before = localStorage.getItem(STORAGE_KEY);

        setField('#shop-slug', 'Slug Inválido');
        setField('#shop-logo-url', 'data:image/png;base64,iVBORw0KGgo=');
        submitForm();

        expect(host.querySelector('#shop-slug-error')).not.toBeNull();
        expect(host.querySelector('#shop-logo-error').textContent).toContain('data:');
        expect(localStorage.getItem(STORAGE_KEY)).toBe(before);

        setField('#shop-photo-url', 'data:image/jpeg;base64,abc');
        clickButton('Agregar foto');
        expect(host.textContent).toContain('No se permiten imágenes incrustadas (data:)');
    });

    it('maneja errores de persistencia sin perder los datos ingresados en el formulario', () => {
        mount();
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('Cuota de almacenamiento llena');
        });

        setField('#shop-name', 'Barbería Sin Guardar');
        setField('#shop-description', 'Descripción que no debe perderse.');
        setField('#shop-slug', 'sin-guardar');
        submitForm();

        expect(host.querySelector('.config-alert').textContent).toContain('Cuota de almacenamiento llena');
        expect(host.querySelector('#shop-name').value).toBe('Barbería Sin Guardar');
        expect(host.querySelector('#shop-description').value).toBe('Descripción que no debe perderse.');
        expect(host.querySelector('#shop-slug').value).toBe('sin-guardar');
        expect(host.querySelector('.config-feedback')).toBeNull();
    });

    it('comparte únicamente el enlace público guardado con el mensaje personalizado', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
        mount({ shop: {
            slug: 'barberia-publica',
            whatsappPhone: '+18095550123',
            description: 'Descripción ajena al mensaje',
            privateNote: 'nota-interna-sintetica',
            managementToken: 'token-sintetico',
        } });
        const persisted = localStorage.getItem(STORAGE_KEY);
        setField('#shop-slug', 'slug-sin-guardar');
        setField('#booking-share-message', '¡Reserva tu corte & barba! 💈\n¿Te animas?');

        const panel = host.querySelector('[aria-labelledby="config-link-heading"]');
        const [open, whatsapp] = panel.querySelectorAll('a');
        const publicUrl = `${window.location.origin}/reservar/barberia-publica`;
        const expected = `¡Reserva tu corte & barba! 💈\n¿Te animas?\n${publicUrl}`;
        expect(panel.querySelector('.config-url-box').textContent).toBe(publicUrl);
        expect(open.href).toBe(publicUrl);
        const shareUrl = new URL(whatsapp.href);
        expect(shareUrl.origin + shareUrl.pathname).toBe('https://wa.me/');
        expect([...shareUrl.searchParams]).toEqual([['text', expected]]);
        expect(shareUrl.hash).toBe('');
        expect(panel.textContent).toContain('En localhost');

        await act(async () => clickButton('Copiar enlace público'));
        expect(writeText).toHaveBeenLastCalledWith(publicUrl);
        expect(panel.querySelector('[role="status"]').textContent).toBe('Enlace público copiado.');
        await act(async () => clickButton('Copiar mensaje'));
        expect(writeText).toHaveBeenLastCalledWith(expected);
        expect(panel.querySelector('[role="status"]').textContent).toBe('Mensaje copiado.');
        expect(localStorage.getItem(STORAGE_KEY)).toBe(persisted);
    });

    it.each([
        ['sin API de portapapeles', undefined],
        ['con permiso denegado', { writeText: () => Promise.reject(new Error('Permiso denegado')) }],
    ])('ofrece copia manual del enlace y del mensaje %s', async (_scenario, clipboard) => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
        mount({ shop: { slug: 'INVALIDO' } });
        const panel = host.querySelector('[aria-labelledby="config-link-heading"]');
        const publicUrl = `${window.location.origin}/reservar`;
        expect(panel.querySelector('a').href).toBe(publicUrl);
        setField('#booking-share-message', '  ');

        await act(async () => clickButton('Copiar enlace público'));
        expect(panel.querySelector('[role="alert"]').textContent).toContain('No se pudo copiar el enlace');
        expect(panel.querySelector('input[readonly]').value).toBe(publicUrl);
        expect(panel.querySelector('[role="status"]')).toBeNull();
        await act(async () => clickButton('Copiar mensaje'));
        expect(panel.querySelector('[role="alert"]').textContent).toContain('No se pudo copiar el mensaje');
        expect(panel.querySelector('textarea[readonly]').value).toBe(
            `¡Hola! Puedes reservar tu próxima cita conmigo aquí:\n${publicUrl}`
        );
        expect(panel.querySelector('[role="status"]')).toBeNull();
    });

    it('muestra y descarga el mismo SVG del enlace público y lo actualiza al guardar otro slug', async () => {
        mount({ shop: { slug: 'barberia-publica' } });
        const panel = host.querySelector('[aria-labelledby="config-link-heading"]');
        const qr = panel.querySelector('#booking-share-qr');
        const options = { type: 'svg', width: 256, margin: 4 };

        async function expectQr(slug) {
            const url = `${window.location.origin}/reservar/${slug}`;
            const svg = await QRCode.toString(url, options);
            const image = qr.querySelector('img');
            const download = qr.querySelector('a[download]');
            expect(panel.querySelector('.config-url-box').textContent).toBe(url);
            expect(image.src).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
            expect(download.href).toBe(image.src);
            expect(download.download).toBe('korte-reservas.svg');
            return image.src;
        }

        expect(qr.hidden).toBe(true);
        await act(async () => clickButton('Mostrar código QR'));
        expect(qr.hidden).toBe(false);
        const oldImage = await expectQr('barberia-publica');
        setField('#shop-slug', 'barberia-actualizada');
        expect(qr.querySelector('img').src).toBe(oldImage);
        await act(async () => submitForm());
        expect(await expectQr('barberia-actualizada')).not.toBe(oldImage);
    });

    it('mantiene disponible el enlace si falla la generación del QR', async () => {
        vi.spyOn(QRCode, 'toString').mockRejectedValueOnce(new Error('Fallo de generación'));
        mount({ shop: { slug: 'barberia-publica' } });
        await act(async () => clickButton('Mostrar código QR'));
        const qr = host.querySelector('#booking-share-qr');
        expect(qr.querySelector('[role="alert"]').textContent).toContain('No se pudo generar');
        expect(qr.querySelector('img, a[download]')).toBeNull();
        expect(host.querySelector('.config-url-box').textContent).toContain('/reservar/barberia-publica');
    });

    it('protege el perfil actualizado en otra pestaña y mantiene el enlace del slug guardado', () => {
        const initial = { shop: { name: 'Barbería inicial', slug: 'barberia-inicial' }, rules: { cancelLeadMinutes: 25, rescheduleLeadMinutes: 45 } };
        mount(initial);
        setField('#shop-name', 'Nombre en borrador');
        const updated = JSON.stringify({ ...initial, shop: { name: 'Barbería actualizada', slug: 'barberia-actualizada' } });
        localStorage.setItem(STORAGE_KEY, updated);
        act(() => window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: updated })));

        expect(host.querySelector('.config-url-box').textContent).toContain('/reservar/barberia-actualizada');
        expect(host.querySelector('#shop-name').value).toBe('Nombre en borrador');
        expect(host.querySelector('form button[type="submit"]').disabled).toBe(true);
        submitForm();
        expect(localStorage.getItem(STORAGE_KEY)).toBe(updated);

        clickButton('Cargar perfil guardado y descartar borrador');
        expect(host.querySelector('#shop-name').value).toBe('Barbería actualizada');
        expect(host.querySelector('form button[type="submit"]').disabled).toBe(false);
        const policies = host.querySelector('[aria-labelledby="config-management-heading"]');
        expect(policies.textContent).toContain('25 min para cancelar y 45 min para reprogramar');
        expect(policies.querySelector('a').getAttribute('href')).toBe('/horarios#booking-management-policy');
    });
});
