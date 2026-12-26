import { Icon } from '../components/Icon';

export function AddMusic({ compact }: { compact: boolean }) {
  return (
    <button className={compact ? 'icon-btn soft' : 'btn'} aria-expanded="false" aria-label="Add music" title="Add music">
      <Icon name="plus" size={18} />
      {!compact && 'Add music'}
    </button>
  );
}
