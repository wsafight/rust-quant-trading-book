import { createRoot } from 'react-dom/client';
import CommandPalette from './CommandPalette';

/** Mounts the React search palette into a container, loaded on demand from BaseLayout. */
export function mountPalette(container: HTMLElement): void {
  createRoot(container).render(<CommandPalette baseUrl={import.meta.env.BASE_URL} />);
}
