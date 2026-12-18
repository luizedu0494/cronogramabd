class LangChainService {
  constructor() {
    this.model = null;
    this.modelWithTools = null;
    // Chave da Groq não deve ser exposta no frontend (usar proxy /api/groq).
  }

  /**
   * Processa uma mensagem utilizando LangChain e Groq com streaming
   */
  async processarMensagemStream(promptText, systemPromptText, onTokenCallback) {
    if (!this.model) {
      throw new Error("GROQ_API_KEY não configurada para LangChain.");
    }

    try {
      const messages = [
        { role: "system", content: systemPromptText },
        { role: "user", content: promptText }
      ];

      const stream = await this.model.stream(messages);
      let fullResponse = "";

      for await (const chunk of stream) {
        const content = chunk?.content || "";
        fullResponse += content;
        if (onTokenCallback) {
          onTokenCallback(content, fullResponse);
        }
      }

      return fullResponse;
    } catch (error) {
      console.error("Erro no processarMensagemStream com LangChain:", error);
      throw error;
    }
  }

  /**
   * Limpa a memória de sessão do LangChain
   */
  limparMemoria() {
    if (this.memory && typeof this.memory.clear === 'function') {
      this.memory.clear();
    }
  }
}

export const langchainService = new LangChainService();
export default langchainService;
