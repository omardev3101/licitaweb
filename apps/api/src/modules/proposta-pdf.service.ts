import PDFDocument from 'pdfkit';
import crypto from 'node:crypto';
import { prisma } from '../config/database.js';
import { registrarAuditLog } from './audit-log.service.js';

function formatarMoeda(valor: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(valor || 0));
}

export async function gerarPropostaComercialPdf(
  empresaId: string,
  propostaId: string
): Promise<{ buffer: Buffer; filename: string; sha256: string } | null> {
  const proposta = await prisma.proposta.findFirst({
    where: { id: propostaId, empresa_id: empresaId, deleted_at: null },
    include: {
      empresa: { include: { certificados: { where: { deleted_at: null, ativo: true }, take: 1 } } },
      licitacao: { include: { orgao: true } },
      itens: {
        include: { licitacao_item: true },
        orderBy: { licitacao_item: { numero_item: 'asc' } },
      },
    },
  });

  if (!proposta) return null;

  const emp = proposta.empresa;
  const lic = proposta.licitacao;
  const end = (emp.endereco_json || {}) as Record<string, string>;
  const banco = (emp.dados_bancarios_json || {}) as Record<string, string>;
  const cert = emp.certificados?.[0];

  const totalGlobal = proposta.itens.reduce((acc, it) => acc + Number(it.valor_total_final || 0), 0);

  const buffer = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 42, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Cabeçalho Timbrado Executivo
    doc.rect(0, 0, doc.page.width, 86).fill('#0F172A');
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(15).text(emp.razao_social, 42, 20, { width: 510 });
    doc
      .fillColor('#CBD5E1')
      .font('Helvetica')
      .fontSize(8.5)
      .text(
        `CNPJ: ${emp.cnpj}  |  Porte: ${emp.porte} (LC 123/2006)  |  Regime: ${emp.regime_tributario}`,
        42,
        42
      );

    const linhaEnd = [
      end.logradouro,
      end.numero ? `nº ${end.numero}` : '',
      end.bairro,
      end.cidade ? `${end.cidade}/${end.uf || ''}` : '',
      end.cep ? `CEP ${end.cep}` : '',
    ]
      .filter(Boolean)
      .join(', ');
    const linhaContato = [emp.email_contato, emp.telefone_contato].filter(Boolean).join('  |  ');
    doc.text(linhaEnd || linhaContato, 42, 56, { width: 510 });
    if (linhaEnd && linhaContato) {
      doc.text(linhaContato, 42, 68, { width: 510 });
    }

    // Título do Documento
    doc.moveDown(3);
    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(13)
      .text('PROPOSTA COMERCIAL DE PREÇOS', 42, 104, { align: 'center', width: 510 });
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#475569')
      .text(`Versão ${proposta.versao}  •  Status: ${proposta.status_aprovacao}  •  Emissão: ${new Date().toLocaleDateString('pt-BR')}`, 42, 122, {
        align: 'center',
        width: 510,
      });

    // Bloco Identificação da Licitação
    let y = 144;
    doc.roundedRect(42, y, 510, 74, 5).fillAndStroke('#F8FAFC', '#CBD5E1');
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9.5).text(`EDITAL: ${lic.numero_edital}`, 52, y + 10);
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#334155')
      .text(
        `Órgão Licitante: ${lic.orgao.nome_orgao} (${lic.orgao.municipio ? `${lic.orgao.municipio}/` : ''}${lic.orgao.uf})`,
        52,
        y + 24,
        { width: 490 }
      )
      .text(
        `Processo: ${lic.numero_processo || 'N/I'}   |   Controle PNCP: ${lic.id_externo_portal || 'N/I'}`,
        52,
        y + 37,
        { width: 490 }
      )
      .text(`Objeto: ${lic.objeto_resumo.slice(0, 175)}${lic.objeto_resumo.length > 175 ? '...' : ''}`, 52, y + 50, {
        width: 490,
      });

    // Cabeçalho da Tabela de Itens
    y = 232;
    const drawTableHeader = (posY: number) => {
      doc.rect(42, posY, 510, 20).fill('#1E293B');
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8);
      doc.text('ITEM', 46, posY + 6, { width: 32 });
      doc.text('DESCRIÇÃO / MARCA OFERTADA', 80, posY + 6, { width: 235 });
      doc.text('UN', 318, posY + 6, { width: 35, align: 'center' });
      doc.text('QTD', 355, posY + 6, { width: 40, align: 'right' });
      doc.text('UNITÁRIO', 400, posY + 6, { width: 70, align: 'right' });
      doc.text('TOTAL', 475, posY + 6, { width: 72, align: 'right' });
      return posY + 22;
    };

    y = drawTableHeader(y);

    // Linhas dos Itens
    proposta.itens.forEach((it, idx) => {
      const desc = it.descricao_ofertada || it.licitacao_item.descricao_edital;
      const descCurta = desc.length > 220 ? `${desc.slice(0, 217)}...` : desc;
      const marcaLinha = [it.marca_ofertada, it.modelo_ofertado].filter(Boolean).join(' / ');
      const textoColuna = marcaLinha ? `${descCurta}\nMarca/Modelo: ${marcaLinha}` : descCurta;

      doc.font('Helvetica').fontSize(7.5);
      const alturaTexto = doc.heightOfString(textoColuna, { width: 235 });
      const rowHeight = Math.max(22, alturaTexto + 8);

      if (y + rowHeight > doc.page.height - 95) {
        doc.addPage();
        y = drawTableHeader(42);
      }

      if (idx % 2 === 1) {
        doc.rect(42, y, 510, rowHeight).fill('#F8FAFC');
      }

      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(7.8);
      doc.text(`#${it.licitacao_item.numero_item}`, 46, y + 4, { width: 32 });

      doc.font('Helvetica').fontSize(7.5).fillColor('#1E293B');
      doc.text(textoColuna, 80, y + 4, { width: 235 });
      doc.text((it.licitacao_item.unidade || 'UN').slice(0, 10), 318, y + 4, { width: 35, align: 'center' });
      doc.text(String(Number(it.quantidade)), 355, y + 4, { width: 40, align: 'right' });
      doc.text(formatarMoeda(Number(it.valor_unitario_final)), 400, y + 4, { width: 70, align: 'right' });
      doc.font('Helvetica-Bold').text(formatarMoeda(Number(it.valor_total_final)), 475, y + 4, {
        width: 72,
        align: 'right',
      });

      doc.moveTo(42, y + rowHeight).lineTo(552, y + rowHeight).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
      y += rowHeight;
    });

    // Total Geral
    if (y + 150 > doc.page.height - 50) {
      doc.addPage();
      y = 42;
    }

    y += 8;
    doc.roundedRect(330, y, 222, 28, 4).fill('#0F172A');
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(9.5).text('VALOR TOTAL GLOBAL:', 340, y + 9);
    doc.text(formatarMoeda(totalGlobal), 445, y + 9, { width: 98, align: 'right' });

    // Condições Comerciais, Declaração Lei 14.133/2021 e Dados Bancários
    y += 40;
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9).text('CONDIÇÕES COMERCIAIS E DECLARAÇÕES (LEI 14.133/2021)', 42, y);
    y += 14;
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#334155')
      .text(
        `• Validade da Proposta: ${proposta.validade_proposta_dias} dias corridos a contar da data da sessão.\n` +
          `• Prazo de Entrega / Execução: ${proposta.prazo_entrega_dias} dias conforme Termo de Referência.\n` +
          `• Garantia: ${proposta.garantia_meses || 12} meses contra defeitos de fabricação.\n` +
          `• Declaramos que nos preços propostos estão inclusos todos os custos diretos e indiretos, tributos, fretes, encargos sociais e trabalhistas, e que os itens ofertados atendem integralmente às especificações do edital.`,
        42,
        y,
        { width: 510, lineGap: 2 }
      );

    y += 58;
    if (banco.banco || banco.chave_pix) {
      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8.5).text('DADOS BANCÁRIOS PARA EMPENHO / PAGAMENTO:', 42, y);
      y += 12;
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#334155')
        .text(
          `Banco: ${banco.banco || '-'}   |   Agência: ${banco.agencia || '-'}   |   Conta: ${banco.conta || '-'}   |   Chave Pix: ${banco.chave_pix || '-'}`,
          42,
          y
        );
      y += 22;
    }

    // Bloco Assinatura / Certificado A1
    y += 14;
    doc.moveTo(160, y).lineTo(430, y).strokeColor('#64748B').lineWidth(0.8).stroke();
    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(emp.razao_social, 160, y + 6, { width: 270, align: 'center' });
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor('#475569')
      .text(
        `CNPJ: ${emp.cnpj}${cert ? `  •  e-CNPJ A1: ${cert.nome_identificacao}` : ''}`,
        160,
        y + 18,
        { width: 270, align: 'center' }
      );

    doc.end();
  });

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const safeEdital = lic.numero_edital.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `Proposta_${safeEdital}_v${proposta.versao}.pdf`;

  await registrarAuditLog({
    empresaId,
    tabelaAfetada: 'propostas',
    registroId: proposta.id,
    acao: 'GERACAO_PROPOSTA_PDF',
    dadosNovos: { filename, sha256, valor_total_proposto: totalGlobal, itens: proposta.itens.length },
  });

  return { buffer, filename, sha256 };
}
