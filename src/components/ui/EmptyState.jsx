
import { Link } from 'react-router-dom';
import { AppIcon } from '../icons/AppIcon';
import './EmptyState.css';

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  actionTo,
  action,
  headingLevel = 2,
  className = '',
}) {
  const HeadingTag = headingLevel === 3 ? 'h3' : 'h2';

  const hasLinkAction = Boolean(actionLabel && actionTo);

  const hasButtonAction = Boolean(
    !hasLinkAction && actionLabel && typeof action === 'function',
  );

  return (
    <div className={className ? `empty-state ${className}` : 'empty-state'}>
      {icon ? (
        <div className="empty-state__icon-wrap">
          <AppIcon name={icon} size={20} />
        </div>
      ) : null}

      <div className="empty-state__body">
        <HeadingTag className="empty-state__title">
          {title}
        </HeadingTag>

        {description ? (
          <p className="empty-state__description">
            {description}
          </p>
        ) : null}
      </div>

      {hasLinkAction ? (
        <Link className="empty-state__action" to={actionTo}>
          <span>{actionLabel}</span>
          <AppIcon name="arrowRight" size={16} />
        </Link>
      ) : null}

      {hasButtonAction ? (
        <button
          type="button"
          className="empty-state__action"
          onClick={action}
        >
          <span>{actionLabel}</span>
        </button>
      ) : null}
    </div>
  );
}
