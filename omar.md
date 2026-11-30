# Especificação Arquitetural — LicitaERP AI (ERP de Licitações com Agentes de IA)

## 1. Visão Geral & Regras de Infraestrutura
- **Objetivo:** ERP Multi-tenant / Multi-empresa para automatizar a captação de editais de licitação (PNCP e portais), análise jurídica/técnica via RAG, precificação comercial, aprovação humana (*Human-in-the-Loop*), assinatura digital A1, protocolo automático via RPA e gestão de contratos pós-ganho.
- **Execução Local vs. Produção (SEM DOCKER LOCAL):**
  - Não utilizar Docker no ambiente local.
  - O banco de dados PostgreSQL 16 (com extensão `pgvector`), Redis e Storage S3/MinIO residem na VPS.
  - **Ambiente DEV (`erp_licitacoes_dev`):** Conectado localmente via Túnel SSH (`localhost:5432`, `localhost:6379`, `localhost:9000`).
  - **Ambiente PROD (`erp_licitacoes_prod`):** Isolado na VPS para produção.

  dados de acesso a vps:
  - **IP do Servidor:** `187.45.255.59`
  - **Usuário SSH:** `root`
  - **Senha SSH:** `Omar3101@`
  - **Diretório Remoto da Aplicação:** `/var/www/licitaweb`
  - **Plink / PuTTY Path:** `C:\Program Files\PuTTY\plink.exe`

---

## 2. Stack Técnica & Estrutura do Monorepo (100% TypeScript)

```text
erp-licitacoes/
├── GEMINI.md                       # Este documento de contexto global
├── database/
│   └── init.sql                    # DDL completo do PostgreSQL 16 + pgvector
├── packages/
│   └── shared/                     # Schemas Zod, Tipos TS e regras de cálculo de margem/BDI
├── apps/
│   ├── api/                        # Backend Node.js 22 + Fastify + Prisma ORM + BullMQ
│   │   ├── prisma/schema.prisma
│   │   └── src/
│   │       ├── config/             # database.ts, redis.ts, storage.ts
│   │       ├── modules/            # crud-factory.ts (CRUDs genéricos + audit_logs)
│   │       ├── queues/             # Filas BullMQ
│   │       ├── agents/             # cacador.agent.ts, jurista.agent.ts, orcamentista.agent.ts, auditor-rpa.agent.ts
│   │       └── server.ts
│   └── web/                        # Frontend React 19 + Vite + Tailwind CSS + TanStack Query + Lucide
│       └── src/
│           ├── components/layout/  # ErpLayout.tsx (Sidebar fixa #0F172A + Seletor Multi-Empresa)
│           ├── components/ui/      # CrudDataTable.tsx
│           ├── components/modals/  # ParecerEditalModal.tsx
│           ├── hooks/              # useCrud.ts
│           ├── lib/                # api.ts (Axios com JWT e header x-empresa-id)
│           └── pages/              # RadarLicitacoes, PropostaEditorPage, CofreDocumentalPage, CatalogoPage, FiltrosRadarPage, EmpresasCertificadosPage, DisputasContratosPage