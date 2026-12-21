import { useState, useEffect } from 'react';

/**
 * Persiste filtros no sessionStorage para manter o contexto ao navegar entre telas.
 */
export default function useFiltroPersistido(chave, valorInicial) {
  const storageKey = `cronolab_filtro_${chave}`;

  const [valor, setValor] = useState(() => {
    try {
      const salvo = sessionStorage.getItem(storageKey);
      if (salvo !== null) {
        return JSON.parse(salvo);
      }
    } catch {
      // Ignora erros de storage indisponível ou JSON inválido
    }
    return typeof valorInicial === 'function' ? valorInicial() : valorInicial;
  });

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(valor));
    } catch {
      // Ignora erros de quota/modo privado
    }
  }, [storageKey, valor]);

  return [valor, setValor];
}
