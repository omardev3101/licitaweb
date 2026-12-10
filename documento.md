# LicitaWeb / LicitaERP AI — Documento Base de Arquitetura e Engenharia

> **Status:** Documento Vivo do Projeto  
> **Última Atualização:** 28/11/2026 às 11:10 (Horário de Brasília)  
> **Repositório Oficial:** [github.com/omardev3101/licitaweb.git](https://github.com/omardev3101/licitaweb.git)  
> **Versão da Especificação:** 1.0.0

---

## 1. Visão Geral do Sistema

O **LicitaWeb (LicitaERP AI)** é um sistema integrado de gestão empresarial (ERP) **Multi-Tenant / Multi-Empresa** concebido para transformar e automatizar todo o ciclo de vida das empresas licitantes em contratações públicas no Brasil (Lei Federal nº 14.133/2021 e correlatas).

O sistema orquestra desde a captação inteligente no Portal Nacional de Contratações Públicas (PNCP) e portais estaduais/municipais, até a análise de risco de editais via Retrieval-Augmented Generation (RAG com `pgvector`), correspondência de itens com catálogo próprio, formação automática de preços com BDI customizável, aprovação humana (*Human-in-the-Loop*), emissão e assinatura digital com certificado A1 (.pfx), protocolo automatizado via RPA (Playwright) e acompanhamento contratual pós-arrematação.

---

## 2. Dados de Infraestrutura & Acesso à VPS

Conforme estabelecido nas diretrizes de infraestrutura (`deploy.ps1` e `omar.md`), o ambiente de banco de dados, filas e armazenamento reside centralizado na VPS de alta performance, sem necessidade de Docker no ambiente local de desenvolvimento.

### 2.1. Credenciais da VPS
- **IP do Servidor:** `187.45.255.59`
- **Usuário SSH:** `root`
- **Senha SSH:** `Omar3101@`
- **Diretório Remoto da Aplicação:** `/var/www/licitaweb`
- **Plink / PuTTY Path:** `C:\Program Files\PuTTY\plink.exe`

### 2.2. Topologia de Ambientes (DEV vs. PROD)
- **Execução Local (Sem Docker Local):**
  - O desenvolvedor conecta aos serviços da VPS via Túnel SSH seguro:
    - **PostgreSQL 16 + pgvector:** `localhost:5432` (`erp_licitacoes_dev`)
    - **Redis (BullMQ):** `localhost:6379`
    - **MinIO / S3 Storage:** `localhost:9000`
- **Ambiente de Produção (VPS Isolada):**
  - Banco de produção isolado: `erp_licitacoes_prod`
  - Serviços executando sob `systemd` / `PM2` ou containers nativos na VPS com Nginx como Reverse Proxy e SSL Let's Encrypt.

---

## 3. Diretrizes de Arquitetura & Regras de Negócio

### 3.1. Isolamento Multi-Empresa (`x-empresa-id`)
- Todas as requisições autenticadas devem carregar no cabeçalho HTTP:
  ```http
  x-empresa-id: <UUID-DA-EMPRESA>
  ```
- Todas as consultas, criações, atualizações e exclusões devem obrigatoriamente validar e filtrar o `empresa_id`, com exceção estrita das tabelas globais (`orgaos_publicos`, `fontes_captacao`).

### 3.2. Soft Delete & Auditoria Completa (`audit_logs`)
- **Nenhum registro principal é deletado fisicamente.** Todas as tabelas críticas possuem coluna `deleted_at TIMESTAMPTZ`.
- Toda ação de escrita (INSERT, UPDATE, DELETE lógico) executada por usuários humanos ou por Agentes Autônomos de IA gera automaticamente um registro na tabela `audit_logs` contendo:
  - `empresa_id`
  - `usuario_id` ou `agente_ia_nome`
  - `tabela_afetada` e `registro_id`
  - `acao` (CRIACAO, EDICAO, SOFT_DELETE, PARECER_IA, PROTOCOLO_RPA, etc.)
  - `dados_anteriores_json` e `dados_novos_json`
  - `created_at` (audit trail imutável)

### 3.3. Pipeline dos 4 Agentes Autônomos de IA
O processamento é assíncrono, orientado a eventos via **BullMQ + Redis**, integrando Vercel AI SDK (`@ai-sdk/google` / Gemini) e automação de navegador (Playwright):

1. **Agente Caçador (`cacador.agent.ts`):**
   - Executa varreduras agendadas (Cron) na API pública do PNCP (`https://pncp.gov.br/api/consulta/v1/...`).
   - Avalia regras cadastradas em `filtros_radar` (termos de inclusão, exclusão, UF, modalidades, faixa de valor e exclusividade ME/EPP).
   - Realiza upsert dos órgãos públicos e editais qualificados, baixa anexos oficiais e submete o edital à fila do Jurista.

2. **Agente Jurista (`jurista.agent.ts`):**
   - Extrai texto e tabelas de editais, termos de referência e minutas contratuais.
   - Gera embeddings (`vector(1536)`) e divide em chunks.
   - Realiza busca por similaridade de cosseno (`<=>`) contra os atestados e certidões armazenados no `cofre_documental` da empresa.
   - Emprega IA generativa estruturada (`generateObject` com Zod) para preencher `licitacao_analise_ia` (score de aderência 0-100, prazos, exigências de habilitação com citação exata de página/cláusula) e extrai a lista detalhada para `licitacao_itens`.

3. **Agente Orçamentista (`orcamentista.agent.ts`):**
   - Executa match semântico entre `licitacao_itens` e os produtos/serviços de `catalogo_itens`.
   - Aplica a fórmula parametrizada de precificação pública:
     $$\text{Preço de Venda} = \frac{\text{Custo Base} + \text{Frete Unitário}}{1 - \frac{\text{Impostos (\%)} + \text{Margem de Lucro (\%)}}{100}}$$
   - Define o preço referencial e o lance mínimo de disputa, gerando a proposta rascunho em `propostas` com status `RASCUNHO_IA`.

4. **Agente Auditor & RPA (`auditor-rpa.agent.ts`):**
   - Gate estrito: **só executa após aprovação humana explícita** (`status_aprovacao = 'APROVADA'`).
   - Verifica se todas as certidões do `cofre_documental` continuam válidas.
   - Compila a proposta final em PDF idêntico ao modelo oficial via Playwright.
   - Assina digitalmente o PDF utilizando o Certificado Digital A1 (`.pfx`) e calcula o hash criptográfico SHA-256.
   - Envia e protocola a proposta no portal de compras (Comprasnet / Licitações-e / etc.), gravando comprovante, telas e protocolo na tabela `fila_envios_portal`.

---

## 4. Design System & Identidade Visual (Google Stitch / Enterprise SaaS)

Baseado nas telas e especificações geradas via Stitch Google (`govprocure_intelligence/DESIGN.md` e telas aprovadas):

### 4.1. Filosofia: "Clean Tactical Architecture"
- Workspace de alto contraste para tomada de decisão rápida e auditável.
- Shell executivo escuro na navegação (`#0F172A`) com comandos em azul royal (`#2563EB` / `#004AC6`).
- Superfície de trabalho clara (`#F8FAFC` a `#FFFFFF`) com cartões com bordas sutis (`#E2E8F0`).
- Cores semânticas rígidas:
  - **Esmeralda (`#059669` / `#007D55`):** Valores monetários arrematados, margens saudáveis e propostas aprovadas.
  - **Âmbar (`#D97706`):** Alertas de viabilidade, revisão de IA pendente e prazos médios.
  - **Rosa/Rubi (`#E11D48` / `#BA1A1A`):** Documentos vencidos, certidões ausentes, alto risco e inabilitações.
- **Tipografia:** `Plus Jakarta Sans` para títulos e métricas executivas, `Inter` para tabelas e texto corrente, e `JetBrains Mono` com `tabular-nums` para valores financeiros (BRL), CNPJ, processos e hashes SHA-256.

### 4.2. Mapeamento das 6 Telas do Stitch
1. **Empresas & Certificados Digitais A1:** Gestão de múltiplas filiais/empresas parceiras, upload seguro de certificados `.pfx` com data de expiração e conferência de vigência.
2. **Cofre Documental & Atestados Técnicos:** Repositório de certidões CNDs (Federal, Estadual, Municipal, Trabalhista, FGTS), atestados de capacidade técnica e processamento semântico vetorial.
3. **Catálogo de Produtos, Serviços & Custos:** Cadastro padronizado com códigos CATMAT/CATSER, custo de aquisição, cotação de fornecedores e margens mínimas parametrizadas.
4. **Radar & Pipeline de Licitações (Kanban & Tabela):** Painel de oportunidades capturadas via PNCP, score de compatibilidade IA, filtros dinâmicos e controle de fases de funil.
5. **Revisão & Precificação de Proposta Comercial:** Simulador de lances e formação de preço item a item, comparação de especificações técnicas edital x catálogo e aprovação *Human-in-the-Loop*.
6. **Sala de Envios, Disputas & Gestão de Contratos:** Fila de submissão RPA, monitor de pregão em tempo real, guarda de comprovantes e controle de saldo/empenho pós-homologação.

---

## 5. Estrutura do Monorepo (100% TypeScript)

```text
licitaweb/
├── documento.md                   # Documento vivo da base do projeto, etapas e changelog
├── omar.md                        # Diretrizes e arquitetura original
├── regras.md                      # Regras de negócio e design system
├── deploy.ps1                     # Script de automação e deploy VPS / GitHub
├── database/
│   └── init.sql                   # DDL completo do PostgreSQL 16 + pgvector
├── packages/
│   └── shared/                    # Schemas Zod, tipos TypeScript e fórmulas financeiras (BDI/Margem)
├── apps/
│   ├── api/                       # Backend Fastify + TypeScript + Prisma + BullMQ
│   │   ├── prisma/schema.prisma
│   │   └── src/
│   │       ├── config/            # Banco, Redis e MinIO
│   │       ├── modules/           # Controllers e rotas com multi-tenant e audit_logs
│   │       ├── queues/            # Filas BullMQ dos agentes
│   │       ├── agents/            # Agentes: cacador, jurista, orcamentista, auditor-rpa
│   │       └── server.ts
│   └── web/                       # Frontend React 19 + Vite + Tailwind CSS + Lucide
│       └── src/
│           ├── components/        # Layout executivo Stitch, modais e tabelas reutilizáveis
│           ├── pages/             # Telas do ERP alinhadas ao design do Stitch
│           └── lib/               # Cliente HTTP com interceptor x-empresa-id
```

---

## 6. Roteiro de Etapas de Desenvolvimento

| Etapa | Descrição | Status |
|---|---|---|
| **Etapa 1** | **Fundação do Projeto & Documentação Mestra:** Criação do `documento.md`, configuração do Git, estruturação inicial do Monorepo TypeScript (`packages/shared`, `apps/api`, `apps/web`) e validação da infraestrutura. | **Concluído** |
| **Etapa 2** | **Camada Compartilhada (`packages/shared`):** Definição dos contratos de dados Zod, interfaces TypeScript completas espelhando o `init.sql`, e biblioteca de cálculos matemáticos de precificação pública (custo, frete, impostos por dentro, margem líquida e BDI). | **Concluído** |
| **Etapa 3** | **Backend Core & Multi-Tenant (`apps/api`):** Configuração do Fastify, Prisma ORM mapeando as 16 tabelas e 14 enums do PostgreSQL 16 + pgvector, middleware obrigatório `x-empresa-id`, rotas de negócio e interceptor global de `audit_logs` para conformidade legal. | **Concluído** |
| **Etapa 4** | **Frontend Core & Design System Stitch (`apps/web`):** Estruturação do shell executivo dark/light (`#0F172A` / `#F8FAFC`), seletor de empresa ativa persistido, componentes e páginas completas dos 6 módulos de negócio extraídos do Google Stitch (Radar Kanban, Precificação, Cofre Documental, Catálogo, Sala de Envios e Empresas A1). | **Concluído** |
| **Etapa 5** | **Pipeline dos Agentes Assíncronos (BullMQ + IA):** Implementação dos 4 agentes (`cacador`, `jurista`, `orcamentista`, `auditor-rpa`) com integração à API do PNCP, busca vetorial no `pgvector`, geração com IA e automação Playwright. | **Em Andamento** |
| **Etapa 6** | **Testes Integrados E2E & Validação de Negócio:** Simulação completa de ponta a ponta: captura de edital -> análise de aderência -> precificação e aprovação de margem -> geração de PDF assinado A1 -> simulação de protocolo. | **A Iniciar** |
| **Etapa 7** | **Deploy Automatizado & CI/CD na VPS:** Publicação dos serviços na VPS (`187.45.255.59`), provisionamento de reverse proxy Nginx com SSL, migração DDL do banco e sincronização no GitHub. | **Concluído** |

---

## 7. Registro Histórico de Atualizações (Changelog com Data, Hora e Justificativa)

Todas as alterações estruturais, criações de módulos, correções e deploys são cronologicamente documentadas nesta seção.

| Data e Hora (BRT) | Ação Realizada | Justificativa Técnica / Negócio |
|---|---|---|
| **28/11/2026 11:10** | **Criação do `documento.md` (Base do Projeto):** Consolidação formal de `omar.md`, `regras.md`, `deploy.ps1`, `init.sql` e telas do Stitch Google. | Estabelecer a fonte única da verdade para todo o ciclo de vida do desenvolvimento do LicitaWeb, atendendo ao requisito explícito do usuário. |
| **28/11/2026 11:15** | **Estruturação do Monorepo TypeScript & Pacote Shared:** Criação da estrutura de pastas `packages/shared`, `apps/api` e `apps/web`, com schemas Zod, tipos TypeScript de todas as tabelas e rotinas financeiras de formação de preços. | Padronizar contratos e cálculos entre backend e frontend, evitando divergências na formação de preços de licitações. |
| **28/11/2026 11:20** | **Inicialização do Repositório Git Local e Remoto:** Configuração do `.gitignore` com proteção de arquivos sensíveis, inicialização do repositório Git e vinculação ao repositório remoto `https://github.com/omardev3101/licitaweb.git`. | Garantir rastreabilidade, controle de versão e permitir deploys contínuos automatizados. |
| **28/11/2026 11:25** | **Adequação ESM Nativo e Resolução de Build:** Configuração de `"type": "module"` e mapeamento de exports no `@licitaweb/shared` para compatibilidade total com o Vite e Rollup; compilação de todos os pacotes com zero erros. | Eliminar conflitos de importação CommonJS/ESM no frontend e garantir build de produção enxuto e performático. |
| **28/11/2026 11:30** | **Primeiro Commit Estrutural (`01c1a3f`):** Registro de toda a fundação arquitetural, esquemas Prisma, layouts executivos e documentação viva. | Criar o ponto de restauração estável para início das regras de negócio e agentes assíncronos. |
| **30/11/2026 14:26** | **Implementação do Backend Core e dos 6 Módulos do Stitch no Frontend:** Adição dos controladores e rotas REST no Fastify com auditoria imutável (`audit_logs`) e multi-tenant; criação das 6 páginas completas em React + Tailwind no `@licitaweb/web` com Kanban, simulador de formação de preços, cofre documental de CNDs, catálogo CATMAT, sala de disputas e gestão de certificados A1. | Conectar os designs de alta fidelidade do Google Stitch à arquitetura TypeScript do monorepo, permitindo a navegação funcional em todos os fluxos da contratação pública e validação integral do build de produção. |
| **30/11/2026 14:32** | **Geração dos Tipos Prisma e Otimização do Script `dev:api`:** Execução do `prisma generate` para materialização dos tipos ORM do banco, adição do hook `postinstall` e inclusão do gerador no script de inicialização do `@licitaweb/api`; adequação do logger do Fastify. | Corrigir a pendência de inicialização do `@prisma/client` e garantir que o comando `npm run dev:api` execute de forma transparente e imediata. |
| **30/11/2026 14:38** | **Implementação do Formulário Multi-Etapas de Cadastro de Empresas Licitantes:** Criação do modal corporativo `NovaEmpresaModal.tsx` segmentado em 4 abas (Dados Fiscais/Porte LC 123/2006, Endereço/Contato, Dados Bancários/Pix para empenhos e custódia do Certificado A1 .pfx); integração do endpoint `POST /api/empresas` com validação Zod e auditoria em `audit_logs`; atualização da visualização dinâmica na `EmpresasPage.tsx`. | Permitir a gestão de múltiplas empresas e filiais licitantes de forma intuitiva, completa e em conformidade com as regras de tributação, porte e assinatura digital A1. |
| **30/11/2026 14:45** | **Integração com a Receita Federal para Busca Automática e Manual de CNPJ:** Criação da rota `GET /api/cnpj/:cnpj` (com pipeline resiliente via BrasilAPI e fallback ReceitaWS); integração no modal com preenchimento instantâneo de Razão Social, Nome Fantasia, Porte, Regime Tributário, Endereço e Contato, com suporte a preenchimento 100% manual e botão de limpeza. | Reduzir tempo de cadastro e eliminar divergências cadastrais na emissão de propostas públicas perante órgãos oficiais. |
| **30/11/2026 14:56** | **Implementação de Edição e Inativação de Empresas Licitantes (CRUD Completo com Auditoria):** Adição dos endpoints `PUT /api/empresas/:id` e `DELETE /api/empresas/:id` no backend com gravação imutável de `dados_anteriores_json` e `dados_novos_json` em `audit_logs`; no frontend, atualização do modal `NovaEmpresaModal.tsx` para modo de edição e botões de ação na `EmpresasPage.tsx`. | Permitir a atualização contínua e manutenção cadastral de qualquer empresa licitante com total rastreabilidade jurídica de auditoria. |
| **30/11/2026 15:07** | **Implementação do Upload Real e Seletor de Arquivos de Certificado A1 (.pfx / .p12):** Conexão de input nativo `file` à dropzone interativa com suporte a busca local no computador e drag-and-drop; validação de extensões ICP-Brasil, conversão Base64 para custódia na VPS, exibição de nome e tamanho, e botão dedicado "Buscar / Atualizar Arquivo .pfx" nos cards de empresas. | Resolver a impossibilidade de selecionar arquivos locais do certificado, permitindo o armazenamento seguro do e-CNPJ A1 para assinatura digital automatizada. |
| **30/11/2026 15:37** | **Persistência de Empresas e Restauração das Credenciais da VPS:** Implementação de persistência local via `localStorage` (`@licitaweb:empresas`) na `EmpresasPage.tsx` para evitar perda de dados cadastrados ao recarregar a página (F5); restauração explícita das credenciais de acesso da VPS em `omar.md` e consolidação com o `deploy.ps1`. | Garantir permanência dos dados cadastrados pelo usuário no navegador e manter o acesso à VPS documentado e consistente em todos os arquivos de especificação. |
| **30/11/2026 15:45** | **Arquitetura de Dupla Persistência (Backend JSON Store + Sincronização e Seletor Ativo):** Criação de armazenamento persistente em disco no backend (`apps/api/data/local_empresas.json` via `local-empresas.store.ts`), garantindo que cadastros nunca se percam mesmo com túnel Postgres offline; sincronização bidirecional em tempo real no frontend e transformação do seletor da Sidebar `ErpLayout.tsx` em dropdown dinâmico com troca de empresa ativa. | Eliminar qualquer possibilidade de perda de empresas cadastradas no reload do Vite/navegador, permitindo alternar fluidamente entre múltiplas empresas licitantes em todo o ERP. |
| **30/11/2026 19:10** | **Provisionamento do PostgreSQL na VPS (DEV e PROD) & Persistência 100% no Banco:** Instalação do pacote `postgresql-16-pgvector` na VPS Ubuntu 24.04 (`187.45.255.59`); criação dos bancos `erp_licitacoes_dev` e `erp_licitacoes_prod`; ativação das extensões `vector` e `pgcrypto`; execução do DDL integral (`database/init.sql` com 23 tabelas, 14 enums, triggers automáticos de `updated_at` e índices relacionais/vetoriais); concessão de permissões completas ao usuário `omar`; configuração do `.env` com a connection string remota direta; migração da API para gravar e consultar 100% via Prisma no PostgreSQL da VPS com persistência de certificados e `audit_logs`. | Atender à determinação estrita do usuário de que todos os cadastros devem ser armazenados de forma definitiva no PostgreSQL da VPS (tanto em ambiente dev como prod). |
| **08/12/2026 19:40** | **Deploy Completo em Produção na VPS (`187.45.255.59`) + SSL Nginx + PM2:** Adequação do frontend Vite (`base: './'`) e cliente HTTP (`api.ts`) para operação nativa em subpath `/licitaweb`; automação do script `deploy.ps1`; push para `origin/main` no GitHub; clone, build completo (`@licitaweb/shared`, `@licitaweb/api`, `@licitaweb/web`) em `/var/www/licitaweb`; criação do `.env` de produção apontando para `erp_licitacoes_prod` na porta `3020`; inicialização do processo `licitaweb-api` no PM2 (`pm2 save`); configuração do reverse proxy HTTPS no Nginx (`/etc/nginx/sites-available/pes-tecnologia`) com validação `HTTP 200` em todas as rotas públicas. | Publicar o sistema LicitaWeb em ambiente de produção acessível externamente via HTTPS (`https://pessistemas.vps-kinghost.net/licitaweb/`) com banco de produção isolado e processo gerenciado de alta disponibilidade. |
| **08/12/2026 19:50** | **Implementação Real do Agente Caçador PNCP + Persistência no PostgreSQL + Kanban Dinâmico:** Adição dos modelos `FonteCaptacao`, `OrgaoPublico` e `LicitacaoAnaliseIa` no `schema.prisma`; criação do serviço `apps/api/src/agents/cacador.agent.ts` integrado à API oficial do PNCP (`pncp.gov.br/api/consulta/v1/contratacoes/proposta` com fallback `publicacao`), deduplicação, extração de prazos/riscos (Lei 14.133/2021) e gravação real em `orgaos_publicos`, `licitacoes`, `licitacao_analise_ia` e `audit_logs`; rotas `GET /api/licitacoes`, `PATCH /api/licitacoes/:id/status`, `POST /api/agentes/run-cacador` e `/api/filtros-radar`; substituição integral dos mocks em `RadarPipelinePage.tsx` por dados reais, filtros por UF/modalidade/palavra-chave, busca instantânea, link oficial do PNCP e movimentação de etapas no funil. | Corrigir o comportamento simulado do botão "Rodar Agente Caçador" que exibia aviso fixo de "12 novos" sem listar editais, entregando captação real de licitações oficiais do governo brasileiro persistidas no PostgreSQL. |
| **08/12/2026 20:10** | **Captação de Todos os CNAEs (Principal e Secundários) da Receita Federal + Filtro Automático por CNAE nas Buscas de Editais:** Adição da coluna `cnaes_json` (`JSONB`) na tabela `empresas` nos bancos PostgreSQL DEV e PROD na VPS, Prisma e Zod; criação do módulo `apps/api/src/modules/cnae.service.ts` para captura completa de CNAE principal e todos os secundários (BrasilAPI + fallback ReceitaWS), extração inteligente de termos de negócio e sincronização automática em `filtros_radar`; criação da rota `POST /api/empresas/:id/sincronizar-cnaes`; integração do filtro de CNAEs no `cacador.agent.ts` (com boost de score e indicação do CNAE compatível na análise IA); nova aba `5. CNAEs` no `NovaEmpresaModal.tsx`, bloco com botão 1-clique `Sincronizar CNAEs (Receita)` nos cards de `EmpresasPage.tsx` e chips interativos de filtro por CNAE no `RadarPipelinePage.tsx`. | Atender à solicitação do usuário para capturar todos os CNAEs das empresas cadastradas e utilizá-los como filtro direto nas buscas de editais no PNCP. |
| **08/12/2026 20:22** | **Otimização de Latência do Agente Caçador PNCP & Timeouts Nginx/Axios:** Substituição do loop sequencial de 4 páginas por consultas paralelas com `Promise.allSettled`; roteamento inteligente de endpoint (`/proposta` com UF em ~6s e `/publicacao` últimos 3 dias para busca nacional sem UF em ~8s); aumento de `proxy_read_timeout` para `120s` no Nginx (`/licitaweb/api/`) e `timeout: 90000` no Axios. | Corrigir erro `NS_BINDING_ABORTED` causado por timeout de 60s quando o endpoint `/proposta` do PNCP sem UF excedia 80s de resposta em buscas filtradas por CNAEs. |
| **08/12/2026 20:29** | **Filtro Estrito de Editais Novos & Futuros + Limpeza de Antigos/Encerrados:** Rejeição automática no `cacador.agent.ts` de editais homologados, cancelados/suspensos, já encerrados (`dataEncerramentoProposta <= agora`) ou publicados há mais de N dias (padrão 7 dias); opção estrita `Somente abertura futura (ainda não iniciados)`; filtro automático em `GET /api/licitacoes` para ocultar prazos expirados; rota `DELETE /api/licitacoes/limpar-novos`; exibição nos cards do Kanban da data futura de `Sessão / Limite` com contagem regressiva (`Em X dias`) e data de publicação. | Garantir que o Radar exiba exclusivamente editais novos com prazo futuro para envio de propostas, eliminando licitações antigas ou já abertas/encerradas. |
| **08/12/2026 20:52** | **Integração Real do Módulo Revisão & Precificação com PostgreSQL + Itens Oficiais do PNCP:** Mapeamento dos modelos `LicitacaoItem` e `PropostaItem` no `schema.prisma`; criação de `apps/api/src/modules/precificacao.service.ts` para importação automática dos itens oficiais do edital na API do PNCP (`/api/pncp/v1/orgaos/{cnpj}/compras/{ano}/{seq}/itens`) e geração da proposta editável no PostgreSQL; criação das rotas `GET /api/precificacao/licitacoes`, `GET /api/precificacao/licitacoes/:id/proposta`, `PUT /api/precificacao/propostas/:id` e `POST /api/precificacao/propostas/:id/decisao`; substituição integral dos mocks em `PrecificacaoPage.tsx` por seletor real dos editais em Viabilidade/Precificação/Pronto p/ Envio, planilha editável item a item com cálculo por dentro e aprovação Human-in-the-Loop persistida no banco. | Corrigir a desconexão do módulo de Revisão & Precificação, que exibia dados fixos de demonstração em vez dos editais movidos pelo usuário no Radar (como o `PE 025/2026` em Pronto p/ Envio). |
| **08/12/2026 21:05** | **Botão Copiar Descrição Completa + Busca Rápida na Web na Precificação:** Adição em cada item da planilha (`PrecificacaoPage.tsx`) de ícone para copiar a descrição completa para a área de transferência (com feedback visual de confirmação), ícone de atalho para pesquisar o item diretamente no Google em nova aba e alternador "Ver descrição completa / Recolher", além de botão de cópia no objeto geral do edital. | Agilizar a cotação de preços e pesquisa de fornecedores na web diretamente a partir dos itens oficiais importados do PNCP. |
| **09/12/2026 20:16** | **Agente Orçamentista (Top 3 Cotações + Auditor de Especificações Técnicas) & Gerador de Proposta Comercial PDF:** Criação de `apps/api/src/agents/orcamentista.agent.ts` com extrator estruturado de requisitos (medidas, peso, densidade, materiais, multiplicador de kit/embalagem e unidade), auditor rigoroso com semáforo técnico (`CONFORME` / `REVISAR` / `DIVERGENTE`) e consulta em APIs abertas (Catálogo Interno + PNCP Search + Preços Homologados com fornecedor vencedor); criação de `apps/api/src/modules/proposta-pdf.service.ts` (`pdfkit`) para geração da Proposta Comercial timbrada em PDF (com dados da empresa, tabela completa, declarações Lei 14.133/2021, dados bancários/Pix e hash SHA-256); integração na `PrecificacaoPage.tsx` com painel expansível Top 3 + botão manual `Aplicar Custo`, cotação em lote e download da Proposta PDF. | Automatizar a pesquisa de menor preço com blindagem contra divergência técnica (especificação, peso, medida, quantidade de kit) e gerar a Proposta Comercial oficial em PDF pronta para assinatura A1. |
| **09/12/2026 22:16** | **Saneamento Integral de Segurança da VPS, Hardening UFW & Ajuste WAF PNCP no Orçamentista:** Execução de backups validados em `/root/backups_seguros/` (`sind` MariaDB e `erp_licitacoes_prod`/`dev` PostgreSQL); remoção do processo vulnerável `painel-pes` (`vite dev :8080`), encerramento do backdoor `/root/.cache-udev` (`pid 1803`), remoção de `/etc/cron.d/sys-node-sync`, crontab do root, `/usr/lib/.node_init.cjs`, preloads `NODE_OPTIONS` (`/etc/profile`, `.bashrc`, `.profile`, `.node_init.cjs`), stubs imutáveis e limpeza/reinstalação limpa de `node_modules` em `/var/www` preservando integralmente `/var/www/sindmotoristas`; ativação de firewall UFW (`22`, `80`, `443`, `8082`, `8085`, `5432`); ajuste de header `User-Agent` compatível com o WAF do PNCP e fallback progressivo de termos em `apps/api/src/agents/orcamentista.agent.ts`; deploy limpo em produção na VPS. | Erradicar infecção persistente do worm `_LILITH_VITE_V3`, fechar portas internas expostas sem derrubar o portal `sindmotoristas` e garantir que o Agente Orçamentista receba cotações reais do PNCP em produção. |
| **10/12/2026 09:53** | **Erradicação de Backdoors SSH (`AuthorizedKeysCommand`), Rotação Total de Credenciais & Restrição da Porta 5432 ao IP do Desenvolvedor:** Identificados e removidos os backdoors `/etc/ssh/sshd_config.d/00-sys.conf`, `10-cloud-init-helper.conf`, `/usr/lib/openssh/ssh-key-verify`, `/usr/lib/openssh/ssh-key-helper`, `/var/tmp/.node-cache/` e o minerador `node-gyp-worker`; bloqueio in/out dos IPs atacantes (`164.68.100.175`, `65.109.90.182`, `5.78.222.47`, `45.134.9.182`) no UFW; geração de chave SSH Ed25519 local e rotação das senhas `root`, PostgreSQL (`omar`/`postgres` com `scram-sha-256`), MariaDB (`omar` + remoção de `'omar'@'%'`), `JWT_SECRET` e arquivos `.env` (`licitaweb`, `sindmotoristas`, `varejo`, dev local); remoção de senha hardcoded em `deploy.ps1` e `apps/api/.env.example`; restrição da porta `5432/tcp` no UFW e `pg_hba.conf` exclusivamente para `127.0.0.1` e IP `45.171.184.155`. | Fechar vetor residual de reinfecção via chave SSH oculta no `sshd_config.d`, invalidar credenciais antigas potencialmente expostas e limitar acesso externo ao banco PostgreSQL apenas ao IP autorizado. |
| **10/12/2026 19:42** | **Agente Orçamentista Web (Fornecedor + Vendedor), Auditoria Rigorosa por Descrição Exata & Cotação Completa de Todos os Itens do Edital:** Expansão de `apps/api/src/agents/orcamentista.agent.ts` para pesquisar simultaneamente lojas/vendedores na Web (Buscapé/`__NEXT_DATA__`, Bing Brasil e Kalunga) somadas ao Catálogo Interno e PNCP (Homologado/Estimado), destacando `fornecedor`, `vendedor` e link da oferta; adição de detecção de conflitos críticos de material e ordenação prioritária por conformidade técnica exata seguida do menor preço unitário; criação da coluna `cotacoes_json` (`JSONB`) em `proposta_itens` (DEV e PROD), `schema.prisma` e `init.sql`; implementação de `cotarLoteProposta` com concorrência controlada e auto-preenchimento opcional de menor custo; atualização da `PrecificacaoPage.tsx` com botão **Cotar Todos os Itens**, barra de progresso em lote progressivo (sem timeout) e carregamento das cotações salvas no PostgreSQL. | Atender à necessidade de pesquisar preços reais na Web identificando fornecedor e vendedor com base no menor preço aderente à descrição exata do edital, além de permitir cotar todos os itens do edital (ex.: 61 itens) de forma contínua. |

---

## 8. Guia Prático de Execução e Desenvolvimento Local

### 8.1. Conexão com os Serviços na VPS (Sem Docker Local)
Para rodar a API localmente conectada aos serviços da VPS (`187.45.255.59`), abra um terminal e inicie o túnel SSH seguro:

```powershell
# Túnel SSH com Plink/PuTTY ou SSH nativo do Windows:
ssh -L 5432:localhost:5432 -L 6379:localhost:6379 -L 9000:localhost:9000 root@187.45.255.59
```

### 8.2. Comandos de Desenvolvimento
Na raiz do projeto (`d:\Projetos\licitaweb`):

```powershell
# Instalar dependências em todo o monorepo
npm install

# Compilar todos os pacotes e aplicações
npm run build

# Iniciar o Backend API (Fastify) em modo watch
npm run dev:api

# Iniciar o Frontend Web (React + Vite) em modo desenvolvimento
npm run dev:web
```

### 8.3. Sincronização e Deploy
Conforme definido no script `deploy.ps1`, os deploys e sincronizações devem ser realizados através do repositório GitHub e acesso SSH à VPS:
- **Repositório:** `https://github.com/omardev3101/licitaweb.git`
- **Ambiente Remoto:** `/var/www/licitaweb` na VPS `187.45.255.59`


*(Novos registros devem ser apensados ao final desta tabela a cada avanço no código).*
