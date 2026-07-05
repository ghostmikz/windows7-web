import { useWindows } from '../system/windows';
import './snap-preview.css';

export function SnapPreview() {
  const preview = useWindows((s) => s.snapPreview);
  if (!preview) return null;
  return <div className={`snap-preview snap-preview-${preview}`} />;
}
