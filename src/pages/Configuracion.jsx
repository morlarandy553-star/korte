import { useEffect, useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { AppearanceButton } from '../components/navigation/PanelButton';
import { BookingSharePanel } from '../components/settings/BookingSharePanel';
import { PaymentSettingsPanel } from '../components/settings/PaymentSettingsPanel';
import { StaffManagementPanel } from '../components/settings/StaffManagementPanel';
import { buildBookingUrl, ROUTES } from '../constants/routes';
import { useKorte } from '../context/useKorte';
import {
    MAX_PHOTO_ALT_LENGTH,
    MAX_SHOP_PHOTOS,
    PUBLIC_MEDIA_CONTRACT,
    SHOP_DESCRIPTION_MAX_LENGTH,
    suggestSlugFromName,
    validatePublicImageUrl,
    validateShopProfile,
    validateShopSlug,
} from '../utils/shopProfile';
import './Configuracion.css';

export function Configuracion() {
    const { shop, rules, integrity, updateShopInfo } = useKorte();
    const [profileBase, setProfileBase] = useState(shop);

    const [name, setName] = useState(shop.name || '');
    const [description, setDescription] = useState(shop.description || '');
    const [logoUrl, setLogoUrl] = useState(shop.logoUrl || '');
    const [photos, setPhotos] = useState(Array.isArray(shop.photos) ? shop.photos : []);
    const [photoUrlDraft, setPhotoUrlDraft] = useState('');
    const [photoAltDraft, setPhotoAltDraft] = useState('');
    const [photoDraftError, setPhotoDraftError] = useState('');
    const [whatsappPhone, setWhatsappPhone] = useState(shop.whatsappPhone || '');
    const [address, setAddress] = useState(shop.address || '');
    const [slug, setSlug] = useState(shop.slug || '');
    const [brokenLogoUrl, setBrokenLogoUrl] = useState('');
    const [errors, setErrors] = useState({});
    const [saveError, setSaveError] = useState('');
    const [feedback, setFeedback] = useState('');
    const profileChangedElsewhere = JSON.stringify(shop) !== JSON.stringify(profileBase);

    useEffect(() => {
        if (!feedback) return undefined;
        const timer = window.setTimeout(() => setFeedback(''), 3400);
        return () => window.clearTimeout(timer);
    }, [feedback]);

    const savedSlug = typeof shop.slug === 'string' ? shop.slug : '';
    const savedSlugValid = validateShopSlug(savedSlug, { required: true }).valid;

    const draftSlugCheck = validateShopSlug(slug, { required: false });
    const draftPreviewUrl = buildBookingUrl(
        window.location.origin,
        draftSlugCheck.valid ? draftSlugCheck.slug : ''
    );
    const isChangingPublishedSlug = savedSlugValid && slug !== savedSlug;
    const logoPreviewCheck = validatePublicImageUrl(logoUrl, { label: 'El logo', required: false });
    const showLogoPreview = Boolean(
        logoPreviewCheck.valid && logoPreviewCheck.url && brokenLogoUrl !== logoPreviewCheck.url
    );

    function clearFieldError(field) {
        if (errors[field]) {
            setErrors((prev) => ({ ...prev, [field]: '' }));
        }
        if (saveError) setSaveError('');
    }

    function handleSuggestSlug() {
        const suggestion = suggestSlugFromName(name);
        if (!suggestion) {
            setErrors((prev) => ({
                ...prev,
                slug: 'Escribe primero un nombre comercial válido para sugerir un identificador.',
            }));
            return;
        }
        setSlug(suggestion);
        clearFieldError('slug');
    }

    function handleAddPhoto() {
        if (photos.length >= MAX_SHOP_PHOTOS) {
            setPhotoDraftError(`Puedes configurar hasta ${MAX_SHOP_PHOTOS} fotografías públicas.`);
            return;
        }

        const urlCheck = validatePublicImageUrl(photoUrlDraft, {
            label: 'La fotografía',
            required: true,
        });
        if (!urlCheck.valid) {
            setPhotoDraftError(urlCheck.error);
            return;
        }

        if (photos.some((item) => item.url === urlCheck.url)) {
            setPhotoDraftError('Esa URL ya fue agregada a la galería.');
            return;
        }

        const trimmedAlt = photoAltDraft.trim();
        if (trimmedAlt.length > MAX_PHOTO_ALT_LENGTH) {
            setPhotoDraftError(`El texto alternativo no puede superar ${MAX_PHOTO_ALT_LENGTH} caracteres.`);
            return;
        }

        setPhotos((prev) => [...prev, { url: urlCheck.url, alt: trimmedAlt, storagePath: null }]);
        setPhotoUrlDraft('');
        setPhotoAltDraft('');
        setPhotoDraftError('');
        clearFieldError('photos');
    }

    function handleRemovePhoto(indexToRemove) {
        setPhotos((prev) => prev.filter((_, index) => index !== indexToRemove));
        clearFieldError('photos');
    }

    function handleSubmit(event) {
        event.preventDefault();
        setFeedback('');
        setSaveError('');
        if (profileChangedElsewhere) return;

        const candidate = {
            name,
            description,
            logoUrl,
            photos,
            whatsappPhone,
            address,
            slug,
        };

        const validation = validateShopProfile(candidate, { existingShop: shop });
        if (!validation.valid) {
            setErrors(validation.errors);
            return;
        }

        const applyResult = (result) => {
            if (!result?.ok) {
                if (result?.errors) {
                    setErrors(result.errors);
                }
                setSaveError(
                    result?.error || 'No se pudieron guardar los cambios. Tus datos siguen en el formulario.'
                );
                return;
            }

            loadProfile(result.shop);
            setFeedback('Perfil público de la barbería guardado correctamente.');
        };

        const pending = updateShopInfo(validation.profile);
        if (pending && typeof pending.then === 'function') {
            pending.then(applyResult);
            return;
        }
        applyResult(pending);
    }

    function loadProfile(profile) {
        setProfileBase(profile);
        setErrors({});
        setSaveError('');
        setName(profile.name);
        setDescription(profile.description);
        setLogoUrl(profile.logoUrl);
        setPhotos(profile.photos);
        setWhatsappPhone(profile.whatsappPhone);
        setAddress(profile.address);
        setSlug(profile.slug);
    }

    return (
        <div className="config-page">
            <PageHeader
                title="Configuración"
                actions={<AppearanceButton className="ui-button" />}
            />

            {feedback && (
                <div className="config-feedback" role="status">
                    {feedback}
                </div>
            )}

            {saveError && (
                <div className="config-alert" role="alert">
                    {saveError}
                </div>
            )}
            {integrity.status !== 'healthy' && <p className="config-alert" role="alert">{integrity.reason || 'La configuración guardada requiere revisión.'}</p>}

            <div className="config-grid">
                <form className="config-card" onSubmit={handleSubmit} noValidate>
                    <h2 className="config-card__title">Perfil público del negocio</h2>
                    {profileChangedElsewhere && (
                        <div className="config-field">
                            <p className="config-alert" role="alert">El perfil guardado cambió en otra pestaña. Tienes que cargarlo para continuar editando.</p>
                            <button type="button" className="config-btn config-btn--secondary" onClick={() => {
                                loadProfile(shop);
                                setPhotoUrlDraft('');
                                setPhotoAltDraft('');
                                setPhotoDraftError('');
                                setFeedback('');
                            }}>Cargar perfil guardado y descartar borrador</button>
                        </div>
                    )}

                    <div className="config-field">
                        <label htmlFor="shop-name" className="config-field__label">
                            Nombre comercial *
                        </label>
                        <input
                            id="shop-name"
                            type="text"
                            className="config-field__input"
                            placeholder="Ej. Korte Barbería"
                            value={name}
                            aria-required="true"
                            aria-invalid={Boolean(errors.name)}
                            aria-describedby={errors.name ? 'shop-name-error' : undefined}
                            onChange={(event) => {
                                setName(event.target.value);
                                clearFieldError('name');
                            }}
                        />
                        {errors.name && (
                            <span id="shop-name-error" className="config-field__error" role="alert">
                                {errors.name}
                            </span>
                        )}
                    </div>

                    <div className="config-field">
                        <label htmlFor="shop-description" className="config-field__label">
                            Descripción (opcional)
                        </label>
                        <textarea
                            id="shop-description"
                            className="config-field__textarea"
                            rows={3}
                            maxLength={SHOP_DESCRIPTION_MAX_LENGTH}
                            placeholder="Ej. Cortes clásicos, degradados y perfilado de barba con cita previa."
                            value={description}
                            aria-invalid={Boolean(errors.description)}
                            aria-describedby={errors.description ? 'shop-description-error' : 'shop-description-hint'}
                            onChange={(event) => {
                                setDescription(event.target.value);
                                clearFieldError('description');
                            }}
                        />
                        <span id="shop-description-hint" className="config-field__hint">
                            {description.length}/{SHOP_DESCRIPTION_MAX_LENGTH} caracteres. Visible en tu perfil público.
                        </span>
                        {errors.description && (
                            <span id="shop-description-error" className="config-field__error" role="alert">
                                {errors.description}
                            </span>
                        )}
                    </div>

                    <div className="config-field">
                        <label htmlFor="shop-slug" className="config-field__label">
                            Identificador público (slug)
                        </label>
                        <div className="config-inline-row">
                            <input
                                id="shop-slug"
                                type="text"
                                className="config-field__input config-inline-row__input"
                                placeholder="Ej. barberia-el-pana"
                                value={slug}
                                aria-invalid={Boolean(errors.slug)}
                                aria-describedby={errors.slug ? 'shop-slug-error' : 'shop-slug-hint'}
                                onChange={(event) => {
                                    setSlug(event.target.value);
                                    clearFieldError('slug');
                                }}
                            />
                            <button
                                type="button"
                                className="config-btn config-btn--secondary"
                                onClick={handleSuggestSlug}
                            >
                                Sugerir desde el nombre
                            </button>
                        </div>
                        <span id="shop-slug-hint" className="config-field__hint">
                            Solo minúsculas, números y guiones simples (3-60 caracteres). Editar el nombre comercial no cambia tu enlace publicado.
                        </span>
                        <span className="config-field__hint">
                            Vista previa del enlace: <strong>{draftPreviewUrl}</strong>
                        </span>
                        {isChangingPublishedSlug && (
                            <span className="config-field__warning" role="status">
                                Atento: cambiar el identificador modificará el enlace que ya compartiste con tus clientes.
                            </span>
                        )}
                        {errors.slug && (
                            <span id="shop-slug-error" className="config-field__error" role="alert">
                                {errors.slug}
                            </span>
                        )}
                    </div>

                    <div className="config-field">
                        <label htmlFor="shop-whatsapp" className="config-field__label">
                            Teléfono de contacto público / WhatsApp *
                        </label>
                        <input
                            id="shop-whatsapp"
                            type="tel"
                            className="config-field__input"
                            placeholder="Ej. 8095550100"
                            value={whatsappPhone}
                            aria-required="true"
                            aria-invalid={Boolean(errors.whatsappPhone)}
                            aria-describedby={errors.whatsappPhone ? 'shop-whatsapp-error' : 'shop-whatsapp-hint'}
                            onChange={(event) => {
                                setWhatsappPhone(event.target.value);
                                clearFieldError('whatsappPhone');
                            }}
                        />
                        <span id="shop-whatsapp-hint" className="config-field__hint">
                            Se muestra en tu perfil público y recibe los comprobantes enviados por WhatsApp.
                        </span>
                        {errors.whatsappPhone && (
                            <span id="shop-whatsapp-error" className="config-field__error" role="alert">
                                {errors.whatsappPhone}
                            </span>
                        )}
                    </div>

                    <div className="config-field">
                        <label htmlFor="shop-address" className="config-field__label">
                            Dirección o sector (opcional)
                        </label>
                        <input
                            id="shop-address"
                            type="text"
                            className="config-field__input"
                            placeholder="Ej. Calle Duarte #45, San Pedro de Macorís"
                            value={address}
                            aria-invalid={Boolean(errors.address)}
                            aria-describedby={errors.address ? 'shop-address-error' : undefined}
                            onChange={(event) => {
                                setAddress(event.target.value);
                                clearFieldError('address');
                            }}
                        />
                        {errors.address && (
                            <span id="shop-address-error" className="config-field__error" role="alert">
                                {errors.address}
                            </span>
                        )}
                    </div>

                    <div className="config-field">
                        <label htmlFor="shop-logo-url" className="config-field__label">
                            Logo opcional (URL pública https://)
                        </label>
                        <div className="config-inline-row">
                            <input
                                id="shop-logo-url"
                                type="url"
                                className="config-field__input config-inline-row__input"
                                placeholder="https://ejemplo.com/logo.png"
                                value={logoUrl}
                                aria-invalid={Boolean(errors.logoUrl)}
                                aria-describedby={errors.logoUrl ? 'shop-logo-error' : 'shop-logo-hint'}
                                onChange={(event) => {
                                    setLogoUrl(event.target.value);
                                    setBrokenLogoUrl('');
                                    clearFieldError('logoUrl');
                                }}
                            />
                            {logoUrl && (
                                <button
                                    type="button"
                                    className="config-btn config-btn--secondary"
                                    onClick={() => {
                                        setLogoUrl('');
                                        setBrokenLogoUrl('');
                                        clearFieldError('logoUrl');
                                    }}
                                >
                                    Quitar
                                </button>
                            )}
                        </div>
                        <span id="shop-logo-hint" className="config-field__hint">
                            No se guardan archivos locales en este navegador. La subida de imágenes se conectará al bucket <code>{PUBLIC_MEDIA_CONTRACT.bucket}</code> en Supabase Storage.
                        </span>
                        {showLogoPreview && (
                            <div className="config-media-preview">
                                <img
                                    src={logoPreviewCheck.url}
                                    alt={`Vista previa del logo de ${name || 'tu barbería'}`}
                                    className="config-media-preview__logo"
                                    onError={() => setBrokenLogoUrl(logoPreviewCheck.url)}
                                />
                            </div>
                        )}
                        {errors.logoUrl && (
                            <span id="shop-logo-error" className="config-field__error" role="alert">
                                {errors.logoUrl}
                            </span>
                        )}
                    </div>

                    <div className="config-field">
                        <label htmlFor="shop-photo-url" className="config-field__label">
                            Fotografías opcionales ({photos.length}/{MAX_SHOP_PHOTOS})
                        </label>
                        <div className="config-photo-adder">
                            <input
                                id="shop-photo-url"
                                type="url"
                                className="config-field__input"
                                placeholder="https://ejemplo.com/foto-local.jpg"
                                value={photoUrlDraft}
                                aria-invalid={Boolean(photoDraftError)}
                                onChange={(event) => {
                                    setPhotoUrlDraft(event.target.value);
                                    if (photoDraftError) setPhotoDraftError('');
                                }}
                            />
                            <input
                                id="shop-photo-alt"
                                type="text"
                                className="config-field__input"
                                placeholder="Descripción breve (opcional)"
                                aria-label="Texto alternativo de la fotografía"
                                value={photoAltDraft}
                                onChange={(event) => {
                                    setPhotoAltDraft(event.target.value);
                                    if (photoDraftError) setPhotoDraftError('');
                                }}
                            />
                            <button
                                type="button"
                                className="config-btn config-btn--secondary"
                                onClick={handleAddPhoto}
                                disabled={photos.length >= MAX_SHOP_PHOTOS}
                            >
                                Agregar foto
                            </button>
                        </div>
                        {photoDraftError && (
                            <span className="config-field__error" role="alert">
                                {photoDraftError}
                            </span>
                        )}
                        {errors.photos && (
                            <span className="config-field__error" role="alert">
                                {errors.photos}
                            </span>
                        )}
                        {photos.length > 0 && (
                            <ul className="config-photo-list" aria-label="Fotografías configuradas">
                                {photos.map((photo, index) => (
                                    <li key={photo.url} className="config-photo-item">
                                        <span className="config-photo-item__meta">
                                            <strong>{photo.alt || `Fotografía ${index + 1}`}</strong>
                                            <span className="config-photo-item__url">{photo.url}</span>
                                        </span>
                                        <button
                                            type="button"
                                            className="config-btn config-btn--secondary"
                                            onClick={() => handleRemovePhoto(index)}
                                        >
                                            Quitar
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    <div className="config-card__actions">
                        <button type="submit" disabled={profileChangedElsewhere} className="config-btn config-btn--primary">
                            Guardar cambios
                        </button>
                    </div>
                </form>

                <BookingSharePanel slug={savedSlug} />
            </div>
            <PaymentSettingsPanel />
            <StaffManagementPanel />
            <section className="config-card" aria-labelledby="config-management-heading">
                <h2 id="config-management-heading" className="config-card__title">Cancelación y reprogramación</h2>
                {integrity.status === 'healthy' && <p className="config-card__desc">
                    Anticipación para nuevas reservas: {rules.cancelLeadMinutes} min para cancelar y {rules.rescheduleLeadMinutes} min para reprogramar.
                </p>}
                <div className="config-card__actions">
                    <a className="config-btn config-btn--secondary config-btn--link" href={`${ROUTES.HORARIOS}#booking-management-policy`}>
                        Gestionar anticipación en Horarios
                    </a>
                </div>
            </section>
        </div>
    );
}
