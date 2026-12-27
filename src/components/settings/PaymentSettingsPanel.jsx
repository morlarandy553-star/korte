import { useState } from 'react';
import { useKorte } from '../../context/useKorte';
import { PAYMENT_MODES } from '../../utils/paymentSettings';

const POLICY_OPTIONS = [
    [PAYMENT_MODES.IN_PERSON, 'Pago presencial en efectivo'],
    [PAYMENT_MODES.OPTIONAL_TRANSFER, 'Efectivo o transferencia bancaria opcional'],
];

const ACCOUNT_FIELDS = [
    { name: 'bankName', label: 'Nombre del banco' },
    { name: 'holderName', label: 'Nombre del titular' },
    { name: 'accountType', label: 'Tipo de cuenta', list: 'payment-account-types' },
    { name: 'accountNumber', label: 'Número de cuenta', inputMode: 'numeric' },
];
const EMPTY_ACCOUNT = { bankName: '', holderName: '', accountType: '', accountNumber: '' };

function PaymentField({ id, label, value, onChange, error, inputMode, list }) {
    return (
        <div className="config-field">
            <label htmlFor={id} className="config-field__label">{label}</label>
            <input
                id={id}
                className="config-field__input"
                type="text"
                inputMode={inputMode}
                list={list}
                value={value ?? ''}
                required
                autoComplete="off"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? `${id}-error` : undefined}
                onChange={(event) => onChange(event.target.value)}
            />
            {error && <span id={`${id}-error`} className="config-field__error" role="alert">{error}</span>}
        </div>
    );
}

