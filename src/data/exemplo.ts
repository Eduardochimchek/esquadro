// Dados de exemplo para conhecer o sistema. Determinísticos e relativos a hoje: abrir em outro
// dia ou navegador dá a mesma situação (um atraso, um contrato acabando, um reajuste chegando).
// Nomes, documentos, endereços e telefones são inventados.

import { addDias, addMeses, agoraISO, mesChave, type ISODate } from '../lib/dates';
import { calcularDvCnpj } from '../lib/br';
import { bancoVazio } from './store';
import { aplicarPct, fimDoPrazo, parcelasDoContrato, primeiroVencimentoPadrao, repasseDaParcela } from './selectors';
import type { Contrato, Database, Empresa, Imovel, Pagamento, Pessoa, Repasse } from './types';

/** Gerador pseudoaleatório com semente (mulberry32): sempre a mesma sequência. */
function aleatorio(semente: number) {
  let s = semente >>> 0;
  const prox = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { prox, inteiro: (min: number, max: number) => min + Math.floor(prox() * (max - min + 1)) };
}

function cpf(r: ReturnType<typeof aleatorio>): string {
  const d = Array.from({ length: 9 }, () => r.inteiro(0, 9));
  for (const tam of [9, 10]) {
    const soma = d.slice(0, tam).reduce((s, n, i) => s + n * (tam + 1 - i), 0);
    const dv = (soma * 10) % 11;
    d.push(dv === 10 ? 0 : dv);
  }
  return d.join('');
}

function cnpj(r: ReturnType<typeof aleatorio>): string {
  const base = Array.from({ length: 8 }, () => r.inteiro(0, 9)).join('') + '0001';
  return base + calcularDvCnpj(base);
}

const tel = (r: ReturnType<typeof aleatorio>) => `(51) 9${r.inteiro(8100, 9899)}-${String(r.inteiro(0, 9999)).padStart(4, '0')}`;

