import { useId, useLayoutEffect, useRef, useState } from 'react';
import { AppIcon } from '../icons/AppIcon';
import { ThemeSwitcher } from '../ui/ThemeSwitcher';
import './PanelButton.css';

export function PanelButton({ title, icon, className, current, children }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const panel = useRef(null);
  const id = useId();

  useLayoutEffect(() => {
    if (!open) return;
    const dialog = panel.current;
    const button = trigger.current;
    dialog.showModal();
    dialog.querySelector('button').focus();
    return () => {
      dialog.close();
      button.focus({ preventScroll: true });
    };
  }, [open]);

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      return;
    }
    if (event.key !== 'Tab') return;
    const controls = event.currentTarget.querySelectorAll('a[href], button:enabled');
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && event.target === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && event.target === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={className}
        aria-label={title}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-current={current && !open ? 'true' : undefined}
        onClick={() => setOpen(true)}
      >
        <AppIcon name={icon} size={22} />
        <span>{title}</span>
      </button>
      {open && (
        <dialog
          ref={panel}
          id={id}
          className="nav-panel"
          aria-labelledby={id + '-title'}
          onKeyDown={handleKeyDown}
          onCancel={() => setOpen(false)}
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className="nav-panel__body">
            <div className="nav-panel__heading">
              <h2 id={id + '-title'}>{title}</h2>
              <button type="button" aria-label={'Cerrar ' + title} onClick={() => setOpen(false)}>
                <AppIcon name="close" />
              </button>
            </div>
            {children}
          </div>
        </dialog>
      )}
    </>
  );
}

export function AppearanceButton({ className }) {
  return (
    <PanelButton title="Apariencia" icon="appearance" className={className}>
      <ThemeSwitcher />
    </PanelButton>
  );
}
