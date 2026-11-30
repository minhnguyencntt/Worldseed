import { useContainers } from '../runtime/containers';
import { ContainerPanel } from './ContainerPanel';

// Shows the panel of the container opened by the look_inside action.
export function ContainerHost() {
  const { openId, items, take, close } = useContainers();
  if (openId === null) return null;
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 30,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 8,
        boxSizing: 'border-box',
      }}
    >
      <ContainerPanel items={items} onTake={take} onClose={close} />
    </div>
  );
}