function PaymentPolicyForm({ policy, onSave }) {
    const [draft, setDraft] = useState(null);
    const [result, setResult] = useState(null);
    const legacy = policy.mode === PAYMENT_MODES.REQUIRED_TRANSFER;
    const changedElsewhere = draft !== null && draft.baseMode !== policy.mode;
    const mode = draft?.mode ?? (legacy ? '' : policy.mode);

    function submit(event) {
        event.preventDefault();
        if (changedElsewhere) return;
        const applyResult = (saved) => {
            setResult(saved);
            if (saved?.ok) setDraft(null);
        };
        const pending = onSave({ mode });
        if (pending && typeof pending.then === 'function') {
            pending.then(applyResult);
            return;
        }
        applyResult(pending);
    }

    return (
        <form className="config-card" onSubmit={submit} noValidate aria-labelledby="payment-policy-heading">
            <h3 id="payment-policy-heading" className="config-card__title">Política de pago</h3>
            {legacy && <p role="status" className="config-field__warning">
                El anticipo obligatorio se conserva en el historial. Las nuevas reservas usan efectivo hasta que guardes una modalidad vigente.
            </p>}
            <div className="config-field">
                <label htmlFor="payment-mode" className="config-field__label">Modalidad de pago</label>
                <select
                    id="payment-mode"
                    className="config-field__input"
                    value={mode}
                    onChange={(event) => { setDraft({ mode: event.target.value, baseMode: policy.mode }); setResult(null); }}
                >
                    {legacy && <option value="">Elige una modalidad vigente</option>}
                    {POLICY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
            </div>
            {result?.ok && <p className="config-feedback" role="status">Política de pago guardada.</p>}
            {result?.error && <p className="config-alert" role="alert">{result.error}</p>}
            {changedElsewhere && <p className="config-alert" role="alert">La modalidad guardada cambió en otra pestaña. Carga la modalidad actual para continuar.</p>}
            <div className="config-card__actions">
                <button type="submit" disabled={!mode || changedElsewhere} className="config-btn config-btn--primary">Guardar política de pago</button>
                {changedElsewhere && <button type="button" className="config-btn config-btn--secondary" onClick={() => { setDraft(null); setResult(null); }}>Cargar modalidad guardada</button>}
            </div>
        </form>
    );
}

function BankAccounts({ accounts, onCreate, onUpdate, onSetActive, onDelete }) {
    const [editor, setEditor] = useState(null);
    const [editorBase, setEditorBase] = useState(null);
    const [deleteId, setDeleteId] = useState(null);
    const [formError, setFormError] = useState(null);
    const [listResult, setListResult] = useState(null);
    const savedAccount = editor?.id ? accounts.find(({ id }) => id === editor.id) : null;
    const changedElsewhere = editor?.id && (!savedAccount || ACCOUNT_FIELDS.some(({ name }) => savedAccount[name] !== editorBase[name]));

    function openEditor(account = EMPTY_ACCOUNT) {
        setListResult(null);
        setDeleteId(null);
        setFormError(null);
        setEditor(account);
        setEditorBase(account);
    }

    function saveAccount(event) {
        event.preventDefault();
        if (changedElsewhere) return;
        const applyResult = (saved) => {
            if (!saved?.ok) {
                setFormError(saved);
                return;
            }
            setEditor(null);
            setFormError(null);
            setListResult({ message: 'Cuenta bancaria guardada.' });
        };
        const pending = editor.id ? onUpdate(editor.id, editor) : onCreate(editor);
        if (pending && typeof pending.then === 'function') {
            pending.then(applyResult);
            return;
        }
        applyResult(pending);
    }

    function changeStatus(account) {
        const applyResult = (saved) => {
            setDeleteId(null);
            setListResult(saved?.ok ? { message: account.isActive ? 'Cuenta desactivada.' : 'Cuenta activada.' } : saved);
        };
        const pending = onSetActive(account.id, !account.isActive);
        if (pending && typeof pending.then === 'function') {
            pending.then(applyResult);
            return;
        }
        applyResult(pending);
    }

    function removeAccount(id) {
        const applyResult = (removed) => {
            if (removed?.ok) {
                setDeleteId(null);
                if (editor?.id === id) setEditor(null);
            }
            setListResult(removed?.ok ? { message: 'Cuenta eliminada.' } : removed);
        };
        const pending = onDelete(id);
        if (pending && typeof pending.then === 'function') {
            pending.then(applyResult);
            return;
        }
        applyResult(pending);
    }

    return (
        <section className="config-card" aria-labelledby="bank-accounts-heading">
            <h3 className="config-card__title" id="bank-accounts-heading">Cuentas bancarias</h3>
            <p className="config-card__desc">Registra las cuentas autorizadas para recibir transferencias en RD$ (DOP). En esta demostración los datos se guardan en este navegador.</p>
            {!editor && (
                <div className="config-card__actions">
                    <button type="button" className="config-btn config-btn--secondary" onClick={() => openEditor()}>Añadir cuenta</button>
                </div>
            )}
            {editor && (
                <form className="config-photo-adder" onSubmit={saveAccount} noValidate aria-labelledby="bank-account-editor-heading">
                    <h4 id="bank-account-editor-heading" className="config-card__title">{editor.id ? 'Editar cuenta' : 'Nueva cuenta'}</h4>
                    <datalist id="payment-account-types">
                        <option value="Ahorros" />
                        <option value="Corriente" />
                    </datalist>
                    {ACCOUNT_FIELDS.map(({ name, label, list, inputMode }) => (
                        <PaymentField
                            key={name}
                            id={`bank-account-${name}`}
                            label={label}
                            value={editor[name]}
                            inputMode={inputMode}
                            list={list}
                            error={formError?.errors?.[name]}
                            onChange={(value) => {
                                setEditor({ ...editor, [name]: value });
                                setFormError(null);
                            }}
                        />
                    ))}
                    {formError?.error && !ACCOUNT_FIELDS.some(({ name }) => formError.errors?.[name]) &&
                        <p className="config-alert" role="alert">{formError.error}</p>}
                    {changedElsewhere && <p className="config-alert" role="alert">La cuenta guardada cambió o fue eliminada en otra pestaña. Cierra la edición para revisar la lista actual.</p>}
                    <div className="config-card__actions">
                        <button type="submit" disabled={Boolean(changedElsewhere)} className="config-btn config-btn--primary">Guardar cuenta</button>
                        <button type="button" className="config-btn config-btn--secondary" onClick={() => setEditor(null)}>Cancelar edición</button>
                    </div>
                </form>
            )}
            {listResult?.message && <p className="config-feedback" role="status">{listResult.message}</p>}
            {listResult?.error && <p className="config-alert" role="alert">{listResult.error}</p>}
            {!accounts.length && !editor && <p className="config-card__desc">Aún no hay cuentas registradas.</p>}
            {accounts.length > 0 && (
                <ul className="config-photo-list">
                    {accounts.map((account) => (
                        <li className="config-photo-item" key={account.id}>
                            <div className="config-photo-item__meta">
                                <strong>{account.bankName}</strong>
                                <span>{account.holderName} · {account.accountType} · RD$ · ••••{account.accountNumber.slice(-4)}</span>
                                <span>{account.isActive ? 'Activa' : 'Inactiva'}</span>
                            </div>
                            {deleteId === account.id ? (
                                <div className="config-card__actions">
                                    <button type="button" className="config-btn config-btn--secondary" onClick={() => removeAccount(account.id)}>Confirmar eliminación</button>
                                    <button type="button" className="config-btn config-btn--secondary" onClick={() => { setDeleteId(null); setListResult(null); }}>Conservar cuenta</button>
                                </div>
                            ) : (
                                <div className="config-card__actions">
                                    <button type="button" className="config-btn config-btn--secondary" disabled={Boolean(editor)} onClick={() => openEditor(account)}>Editar</button>
                                    <button type="button" className="config-btn config-btn--secondary" onClick={() => changeStatus(account)}>{account.isActive ? 'Desactivar' : 'Activar'}</button>
                                    <button type="button" className="config-btn config-btn--secondary" onClick={() => { setDeleteId(account.id); setListResult(null); }}>Eliminar</button>
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

export function PaymentSettingsPanel() {
    const {
        paymentSettings, paymentSettingsError, updatePaymentPolicy,
        createBankAccount, updateBankAccount, setBankAccountActive, deleteBankAccount,
    } = useKorte();

    return (
        <section className="config-page" aria-labelledby="payment-settings-heading">
            <h2 id="payment-settings-heading" className="config-card__title">Pagos del negocio</h2>
            {paymentSettings ? (
                <div className="config-grid">
                    <PaymentPolicyForm policy={paymentSettings.policy} onSave={updatePaymentPolicy} />
                    <BankAccounts
                        accounts={paymentSettings.bankAccounts}
                        onCreate={createBankAccount}
                        onUpdate={updateBankAccount}
                        onSetActive={setBankAccountActive}
                        onDelete={deleteBankAccount}
                    />
                </div>
            ) : paymentSettingsError && <p className="config-alert" role="alert">{paymentSettingsError}</p>}
        </section>
    );
}