export function bancoDeExemplo(hoje: ISODate, empresaAtual?: Empresa): Database {
  const r = aleatorio(20261211);
  const agora = agoraISO();
  const db = bancoVazio();
  const cidade = empresaAtual?.cidade || 'Porto Alegre';
  const uf = empresaAtual?.uf || 'RS';
  db.empresa = { ...db.empresa, ...empresaAtual, nome: empresaAtual?.nome || 'Imobiliária de Exemplo', cidade, uf };
  db.exemplo = true;
  db.configurado = true;

  let nPessoa = 0;
  const pessoa = (p: Partial<Pessoa> & Pick<Pessoa, 'nome' | 'papeis'>): Pessoa => {
    nPessoa++;
    const pj = p.tipo === 'PJ';
    const nova: Pessoa = {
      id: `ex-p${nPessoa}`,
      tipo: 'PF',
      documento: pj ? cnpj(r) : cpf(r),
      telefone: tel(r),
      criadoEm: agora,
      ...p,
    };
    nova.whatsapp = nova.whatsapp ?? nova.telefone;
    db.pessoas.push(nova);
    return nova;
  };

  // ---------- proprietários ----------
  const helena = pessoa({ codigo: 'PRO-001', nome: 'Helena Vasconcelos Prado', papeis: ['proprietario'], estadoCivil: 'Viúvo(a)', profissao: 'Aposentada', email: 'helena.prado@exemplo.com.br', banco: { banco: '041 Banrisul', agencia: '0815', conta: '35.112.408-1', tipoConta: 'Corrente', pix: 'helena.prado@exemplo.com.br' }, endereco: { logradouro: 'Rua Coronel Bordini', numero: '1120', complemento: 'apto 501', bairro: 'Auxiliadora', cidade, uf, cep: '90440-002' } });
  const otavio = pessoa({ codigo: 'PRO-002', nome: 'Otávio Bernardes Lima', papeis: ['proprietario'], estadoCivil: 'Casado(a)', profissao: 'Engenheiro civil', banco: { banco: '748 Sicredi', agencia: '0116', conta: '48213-7', tipoConta: 'Corrente', pix: '(51) 99812-4410' }, taxaAdministracao: 800 });
  const pinhal = pessoa({ codigo: 'PRO-003', nome: 'Pinhal Participações Ltda', tipo: 'PJ', papeis: ['proprietario'], representante: 'Renata Pinhal Duarte', banco: { banco: '001 Banco do Brasil', agencia: '3417-X', conta: '21780-4', tipoConta: 'Corrente' } });

  // ---------- inquilinos e fiadores ----------
  const inq = [
    pessoa({ codigo: 'INQ-001', nome: 'Juliana Moreira Teles', papeis: ['inquilino'], profissao: 'Enfermeira', estadoCivil: 'Solteiro(a)', renda: 720000, empregador: 'Hospital Santa Clara', email: 'ju.teles@exemplo.com.br' }),
    pessoa({ codigo: 'INQ-002', nome: 'Marcos Antônio Rezende', papeis: ['inquilino'], profissao: 'Mecânico', estadoCivil: 'Casado(a)', renda: 580000, conjugeNome: 'Patrícia Rezende' }),
    pessoa({ codigo: 'INQ-003', nome: 'Café Esquina do Porto Ltda', tipo: 'PJ', papeis: ['inquilino'], representante: 'Diego Furtado Alves' }),
    pessoa({ codigo: 'INQ-004', nome: 'Larissa Bastos Coelho', papeis: ['inquilino'], profissao: 'Professora', estadoCivil: 'Solteiro(a)', renda: 610000 }),
    pessoa({ codigo: 'INQ-005', nome: 'Rafael Guedes Machado', papeis: ['inquilino'], profissao: 'Analista de sistemas', estadoCivil: 'União estável', renda: 1150000 }),
    pessoa({ codigo: 'INQ-006', nome: 'Sônia Regina Farias', papeis: ['inquilino'], profissao: 'Costureira', estadoCivil: 'Divorciado(a)', renda: 380000 }),
    pessoa({ codigo: 'INQ-007', nome: 'Tiago Nunes Bittencourt', papeis: ['inquilino'], profissao: 'Vendedor', estadoCivil: 'Solteiro(a)', renda: 450000 }),
  ];
  const fiadores = [
    pessoa({ codigo: 'FIA-001', nome: 'Antônio Carlos Rezende', papeis: ['fiador'], profissao: 'Comerciante', imovelGarantia: 'Matrícula 48.213, 3º Registro de Imóveis' }),
    pessoa({ codigo: 'FIA-002', nome: 'Neusa Farias Pacheco', papeis: ['fiador'], profissao: 'Aposentada', imovelGarantia: 'Matrícula 112.904, 1º Registro de Imóveis' }),
  ];

  // ---------- imóveis ----------
  let nImovel = 0;
  const imovel = (i: Partial<Imovel> & Pick<Imovel, 'apelido' | 'tipo' | 'proprietarioId'> & { rua: string; numero: string; bairro: string; complemento?: string }): Imovel => {
    nImovel++;
    const { rua, numero, bairro, complemento, ...resto } = i;
    const novo: Imovel = {
      id: `ex-i${nImovel}`,
      codigo: `IMO-${String(nImovel).padStart(3, '0')}`,
      finalidade: 'residencial',
      endereco: { logradouro: rua, numero, complemento, bairro, cidade, uf, cep: `90${r.inteiro(100, 999)}-${String(r.inteiro(0, 999)).padStart(3, '0')}` },
      fotos: [],
      criadoEm: agora,
      ...resto,
    };
    db.imoveis.push(novo);
    return novo;
  };
  const im = [
    imovel({ apelido: 'Apto 302, Ed. Ipê', tipo: 'Apartamento', proprietarioId: helena.id, rua: 'Rua Felipe Camarão', numero: '611', complemento: 'apto 302', bairro: 'Rio Branco', quartos: 2, banheiros: 1, vagas: 1, areaM2: 68, condominio: 48000 }),
    imovel({ apelido: 'Casa da Acácias', tipo: 'Casa', proprietarioId: helena.id, rua: 'Rua das Acácias', numero: '85', bairro: 'Petrópolis', quartos: 3, banheiros: 2, vagas: 2, areaM2: 140 }),
    imovel({ apelido: 'Loja térrea, Av. Cristóvão', tipo: 'Loja', finalidade: 'comercial', proprietarioId: pinhal.id, rua: 'Avenida Cristóvão Colombo', numero: '2290', complemento: 'loja 1', bairro: 'Floresta', areaM2: 55 }),
    imovel({ apelido: 'Apto 104, Res. Jardim', tipo: 'Apartamento', proprietarioId: otavio.id, rua: 'Rua Dona Laura', numero: '340', complemento: 'apto 104', bairro: 'Mont Serrat', quartos: 1, banheiros: 1, areaM2: 42, condominio: 39000 }),
    imovel({ apelido: 'Apto 51, Ed. Guaíba', tipo: 'Apartamento', proprietarioId: otavio.id, rua: 'Rua Vieira de Castro', numero: '170', complemento: 'apto 51', bairro: 'Farroupilha', quartos: 2, banheiros: 2, vagas: 1, areaM2: 74, condominio: 62000 }),
    imovel({ apelido: 'Casa dos fundos, Rua Liberdade', tipo: 'Casa', proprietarioId: helena.id, rua: 'Rua Liberdade', numero: '19', complemento: 'fundos', bairro: 'Glória', quartos: 1, banheiros: 1, areaM2: 45 }),
    imovel({ apelido: 'Sala 807, Centro Empresarial', tipo: 'Sala comercial', finalidade: 'comercial', proprietarioId: pinhal.id, rua: 'Rua dos Andradas', numero: '1001', complemento: 'sala 807', bairro: 'Centro Histórico', areaM2: 36, condominio: 54000 }),
    imovel({ apelido: 'Apto 201, Ed. Primavera', tipo: 'Apartamento', proprietarioId: otavio.id, rua: 'Rua Gonçalo de Carvalho', numero: '205', complemento: 'apto 201', bairro: 'Independência', quartos: 2, banheiros: 1, areaM2: 64, aluguelPedido: 210000 }),
    imovel({ apelido: 'Casa da Rua Tobias', tipo: 'Casa', proprietarioId: helena.id, rua: 'Rua Tobias da Silva', numero: '442', bairro: 'Moinhos de Vento', quartos: 3, banheiros: 2, vagas: 1, areaM2: 120, indisponivel: 'Em reforma (telhado e pintura)' }),
  ];

  // ---------- contratos ----------
  let nContrato = 0;
  const contrato = (c: Partial<Contrato> & Pick<Contrato, 'imovelId' | 'inquilinoId' | 'inicio' | 'prazoMeses' | 'aluguel' | 'diaVencimento'>): Contrato => {
    nContrato++;
    const novo: Contrato = {
      id: `ex-c${nContrato}`,
      codigo: `CON-${String(nContrato).padStart(3, '0')}`,
      fiadorIds: [],
      finalidade: db.imoveis.find((i) => i.id === c.imovelId)!.finalidade,
      fim: fimDoPrazo(c.inicio, c.prazoMeses),
      primeiroVencimento: primeiroVencimentoPadrao(c.inicio, c.diaVencimento),
      indice: 'IGP-M',
      garantia: 'caucao',
      multaAtraso: 1000,
      jurosMes: 100,
      multaRescisoria: 3,
      encargos: [],
      reajustes: [],
      criadoEm: agora,
      ...c,
    };
    db.contratos.push(novo);
    return novo;
  };
  const inicioHa = (meses: number, dias = 0) => addDias(addMeses(hoje, -meses), dias);

  // 1. em dia há tempo, já teve reajuste
  const c1 = contrato({ imovelId: im[0].id, inquilinoId: inq[0].id, inicio: inicioHa(20, -5), prazoMeses: 30, aluguel: 185000, diaVencimento: 10, indice: 'IPCA', garantia: 'caucao', garantiaValor: 555000, garantiaDetalhe: 'Depósito na poupança Banrisul', encargos: [{ id: 'ex-e1', descricao: 'Condomínio', valor: 48000 }], seguroIncendioVence: addDias(hoje, 140) });
  // 2. atrasado: dois meses sem pagar
  const c2 = contrato({ imovelId: im[1].id, inquilinoId: inq[1].id, inicio: inicioHa(7, -12), prazoMeses: 30, aluguel: 260000, diaVencimento: 5, garantia: 'fiador', fiadorIds: [fiadores[0].id] });
  // 3. comercial com seguro-fiança vencendo
  contrato({ imovelId: im[2].id, inquilinoId: inq[2].id, inicio: inicioHa(26, 3), prazoMeses: 60, aluguel: 420000, diaVencimento: 10, garantia: 'seguro-fianca', garantiaDetalhe: 'Apólice 7712.0045.88', garantiaVence: addDias(hoje, 18), taxaAdministracao: 600 });
  // 4. contrato de 12 meses acabando
  contrato({ imovelId: im[3].id, inquilinoId: inq[3].id, inicio: inicioHa(11, -10), prazoMeses: 12, aluguel: 135000, diaVencimento: 15, indice: 'IPCA', garantia: 'caucao', garantiaValor: 405000, encargos: [{ id: 'ex-e2', descricao: 'Condomínio', valor: 39000 }] });
  // 5. reajuste chegando (faz aniversário em poucos dias)
  contrato({ imovelId: im[4].id, inquilinoId: inq[4].id, inicio: inicioHa(12, 12), prazoMeses: 30, aluguel: 310000, diaVencimento: 1, garantia: 'titulo', garantiaDetalhe: 'Título de capitalização, 6 aluguéis', encargos: [{ id: 'ex-e3', descricao: 'Condomínio', valor: 62000 }, { id: 'ex-e4', descricao: 'IPTU (10x)', valor: 18000 }] });
  // 6. prazo vencido, continua por prazo indeterminado
  contrato({ imovelId: im[5].id, inquilinoId: inq[5].id, inicio: inicioHa(14, -3), prazoMeses: 12, aluguel: 95000, diaVencimento: 20, garantia: 'fiador', fiadorIds: [fiadores[1].id], reajusteBase: mesChave(inicioHa(2)) });
  // 7. pagou só parte do mês
  const c7 = contrato({ imovelId: im[6].id, inquilinoId: inq[6].id, inicio: inicioHa(4, -2), prazoMeses: 36, aluguel: 150000, diaVencimento: Math.max(1, Number(hoje.slice(8, 10)) - 3), garantia: 'nenhuma', encargos: [{ id: 'ex-e5', descricao: 'Condomínio', valor: 54000 }] });
  // 8. encerrado: o Apto 201 ficou vago
  contrato({ imovelId: im[7].id, inquilinoId: inq[3].id, inicio: inicioHa(40), prazoMeses: 30, aluguel: 160000, diaVencimento: 10, garantia: 'caucao', encerradoEm: inicioHa(13, -20), motivoEncerramento: 'Inquilina mudou para o Apto 104' });

  // reajuste já feito no contrato 1 (um ano depois do início)
  const valorReaj = c1.aluguel + aplicarPct(c1.aluguel, 452);
  c1.reajustes.push({ id: 'ex-r1', aPartirDe: mesChave(addMeses(c1.primeiroVencimento, 12)), valorAnterior: c1.aluguel, valorNovo: Math.round(valorReaj / 100) * 100, indice: 'IPCA', percentual: 452, registradoEm: agora });

  // ---------- pagamentos ----------
  let nPag = 0;
  const pagar = (c: Contrato, ref: string, data: ISODate, valor: number, multa = 0, juros = 0) => {
    nPag++;
    const p: Pagamento = { id: `ex-pg${nPag}`, contratoId: c.id, ref, data, valor, multa, juros, desconto: 0, forma: r.prox() < 0.75 ? 'PIX' : 'Boleto', criadoEm: agora };
    db.pagamentos.push(p);
  };
  for (const c of db.contratos) {
    const ate = c.encerradoEm ?? hoje;
    const parcelas = parcelasDoContrato(db, c, ate, hoje).filter((p) => p.vencimento <= hoje && (!c.encerradoEm || p.vencimento <= c.encerradoEm));
    parcelas.forEach((p, i) => {
      const ultimas = parcelas.length - i; // 1 = a mais recente
      if (c === c2 && ultimas <= 2) return; // dois meses em aberto
      if (c === c7 && ultimas === 1) {
        pagar(c, p.ref, addDias(p.vencimento, -1), Math.round(p.devido * 0.6));
        return;
      }
      // de vez em quando alguém paga uns dias atrasado, com multa
      const atrasou = c !== c1 && r.prox() < 0.12;
      if (atrasou) {
        const dias = r.inteiro(3, 12);
        const multa = Math.round(p.aluguel * 0.1);
        const juros = Math.round((p.aluguel * 0.01 * dias) / 30);
        pagar(c, p.ref, addDias(p.vencimento, dias) > hoje ? hoje : addDias(p.vencimento, dias), p.devido + multa + juros, multa, juros);
      } else {
        pagar(c, p.ref, addDias(p.vencimento, -r.inteiro(0, 3)), p.devido);
      }
    });
  }

  // ---------- repasses: tudo o que entrou até o mês passado já foi repassado ----------
  const mesAtual = mesChave(hoje);
  const comPagamentos: Database = { ...db, pagamentos: [...db.pagamentos] };
  let nRep = 0;
  for (const c of db.contratos) {
    for (const p of parcelasDoContrato(comPagamentos, c, hoje, hoje)) {
      if (p.recebido <= 0 || p.ref >= mesAtual) continue;
      const rp = repasseDaParcela(comPagamentos, c, p);
      if (rp.aRepassar <= 0) continue;
      nRep++;
      const repasse: Repasse = { id: `ex-rp${nRep}`, contratoId: c.id, ref: p.ref, data: addDias(p.ultimoPagamento ?? p.vencimento, 3) > hoje ? hoje : addDias(p.ultimoPagamento ?? p.vencimento, 3), valor: rp.aRepassar, criadoEm: agora };
      db.repasses.push(repasse);
    }
  }

  db.atividades.push({ id: 'ex-a1', quando: agora, texto: 'Dados de exemplo carregados', tipo: 'sistema' });
  // objeto novo: o índice dos seletores é guardado por identidade do banco
  return { ...db };
}
