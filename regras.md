3. Regras de Negócio & Arquitetura Backend

    Multi-Empresa (x-empresa-id): Todas as operações de negócio e consultas CRUD (exceto tabelas globais como orgaos_publicos e fontes_captacao) devem filtrar e gravar o empresa_id enviado no header x-empresa-id.

    Soft Delete & Auditoria: Nenhuma entidade principal é apagada fisicamente (deleted_at TIMESTAMPTZ). Toda criação, edição, exclusão ou ação de Agente de IA deve gravar um registo na tabela audit_logs indicando usuario_id ou agente_ia_nome, dados_anteriores_json e dados_novos_json.

    Pipeline dos 4 Agentes Assíncronos (BullMQ + Vercel AI SDK @ai-sdk/google + Playwright):

        Agente Caçador (cacador.agent.ts): Consulta a API do PNCP (https://pncp.gov.br/api/consulta/v1/...), aplica as regras de filtros_radar (inclusão, exclusão, UF, valor, ME/EPP), faz upsert em orgaos_publicos e licitacoes, guarda anexos e enfileira para o Jurista.

        Agente Jurista (jurista.agent.ts): Extrai texto dos editais, realiza busca vetorial (<=>) em documentos_chunks (pgvector) para cruzar com atestados técnicos da empresa e usa generateObject (Zod) para gravar o parecer em licitacao_analise_ia (sempre citando cláusula/página) e popular licitacao_itens.

        Agente Orçamentista (orcamentista.agent.ts): Faz correspondência semântica entre licitacao_itens e catalogo_itens, calcula preços (Custo + Frete / (1 - (Impostos + Margem)/100)) e lance mínimo, gerando rascunho em propostas e proposta_itens.

        Agente Auditor & RPA (auditor-rpa.agent.ts): Só executa após status_aprovacao = 'APROVADA' por um humano. Valida se não há certidões vencidas em documentos_empresa, gera o PDF comercial via Playwright, assina digitalmente com o Certificado A1 (.pfx) de certificados_digitais, guarda o hash SHA-256 e protocola no portal registando evidências em fila_envios_portal.

4. Padrão Visual Frontend (Google Stitch / Enterprise SaaS)

    Paleta: Workspace claro (#F8FAFC), cartões brancos (#FFFFFF com borda #E2E8F0), Sidebar fixa escura (#0F172A) com item ativo em Azul Royal (#2563EB), Esmeralda (#059669) para valores financeiros/aprovados, Âmbar (#D97706) para alertas/revisão IA e Rosa (#E11D48) para documentos vencidos/riscos.

    Tipografia: Inter sans-serif, tabular-nums para moedas (BRL), CNPJs, percentagens e datas.