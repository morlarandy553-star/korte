import { useState } from 'react';
import { useKorte } from '../../context/useKorte';
import { compressImageToWebpDataUrl, getStaffInitials } from '../../utils/imageUpload';
import './StaffManagementPanel.css';

export function StaffManagementPanel() {
  const {
    staff = [],
    staffServices = [],
    services = [],
    createStaffMember,
    updateStaffMember,
    toggleStaffActive,
    uploadStaffAvatar,
  } = useKorte();

  const [editingId, setEditingId] = useState(null);
  const [displayName, setDisplayName] = useState('');
  const [commissionRate, setCommissionRate] = useState('50');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [selectedServiceIds, setSelectedServiceIds] = useState([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  if (!createStaffMember || !updateStaffMember) return null;

  const realStaff = staff.filter((member) => member && member.id !== '__default__');
  const activeServicesList = services.filter((srv) => srv && srv.isActive !== false);

  function getAssignedServiceIds(staffId) {
    return staffServices
      .filter((row) => row?.staff_id === staffId)
      .map((row) => row.service_id);
  }

  function resetForm() {
    setEditingId(null);
    setDisplayName('');
    setCommissionRate('50');
    setAvatarUrl('');
    setIsActive(true);
    setSelectedServiceIds([]);
    setError('');
  }

  function startEdit(member) {
    setEditingId(member.id);
    setDisplayName(member.displayName || '');
    setCommissionRate(String(member.commissionRate ?? 50));
    setAvatarUrl(member.avatarUrl || '');
    setIsActive(member.isActive !== false);
    setSelectedServiceIds(getAssignedServiceIds(member.id));
    setError('');
    setFeedback('');
  }

  function toggleServiceSelection(serviceId) {
    setSelectedServiceIds((prev) =>
      prev.includes(serviceId) ? prev.filter((id) => id !== serviceId) : [...prev, serviceId],
    );
  }

  async function handleFileChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    setError('');
    try {
      const compressedDataUrl = await compressImageToWebpDataUrl(file);
      let finalUrl = compressedDataUrl;

      if (uploadStaffAvatar && compressedDataUrl.startsWith('data:')) {
        try {
          const response = await fetch(compressedDataUrl);
          const blob = await response.blob();
          const uploadRes = await uploadStaffAvatar(editingId || 'new', blob);
          if (uploadRes?.ok && uploadRes.url) {
            finalUrl = uploadRes.url;
          }
        } catch {
          // Fallback a la vista previa WebP comprimida en cliente si el bucket no está configurado.
        }
      }

      setAvatarUrl(finalUrl);
    } catch (err) {
      setError(err?.message || 'No se pudo procesar la fotografía.');
    } finally {
      setIsUploading(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setFeedback('');

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setError('Escribe el nombre del barbero.');
      return;
    }

    const rate = Number(commissionRate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      setError('La comisión debe estar entre 0% y 100%.');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        displayName: trimmedName,
        commissionRate: rate,
        isActive,
        avatarUrl: avatarUrl.trim() || null,
      };
      const res = editingId
        ? await updateStaffMember(editingId, payload, selectedServiceIds)
        : await createStaffMember(payload, selectedServiceIds);

      if (!res?.ok) {
        setError(res?.error || 'No se pudo guardar el barbero.');
        return;
      }

      setFeedback(editingId ? 'Barbero actualizado correctamente.' : 'Barbero agregado al equipo.');
      resetForm();
    } finally {
      setIsSaving(false);
    }
  }

  async function handleToggleActive(member) {
    if (!toggleStaffActive) return;
    setError('');
    setFeedback('');
    const res = await toggleStaffActive(member.id, member.isActive === false);
    if (!res?.ok) {
      setError(res?.error || 'No se pudo cambiar el estado del barbero.');
      return;
    }
    setFeedback(`${member.displayName} ${member.isActive === false ? 'activado' : 'desactivado'}.`);
  }

  return (
    <section className="config-card" aria-labelledby="config-staff-heading">
      <div className="config-card__header">
        <div>
          <h2 id="config-staff-heading" className="config-card__title">Equipo y barberos</h2>
          <p className="config-card__desc">
            Administra los barberos visibles en tu página pública de reservas, su foto, comisión y servicios asignados.
          </p>
        </div>
      </div>

      {realStaff.length > 0 && (
        <ul className="staff-panel__list">
          {realStaff.map((member) => {
            const assignedCount = getAssignedServiceIds(member.id).length;
            return (
              <li key={member.id} className="staff-panel__item">
                <div className="staff-panel__identity">
                  {member.avatarUrl ? (
                    <img src={member.avatarUrl} alt={member.displayName} className="staff-panel__avatar" />
                  ) : (
                    <span className="staff-panel__initials" aria-hidden="true">
                      {getStaffInitials(member.displayName)}
                    </span>
                  )}
                  <div>
                    <strong>{member.displayName}</strong>
                    <span className="staff-panel__meta">
                      {member.isActive !== false ? 'Activo' : 'Inactivo'} · Comisión {member.commissionRate ?? 50}% · {assignedCount} servicio(s)
                    </span>
                  </div>
                </div>
                <div className="staff-panel__actions">
                  <button type="button" className="config-btn config-btn--secondary" onClick={() => startEdit(member)}>
                    Editar
                  </button>
                  <button type="button" className="config-btn config-btn--secondary" onClick={() => handleToggleActive(member)}>
                    {member.isActive !== false ? 'Desactivar' : 'Activar'}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <form className="staff-panel__form" onSubmit={handleSubmit}>
        <h3 className="config-field__label">{editingId ? 'Editar barbero' : 'Agregar barbero'}</h3>

        <div className="staff-panel__grid">
          <label className="config-field">
            <span className="config-field__label">Nombre *</span>
            <input
              type="text"
              className="config-input"
              placeholder="Ej. Carlos Ramírez"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
            />
          </label>

          <label className="config-field">
            <span className="config-field__label">Comisión (%)</span>
            <input
              type="number"
              min="0"
              max="100"
              step="0.5"
              className="config-input"
              value={commissionRate}
              onChange={(event) => setCommissionRate(event.target.value)}
            />
          </label>
        </div>

        <div className="staff-panel__photo-row">
          {avatarUrl ? (
            <img src={avatarUrl} alt="Vista previa del barbero" className="staff-panel__avatar" />
          ) : (
            <span className="staff-panel__initials" aria-hidden="true">
              {getStaffInitials(displayName)}
            </span>
          )}
          <div className="staff-panel__photo-fields">
            <label className="config-field">
              <span className="config-field__label">Subir foto (WebP optimizado)</span>
              <input type="file" accept="image/*" onChange={handleFileChange} disabled={isUploading} />
            </label>
            <label className="config-field">
              <span className="config-field__label">O URL de foto</span>
              <input
                type="url"
                className="config-input"
                placeholder="https://..."
                value={avatarUrl}
                onChange={(event) => setAvatarUrl(event.target.value)}
              />
            </label>
          </div>
        </div>

        <label className="staff-panel__check">
          <input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} />
          <span>Barbero activo para recibir reservas</span>
        </label>

        {activeServicesList.length > 0 && (
          <div className="config-field">
            <span className="config-field__label">Servicios asignados</span>
            <div className="staff-panel__services">
              {activeServicesList.map((srv) => (
                <label key={srv.id} className="staff-panel__check">
                  <input
                    type="checkbox"
                    checked={selectedServiceIds.includes(srv.id)}
                    onChange={() => toggleServiceSelection(srv.id)}
                  />
                  <span>{srv.name}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {error && <p className="config-alert" role="alert">{error}</p>}
        {feedback && <p className="config-feedback" role="status">{feedback}</p>}

        <div className="config-card__actions">
          <button type="submit" className="config-btn config-btn--primary" disabled={isSaving || isUploading}>
            {isSaving ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Agregar barbero'}
          </button>
          {editingId && (
            <button type="button" className="config-btn config-btn--secondary" onClick={resetForm}>
              Cancelar edición
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
