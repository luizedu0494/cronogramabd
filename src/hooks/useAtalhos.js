import { useEffect } from 'react';

export default function useAtalhos(mapa) {
  useEffect(() => {
    const onKey = (e) => {
      const alvo = e.target;
      const digitando =
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo?.tagName) ||
        alvo?.isContentEditable;
      if (digitando || e.ctrlKey || e.metaKey || e.altKey) return;
      const fn = mapa[e.key.toLowerCase()];
      if (fn) {
        e.preventDefault();
        fn();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mapa]);
}
