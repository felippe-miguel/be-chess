/** Onde se esta, com o botao de voltar um nivel. */
import { Fragment } from 'react';

import { Icon, IconButton, type IconName } from './Icon.js';

interface CrumbsProps {
  icon: IconName;
  root: { label: string; href: string };
  path: readonly string[];
  onBack(): void;
}

export function Crumbs({ icon, root, path, onBack }: CrumbsProps) {
  return (
    <header className="crumbs">
      <IconButton icon="back" label="Voltar" onClick={onBack} />
      <Icon name={icon} />
      <a href={root.href}>{root.label}</a>
      {path.map((step) => (
        <Fragment key={step}>
          <Icon name="chevron" />
          <span>{step}</span>
        </Fragment>
      ))}
    </header>
  );
}
