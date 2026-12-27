import { useMemo, useState } from 'react';
import { ROUTES } from '../constants/routes';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { FinancialSummary } from '../components/appointments/FinancialSummary';
import { useKorte } from '../context/useKorte';
import { useBusinessNow } from '../hooks/useBusinessClock';
import { addCivilDays, getTodayISO } from '../utils/businessTime';
import { historyDataUnavailable, historyTotalsUnavailable } from '../utils/appointmentHistory';
import { summarizeFinances } from '../utils/financialSummary';
import { formatCents } from '../utils/bookingPayment';
import { calculateDailyCashClose, calculateStaffCommissions } from '../utils/financeUtils';
import './Estadisticas.css';

const PERIODS = [
    { key: '7d', label: 'Últimos 7 días' },
    { key: 'month', label: 'Este mes' },
    { key: 'all', label: 'Histórico total' },
];

const STATS_TABS = [
    { key: 'overview', label: 'Resumen general' },
    { key: 'cash-close', label: 'Cierre de caja diario' },
    { key: 'commissions', label: 'Comisiones por barbero' },
];

function includesDate(date, period, firstRecentDate, today) {
    if (period === '7d') return date >= firstRecentDate && date <= today;
    if (period === 'month') return date.startsWith(today.slice(0, 7));
    return true;
}

