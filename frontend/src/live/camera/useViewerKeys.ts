import { useEffect } from 'react';

interface ViewerKeys {
  onPrevious: () => void;
  onNext: () => void;
  onToggleFullscreen: () => void;
}

/** Arrow keys change the camera and `f` toggles full screen. */
export function useViewerKeys({
  onPrevious,
  onNext,
  onToggleFullscreen,
}: ViewerKeys): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.repeat || isTyping(event.target) || isPopupOpen()) return;
      if (event.key === 'ArrowLeft') onPrevious();
      else if (event.key === 'ArrowRight') onNext();
      else if (event.key.toLowerCase() === 'f') onToggleFullscreen();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onPrevious, onNext, onToggleFullscreen]);
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches('input, textarea, select'))
  );
}

function isPopupOpen(): boolean {
  return document.querySelector('[role="dialog"], [role="menu"]') !== null;
}
