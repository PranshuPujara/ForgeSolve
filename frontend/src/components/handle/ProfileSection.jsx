import { ChevronDown } from 'lucide-react';

export function ProfileSection({ title, icon: Icon, preview, group, children }) {
  return (
    <details className="profile-section" name={group}>
      <summary>
        <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
        <span>{title}</span>
        <small>{preview}</small>
        <ChevronDown size={17} aria-hidden="true" />
      </summary>
      <div className="profile-section-body">{children}</div>
    </details>
  );
}
