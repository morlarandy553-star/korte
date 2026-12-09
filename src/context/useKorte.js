import { useContext } from 'react';
import { KorteContext } from './korteContextStore';

export function useKorte() {
    const context = useContext(KorteContext);
    if (!context) {
        throw new Error('useKorte debe usarse dentro de KorteProvider.');
    }
    return context;
}
