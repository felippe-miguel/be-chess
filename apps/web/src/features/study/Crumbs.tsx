/** O caminho dentro dos estudos. */
import { routeToHash } from '../navigation/route.js';
import { Crumbs as Breadcrumbs } from '../ui/Crumbs.js';

export function Crumbs({ path, onBack }: { path: readonly string[]; onBack(): void }) {
  return (
    <Breadcrumbs
      icon="book"
      root={{ label: 'Estudos', href: routeToHash({ name: 'study', item: null }) }}
      path={path}
      onBack={onBack}
    />
  );
}
