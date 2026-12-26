/** Bloco de tela de painel: titulo com icone, atalho opcional e conteudo. */
import type { ReactNode } from 'react';

import { Icon, type IconName } from './Icon.js';

interface PanelProps {
  title: string;
  icon: IconName;
  subtitle?: string;
  action?: { label: string; href: string };
  className?: string;
  children: ReactNode;
}

export function Panel({
  title,
  icon,
  subtitle,
  action,
  className = '',
  children,
}: PanelProps) {
  return (
    <section className={`profile-card ${className}`.trim()}>
      <header className="panel-head">
        <Icon name={icon} />
        {subtitle === undefined ? (
          <h3>{title}</h3>
        ) : (
          <div>
            <h3>{title}</h3>
            <p>{subtitle}</p>
          </div>
        )}
        {action === undefined ? null : <a href={action.href}>{action.label} →</a>}
      </header>
      {children}
    </section>
  );
}