export function Estadisticas() {
    const {
        appointments,
        clients,
        staff = [],
        payments = [],
        shop,
        updateStaffCommission,
        appointmentHistory,
        integrity,
        managedPayments,
        managedRefunds,
        paymentHistoryIssues,
        refundsVerifiable,
    } = useKorte();
    const [period, setPeriod] = useState('all');
    const [activeTab, setActiveTab] = useState('overview');

    const now = useBusinessNow();
    const today = getTodayISO(now);
    const [cashCloseDate, setCashCloseDate] = useState(() => today);
    const [commissionStartDate, setCommissionStartDate] = useState(() => `${today.slice(0, 7)}-01`);
    const [commissionEndDate, setCommissionEndDate] = useState(() => today);
    const [commissionDrafts, setCommissionDrafts] = useState({});
    const [commissionStatus, setCommissionStatus] = useState('');
    const firstRecentDate = addCivilDays(today, -6);

    const dailyCashClose = useMemo(
        () => calculateDailyCashClose(cashCloseDate, payments, appointments, shop?.timeZone),
        [cashCloseDate, payments, appointments, shop?.timeZone],
    );

    const staffCommissions = useMemo(
        () => calculateStaffCommissions(commissionStartDate, commissionEndDate, staff, appointments, payments),
        [commissionStartDate, commissionEndDate, staff, appointments, payments],
    );

    async function handleSaveCommission(member) {
        if (!updateStaffCommission) return;
        const rawValue = commissionDrafts[member.staffId] ?? String(member.commissionRate);
        const parsed = Number(rawValue);
        setCommissionStatus('');
        const res = await updateStaffCommission(member.staffId, parsed);
        if (!res?.ok) {
            setCommissionStatus(res?.error || 'No se pudo actualizar la comisión.');
            return;
        }
        setCommissionStatus(`Comisión de ${member.displayName} actualizada a ${parsed}%.`);
    }
    const totalsUnavailable = historyTotalsUnavailable(appointmentHistory, integrity,
        (date) => includesDate(date, period, firstRecentDate, today));
    const dataUnavailable = historyDataUnavailable(appointmentHistory, integrity);
    const projectionIncomplete = historyTotalsUnavailable(appointmentHistory, integrity, (date) => date >= today);
    const clientMetricsUnavailable = appointmentHistory.clientMetricsUnverified
        || appointmentHistory.issues.length > 0 || appointments.some((item) => item?.visitCreditPending === true);
    const finances = summarizeFinances({
        appointments, appointmentHistory, managedPayments, managedRefunds, refundsVerifiable, now,
        includesDate: (date) => includesDate(date, period, firstRecentDate, today),
    });

    const scopedAppointments = useMemo(() => {
        if (totalsUnavailable) return [];
        return appointments.filter((item) => item && typeof item.date === 'string'
            && includesDate(item.date, period, firstRecentDate, today));
    }, [appointments, period, firstRecentDate, today, totalsUnavailable]);

    const metrics = useMemo(() => {
        const completed = scopedAppointments.filter((item) => item.status === 'completed');
        const confirmed = scopedAppointments.filter((item) => item.status === 'confirmed');
        const cancelled = scopedAppointments.filter((item) => item.status === 'cancelled');
        const noShows = scopedAppointments.filter((item) => item.status === 'no_show');
        const heldCount = scopedAppointments.filter((item) => item.status === 'held').length;

        const finalizedCount = completed.length + cancelled.length + noShows.length;
        const completionRate =
            finalizedCount > 0
                ? Math.round((completed.length / finalizedCount) * 100)
                : null;

        const serviceMap = new Map();
        for (const item of scopedAppointments) {
            if (item.status === 'cancelled' || item.status === 'no_show') continue;
            const prev = serviceMap.get(item.serviceName) || {
                name: item.serviceName,
                count: 0,
                completedCents: 0,
            };
            prev.count += 1;
            if (item.status === 'completed') {
                prev.completedCents += Math.round(item.price * 100);
            }
            serviceMap.set(item.serviceName, prev);
        }

        const topServices = Array.from(serviceMap.values()).sort(
            (a, b) => b.count - a.count
        );

        const topClients = clientMetricsUnavailable ? [] : [...clients]
            .filter((cli) => Number(cli.visitsCount || 0) > 0)
            .sort((a, b) => Number(b.visitsCount || 0) - Number(a.visitsCount || 0))
            .slice(0, 5);

        return {
            totalAppointments: scopedAppointments.length,
            completedCount: completed.length,
            confirmedCount: confirmed.length,
            cancelledCount: cancelled.length,
            noShowCount: noShows.length,
            heldCount,
            completionRate,
            topServices,
            topClients,
        };
    }, [scopedAppointments, clients, clientMetricsUnavailable]);

    return (
        <div className="stats-page">
            <PageHeader
                title="Estadísticas"
                actions={
                    activeTab === 'overview' ? (
                        <div className="stats-periods page-header__options" role="group" aria-label="Filtrar período">
                            {PERIODS.map((item) => (
                                <button
                                    key={item.key}
                                    type="button"
                                    aria-pressed={period === item.key}
                                    className="ui-button"
                                    onClick={() => setPeriod(item.key)}
                                >
                                    {item.label}
                                </button>
                            ))}
                        </div>
                    ) : null
                }
            />

            <div className="stats-tabs" role="tablist" aria-label="Secciones de estadísticas">
                {STATS_TABS.map((tab) => (
                    <button
                        key={tab.key}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === tab.key}
                        className="ui-button"
                        onClick={() => setActiveTab(tab.key)}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            {activeTab === 'cash-close' && (
                <section className="stats-card" aria-labelledby="cash-close-heading">
                    <div className="stats-section-header">
                        <h2 id="cash-close-heading" className="stats-card__title">Cierre de caja diario</h2>
                        <label className="stats-date-field">
                            <span>Fecha</span>
                            <input
                                type="date"
                                value={cashCloseDate}
                                onChange={(event) => setCashCloseDate(event.target.value)}
                            />
                        </label>
                    </div>
                    <div className="stats-kpi-grid">
                        <article className="stats-kpi-card">
                            <span className="stats-kpi-card__label">Neto cobrado</span>
                            <strong className="stats-kpi-card__value">RD$ {formatCents(dailyCashClose.netCollectedCents)}</strong>
                            <span className="stats-kpi-card__meta">
                                Señas RD$ {formatCents(dailyCashClose.totalDepositsCents)} · Saldos RD$ {formatCents(dailyCashClose.totalBalancesCents)} · Completos RD$ {formatCents(dailyCashClose.totalFullCents)}
                            </span>
                        </article>
                        <article className="stats-kpi-card">
                            <span className="stats-kpi-card__label">Efectivo</span>
                            <strong className="stats-kpi-card__value">RD$ {formatCents(dailyCashClose.byMethod.cash)}</strong>
                            <span className="stats-kpi-card__meta">Cobros en caja</span>
                        </article>
                        <article className="stats-kpi-card">
                            <span className="stats-kpi-card__label">Transferencia</span>
                            <strong className="stats-kpi-card__value">RD$ {formatCents(dailyCashClose.byMethod.transfer)}</strong>
                            <span className="stats-kpi-card__meta">Transferencias verificadas</span>
                        </article>
                        <article className="stats-kpi-card">
                            <span className="stats-kpi-card__label">Tarjeta</span>
                            <strong className="stats-kpi-card__value">RD$ {formatCents(dailyCashClose.byMethod.card)}</strong>
                            <span className="stats-kpi-card__meta">Cobros con tarjeta</span>
                        </article>
                        <article className="stats-kpi-card">
                            <span className="stats-kpi-card__label">Propinas</span>
                            <strong className="stats-kpi-card__value">RD$ {formatCents(dailyCashClose.totalTipsCents)}</strong>
                            <span className="stats-kpi-card__meta">100% asignadas al barbero</span>
                        </article>
                        <article className="stats-kpi-card">
                            <span className="stats-kpi-card__label">Devoluciones</span>
                            <strong className="stats-kpi-card__value">RD$ {formatCents(dailyCashClose.totalRefundsCents)}</strong>
                            <span className="stats-kpi-card__meta">Descontadas del neto del día</span>
                        </article>
                        <article className="stats-kpi-card">
                            <span className="stats-kpi-card__label">Citas no_show</span>
                            <strong className="stats-kpi-card__value">{dailyCashClose.noShowCount}</strong>
                            <span className="stats-kpi-card__meta">Inasistencias registradas en la fecha</span>
                        </article>
                    </div>
                </section>
            )}

            {activeTab === 'commissions' && (
                <section className="stats-card" aria-labelledby="commissions-heading">
                    <div className="stats-section-header">
                        <h2 id="commissions-heading" className="stats-card__title">Comisiones por barbero</h2>
                        <div className="stats-date-range">
                            <label className="stats-date-field">
                                <span>Desde</span>
                                <input
                                    type="date"
                                    value={commissionStartDate}
                                    onChange={(event) => setCommissionStartDate(event.target.value)}
                                />
                            </label>
                            <label className="stats-date-field">
                                <span>Hasta</span>
                                <input
                                    type="date"
                                    value={commissionEndDate}
                                    onChange={(event) => setCommissionEndDate(event.target.value)}
                                />
                            </label>
                        </div>
                    </div>
                    {commissionStatus && <p role="status" className="stats-card__empty">{commissionStatus}</p>}
                    <div className="stats-table-wrap">
                        <table className="stats-table">
                            <thead>
                                <tr>
                                    <th>Barbero</th>
                                    <th>Citas completadas</th>
                                    <th>Ventas generadas</th>
                                    <th>% Comisión</th>
                                    <th>Comisión a pagar</th>
                                    <th>Propinas</th>
                                    <th>Total barbero</th>
                                </tr>
                            </thead>
                            <tbody>
                                {staffCommissions.map((member) => {
                                    const draft = commissionDrafts[member.staffId] ?? String(member.commissionRate);
                                    return (
                                        <tr key={member.staffId}>
                                            <td><strong>{member.displayName}</strong></td>
                                            <td>{member.completedCount}</td>
                                            <td>RD$ {formatCents(member.commissionableCents)}</td>
                                            <td>
                                                <div className="stats-commission-edit">
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        max="100"
                                                        step="0.5"
                                                        aria-label={`Porcentaje de comisión de ${member.displayName}`}
                                                        value={draft}
                                                        onChange={(event) =>
                                                            setCommissionDrafts((prev) => ({
                                                                ...prev,
                                                                [member.staffId]: event.target.value,
                                                            }))
                                                        }
                                                    />
                                                    <button
                                                        type="button"
                                                        className="ui-button"
                                                        onClick={() => handleSaveCommission(member)}
                                                    >
                                                        Guardar %
                                                    </button>
                                                </div>
                                            </td>
                                            <td>RD$ {formatCents(member.commissionCents)}</td>
                                            <td>RD$ {formatCents(member.tipsCents)}</td>
                                            <td><strong>RD$ {formatCents(member.totalBarberCents)}</strong></td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            {activeTab === 'overview' && !dataUnavailable && (appointments.length > 0 || paymentHistoryIssues || refundsVerifiable === false) && (
                <FinancialSummary summary={finances} incomplete={totalsUnavailable || projectionIncomplete || paymentHistoryIssues || refundsVerifiable === false} />
            )}
            {activeTab === 'overview' && (totalsUnavailable ? (
                <div role="alert">
                    <EmptyState icon="stats" title="Totales no verificables para este período"
                        description="Hay datos del historial que requieren revisión. Consulta Reservas o elige otro período."
                        actionLabel="Revisar Reservas" actionTo={ROUTES.CITAS} />
                </div>
            ) : appointments.length === 0 ? (
                <EmptyState
                    icon="stats"
                    title="Aún no hay citas registradas para analizar"
                    description="En cuanto marques citas como completadas, aquí verás su valor, el ticket promedio y los servicios líderes."
                    actionLabel="Ir a Reservas"
                    actionTo={ROUTES.CITAS}
                />
            ) : (
                <>
                    <div className="stats-kpi-grid">
                        <article className="stats-kpi-card">
                            <span className="stats-kpi-card__label">Ticket promedio</span>
                            <strong className="stats-kpi-card__value">
                                {finances.completedValue === null ? 'Sin verificar' : `RD$ ${formatCents(metrics.completedCount ? Math.round(finances.completedValue / metrics.completedCount) : 0)}`}
                            </strong>
                            <span className="stats-kpi-card__meta">Valor medio por servicio completado</span>
                        </article>

                        <article className="stats-kpi-card">
                            <span className="stats-kpi-card__label">Total de reservas</span>
                            <strong className="stats-kpi-card__value">
                                {metrics.totalAppointments}
                            </strong>
                            <span className="stats-kpi-card__meta">
                                {metrics.confirmedCount} confirmadas · {metrics.completedCount} completadas ·{' '}
                                {metrics.cancelledCount} canceladas · {metrics.noShowCount} inasistencias · {metrics.heldCount} retenidas
                            </span>
                        </article>

                        <article className="stats-kpi-card">
                            <span className="stats-kpi-card__label">Inasistencias (No-show)</span>
                            <strong className="stats-kpi-card__value">
                                {metrics.noShowCount}
                            </strong>
                            <span className="stats-kpi-card__meta">
                                Separadas de las {metrics.cancelledCount} cancelaciones voluntarias
                            </span>
                        </article>

                        <article className="stats-kpi-card">
                            <span className="stats-kpi-card__label">Cumplimiento</span>
                            <strong className="stats-kpi-card__value">
                                {metrics.completionRate === null ? 'Sin citas finalizadas' : `${metrics.completionRate}%`}
                            </strong>
                            <span className="stats-kpi-card__meta">
                                Citas completadas frente a canceladas e inasistencias
                            </span>
                        </article>
                    </div>

                    <div className="stats-details-grid">
                        <section className="stats-card" aria-labelledby="stats-services-heading">
                            <h2 id="stats-services-heading" className="stats-card__title">
                                Servicios más pedidos
                            </h2>

                            {metrics.topServices.length === 0 ? (
                                <p className="stats-card__empty">
                                    Sin servicios solicitados en este período.
                                </p>
                            ) : (
                                <ul className="stats-list">
                                    {metrics.topServices.map((srv) => (
                                        <li key={srv.name} className="stats-list__item">
                                            <div>
                                                <strong>{srv.name}</strong>
                                                <span>{srv.count} reservas</span>
                                            </div>
                                            <strong>RD$ {formatCents(srv.completedCents)}</strong>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>

                        <section className="stats-card" aria-labelledby="stats-clients-heading">
                            <h2 id="stats-clients-heading" className="stats-card__title">
                                Clientes con más visitas (histórico)
                            </h2>

                            {clientMetricsUnavailable ? (
                                <p className="stats-card__empty">Clasificación sin verificar. Hay fichas o visitas pendientes de revisión.</p>
                            ) : metrics.topClients.length === 0 ? (
                                <p className="stats-card__empty">
                                    Aún no hay visitas completadas registradas.
                                </p>
                            ) : (
                                <ul className="stats-list">
                                    {metrics.topClients.map((cli) => (
                                        <li key={cli.id} className="stats-list__item">
                                            <div>
                                                <strong>{cli.name}</strong>
                                                <span>{cli.phone}</span>
                                            </div>
                                            <strong>
                                                {cli.visitsCount}{' '}
                                                {cli.visitsCount === 1 ? 'visita' : 'visitas'}
                                            </strong>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    </div>
                </>
            ))}
        </div>
    );
}
