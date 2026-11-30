import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const DATA_FILE = path.join(DATA_DIR, 'local_empresas.json');

const INITIAL_EMPRESAS = [
  {
    id: '123e4567-e89b-12d3-a456-426614174000',
    razao_social: 'Mega Tech Engenharia & Suprimentos LTDA',
    nome_fantasia: 'Mega Tech Soluções Públicas',
    cnpj: '12.345.678/0001-90',
    porte: 'DEMAIS',
    regime_tributario: 'Lucro Presumido',
    email_contato: 'licitacoes@megatech.com.br',
    telefone_contato: '(11) 3456-7890',
    endereco_json: {
      cep: '01310-100',
      logradouro: 'Avenida Paulista',
      numero: '1578',
      complemento: 'Andar 14',
      bairro: 'Bela Vista',
      cidade: 'São Paulo',
      uf: 'SP',
    },
    dados_bancarios_json: {
      banco: '001 - Banco do Brasil',
      agencia: '1234-5',
      conta: '98765-4',
      chave_pix: '12345678000190',
    },
    ativo: true,
    certificados: [
      {
        id: 'cert-001',
        nome_identificacao: 'Certificado A1 Matriz 2026/2027',
        data_validade: '2027-11-14',
        ativo: true,
      },
    ],
    created_at: '2026-11-28T10:00:00.000Z',
    updated_at: '2026-11-28T10:00:00.000Z',
  },
];

function ensureFileExists() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(INITIAL_EMPRESAS, null, 2), 'utf-8');
  }
}

export function getLocalEmpresas(): any[] {
  try {
    ensureFileExists();
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : INITIAL_EMPRESAS;
  } catch (err) {
    console.error('[local-empresas.store] Erro ao ler empresas locais:', err);
    return INITIAL_EMPRESAS;
  }
}

export function saveLocalEmpresa(empresa: any): any {
  try {
    ensureFileExists();
    const empresas = getLocalEmpresas();
    const nova = {
      ...empresa,
      id: empresa.id || `emp-${Date.now()}`,
      created_at: empresa.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
      ativo: empresa.ativo !== false,
      certificados: empresa.certificados || (empresa.certificado_nome || empresa.arquivo_pfx_nome ? [
        {
          id: `cert-${Date.now()}`,
          nome_identificacao: empresa.certificado_nome || empresa.arquivo_pfx_nome || 'Certificado A1',
          data_validade: empresa.certificado_validade || '2027-11-30',
          arquivo_nome: empresa.arquivo_pfx_nome,
          ativo: true,
        }
      ] : []),
    };

    empresas.unshift(nova);
    fs.writeFileSync(DATA_FILE, JSON.stringify(empresas, null, 2), 'utf-8');
    return nova;
  } catch (err) {
    console.error('[local-empresas.store] Erro ao salvar empresa local:', err);
    return empresa;
  }
}

export function updateLocalEmpresa(id: string, partial: any): any {
  try {
    ensureFileExists();
    const empresas = getLocalEmpresas();
    const index = empresas.findIndex((e) => e.id === id);
    if (index === -1) {
      return null;
    }

    const atual = empresas[index];
    const atualizada = {
      ...atual,
      ...partial,
      updated_at: new Date().toISOString(),
      certificados: partial.certificado_nome || partial.arquivo_pfx_nome
        ? [
            {
              id: atual.certificados?.[0]?.id || `cert-${Date.now()}`,
              nome_identificacao: partial.certificado_nome || partial.arquivo_pfx_nome || 'Certificado A1',
              data_validade: partial.certificado_validade || atual.certificados?.[0]?.data_validade || '2027-11-30',
              arquivo_nome: partial.arquivo_pfx_nome || atual.certificados?.[0]?.arquivo_nome,
              ativo: true,
            },
          ]
        : atual.certificados || [],
    };

    empresas[index] = atualizada;
    fs.writeFileSync(DATA_FILE, JSON.stringify(empresas, null, 2), 'utf-8');
    return atualizada;
  } catch (err) {
    console.error('[local-empresas.store] Erro ao atualizar empresa local:', err);
    return partial;
  }
}

export function deleteLocalEmpresa(id: string): boolean {
  try {
    ensureFileExists();
    const empresas = getLocalEmpresas();
    const filtradas = empresas.filter((e) => e.id !== id);
    fs.writeFileSync(DATA_FILE, JSON.stringify(filtradas, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.error('[local-empresas.store] Erro ao deletar empresa local:', err);
    return false;
  }
}
