import './primitives.css';
import './PageHeader.css';

export function CreateAction({ label, onClick }) {
  return (
    <button type="button" className="ui-button ui-button--primary page-create" aria-label={label} onClick={onClick}>
      <span aria-hidden="true">+</span>{' '}<span>{label}</span>
    </button>
  );
}

export function PageHeader({ title, description, actions, toolbar }) {
  return (
    <header className="page-header">
      <div className="page-header__content">
        <h1 className="page-header__title">{title}</h1>
        {description ? (
          <p className="page-header__description">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
      {toolbar && <div className="page-header__toolbar">{toolbar}</div>}
    </header>
  );
}
