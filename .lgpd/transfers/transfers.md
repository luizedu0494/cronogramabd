# Transferência Internacional de Dados (`transfers.md`) — CronoLab

> **Etapa:** L5 (`lgpd-international-transfer`) | **Data:** 2026-12-18
> **Base normativa:** Art. 33 da LGPD + **Resolução CD/ANPD nº 19/2024** (Cláusulas-Padrão Contratuais — SCCs) + **Resolução CD/ANPD nº 32/2026** (Adequação)

## 1. Mapeamento de Transferências Identificadas
| Provedor | País / Região Provável | Mecanismo Art. 33 a Validar | Ação de Conformidade |
| :--- | :--- | :--- | :--- |
| **Supabase** | A confirmar no painel (EUA / UE / América do Sul) | Se `sa-east-1` (São Paulo): sem transferência. Se EUA/UE: SCCs (Res. 19/2024) ou adequação (Res. 32/2026) | Conferir região do projeto no Dashboard do Supabase |
| **Vercel** | EUA / Rede Edge Global | Cláusulas-Padrão Contratuais (DPA Vercel) | Incorporar/arquivar DPA com SCCs aplicáveis |
| **Groq** | EUA | Cláusulas-Padrão Contratuais / DPA | Garantir DPA + zero data retention + minimização de PII nos prompts |
| **Brevo** | União Europeia (França) / EUA | Decisão de adequação (Res. 32/2026, quando aplicável à UE) ou SCCs | Arquivar DPA e confirmar região de processamento da conta |
| **Google / Firebase** | EUA / Global | SCCs / DPA Google Cloud | Arquivar DPA ou descomissionar legado Firebase |
| **Expo** | EUA | SCCs / DPA + minimização | Não enviar PII sensível em notificações push |
| **Cloudinary** | EUA / Global | SCCs / DPA Cloudinary | Arquivar DPA e revisar uso |
| **Telegram** | Jurisdição externa | Consentimento específico (Art. 33, VIII) ou minimização extrema | Manter vínculo voluntário (opt-in) e enviar apenas dados operacionais da aula/lab |

## 2. Ponto de Atenção (Res. CD/ANPD nº 19/2024)
- Quando a transferência internacional depender de **Cláusulas-Padrão Contratuais (SCCs)**, a organização deve assegurar compatibilidade com o texto aprovado pela ANPD (ou requerer equivalência/cláusula específica junto ao jurídico da IES) e informar claramente os titulares na Política de Privacidade (Art. 9º, V e § 1º).
