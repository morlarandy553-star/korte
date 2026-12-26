// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppointmentFormModal } from './AppointmentFormModal';
import { addCivilDays, getTodayISO } from '../../utils/businessTime';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function getFutureDateISO(daysAhead = 5) {
    return addCivilDays(getTodayISO(), daysAhead);
}

function setNativeInputValue(element, value) {
    const prototype = Object.getPrototypeOf(element);
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');
    if (descriptor && descriptor.set) {
        descriptor.set.call(element, value);
    } else {
        element.value = value;
    }
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('AppointmentFormModal', () => {
    let container;
    let root;

    const catalogServices = [
        {
            id: 'srv-adultos',
            name: 'Corte adultos',
            price: 500,
            durationMinutes: 30,
            isActive: true,
        },
        {
            id: 'srv-barba',
            name: 'Arreglo de barba',
            price: 300,
            durationMinutes: 20,
            isActive: true,
        },
    ];

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        if (root) {
            act(() => {
                root.unmount();
            });
        }
        if (container) {
            container.remove();
        }
    });

    function renderModal(props) {
        act(() => {
            root.render(
                <AppointmentFormModal
                    isOpen={true}
                    onClose={vi.fn()}
                    onSave={vi.fn()}
                    services={catalogServices}
                    getSlotsForDate={() => ({ slots: ['09:30', '10:00', '10:30', '11:15', '15:30', '16:00'], reason: '' })}
                    {...props}
                />
            );
        });
    }

    function submitForm() {
        const form = container.querySelector('form');
        if (!form) {
            throw new Error('No se encontro el formulario dentro de AppointmentFormModal.');
        }
        act(() => {
            form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        });
    }

    it('modo create: funciona con initialData parcial desde Calendario sin NaN ni undefined', () => {
        const onSave = vi.fn();
        const presetDate = getFutureDateISO(4);

        renderModal({
            mode: 'create',
            onSave,
            initialData: {
                clientName: '',
                clientPhone: '',
                serviceId: 'srv-barba',
                date: presetDate,
                startTime: '15:30',
                notes: '',
            },
        });

        const serviceField = container.querySelector('#appt-service');
        expect(serviceField.tagName).toBe('SELECT');
        expect(serviceField.disabled).toBe(false);
        expect(serviceField.value).toBe('srv-barba');
        expect(container.textContent).not.toContain('NaN');
        expect(container.textContent).not.toContain('undefined');

        act(() => {
            setNativeInputValue(container.querySelector('#appt-client-name'), 'Luis Gomez');
            setNativeInputValue(container.querySelector('#appt-client-phone'), '8095550199');
        });

        submitForm();

        expect(onSave).toHaveBeenCalledTimes(1);
        expect(onSave).toHaveBeenCalledWith({
            clientName: 'Luis Gomez',
            clientPhone: '+18095550199',
            serviceId: 'srv-barba',
            serviceName: 'Arreglo de barba',
            serviceDescription: '',
            price: 300,
            durationMinutes: 20,
            date: presetDate,
            startTime: '15:30',
            status: 'confirmed',
            notes: '',
        });
    });

    it('modo reschedule: bloquea el servicio y conserva valores historicos originales en onSave', () => {
        const onSave = vi.fn();
        const initialDate = getFutureDateISO(5);
        const newDate = getFutureDateISO(6);

        renderModal({
            mode: 'reschedule',
            onSave,
            initialData: {
                id: 'appt-hist-1',
                clientName: 'Carlos Perez',
                clientPhone: '+18095550101',
                serviceId: 'srv-retirado',
                serviceName: 'Corte clasico antiguo',
                price: 350,
                durationMinutes: 40,
                date: initialDate,
                startTime: '10:00',
                status: 'confirmed',
                notes: 'Con navaja',
            },
        });

        const serviceField = container.querySelector('#appt-service');
        expect(serviceField.tagName).toBe('INPUT');
        expect(serviceField.disabled).toBe(true);
        expect(serviceField.readOnly).toBe(true);
        expect(serviceField.value).toContain('Corte clasico antiguo');
        expect(serviceField.value).toContain('40 min');

        act(() => {
            setNativeInputValue(container.querySelector('#appt-date'), newDate);
            setNativeInputValue(container.querySelector('#appt-start-time'), '11:15');
        });

        submitForm();

        expect(onSave).toHaveBeenCalledTimes(1);
        expect(onSave).toHaveBeenCalledWith({
            clientName: 'Carlos Perez',
            clientPhone: '+18095550101',
            serviceId: 'srv-retirado',
            serviceName: 'Corte clasico antiguo',
            price: 350,
            durationMinutes: 40,
            date: newDate,
            startTime: '11:15',
            status: 'confirmed',
            notes: 'Con navaja',
        });
    });

    it('modo reschedule: permite precio 0 historico como valido cuando los demas datos son validos', () => {
        const onSave = vi.fn();
        const initialDate = getFutureDateISO(5);
        const getSlotsForDate = vi.fn(() => ({ slots: ['10:30'], reason: '' }));

        renderModal({
            mode: 'reschedule',
            onSave,
            getSlotsForDate,
            initialData: {
                id: 'appt-promo-0',
                clientName: 'Carlos Perez',
                clientPhone: '+18095550101',
                serviceId: 'srv-promo',
                serviceName: 'Corte cortesia',
                price: 0,
                durationMinutes: 25,
                date: initialDate,
                startTime: '10:30',
                status: 'confirmed',
                notes: '',
            },
        });

        submitForm();

        expect(onSave).toHaveBeenCalledTimes(1);
        expect(getSlotsForDate).toHaveBeenCalledWith(initialDate, 25, 'appt-promo-0', expect.any(Date));
        expect(onSave.mock.calls[0][0]).toMatchObject({
            serviceId: 'srv-promo',
            serviceName: 'Corte cortesia',
            price: 0,
            durationMinutes: 25,
        });
    });

    it.each([
        { label: 'serviceId vacio', override: { serviceId: '   ' } },
        { label: 'serviceName null', override: { serviceName: null } },
        { label: 'price null', override: { price: null } },
        { label: 'price undefined', override: { price: undefined } },
        { label: 'price cadena vacia', override: { price: '' } },
        { label: 'price espacios', override: { price: '   ' } },
        { label: 'price NaN', override: { price: Number.NaN } },
        { label: 'price Infinity', override: { price: Number.POSITIVE_INFINITY } },
        { label: 'price negativo', override: { price: -100 } },
        { label: 'durationMinutes cero', override: { durationMinutes: 0 } },
        { label: 'durationMinutes negativa', override: { durationMinutes: -30 } },
        { label: 'durationMinutes NaN', override: { durationMinutes: Number.NaN } },
        { label: 'durationMinutes Infinity', override: { durationMinutes: Number.POSITIVE_INFINITY } },
        { label: 'durationMinutes espacios', override: { durationMinutes: '  ' } },
    ])('modo reschedule: bloquea el envio si el snapshot historico tiene $label', ({ override }) => {
        const onSave = vi.fn();
        const futureDate = getFutureDateISO(5);

        renderModal({
            mode: 'reschedule',
            onSave,
            initialData: {
                id: 'appt-bad-snap',
                clientName: 'Carlos Perez',
                clientPhone: '+18095550101',
                serviceId: 'srv-adultos',
                serviceName: 'Corte adultos',
                price: 500,
                durationMinutes: 30,
                date: futureDate,
                startTime: '10:00',
                status: 'confirmed',
                notes: '',
                ...override,
            },
        });

        expect(container.textContent).not.toContain('NaN');
        submitForm();

        expect(onSave).not.toHaveBeenCalled();
        const serviceError = container.querySelector('#appt-service-error');
        expect(serviceError).not.toBeNull();
        expect(serviceError.textContent).toBe(
            'La cita tiene datos históricos de servicio incompletos y no puede reprogramarse.'
        );
    });

    it('reinicializa correctamente todos los campos al abrirse con otra cita', () => {
        const firstDate = getFutureDateISO(4);
        const secondDate = getFutureDateISO(8);

        renderModal({
            mode: 'reschedule',
            initialData: {
                id: 'appt-1',
                clientName: 'Primer Cliente',
                clientPhone: '+18095550101',
                serviceId: 'srv-adultos',
                serviceName: 'Corte adultos',
                price: 500,
                durationMinutes: 30,
                date: firstDate,
                startTime: '09:30',
                notes: 'Primera nota',
            },
        });

        expect(container.querySelector('#appt-client-name').value).toBe('Primer Cliente');
        expect(container.querySelector('#appt-date').value).toBe(firstDate);
        expect(container.querySelector('#appt-start-time').value).toBe('09:30');
        expect(container.querySelector('#appt-notes').value).toBe('Primera nota');

        renderModal({
            mode: 'reschedule',
            initialData: {
                id: 'appt-2',
                clientName: 'Segundo Cliente',
                clientPhone: '+18095550202',
                serviceId: 'srv-barba',
                serviceName: 'Arreglo de barba',
                price: 300,
                durationMinutes: 20,
                date: secondDate,
                startTime: '16:00',
                notes: 'Segunda nota',
            },
        });

        expect(container.querySelector('#appt-client-name').value).toBe('Segundo Cliente');
        expect(container.querySelector('#appt-client-phone').value).toBe('+18095550202');
        expect(container.querySelector('#appt-date').value).toBe(secondDate);
        expect(container.querySelector('#appt-start-time').value).toBe('16:00');
        expect(container.querySelector('#appt-notes').value).toBe('Segunda nota');
    });

    it('cuando isOpen es false no renderiza el formulario ni ejecuta onSave', () => {
        const onSave = vi.fn();

        renderModal({
            isOpen: false,
            mode: 'create',
            onSave,
            initialData: null,
        });

        expect(container.querySelector('form')).toBeNull();
        expect(onSave).not.toHaveBeenCalled();
    });
});
