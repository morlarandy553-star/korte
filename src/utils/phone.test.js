import { describe, expect, it } from 'vitest';
import { buildWhatsappUrl, normalizePhoneToE164, validatePhoneInput } from './phone';

describe('Normalización de teléfonos', () => {
    it.each(['8095550101', '(809) 555-0101', '1-809-555-0101', '+1 (809) 555-0101'])
        ('normaliza %s al mismo número dominicano', (phone) => {
            expect(normalizePhoneToE164(phone)).toBe('+18095550101');
            expect(validatePhoneInput(phone)).toBe('');
        });

    it.each([
        ['829 555 0101', '+18295550101'], ['(849) 555-0101', '+18495550101'],
        ['+1 (917) 555-0198', '+19175550198'], ['+44 (20) 7946 0958', '+442079460958'],
        ['+34 612-345-678', '+34612345678'],
    ])('acepta %s', (phone, expected) => {
        expect(normalizePhoneToE164(phone)).toBe(expected);
        expect(buildWhatsappUrl(phone)).toBe(`https://wa.me/${expected.slice(1)}`);
    });

    it.each([
        '809555010', '80955501019', '9175550198', '+1 917 555 019', '+1 809 155 0101',
        '+012345678', '+441234', '+4420794609581234', '8095550101 ext 2', '80955501A1',
        '809.555.0101', '++18095550101', '(809 555-0101', '809--555-0101', '',
    ])('rechaza %s sin quitar caracteres relevantes ni truncar', (phone) => {
        expect(normalizePhoneToE164(phone)).toBeNull();
        expect(validatePhoneInput(phone)).not.toBe('');
        expect(buildWhatsappUrl(phone)).toBe('https://wa.me/');
    });
});
