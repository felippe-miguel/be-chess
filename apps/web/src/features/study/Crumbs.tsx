/** Onde se esta dentro dos estudos, com o botao de voltar um nivel. */
import { Fragment } from 'react';

import { routeToHash } from '../navigation/route.js';
import { Icon, IconButton } from '../ui/Icon.js';

export function Crumbs({ path, onBack }: { path: readonly string[]; onBack(): void }) {
  return (
    <header className="study-crumbs">
      <IconButton icon="back" label="Voltar" onClick={onBack} />
      <Icon name="book" />
      <a href={routeToHash({ name: 'study', item: null })}>Estudos</a>
      {path.map((step) => (
        <Fragment key={step}>
          <Icon name="chevron" />
          <span>{step}</span>
        </Fragment>
      ))}
    </header>
  );
}
