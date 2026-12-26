/** Bloco de tela de painel: titulo com icone, atalho opcional e conteudo. */
import type { ReactNode } from 'react';

import { Icon, type IconName } from './Icon.js';

interface PanelProps {
  title: string;
  icon: IconName;
  /** Icone em pixel art, no lugar do de traco. */
  art?: string;
  subtitle?: string;
  action?: { label: string; href: string };
  className?: string;
  children: ReactNode;
}

export function Panel({
  title,
  icon,
  art,
  subtitle,
  action,
  className = '',
  children,
}: PanelProps) {
  return (
    <section className={`profile-card ${className}`.trim()}>
      <header className="panel-head">
        {art === undefined ? (
          <Icon name={icon} />
        ) : (
          <img className="panel-art" src={art} alt="" />
        )}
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
