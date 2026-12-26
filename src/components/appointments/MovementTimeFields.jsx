export function MovementTimeFields({ value, onChange, refund = false }) {
    return <>
        <label><input type="checkbox" checked={value !== null} onChange={(event) => onChange(event.target.checked ? '' : null)} /> {refund ? 'La devolución ocurrió antes de ahora' : 'El dinero se recibió antes de ahora'}</label>
        {value !== null && <label>
            {refund ? 'Fecha y hora de la devolución' : 'Fecha y hora de recepción'} (Santo Domingo)
            <input type="datetime-local" value={value} onChange={(event) => onChange(event.target.value)} />
        </label>}
    </>;
}
