import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { BookingPaymentOptions, BookingPaymentReceipt } from '../components/booking/BookingPayment';
import { BookingManagementLink } from '../components/booking/BookingManagementLink';
import { BookingCalendarDownload } from '../components/booking/BookingCalendarDownload';
import { BookingDigitalTicket } from '../components/booking/BookingDigitalTicket';
import { getStaffInitials } from '../utils/imageUpload';
import { useAppointmentService } from '../hooks/useAppointmentService';
import { useBusinessClock } from '../hooks/useBusinessClock';
import { useKorte } from '../context/useKorte';
import {
    createPublicAppointment as createRemotePublicAppointment,
    fetchPublicBusinessProfile,
} from '../lib/supabase/bookingApi';
import { isSupabaseConfigured } from '../lib/supabase/client';
import { resolvePublicBusinessProfile } from '../lib/supabase/publicBusinessContract';
import {
    getAppointmentServiceTerms,
    matchesAppointmentServiceTerms,
    SERVICE_TERMS_CHANGED_MESSAGE,
    SERVICE_UNAVAILABLE_MESSAGE,
} from '../utils/appointmentService';
import {
    BOOKING_SLOT_STEP_MINUTES,
    getAvailableGroupSlots,
    getAvailableSlots,
    minutesToTime,
    timeToMinutes,
} from '../utils/availability';
import {
    addCivilDays,
    BUSINESS_TIME_LABEL,
    formatCivilDate,
    getBusinessStartInstant,
    getTodayISO,
} from '../utils/businessTime';
import { DEFAULT_BOOKING_MANAGEMENT_POLICY, describeManagementLead } from '../utils/bookingManagement';
import { validateClientDetails } from '../utils/clientIdentity';
import {
    MAX_GROUP_BOOKING_SIZE,
    MIN_GROUP_BOOKING_SIZE,
    sumPricesExact,
    toPublicAvailabilityMessage,
} from '../utils/groupBooking';
import { formatPhoneForDisplay } from '../utils/phone';
import { BOOKING_PAYMENT_METHODS, getBookingPaymentQuote, paymentTermsKey, PAYMENT_STATUSES } from '../utils/bookingPayment';
import { DEFAULT_PAYMENT_SETTINGS, getNewBookingPaymentSettings, PAYMENT_MODES } from '../utils/paymentSettings';
import './Reservar.css';

const PARTY_SIZE_OPTIONS = Array.from(
    { length: MAX_GROUP_BOOKING_SIZE - MIN_GROUP_BOOKING_SIZE + 1 },
    (_, idx) => MIN_GROUP_BOOKING_SIZE + idx
);

function formatPriceRD(amount) {
    const hasDecimals = Number(amount) % 1 !== 0;
    return new Intl.NumberFormat('es-DO', {
        style: 'currency',
        currency: 'DOP',
        minimumFractionDigits: hasDecimals ? 2 : 0,
        maximumFractionDigits: 2,
    }).format(amount);
}

function formatDateReadable(dateISO) {
    return formatCivilDate(dateISO, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
    });
}

function formatDayHours(day) {
    if (!day.isOpen) return 'Cerrado';
    const base = `${day.openTime} - ${day.closeTime}`;
    if (!day.breaks || day.breaks.length === 0) return base;
    const breaksText = day.breaks.map((brk) => `${brk.startTime} - ${brk.endTime}`).join(', ');
    return `${base} (Pausa: ${breaksText})`;
}

