import { formatCents } from '../../utils/bookingPayment';

const METRICS = [
    ['completedValue', 'Valor de servicios completados'],
    ['grossReceived', 'Dinero efectivamente recibido'],
    ['completedUncollected', 'Servicios completados pendientes de cobro registrado'],
    ['pendingTransfers', 'Transferencias pendientes de verificación (actual)'],
    ['pendingRefunds', 'Devoluciones pendientes (actual)'],
    ['recordedRefunds', 'Devoluciones realizadas'],
    ['netReceived', 'Cobros netos'],
    ['projectedValue', 'Valor proyectado de citas futuras confirmadas (actual)'],
];
const format = (amount) => amount === null ? 'Sin verificar' : `RD$ ${formatCents(amount)}`;

export function FinancialSummary({ summary, incomplete }) {
    return (
        <section className="stats-card" aria-label="Resumen financiero">
            <h2 className="stats-card__title">Resumen financiero</h2>
            {incomplete && <p role="status">Los totales incluyen los registros verificables. Hay datos que requieren revisión.</p>}
            <dl className="stats-list">
                {METRICS.map(([key, label]) => (
                    <div key={key} className="stats-list__item">
                        <dt>{label}</dt><dd><strong>{format(summary[key])}</strong>
                            {key === 'projectedValue' && <span> · {summary.projectedCount} {summary.projectedCount === 1 ? 'cita' : 'citas'}</span>}
                        </dd>
                    </div>
                ))}
            </dl>
            <p>Los cobros netos son el dinero recibido menos las devoluciones realizadas.</p>
            {(summary.undatedReceived !== 0 || (summary.undatedRefunds !== null && summary.undatedRefunds !== 0)) && (
                <p>Historial sin fecha efectiva: cobros {format(summary.undatedReceived)} · devoluciones {format(summary.undatedRefunds)}. Estos importes quedan fuera de los totales por período.</p>
            )}
        </section>
    );
}
