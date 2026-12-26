// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { KorteProvider } from '../context/KorteContext';
import { Reservar } from './Reservar';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const STORAGE_KEY = 'korte_app_state_v1';

describe('Perfil público /reservar/:slug integrado con KorteProvider', () => {
    let host;
    let root;

    beforeEach(() => {
        localStorage.clear();
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
    });

    afterEach(() => {
        act(() => root.unmount());
        host.remove();
        localStorage.clear();
    });

    it('resuelve /reservar/:slug con catálogo vacío y excluye servicios inactivos y clientes', () => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            shop: {
                name: 'Studio Norte',
                slug: 'studio-norte',
                description: 'Sin servicios activos todavía.',
                whatsappPhone: '+18095550177',
                address: 'Santiago',
            },
            services: [
                { id: 'ina-1', name: 'Corte retirado', price: 500, durationMinutes: 30, isActive: false },
            ],
            clients: [{ id: 'c1', name: 'Cliente Oculto', phone: '+18095550999', notes: 'Privado' }],
        }));

        act(() => {
            root.render(
                <KorteProvider>
                    <MemoryRouter initialEntries={['/reservar/studio-norte']}>
                        <Routes>
                            <Route path="/reservar/:slug" element={<Reservar />} />
                        </Routes>
                    </MemoryRouter>
                </KorteProvider>
            );
        });

        expect(host.textContent).toContain('Studio Norte');
        expect(host.textContent).toContain('Sin servicios activos todavía.');
        expect(host.textContent).toContain('No hay servicios disponibles en este momento.');
        expect(host.textContent).not.toContain('Corte retirado');
        expect(host.textContent).not.toContain('Cliente Oculto');
        expect(host.querySelector('button[type="submit"]').disabled).toBe(true);
    });

    it('mantiene compatibilidad con /reservar cuando no hay slug publicado', () => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            shop: {
                name: 'Barbería Local',
                whatsappPhone: '+18095550122',
                address: 'Santo Domingo',
            },
            services: [
                { id: 'act-1', name: 'Corte clásico', description: 'Clásico', price: 450, durationMinutes: 30, isActive: true },
                { id: 'ina-1', name: 'Oculto', description: '', price: 900, durationMinutes: 45, isActive: false },
            ],
        }));

        act(() => {
            root.render(
                <KorteProvider>
                    <MemoryRouter initialEntries={['/reservar']}>
                        <Routes>
                            <Route path="/reservar" element={<Reservar />} />
                            <Route path="/reservar/:slug" element={<Reservar />} />
                        </Routes>
                    </MemoryRouter>
                </KorteProvider>
            );
        });

        expect(host.textContent).toContain('Barbería Local');
        expect(host.textContent).toContain('Corte clásico');
        expect(host.textContent).not.toContain('Oculto');
    });

    it('no genera una barbería ficticia si el slug no coincide en un estado real', () => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            shop: {
                name: 'Barbería Real',
                slug: 'barberia-real',
                whatsappPhone: '+18095550122',
            },
        }));

        act(() => {
            root.render(
                <KorteProvider>
                    <MemoryRouter initialEntries={['/reservar/slug-inexistente']}>
                        <Routes>
                            <Route path="/reservar/:slug" element={<Reservar />} />
                        </Routes>
                    </MemoryRouter>
                </KorteProvider>
            );
        });

        expect(host.querySelector('[role="alert"]').textContent).toContain('Barbería no encontrada');
        expect(host.textContent).not.toContain('Barbería Real');
        expect(host.querySelector('.reservar-form')).toBeNull();
    });
});