function createSubmissionId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `sub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function createMemberDraft(index, initialService) {
    return {
        key: `member-${index + 1}`,
        name: '',
        accepted: getAppointmentServiceTerms(initialService),
    };
}

function resolveMemberTerms(accepted, publicServices) {
    if (!accepted) {
        return { accepted: null, current: null, unavailable: false, needsReview: false };
    }
    const found = publicServices.find((srv) => srv.id === accepted.serviceId);
    const current = getAppointmentServiceTerms(found);
    if (!current) {
        return { accepted, current: null, unavailable: true, needsReview: false };
    }
    return {
        accepted,
        current,
        unavailable: false,
        needsReview: !matchesAppointmentServiceTerms(accepted, current),
    };
}

function getFallbackRemoteSlots(dateISO, durationMinutes, now) {
    const slots = [];
    const safeDuration = Number(durationMinutes) > 0 ? Number(durationMinutes) : 30;
    for (let start = 9 * 60; start + safeDuration <= 20 * 60; start += BOOKING_SLOT_STEP_MINUTES) {
        const instant = getBusinessStartInstant(dateISO, start);
        if (instant && instant.getTime() > now.getTime()) {
            slots.push(minutesToTime(start));
        }
    }
    return slots;
}

export function Reservar({ slug: slugProp, isLoading = false, loadError = '' } = {}) {
    const routeParams = useParams();
    const {
        shop,
        services,
        activeServices,
        schedule,
        rules,
        getSlotsForDate,
        getGroupSlotsForDate,
        createPublicAppointment,
        createPublicBookingGroup,
        paymentSettings: configuredPaymentSettings = DEFAULT_PAYMENT_SETTINGS,
        getPublicPaymentReceipt,
        submitDemoPaymentProof,
        integrity,
    } = useKorte();

    const rawSlug = slugProp !== undefined ? slugProp : routeParams.slug;
    const effectiveSlug = typeof rawSlug === 'string' ? rawSlug.trim().toLowerCase() : rawSlug;
    const isRemoteEnvironment = isSupabaseConfigured && import.meta.env.MODE !== 'test';
    const useRemoteSupabase = isRemoteEnvironment && Boolean(effectiveSlug);
    const missingRemoteSlug = isRemoteEnvironment && !effectiveSlug;

    const [remoteState, setRemoteState] = useState(() => ({
        fetchedSlug: null,
        status: 'idle',
        code: null,
        message: '',
        profile: null,
        staff: [],
        services: [],
        schedule: [],
        rules: null,
    }));
    const [selectedStaffId, setSelectedStaffId] = useState('any');

    useEffect(() => {
        if (!useRemoteSupabase) {
            return undefined;
        }
        let cancelled = false;

        fetchPublicBusinessProfile(effectiveSlug).then((result) => {
            if (cancelled) return;
            setRemoteState({
                ...result,
                fetchedSlug: effectiveSlug,
            });
        });

        return () => {
            cancelled = true;
        };
    }, [useRemoteSupabase, effectiveSlug]);

    const remotePending = useRemoteSupabase && remoteState.fetchedSlug !== effectiveSlug;
    const paymentSettings = useRemoteSupabase
        ? DEFAULT_PAYMENT_SETTINGS
        : getNewBookingPaymentSettings(configuredPaymentSettings);
    const effectiveRules = useRemoteSupabase && remoteState.rules ? remoteState.rules : rules;
    const { cancelLeadMinutes, rescheduleLeadMinutes } = { ...DEFAULT_BOOKING_MANAGEMENT_POLICY, ...effectiveRules };
    const managementPolicy = { cancelLeadMinutes, rescheduleLeadMinutes };

    const effectiveServices = Array.isArray(services)
        ? services
        : Array.isArray(activeServices)
            ? activeServices.map((srv) => (srv && typeof srv === 'object' ? { ...srv, isActive: srv.isActive ?? true } : srv))
            : [];
    const localResolution = resolvePublicBusinessProfile({
        slug: effectiveSlug,
        shop,
        services: effectiveServices,
        schedule: Array.isArray(schedule) ? schedule : [],
        rules,
        // Las pruebas heredadas verifican que integrity inválido bloquee los horarios dentro del flujo.
        integrity: null,
    });
    const resolution = useRemoteSupabase ? remoteState : localResolution;
    const publicProfile = resolution.profile;
    const publicServices = publicProfile ? publicProfile.services : [];
    const publicStaff = useRemoteSupabase ? (remoteState.staff || []) : [];
    const effectiveIsLoading = isLoading || remotePending;
    const effectiveLoadError = loadError || (useRemoteSupabase && !remotePending && remoteState.status === 'error' ? remoteState.message : '');

    const [now, refreshClock] = useBusinessClock();
    const today = getTodayISO(now);
    const tomorrow = addCivilDays(today, 1);

    const [partySize, setPartySize] = useState(1);
    const serviceResetKey = useRemoteSupabase
        ? `${effectiveSlug}:${remoteState.fetchedSlug || ''}:${publicServices.length}`
        : effectiveSlug;
    const selection = useAppointmentService(publicServices, publicServices[0], serviceResetKey);
    const selectedServiceIdsList = Array.isArray(selection.selectedIds)
        ? selection.selectedIds
        : selection.current?.serviceId
            ? [selection.current.serviceId]
            : [];
    const matchingAutoStaff = publicStaff.find((member) => {
        if (!Array.isArray(member.serviceIds) || member.serviceIds.length === 0 || selectedServiceIdsList.length === 0) {
            return true;
        }
        return selectedServiceIdsList.every((srvId) => member.serviceIds.includes(srvId));
    }) || publicStaff[0] || null;
    const effectiveStaffId = publicStaff.length > 0
        ? (selectedStaffId === 'any' || !selectedStaffId
            ? matchingAutoStaff?.id ?? publicStaff[0].id
            : publicStaff.some((member) => member.id === selectedStaffId)
                ? selectedStaffId
                : matchingAutoStaff?.id ?? publicStaff[0].id)
        : null;
    const [extraMembers, setExtraMembers] = useState([]);
    const [chosenDate, setChosenDate] = useState(null);
    const selectedDate = chosenDate ?? today;
    const [selectedSlot, setSelectedSlot] = useState(null);
    const [clientName, setClientName] = useState('');
    const [clientPhone, setClientPhone] = useState('');
    const [contactName, setContactName] = useState('');
    const [notes, setNotes] = useState('');
    const [errors, setErrors] = useState({});
    const [touched, setTouched] = useState({});
    const [confirmedBooking, setConfirmedBooking] = useState(null);
    const [confirmedGroup, setConfirmedGroup] = useState(null);
    const [receiptPayment, setReceiptPayment] = useState(null);
    const [managementToken, setManagementToken] = useState(null);
    const [initialPolicy] = useState(() => JSON.stringify(paymentSettings?.policy));
    const [chosenPaymentMethod, setChosenPaymentMethod] = useState('');
    const [chosenAccount, setChosenAccount] = useState(null);
    const [acceptedPaymentKey, setAcceptedPaymentKey] = useState(null);
    const [brokenImages, setBrokenImages] = useState({});
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submissionId, setSubmissionId] = useState(createSubmissionId);
    const submittingRef = useRef(false);

    function markImageBroken(url) {
        setBrokenImages((prev) => ({ ...prev, [url]: true }));
    }

    if (missingRemoteSlug) {
        return (
            <div className="reservar-shell">
                <main className="reservar-container">
                    <section className="reservar-empty" role="alert">
                        <h1 className="reservar-brand__title">Enlace de reservas incompleto</h1>
                        <p className="reservar-brand__subtitle">
                            Solicita a tu barbería el enlace directo con su identificador (por ejemplo, /reservar/nombre-barberia).
                        </p>
                    </section>
                </main>
            </div>
        );
    }

    if (effectiveIsLoading) {
        return (
            <div className="reservar-shell">
                <main className="reservar-container">
                    <section className="reservar-empty" role="status" aria-live="polite">
                        <h1 className="reservar-brand__title">Cargando perfil de la barbería</h1>
                        <p className="reservar-brand__subtitle">
                            Estamos consultando los servicios y horarios disponibles.
                        </p>
                    </section>
                </main>
            </div>
        );
    }

    if (effectiveLoadError) {
        return (
            <div className="reservar-shell">
                <main className="reservar-container">
                    <section className="reservar-empty" role="alert">
                        <h1 className="reservar-brand__title">No pudimos cargar este perfil</h1>
                        <p className="reservar-brand__subtitle">
                            Las reservas no están disponibles temporalmente. Inténtalo de nuevo más tarde.
                        </p>
                    </section>
                </main>
            </div>
        );
    }

    if (resolution.status !== 'ready' || !publicProfile) {
        const isInvalidSlug = resolution.status === 'invalid-slug';
        return (
            <div className="reservar-shell">
                <main className="reservar-container">
                    <section className="reservar-empty" role="alert">
                        <h1 className="reservar-brand__title">
                            {isInvalidSlug ? 'Enlace de reservas no válido' : 'Barbería no encontrada'}
                        </h1>
                        <p className="reservar-brand__subtitle">
                            {resolution.message || 'Verifica que el enlace sea correcto e inténtalo de nuevo.'}
                        </p>
                    </section>
                </main>
            </div>
        );
    }

    const isGroup = partySize >= 2;
    const isPaused = publicProfile.rules.isEmergencyPaused;
    const hasBarberWa = Boolean(publicProfile.whatsappUrl);
    const visiblePhotos = publicProfile.photos.filter((photo) => !brokenImages[photo.url]);
    const showLogo = Boolean(publicProfile.logoUrl && !brokenImages[publicProfile.logoUrl]);

    const currentTerms = selection.current;
    const activeExtraMembers = isGroup
        ? Array.from({ length: partySize - 1 }, (_, idx) => (
            extraMembers[idx] ?? createMemberDraft(idx + 1, publicServices[0])
        ))
        : [];
    const extraResolved = activeExtraMembers.map((member) => ({
        ...member,
        ...resolveMemberTerms(member.accepted, publicServices),
    }));

    const memberStates = [
        {
            index: 0,
            name: clientName,
            accepted: selection.accepted,
            current: currentTerms,
            unavailable: selection.unavailable,
            needsReview: selection.needsReview,
        },
        ...extraResolved.map((member, idx) => ({
            index: idx + 1,
            name: member.name,
            accepted: member.accepted,
            current: member.current,
            unavailable: member.unavailable,
            needsReview: member.needsReview,
        })),
    ];

    const anyServiceUnavailable = memberStates.some((member) => member.unavailable);
    const anyServiceNeedsReview = memberStates.some((member) => member.needsReview);
    const allMembersHaveService = memberStates.every((member) => Boolean(member.current));
    const memberDurations = allMembersHaveService
        ? memberStates.map((member) => member.current.durationMinutes)
        : [];

    let rawAvailability = null;
    let groupSlotOptions = [];

    if (useRemoteSupabase && allMembersHaveService) {
        const hasRemoteSchedule = Array.isArray(remoteState.schedule) && remoteState.schedule.length === 7;
        if (!isGroup) {
            rawAvailability = hasRemoteSchedule
                ? getAvailableSlots({
                    dateISO: selectedDate,
                    durationMinutes: currentTerms.durationMinutes,
                    schedule: remoteState.schedule,
                    rules: effectiveRules,
                    blockedDates: [],
                    appointments: [],
                    now,
                })
                : { slots: getFallbackRemoteSlots(selectedDate, currentTerms.durationMinutes, now), reason: '' };
        } else {
            const groupResult = hasRemoteSchedule
                ? getAvailableGroupSlots({
                    dateISO: selectedDate,
                    durations: memberDurations,
                    schedule: remoteState.schedule,
                    rules: effectiveRules,
                    blockedDates: [],
                    appointments: [],
                    now,
                })
                : { slots: [], reason: '' };
            groupSlotOptions = Array.isArray(groupResult.slots) ? groupResult.slots : [];
            rawAvailability = {
                slots: groupSlotOptions.map((item) => item.startTime),
                reason: groupResult.reason || '',
            };
        }
    } else if (allMembersHaveService && !isGroup) {
        const singleResult = getSlotsForDate(selectedDate, currentTerms.durationMinutes, null, now);
        rawAvailability = singleResult.code || integrity.status !== 'healthy'
            ? { slots: [], code: singleResult.code || 'UNAVAILABLE', reason: '' }
            : singleResult;
    } else if (allMembersHaveService && typeof getGroupSlotsForDate === 'function') {
        const groupResult = getGroupSlotsForDate(selectedDate, memberDurations, now);
        if (groupResult.code || integrity.status !== 'healthy') {
            rawAvailability = { slots: [], code: groupResult.code || 'UNAVAILABLE', reason: '' };
        } else {
            groupSlotOptions = Array.isArray(groupResult.slots) ? groupResult.slots : [];
            rawAvailability = {
                slots: groupSlotOptions.map((item) => item.startTime),
                reason: groupResult.reason || '',
            };
        }
    } else if (allMembersHaveService) {
        rawAvailability = { slots: [], code: 'UNAVAILABLE', reason: '' };
    }

    const availability = {
        slots: rawAvailability?.slots || [],
        reason: rawAvailability?.slots?.length > 0
            ? ''
            : publicServices.length === 0
                ? 'No hay servicios disponibles en este momento.'
                : toPublicAvailabilityMessage(
                    !useRemoteSupabase && integrity.status !== 'healthy' ? { code: 'UNAVAILABLE' } : rawAvailability,
                    { isPaused, emptyCatalog: publicServices.length === 0 }
                ),
    };

    const effectiveSelectedTime = selectedSlot?.date === selectedDate && availability.slots.includes(selectedSlot.time)
        ? selectedSlot.time
        : '';
    const selectedGroupSlot = isGroup && effectiveSelectedTime
        ? groupSlotOptions.find((item) => item.startTime === effectiveSelectedTime) || null
        : null;
    const groupSchedulePreview = selectedGroupSlot
        ? memberStates.map((member, index) => ({
            index,
            name: member.name.trim() || `Persona ${index + 1}`,
            serviceName: member.current?.serviceName || '',
            price: member.current?.price ?? 0,
            durationMinutes: member.current?.durationMinutes ?? 0,
            startTime: selectedGroupSlot.items[index]?.startTime || '',
            endTime: selectedGroupSlot.items[index]?.endTime || '',
        }))
        : [];
    const totalGroupPrice = allMembersHaveService
        ? sumPricesExact(memberStates.map((member) => member.current))
        : 0;
    const memberStartTimes = selectedGroupSlot?.items.map(({ startTime }) => startTime);
    const sequenceChanged = Boolean(memberStartTimes &&
        memberStartTimes.join(',') !== selectedSlot?.memberStartTimes?.join(','));

    const slotError = errors.slot || (sequenceChanged ? 'Cambió la secuencia de horarios. Revisa y vuelve a seleccionar el inicio.'
        : selectedSlot?.date === selectedDate && !effectiveSelectedTime ? 'La hora seleccionada ya no está disponible. Elige otra hora.' : '');

    const primaryCheck = validateClientDetails({ name: clientName, phone: clientPhone, contactName });
    const extraNameChecks = activeExtraMembers.map((member) => (
        validateClientDetails({ name: member.name, phone: clientPhone || '+18095550100', contactName: '' })
    ));
    const allNamesValid = primaryCheck.valid && extraNameChecks.every((check) => !check.errors.name);

    const policy = paymentSettings?.policy;
    const paymentMethod = policy?.mode === PAYMENT_MODES.REQUIRED_TRANSFER
        ? BOOKING_PAYMENT_METHODS.TRANSFER
        : policy?.mode === PAYMENT_MODES.IN_PERSON ? BOOKING_PAYMENT_METHODS.IN_PERSON : chosenPaymentMethod;
    const checkoutAccounts = paymentSettings?.bankAccounts.filter((account) => account.isActive) ?? [];
    const currentAccount = checkoutAccounts.find(({ id }) => id === chosenAccount?.id);
    const accountChanged = Boolean(chosenAccount && JSON.stringify(chosenAccount) !== JSON.stringify(currentAccount));
    const needsPaymentReview = !policy || policy.mode !== PAYMENT_MODES.IN_PERSON ||
        JSON.stringify(policy) !== initialPolicy || chosenPaymentMethod === BOOKING_PAYMENT_METHODS.TRANSFER;
    const bookingReady = !isPaused && Boolean(effectiveSelectedTime) && allMembersHaveService &&
        !anyServiceNeedsReview && !sequenceChanged;
    const paymentQuote = bookingReady || !policy ? getBookingPaymentQuote(paymentSettings, {
        method: paymentMethod,
        accountId: accountChanged ? '' : currentAccount?.id,
        date: selectedDate,
        startTime: effectiveSelectedTime,
        items: memberStates.map((member) => member.current),
        now,
    }) : null;
    const currentPaymentKey = paymentQuote?.ok
        ? JSON.stringify([selectedDate, effectiveSelectedTime, memberStartTimes, memberStates.map((member) => member.current), paymentTermsKey(paymentQuote.terms)])
        : null;
    const paymentAccepted = currentPaymentKey !== null && acceptedPaymentKey === currentPaymentKey;
    const canConfirm = !isPaused &&
        !isSubmitting &&
        allMembersHaveService &&
        Boolean(effectiveSelectedTime) &&
        !anyServiceUnavailable &&
        !anyServiceNeedsReview &&
        allNamesValid &&
        !sequenceChanged &&
        paymentQuote?.ok &&
        (!needsPaymentReview || paymentAccepted);

    const nameError = touched.name && primaryCheck.errors.name;
    const phoneError = touched.phone && primaryCheck.errors.phone;
    const contactError = touched.contact && primaryCheck.errors.contactName;

    function markTouched(field) {
        setTouched((previous) => ({ ...previous, [field]: true }));
    }

    function handlePartySizeChange(nextSize) {
        if (nextSize === partySize || nextSize < MIN_GROUP_BOOKING_SIZE || nextSize > MAX_GROUP_BOOKING_SIZE) {
            return;
        }
        setPartySize(nextSize);
        setSelectedSlot(null);
        setErrors((prev) => ({ ...prev, service: '', slot: '', submit: '' }));
        if (nextSize >= 2) {
            if (selection.selectedIds?.length > 1) {
                selection.selectService(selection.selectedIds[0]);
            }
            setExtraMembers((prev) => Array.from({ length: nextSize - 1 }, (_, idx) => (
                prev[idx] ?? createMemberDraft(idx + 1, publicServices[0])
            )));
        }
    }

    function handleSelectService(serviceId) {
        if (serviceId !== currentTerms?.serviceId) setSelectedSlot(null);
        selection.selectService(serviceId);
        setErrors((previous) => ({ ...previous, service: '', slot: '', submit: '' }));
    }

    function handleToggleIndividualService(serviceId) {
        setSelectedSlot(null);
        selection.toggleService(serviceId);
        setErrors((previous) => ({ ...previous, service: '', slot: '', submit: '' }));
    }

    function handleSelectExtraMemberService(extraIndex, serviceId) {
        const found = publicServices.find((srv) => srv.id === serviceId);
        const terms = getAppointmentServiceTerms(found);
        setExtraMembers((prev) => {
            const next = Array.from({ length: partySize - 1 }, (_, idx) => (
                prev[idx] ?? createMemberDraft(idx + 1, publicServices[0])
            ));
            next[extraIndex] = { ...next[extraIndex], accepted: terms };
            return next;
        });
        setSelectedSlot(null);
        setErrors((prev) => ({ ...prev, service: '', slot: '', submit: '' }));
    }

    function handleChangeExtraMemberName(extraIndex, value) {
        setExtraMembers((prev) => {
            const next = Array.from({ length: partySize - 1 }, (_, idx) => (
                prev[idx] ?? createMemberDraft(idx + 1, publicServices[0])
            ));
            next[extraIndex] = { ...next[extraIndex], name: value };
            return next;
        });
    }

    function handleAcceptUpdatedTerms() {
        if (selection.needsReview && currentTerms) {
            if (typeof selection.acceptCurrentTerms === 'function') {
                selection.acceptCurrentTerms();
            } else {
                selection.selectService(currentTerms.serviceId);
            }
        }
        if (isGroup) {
            setExtraMembers((prev) => Array.from({ length: partySize - 1 }, (_, idx) => {
                const draft = prev[idx] ?? createMemberDraft(idx + 1, publicServices[0]);
                const resolved = resolveMemberTerms(draft.accepted, publicServices);
                return resolved.needsReview && resolved.current
                    ? { ...draft, accepted: resolved.current }
                    : draft;
            }));
            setSelectedSlot(null);
        }
        setErrors((prev) => ({ ...prev, service: '', slot: '' }));
    }

    function handleSelectDate(nextDate) {
        setChosenDate(nextDate);
        setSelectedSlot(null);
        if (errors.slot) {
            setErrors((prev) => ({ ...prev, slot: '' }));
        }
    }

    function finishSubmit() {
        submittingRef.current = false;
        setIsSubmitting(false);
    }

    function handleCheckoutError(result) {
        const code = result?.code;
        if (code?.startsWith('PAYMENT_')) {
            refreshClock();
            setAcceptedPaymentKey(null);
        } else if (code !== 'MANAGEMENT_TERMS_CHANGED' && code !== 'MANAGEMENT_LINK_UNAVAILABLE') {
            return false;
        }
        setErrors({ submit: result.error });
        return true;
    }

    function handleProofSubmission(paymentId, rejectedAttempts) {
        const result = submitDemoPaymentProof?.(paymentId, rejectedAttempts);
        if (result?.ok) setReceiptPayment(result.payment);
        return result;
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (!canConfirm || submittingRef.current) return;

        submittingRef.current = true;
        setIsSubmitting(true);

        try {
            if (useRemoteSupabase) {
                if (publicStaff.length > 0 && !effectiveStaffId) {
                    setErrors({ submit: 'Selecciona un barbero disponible para continuar.' });
                    return;
                }
                const startMin = timeToMinutes(effectiveSelectedTime);
                const startInstant = getBusinessStartInstant(selectedDate, startMin);
                if (!startInstant) {
                    setErrors({ slot: 'La hora seleccionada no es válida. Elige otra hora.' });
                    return;
                }

                const serviceIds = !isGroup
                    ? (selection.accepted?.serviceIds ?? (selection.accepted?.serviceId ? [selection.accepted.serviceId] : []))
                    : memberStates
                        .flatMap((member) => member.accepted?.serviceIds ?? (member.accepted?.serviceId ? [member.accepted.serviceId] : []))
                        .filter(Boolean);
                const remoteResult = await createRemotePublicAppointment({
                    slug: publicProfile.slug || effectiveSlug,
                    staffId: effectiveStaffId,
                    serviceIds,
                    startsAtISO: startInstant.toISOString(),
                    clientName: primaryCheck.client.name,
                    clientPhone: primaryCheck.client.phone,
                    notes: notes.trim(),
                    idempotencyKey: submissionId,
                });

                if (!remoteResult?.ok || !remoteResult.appointmentId) {
                    if (remoteResult?.code === 'SERVICE_UNAVAILABLE') {
                        setSelectedSlot(null);
                        setErrors({ service: remoteResult.error || SERVICE_UNAVAILABLE_MESSAGE });
                    } else if (remoteResult?.code === 'DUPLICATE_SUBMISSION') {
                        setErrors({ submit: remoteResult.error });
                    } else if (remoteResult?.code === 'SLOT_UNAVAILABLE') {
                        refreshClock();
                        setSelectedSlot(null);
                        setErrors({ slot: remoteResult.error });
                    } else {
                        refreshClock();
                        setErrors({
                            submit: remoteResult?.error || 'No pudimos confirmar tu reserva en el servidor. Inténtalo de nuevo.',
                        });
                    }
                    return;
                }

                const expectedPrice = isGroup
                    ? totalGroupPrice
                    : Number(selection.accepted?.price ?? totalGroupPrice ?? 0);
                const resolvedPrice =
                    remoteResult.totalPriceCents !== null &&
                    (remoteResult.totalPriceCents > 0 || expectedPrice === 0)
                        ? remoteResult.totalPriceCents / 100
                        : expectedPrice;

                const selectedStaffMember = publicStaff.find((member) => member.id === effectiveStaffId) || null;
                setErrors({});
                setReceiptPayment(null);
                setManagementToken(remoteResult.managementToken ?? null);
                setConfirmedBooking({
                    id: remoteResult.appointmentId,
                    ...(remoteResult.bookingGroupId ? { bookingGroupId: remoteResult.bookingGroupId } : {}),
                    ...(remoteResult.bookingCode ? { bookingCode: remoteResult.bookingCode } : {}),
                    ...(selectedStaffMember ? { staffId: selectedStaffMember.id, barberName: selectedStaffMember.displayName } : {}),
                    serviceName: isGroup
                        ? memberStates.map((member) => member.accepted?.serviceName).filter(Boolean).join(' + ')
                        : selection.accepted.serviceName,
                    date: selectedDate,
                    startTime: effectiveSelectedTime,
                    durationMinutes: memberDurations.reduce((sum, minutes) => sum + minutes, 0),
                    price: resolvedPrice,
                    clientName: primaryCheck.client.name,
                    clientPhone: primaryCheck.client.phone,
                    contactName: primaryCheck.client.contactName,
                    status: remoteResult.status || 'confirmed',
                });
                return;
            }

            const checkout = { submissionId, bookingSlug: effectiveSlug, paymentTerms: paymentQuote.terms, managementPolicy };
            if (!isGroup) {
                const created = createPublicAppointment({
                    ...checkout,
                    clientName: primaryCheck.client.name,
                    clientPhone: primaryCheck.client.phone,
                    contactName: primaryCheck.client.contactName,
                    ...selection.accepted,
                    date: selectedDate,
                    startTime: effectiveSelectedTime,
                    status: 'confirmed',
                    notes: notes.trim(),
                });

                if (!created?.ok || !created.appointment) {
                    if (handleCheckoutError(created)) return;
                    if (created?.code === 'SERVICE_UNAVAILABLE') {
                        selection.clearUnavailable();
                        setSelectedSlot(null);
                        setErrors({});
                    } else if (created?.code === 'SERVICE_TERMS_CHANGED') {
                        setErrors({ service: SERVICE_TERMS_CHANGED_MESSAGE });
                    } else {
                        refreshClock();
                        setErrors({ slot: 'No pudimos confirmar tu reserva. Verifica la hora o inténtalo de nuevo en unos minutos.' });
                    }
                    return;
                }
                setErrors({});
                setReceiptPayment(created.payment ?? null);
                setManagementToken(created.managementToken ?? null);
                setConfirmedBooking(created.appointment);
                return;
            }

            if (typeof createPublicBookingGroup !== 'function') {
                setErrors({ submit: 'Las reservas familiares no están disponibles en este momento.' });
                return;
            }

            const result = createPublicBookingGroup({
                ...checkout,
                memberStartTimes,
                date: selectedDate,
                startTime: effectiveSelectedTime,
                clientPhone: primaryCheck.client.phone,
                contactName: primaryCheck.client.contactName,
                notes: notes.trim(),
                members: memberStates.map((member) => ({
                    clientName: member.name,
                    ...member.accepted,
                })),
            });

            if (!result?.ok || !Array.isArray(result.appointments) || result.appointments.length === 0) {
                if (handleCheckoutError(result)) return;
                if (result?.code === 'SERVICE_UNAVAILABLE') {
                    setSelectedSlot(null);
                    setErrors({ service: SERVICE_UNAVAILABLE_MESSAGE });
                } else if (result?.code === 'SERVICE_TERMS_CHANGED') {
                    setSelectedSlot(null);
                    setErrors({ service: SERVICE_TERMS_CHANGED_MESSAGE });
                } else if (result?.code === 'DUPLICATE_SUBMISSION') {
                    setErrors({ submit: 'Esta solicitud de reserva ya fue enviada.' });
                } else if (result?.code === 'STORAGE_WRITE_FAILED') {
                    setErrors({ submit: 'No pudimos guardar tu reserva en este navegador. No se registró ningún turno; inténtalo de nuevo.' });
                } else {
                    refreshClock();
                    setSelectedSlot(null);
                    setErrors({ slot: result?.error || 'El horario seleccionado ya no está disponible para todo el grupo.' });
                }
                return;
            }

            setErrors({});
            setReceiptPayment(result.payment ?? null);
            setManagementToken(result.managementToken ?? null);
            setConfirmedGroup({
                bookingGroupId: result.bookingGroupId,
                appointments: result.appointments,
                totalPrice: result.totalPrice ?? sumPricesExact(result.appointments),
            });
        } finally {
            finishSubmit();
        }
    }

    function handleResetBooking() {
        setConfirmedBooking(null);
        setConfirmedGroup(null);
        setReceiptPayment(null);
        setManagementToken(null);
        setChosenPaymentMethod('');
        setChosenAccount(null);
        setAcceptedPaymentKey(null);
        setSelectedSlot(null);
        setNotes('');
        setErrors({});
        setTouched({});
        setSubmissionId(createSubmissionId());
        submittingRef.current = false;
        setIsSubmitting(false);
    }

    const livePayment = receiptPayment && (getPublicPaymentReceipt?.(receiptPayment.id) ?? receiptPayment);
    const receiptAppointments = (confirmedGroup?.appointments ?? (confirmedBooking ? [confirmedBooking] : []))
        .map((appointment) => ({
            ...appointment,
            ...livePayment?.reservationAppointments?.find(({ id }) => id === appointment.id),
        }));
    const reservationCancelled = livePayment?.status === PAYMENT_STATUSES.EXPIRED || livePayment?.reservationDecision === 'cancel' ||
        (receiptAppointments.length > 0 && receiptAppointments.every(({ status }) => status === 'cancelled'));
    const reservationHeld = receiptAppointments.some(({ status }) => status === 'held') &&
        !reservationCancelled && !livePayment?.reservationDecision && livePayment?.status !== PAYMENT_STATUSES.VERIFIED;

    if (confirmedGroup) {
        const first = receiptAppointments[0];
        const summaryLines = receiptAppointments.map((appt) => {
            const startMin = timeToMinutes(appt.startTime);
            const endTime = startMin !== null ? minutesToTime(startMin + Number(appt.durationMinutes)) : '';
            return `• ${appt.clientName}: ${appt.serviceName} (${appt.startTime}${endTime ? ` - ${endTime}` : ''}, ${formatPriceRD(appt.price)})`;
        }).join('\n');
        const confirmWaText = encodeURIComponent(
            `Hola ${publicProfile.name}, acabo de agendar una reserva familiar (${confirmedGroup.appointments.length} personas) para el ${formatDateReadable(first.date)} (${BUSINESS_TIME_LABEL}):\n${summaryLines}\nTotal: ${formatPriceRD(confirmedGroup.totalPrice)}`
        );

        return (
            <div className="reservar-shell">
                <main className="reservar-container">
                    <header className="reservar-brand">
                        <span className="reservar-brand__badge">{publicProfile.name}</span>
                        <h1 className="reservar-brand__title">{reservationCancelled ? 'Tu reserva familiar fue cancelada' : reservationHeld ? 'Tu reserva familiar está retenida' : '¡Tu reserva familiar quedó confirmada!'}</h1>
                        <p className="reservar-brand__subtitle">
                            {reservationCancelled ? 'Consulta al barbero si necesitas una nueva reserva.' : 'Consulta el estado y horario de cada cita en el resumen.'}
                            {reservationHeld && ' La confirmación queda pendiente de la verificación del pago.'}
                        </p>
                    </header>

                    <section className="reservar-receipt" aria-label="Resumen de reserva familiar">
                        <div className="reservar-receipt__row">
                            <span className="reservar-receipt__label">Fecha</span>
                            <strong className="reservar-receipt__value reservar-receipt__value--cap">
                                {formatDateReadable(first.date)} ({BUSINESS_TIME_LABEL})
                            </strong>
                        </div>

                        <ul className="reservar-group-list" aria-label="Citas del grupo">
                            {receiptAppointments.map((appt, index) => {
                                const startMin = timeToMinutes(appt.startTime);
                                const endTime = startMin !== null ? minutesToTime(startMin + Number(appt.durationMinutes)) : '';
                                return (
                                    <li key={appt.id} className="reservar-group-item">
                                        <div className="reservar-group-item__info">
                                            <strong>{index + 1}. {appt.clientName}</strong>
                                            <span>{appt.serviceName} ({appt.durationMinutes} min)</span>
                                            {appt.date !== first.date && <span>{formatDateReadable(appt.date)}</span>}
                                            {appt.status === 'cancelled' && <span>Cancelada</span>}
                                        </div>
                                        <div className="reservar-group-item__meta">
                                            <strong>{appt.startTime}{endTime ? ` – ${endTime}` : ''}</strong>
                                            <span>{formatPriceRD(appt.price)}</span>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>

                        <div className="reservar-receipt__row">
                            <span className="reservar-receipt__label">Total ({confirmedGroup.appointments.length} citas)</span>
                            <strong className="reservar-receipt__value">
                                {formatPriceRD(confirmedGroup.totalPrice)}
                            </strong>
                        </div>
                        <div className="reservar-receipt__row">
                            <span className="reservar-receipt__label">Contacto responsable</span>
                            <strong className="reservar-receipt__value">
                                {formatPhoneForDisplay(first.clientPhone)}
                                {first.contactName && ` · ${first.contactName}`}
                            </strong>
                        </div>
                        <BookingPaymentReceipt bookingId={confirmedGroup.bookingGroupId} payment={livePayment} onSubmitProof={handleProofSubmission} />
                    </section>

                    {!useRemoteSupabase && (
                        <p className="reservar-demo-note" role="note">
                            Confirmación de demostración: esta reserva se guarda localmente en este navegador (localStorage), sin sincronización ni validación bancaria del servidor.
                        </p>
                    )}

                    <BookingManagementLink token={managementToken} />
                    <BookingCalendarDownload token={managementToken} />
                    <div className="reservar-receipt-actions">
                        {hasBarberWa && (
                            <a
                                href={`${publicProfile.whatsappUrl}?text=${confirmWaText}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="reservar-btn reservar-btn--primary"
                            >
                                {receiptPayment ? 'Consultar por WhatsApp' : 'Enviar comprobante por WhatsApp'}
                            </a>
                        )}

                        <button
                            type="button"
                            className="reservar-btn reservar-btn--secondary"
                            onClick={handleResetBooking}
                        >
                            Agendar otra cita
                        </button>
                    </div>
                </main>
            </div>
        );
    }

    if (confirmedBooking) {
        const [receiptAppointment] = receiptAppointments;
        const startMin = timeToMinutes(receiptAppointment.startTime);
        const endTime = startMin === null ? '' : minutesToTime(startMin + receiptAppointment.durationMinutes);
        const confirmWaText = encodeURIComponent(
            `Hola ${publicProfile.name}, te escribo por mi cita:\n• Servicio: ${receiptAppointment.serviceName}\n• Fecha: ${formatDateReadable(receiptAppointment.date)}\n• Hora: ${receiptAppointment.startTime} (${BUSINESS_TIME_LABEL})\n• Nombre: ${receiptAppointment.clientName}`
        );

        return (
            <div className="reservar-shell">
                <main className="reservar-container">
                    <header className="reservar-brand">
                        <span className="reservar-brand__badge">{publicProfile.name}</span>
                        <h1 className="reservar-brand__title">{reservationCancelled ? 'Tu cita fue cancelada' : reservationHeld ? 'Tu turno está retenido' : '¡Tu cita quedó confirmada!'}</h1>
                        <p className="reservar-brand__subtitle">
                            {reservationCancelled ? 'Consulta al barbero si necesitas una nueva reserva.' : 'Tu turno ya quedó apartado en la agenda del barbero.'}
                            {reservationHeld && ' La confirmación queda pendiente de la verificación del pago.'}
                        </p>
                    </header>

                    <section className="reservar-receipt" aria-label="Resumen de la cita">
                        <div className="reservar-receipt__row">
                            <span className="reservar-receipt__label">Servicio</span>
                            <strong className="reservar-receipt__value">
                                {confirmedBooking.serviceName}
                            </strong>
                        </div>
                        <div className="reservar-receipt__row">
                            <span className="reservar-receipt__label">Fecha</span>
                            <strong className="reservar-receipt__value reservar-receipt__value--cap">
                                {formatDateReadable(receiptAppointment.date)}
                            </strong>
                        </div>
                        <div className="reservar-receipt__row">
                            <span className="reservar-receipt__label">Hora</span>
                            <strong className="reservar-receipt__value">
                                {receiptAppointment.startTime}{endTime && ` – ${endTime}`} ({BUSINESS_TIME_LABEL}) · {receiptAppointment.durationMinutes} min
                            </strong>
                        </div>
                        <div className="reservar-receipt__row">
                            <span className="reservar-receipt__label">Total</span>
                            <strong className="reservar-receipt__value">
                                {formatPriceRD(confirmedBooking.price)}
                            </strong>
                        </div>
                        <div className="reservar-receipt__row">
                            <span className="reservar-receipt__label">Cliente</span>
                            <strong className="reservar-receipt__value">
                                {confirmedBooking.clientName} ·{' '}
                                {formatPhoneForDisplay(confirmedBooking.clientPhone)}
                                {confirmedBooking.contactName && ` · Contacto: ${confirmedBooking.contactName}`}
                            </strong>
                        </div>
                        <BookingPaymentReceipt bookingId={confirmedBooking.id} payment={livePayment} onSubmitProof={handleProofSubmission} />
                    </section>

                    {!useRemoteSupabase && (
                        <p className="reservar-demo-note" role="note">
                            Confirmación de demostración: esta reserva se guarda localmente en este navegador (localStorage), sin sincronización ni validación bancaria del servidor.
                        </p>
                    )}

                    <BookingDigitalTicket
                        appointment={receiptAppointment}
                        shopName={publicProfile.name}
                        address={publicProfile.address}
                        barberName={confirmedBooking.barberName || publicStaff.find((m) => m.id === receiptAppointment.staffId)?.displayName || ''}
                    />

                    <BookingManagementLink token={managementToken} />
                    <BookingCalendarDownload token={managementToken} />
                    <div className="reservar-receipt-actions">
                        {hasBarberWa && (
                            <a
                                href={`${publicProfile.whatsappUrl}?text=${confirmWaText}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="reservar-btn reservar-btn--primary"
                            >
                                {receiptPayment ? 'Consultar por WhatsApp' : 'Enviar comprobante por WhatsApp'}
                            </a>
                        )}

                        <button
                            type="button"
                            className="reservar-btn reservar-btn--secondary"
                            onClick={handleResetBooking}
                        >
                            Agendar otra cita
                        </button>
                    </div>
                </main>
            </div>
        );
    }

    return (
        <div className="reservar-shell">
            <main className="reservar-container">
                <header className="reservar-brand">
                    <div className="reservar-brand__identity">
                        {showLogo && (
                            <img
                                src={publicProfile.logoUrl}
                                alt={`Logo de ${publicProfile.name}`}
                                className="reservar-brand__logo"
                                onError={() => markImageBroken(publicProfile.logoUrl)}
                            />
                        )}
                        <div className="reservar-brand__heading">
                            <span className="reservar-brand__badge">{publicProfile.name}</span>
                            <h1 className="reservar-brand__title">Agenda tu corte</h1>
                        </div>
                    </div>

                    <p className="reservar-brand__subtitle">
                        {publicProfile.description || 'Consulta precios, elige tu horario disponible y confirma al instante.'}
                    </p>

                    {(publicProfile.address || publicProfile.publicPhone) && (
                        <ul className="reservar-meta" aria-label="Información de contacto del negocio">
                            {publicProfile.address && <li>{publicProfile.address}</li>}
                            {publicProfile.publicPhone && (
                                <li>
                                    {hasBarberWa ? (
                                        <a
                                            href={publicProfile.whatsappUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="reservar-meta__link"
                                        >
                                            WhatsApp: {formatPhoneForDisplay(publicProfile.publicPhone)}
                                        </a>
                                    ) : (
                                        formatPhoneForDisplay(publicProfile.publicPhone)
                                    )}
                                </li>
                            )}
                        </ul>
                    )}

                    <div className="reservar-profile-actions">
                        <a href="#agendar-cita" className="reservar-btn reservar-btn--secondary">
                            Ir a agendar cita
                        </a>
                    </div>
                </header>

                {visiblePhotos.length > 0 && (
                    <section className="reservar-card" aria-label="Fotografías de la barbería">
                        <h2 className="reservar-card__title">Galería</h2>
                        <div className="reservar-gallery">
                            {visiblePhotos.map((photo, index) => (
                                <figure key={photo.url} className="reservar-gallery__item">
                                    <img
                                        src={photo.url}
                                        alt={photo.alt || `Fotografía ${index + 1} de ${publicProfile.name}`}
                                        className="reservar-gallery__image"
                                        loading="lazy"
                                        onError={() => markImageBroken(photo.url)}
                                    />
                                    {photo.alt && (
                                        <figcaption className="reservar-gallery__caption">
                                            {photo.alt}
                                        </figcaption>
                                    )}
                                </figure>
                            ))}
                        </div>
                    </section>
                )}

                {publicProfile.schedule.length > 0 && (
                    <section className="reservar-card" aria-labelledby="public-hours-title">
                        <h2 id="public-hours-title" className="reservar-card__title">
                            Horarios de atención
                        </h2>
                        <p className="reservar-card__note">
                            En {BUSINESS_TIME_LABEL}.
                        </p>
                        <ul className="reservar-hours">
                            {publicProfile.schedule.map((day) => (
                                <li key={day.key} className="reservar-hours__row">
                                    <span className="reservar-hours__day">{day.label}</span>
                                    <span className="reservar-hours__time">{formatDayHours(day)}</span>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}

                {isPaused && (
                    <div className="reservar-alert" role="alert">
                        <strong>Agenda pausada temporalmente</strong>
                        <span>
                            En este momento no estamos recibiendo reservas en línea. Escríbenos por WhatsApp.
                        </span>
                    </div>
                )}

                <form id="agendar-cita" className="reservar-form" onSubmit={handleSubmit} noValidate>
                    <section className="reservar-card" aria-labelledby="step-service-title">
                        <h2 id="step-service-title" className="reservar-card__title">
                            1. {isGroup ? 'Cantidad de personas y servicios' : 'Elige tu servicio'}
                        </h2>

                        <div className="reservar-party">
                            <span id="party-size-label" className="reservar-field__label">
                                ¿Para cuántas personas? (máximo {MAX_GROUP_BOOKING_SIZE})
                            </span>
                            <div className="reservar-party__options" role="group" aria-labelledby="party-size-label">
                                {PARTY_SIZE_OPTIONS.map((size) => (
                                    <button
                                        key={size}
                                        type="button"
                                        aria-pressed={partySize === size}
                                        className={`reservar-date-chip ${partySize === size ? 'reservar-date-chip--active' : ''}`}
                                        onClick={() => handlePartySizeChange(size)}
                                    >
                                        {size}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {useRemoteSupabase && publicStaff.length > 0 && (
                            <div className="reservar-field">
                                <span className="reservar-field__label">Barbero / estilista *</span>
                                <div className="reservar-staff-grid" role="radiogroup" aria-label="Barbero / estilista">
                                    <button
                                        type="button"
                                        role="radio"
                                        aria-checked={selectedStaffId === 'any' || !selectedStaffId}
                                        className={`reservar-staff-card ${selectedStaffId === 'any' || !selectedStaffId ? 'reservar-staff-card--selected' : ''}`}
                                        onClick={() => {
                                            setSelectedStaffId('any');
                                            setSelectedSlot(null);
                                            setErrors((prev) => ({ ...prev, slot: '', submit: '' }));
                                        }}
                                    >
                                        <span className="reservar-staff-card__initials" aria-hidden="true">★</span>
                                        <span className="reservar-staff-card__name">Cualquier barbero disponible</span>
                                    </button>
                                    {publicStaff.map((member) => {
                                        const isSelected = selectedStaffId === member.id;
                                        return (
                                            <button
                                                key={member.id}
                                                type="button"
                                                role="radio"
                                                aria-checked={isSelected}
                                                className={`reservar-staff-card ${isSelected ? 'reservar-staff-card--selected' : ''}`}
                                                onClick={() => {
                                                    setSelectedStaffId(member.id);
                                                    setSelectedSlot(null);
                                                    setErrors((prev) => ({ ...prev, slot: '', submit: '' }));
                                                }}
                                            >
                                                {member.avatarUrl ? (
                                                    <img
                                                        src={member.avatarUrl}
                                                        alt={member.displayName}
                                                        className="reservar-staff-card__avatar"
                                                    />
                                                ) : (
                                                    <span className="reservar-staff-card__initials" aria-hidden="true">
                                                        {getStaffInitials(member.displayName)}
                                                    </span>
                                                )}
                                                <span className="reservar-staff-card__name">{member.displayName}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {publicServices.length === 0 && <p role="status">No hay servicios disponibles en este momento.</p>}

                        {!isGroup ? (
                            <>
                                <p className="reservar-card__note">
                                    Puedes seleccionar uno o varios servicios para combinarlos en tu cita.
                                </p>
                                <div className="reservar-services" role="group" aria-label="Servicios disponibles">
                                    {publicServices.map((srv) => {
                                        const isSelected = Array.isArray(selection.selectedIds)
                                            ? selection.selectedIds.includes(srv.id)
                                            : currentTerms?.serviceId === srv.id;
                                        return (
                                            <button
                                                key={srv.id}
                                                type="button"
                                                role="checkbox"
                                                aria-checked={isSelected}
                                                className={`reservar-service-option ${isSelected ? 'reservar-service-option--selected' : ''}`}
                                                onClick={() => handleToggleIndividualService(srv.id)}
                                            >
                                                <div className="reservar-service-option__info">
                                                    <span className="reservar-service-option__name">
                                                        {srv.name}
                                                    </span>
                                                    {srv.description && (
                                                        <span className="reservar-service-option__desc">
                                                            {srv.description}
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="reservar-service-option__meta">
                                                    <strong className="reservar-service-option__price">
                                                        {formatPriceRD(srv.price)}
                                                    </strong>
                                                    <span className="reservar-service-option__duration">
                                                        {srv.durationMinutes} min
                                                    </span>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                                {currentTerms && (
                                    <p className="reservar-card__note" data-testid="reservar-multi-summary">
                                        Total seleccionado ({selection.selectedIds?.length ?? 1}):{' '}
                                        <strong>{currentTerms.serviceName}</strong> · Duración total:{' '}
                                        <strong>{currentTerms.durationMinutes} min</strong> · Total:{' '}
                                        <strong>{formatPriceRD(currentTerms.price)}</strong>
                                    </p>
                                )}
                                {selection.selectionMessage && (
                                    <p className="reservar-card__note" role="status">
                                        {selection.selectionMessage}
                                    </p>
                                )}
                            </>
                        ) : (
                            <div className="reservar-member-services">
                                {memberStates.map((member) => (
                                    <div key={`srv-member-${member.index}`} className="reservar-field">
                                        <label
                                            htmlFor={`pub-member-service-${member.index + 1}`}
                                            className="reservar-field__label"
                                        >
                                            Servicio para Persona {member.index + 1} *
                                        </label>
                                        <select
                                            id={`pub-member-service-${member.index + 1}`}
                                            className="reservar-field__input"
                                            value={member.current?.serviceId || ''}
                                            disabled={publicServices.length === 0}
                                            onChange={(event) => {
                                                if (member.index === 0) {
                                                    handleSelectService(event.target.value);
                                                } else {
                                                    handleSelectExtraMemberService(member.index - 1, event.target.value);
                                                }
                                            }}
                                        >
                                            <option value="" disabled>Selecciona un servicio</option>
                                            {publicServices.map((srv) => (
                                                <option key={srv.id} value={srv.id}>
                                                    {srv.name} — {formatPriceRD(srv.price)} ({srv.durationMinutes} min)
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                ))}
                            </div>
                        )}

                        {(anyServiceUnavailable || anyServiceNeedsReview || errors.service) && (
                            <p className="reservar-error" role="alert">
                                {anyServiceUnavailable ? SERVICE_UNAVAILABLE_MESSAGE
                                    : anyServiceNeedsReview ? SERVICE_TERMS_CHANGED_MESSAGE : errors.service}
                            </p>
                        )}
                        {anyServiceNeedsReview && (
                            <button
                                type="button"
                                className="reservar-btn reservar-btn--secondary"
                                onClick={handleAcceptUpdatedTerms}
                            >
                                Aceptar condiciones actualizadas
                            </button>
                        )}
                    </section>

                    <section className="reservar-card" aria-labelledby="step-slot-title">
                        <h2 id="step-slot-title" className="reservar-card__title">
                            2. Elige fecha y hora disponible
                        </h2>
                        <p>
                            {isGroup
                                ? `Se muestran solo horas donde caben las ${partySize} personas de forma consecutiva (${BUSINESS_TIME_LABEL}).`
                                : `Los horarios se muestran en ${BUSINESS_TIME_LABEL}, la hora local de la barbería.`}
                        </p>

                        <div className="reservar-date-row">
                            <button
                                type="button"
                                aria-pressed={selectedDate === today}
                                className={`reservar-date-chip ${selectedDate === today ? 'reservar-date-chip--active' : ''}`}
                                onClick={() => handleSelectDate(null)}
                            >
                                Hoy
                            </button>
                            <button
                                type="button"
                                aria-pressed={selectedDate === tomorrow}
                                className={`reservar-date-chip ${selectedDate === tomorrow ? 'reservar-date-chip--active' : ''}`}
                                onClick={() => handleSelectDate(tomorrow)}
                            >
                                Mañana
                            </button>
                            <label className="reservar-date-input-wrap">
                                <span className="reservar-date-input-wrap__label">Otra fecha:</span>
                                <input
                                    type="date"
                                    min={today}
                                    className="reservar-date-input"
                                    value={selectedDate}
                                    onChange={(event) => handleSelectDate(event.target.value)}
                                />
                            </label>
                        </div>

                        {availability.slots.length === 0 ? (
                            <p className="reservar-slots-empty" role="status">{availability.reason}</p>
                        ) : (
                            <div className="reservar-slots" role="radiogroup" aria-label="Horarios disponibles">
                                {availability.slots.map((slot) => {
                                    const isSelected = effectiveSelectedTime === slot;
                                    return (
                                        <button
                                            key={slot}
                                            type="button"
                                            role="radio"
                                            aria-checked={isSelected}
                                            className={`reservar-slot ${isSelected ? 'reservar-slot--selected' : ''}`}
                                            onClick={() => {
                                                const groupSlot = isGroup ? groupSlotOptions.find((entry) => entry.startTime === slot) : null;
                                                setSelectedSlot({ date: selectedDate, time: slot, memberStartTimes: groupSlot?.items.map(({ startTime }) => startTime) });
                                                if (errors.slot) {
                                                    setErrors((prev) => ({ ...prev, slot: '' }));
                                                }
                                            }}
                                        >
                                            {slot}
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        {slotError && (
                            <span className="reservar-error" role="alert">
                                {slotError}
                            </span>
                        )}
                    </section>

                    <section className="reservar-card" aria-labelledby="step-client-title">
                        <h2 id="step-client-title" className="reservar-card__title">
                            3. {isGroup ? 'Integrantes y contacto responsable' : 'Tus datos de contacto'}
                        </h2>

                        <div className="reservar-fields">
                            <div className="reservar-field">
                                <label htmlFor="pub-client-name" className="reservar-field__label">
                                    {isGroup ? 'Nombre de Persona 1 *' : 'Nombre de quien recibe el servicio *'}
                                </label>
                                <input
                                    id="pub-client-name"
                                    type="text"
                                    className="reservar-field__input"
                                    placeholder="Ej. Carlos Pérez"
                                    value={clientName}
                                    aria-required="true"
                                    aria-invalid={Boolean(nameError)}
                                    aria-describedby={nameError ? 'pub-name-error' : undefined}
                                    onBlur={() => markTouched('name')}
                                    onChange={(event) => setClientName(event.target.value)}
                                />
                                {nameError && (
                                    <span id="pub-name-error" className="reservar-error" role="alert">
                                        {nameError}
                                    </span>
                                )}
                            </div>

                            {activeExtraMembers.map((member, idx) => {
                                const memberFieldKey = `memberName${idx + 2}`;
                                const memberError = touched[memberFieldKey] && extraNameChecks[idx]?.errors.name;
                                return (
                                    <div key={member.key} className="reservar-field">
                                        <label htmlFor={`pub-member-name-${idx + 2}`} className="reservar-field__label">
                                            Nombre de Persona {idx + 2} *
                                        </label>
                                        <input
                                            id={`pub-member-name-${idx + 2}`}
                                            type="text"
                                            className="reservar-field__input"
                                            placeholder={`Ej. Integrante ${idx + 2}`}
                                            value={member.name}
                                            aria-required="true"
                                            aria-invalid={Boolean(memberError)}
                                            aria-describedby={memberError ? `pub-member-error-${idx + 2}` : undefined}
                                            onBlur={() => markTouched(memberFieldKey)}
                                            onChange={(event) => handleChangeExtraMemberName(idx, event.target.value)}
                                        />
                                        {memberError && (
                                            <span id={`pub-member-error-${idx + 2}`} className="reservar-error" role="alert">
                                                {memberError}
                                            </span>
                                        )}
                                    </div>
                                );
                            })}

                            <div className="reservar-field">
                                <label htmlFor="pub-client-phone" className="reservar-field__label">
                                    {isGroup ? 'WhatsApp del contacto responsable *' : 'WhatsApp de contacto *'}
                                </label>
                                <input
                                    id="pub-client-phone"
                                    type="tel"
                                    className="reservar-field__input"
                                    placeholder="Ej. 8095550142"
                                    value={clientPhone}
                                    aria-required="true"
                                    aria-invalid={Boolean(phoneError)}
                                    aria-describedby={phoneError ? 'pub-phone-error' : undefined}
                                    onBlur={() => markTouched('phone')}
                                    onChange={(event) => setClientPhone(event.target.value)}
                                />
                                {phoneError && (
                                    <span id="pub-phone-error" className="reservar-error" role="alert">
                                        {phoneError}
                                    </span>
                                )}
                            </div>

                            <div className="reservar-field">
                                <label htmlFor="pub-client-notes" className="reservar-field__label">
                                    Nota para el barbero (opcional)
                                </label>
                                <input
                                    id="pub-client-notes"
                                    type="text"
                                    className="reservar-field__input"
                                    placeholder="Ej. Degradado medio con navaja"
                                    value={notes}
                                    onChange={(event) => setNotes(event.target.value)}
                                />
                            </div>
                            <div className="reservar-field">
                                <label htmlFor="pub-contact-name" className="reservar-field__label">
                                    {isGroup ? 'Nombre del contacto responsable (opcional)' : 'Nombre de contacto (opcional)'}
                                </label>
                                <input
                                    id="pub-contact-name"
                                    type="text"
                                    className="reservar-field__input"
                                    value={contactName}
                                    aria-invalid={Boolean(contactError)}
                                    aria-describedby={contactError ? 'pub-contact-error' : undefined}
                                    onBlur={() => markTouched('contact')}
                                    onChange={(event) => setContactName(event.target.value)}
                                />
                                {contactError && <span id="pub-contact-error" className="reservar-error" role="alert">{contactError}</span>}
                            </div>
                        </div>
                    </section>

                    {isGroup && groupSchedulePreview.length > 0 && (
                        <section className="reservar-card" aria-labelledby="group-summary-title">
                            <h2 id="group-summary-title" className="reservar-card__title">
                                Resumen de tu reserva familiar
                            </h2>
                            <p className="reservar-card__note">
                                Citas consecutivas en {BUSINESS_TIME_LABEL}.
                            </p>
                            <ul className="reservar-group-list">
                                {groupSchedulePreview.map((item) => (
                                    <li key={`preview-${item.index}`} className="reservar-group-item">
                                        <div className="reservar-group-item__info">
                                            <strong>{item.index + 1}. {item.name}</strong>
                                            <span>{item.serviceName} ({item.durationMinutes} min)</span>
                                        </div>
                                        <div className="reservar-group-item__meta">
                                            <strong>{item.startTime} – {item.endTime}</strong>
                                            <span>{formatPriceRD(item.price)}</span>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                            <div className="reservar-receipt__row">
                                <span className="reservar-receipt__label">Total ({partySize} personas)</span>
                                <strong className="reservar-receipt__value">
                                    {formatPriceRD(totalGroupPrice)}
                                </strong>
                            </div>
                        </section>
                    )}

                    {needsPaymentReview && <BookingPaymentOptions
                        policy={policy}
                        method={paymentMethod}
                        accounts={checkoutAccounts}
                        accountId={accountChanged ? '' : currentAccount?.id ?? ''}
                        accountChanged={accountChanged}
                        quote={paymentQuote}
                        accepted={paymentAccepted}
                        previouslyAccepted={acceptedPaymentKey !== null || JSON.stringify(policy) !== initialPolicy}
                        bookingReady={bookingReady}
                        whatsappUrl={publicProfile.whatsappUrl}
                        onMethodChange={(method) => {
                            setChosenPaymentMethod(method);
                            setChosenAccount(null);
                            setAcceptedPaymentKey(null);
                            setErrors((prior) => ({ ...prior, submit: '' }));
                        }}
                        onAccountChange={(id) => {
                            setChosenAccount(checkoutAccounts.find((account) => account.id === id) ?? null);
                            setAcceptedPaymentKey(null);
                            setErrors((prior) => ({ ...prior, submit: '' }));
                        }}
                        onAccept={(checked) => {
                            setAcceptedPaymentKey(checked ? currentPaymentKey : null);
                            setErrors((prior) => ({ ...prior, submit: '' }));
                        }}
                    />}
                    <p className="reservar-card__note">
                        Puedes cancelar {describeManagementLead(cancelLeadMinutes)} y reprogramar {describeManagementLead(rescheduleLeadMinutes)}.
                    </p>
                    {errors.submit && (
                        <p className="reservar-error" role="alert">{errors.submit}</p>
                    )}

                    <button
                        type="submit"
                        className="reservar-btn reservar-btn--primary reservar-btn--full"
                        disabled={!canConfirm}
                    >
                        {isSubmitting
                            ? 'Confirmando...'
                            : effectiveSelectedTime && paymentMethod === BOOKING_PAYMENT_METHODS.TRANSFER
                                ? 'Guardar reserva con transferencia'
                                : isGroup && effectiveSelectedTime
                                ? `Confirmar ${partySize} citas desde ${effectiveSelectedTime} (${formatPriceRD(totalGroupPrice)})`
                                : currentTerms && effectiveSelectedTime
                                    ? `Confirmar ${currentTerms.serviceName} · ${effectiveSelectedTime} (${formatPriceRD(currentTerms.price)})`
                                    : isGroup
                                        ? `Confirmar ${partySize} citas`
                                        : 'Confirmar cita'}
                    </button>

                    {!useRemoteSupabase && (
                        <p className="reservar-demo-note" role="note">
                            Modo demostración local: las reservas se guardan únicamente en este navegador (localStorage) hasta conectar la persistencia compartida.
                        </p>
                    )}
                </form>
            </main>
        </div>
    );
}
