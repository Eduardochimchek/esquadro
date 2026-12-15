import { useEffect, useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useDb } from '../data/store';
import { emissor, enderecoCompleto, pessoa } from '../data/selectors';
import { anoDoInforme, informeDoInquilino, informeDoProprietario, liquido, pago, proprietariosComRendimento, type Informe as DadosDoInforme, type InformeDoContrato } from '../data/informe';
import type { Pessoa } from '../data/types';
import { dataBR, hoje, mesLongoTitulo } from '../lib/dates';
import { moeda, valorSemSimbolo } from '../lib/format';
import { mascaraDocumento } from '../lib/br';
import { Icone } from '../components/Icone';
import { MarcaEsquadro } from '../layout/Shell';
import { Barra } from './Recibo';

const TODOS = 'proprietarios';
type Emissor = ReturnType<typeof emissor>;

const valor = (v: number) => (v ? valorSemSimbolo(v) : '-');
const menos = (v: number) => (v ? `-${valorSemSimbolo(v)}` : '-');
const nomeDoMes = (mes: string) => mesLongoTitulo(mes).replace(/ de \d{4}$/, '');

function documento(p?: Pessoa): string {
  if (!p?.documento) return '';
  return `${p.tipo === 'PJ' ? 'CNPJ' : 'CPF'} ${mascaraDocumento(p.documento)}`;
}

/**
 * Informe de rendimentos do ano, pronto para imprimir ou salvar em PDF.
 * /informe/:pessoaId/:ano mostra o do proprietário (ou o do inquilino, com ?como=inquilino);
 * /informe/proprietarios/:ano junta o de todos os proprietários, um por folha.
 */
export function Informe() {
  const { pessoaId, ano: anoParam } = useParams();
  const [busca] = useSearchParams();
  const db = useDb();
  const hj = hoje();
  const ano = anoParam && /^\d{4}$/.test(anoParam) ? Number(anoParam) : anoDoInforme(hj);
  const todos = pessoaId === TODOS;
  const p = todos ? undefined : pessoa(db, pessoaId);
  const como = busca.get('como') === 'inquilino' || (p && !p.papeis.includes('proprietario')) ? 'inquilino' : 'proprietario';

  const folhas = useMemo(() => {
    if (todos) return proprietariosComRendimento(db, ano, hj).map((x) => ({ pessoa: x.dono, informe: x.informe }));
    if (!p) return [];
    return [{ pessoa: p, informe: como === 'inquilino' ? informeDoInquilino(db, p.id, ano, hj) : informeDoProprietario(db, p.id, ano, hj) }];
  }, [db, todos, p, como, ano, hj]);

  useEffect(() => {
    document.title = `Informe de rendimentos ${ano} - ${todos ? 'proprietários' : (p?.nome ?? '')}`;
    return () => {
      document.title = 'Esquadro';
    };
  }, [ano, todos, p]);

  const voltar = todos || !p ? (db.empresa.imoveisProprios ? '/pessoas?p=proprietario' : '/repasses') : `/pessoas/${p.id}`;
  if (!todos && !p) {
    return (
      <div className="impressao">
        <p>Cadastro não encontrado.</p>
        <Link to={voltar}>Voltar</Link>
      </div>
    );
  }

  const sufixo = como === 'inquilino' && !todos ? '?como=inquilino' : '';
  return (
    <div className="impressao">
      <Barra voltar={voltar} />
      <nav className="impressao__meses" aria-label="Ano">
        <Link className="btn btn--fantasma btn--p" to={`/informe/${pessoaId}/${ano - 1}${sufixo}`}>
          <Icone nome="esquerda" /> {ano - 1}
        </Link>
        <Link className="btn btn--fantasma btn--p" to={`/informe/${pessoaId}/${ano + 1}${sufixo}`}>
          {ano + 1} <Icone nome="direita" />
        </Link>
      </nav>
      {folhas.length === 0 || (folhas.length === 1 && folhas[0].informe.contratos.length === 0) ? (
        <article className="recibo">
          <p className="recibo__texto">
            {todos ? 'Nenhum proprietário recebeu aluguel' : como === 'inquilino' ? `${p?.nome} não pagou aluguel` : `${p?.nome} não recebeu aluguel`} em {ano} pelo Esquadro.
          </p>
        </article>
      ) : (
        folhas.map((f) =>
          como === 'inquilino' ? (
            <FolhaDoInquilino key={f.pessoa.id} empresa={emissor(db, f.informe.contratos[0]?.proprietario)} inquilino={f.pessoa} informe={f.informe} hoje={hj} />
          ) : (
            <FolhaDoProprietario key={f.pessoa.id} empresa={emissor(db, f.pessoa)} dono={f.pessoa} informe={f.informe} hoje={hj} />
          ),
        )
      )}
    </div>
  );
}

function Cabeca({ empresa, titulo, ano }: { empresa: Emissor; titulo: string; ano: number }) {
  return (
    <header className="recibo__cabeca">
      <div className="recibo__emissor">
        {empresa.logo ? <img src={empresa.logo} alt="" className="recibo__logo" /> : <MarcaEsquadro tam={40} />}
        <div>
          <strong>{empresa.nome || 'Administração de imóveis'}</strong>
          <span>
            {[empresa.documento && `${empresa.documento.length > 11 ? 'CNPJ' : 'CPF'} ${mascaraDocumento(empresa.documento)}`, empresa.creci && `CRECI ${empresa.creci}`].filter(Boolean).join(' · ')}
          </span>
          <span>{[empresa.telefone, empresa.email].filter(Boolean).join(' · ')}</span>
        </div>
      </div>
      <div className="recibo__titulo">
        <h1>{titulo}</h1>
        <span>Ano-calendário {ano}</span>
      </div>
    </header>
  );
}

function FolhaDoProprietario({ empresa, dono, informe, hoje: hj }: { empresa: Emissor; dono: Pessoa; informe: DadosDoInforme; hoje: string }) {
  // dono que aluga direto não paga taxa; se já pagou no ano (a opção ligou depois), a coluna continua
  const comTaxa = !empresa.proprio || informe.total.taxa > 0;
  const temPJ = informe.contratos.some((c) => c.inquilino?.tipo === 'PJ');
  return (
    <article className="recibo informe">
      <Cabeca empresa={empresa} titulo="Informe de rendimentos de aluguéis" ano={informe.ano} />
      <p className="recibo__texto">
        Beneficiário: <strong>{dono.nome}</strong>
        {documento(dono) && `, ${documento(dono)}`}
      </p>

      <dl className={`informe__resumo${comTaxa ? '' : ' informe__resumo--3'}`}>
        <div>
          <dt>Aluguéis recebidos</dt>
          <dd>{moeda(informe.total.aluguel)}</dd>
          <dd>com multa e juros de atraso</dd>
        </div>
        {comTaxa && (
          <div>
            <dt>Taxa de administração</dt>
            <dd>{moeda(informe.total.taxa)}</dd>
            <dd>{empresa.proprio ? 'paga no ano' : 'paga a esta administradora'}</dd>
          </div>
        )}
        <div>
          <dt>Condomínio e IPTU</dt>
          <dd>{moeda(informe.total.encargos)}</dd>
          <dd>e outros reembolsos do inquilino</dd>
        </div>
        <div>
          <dt>{comTaxa ? 'Líquido' : 'Total recebido'}</dt>
          <dd>{moeda(liquido(informe.total))}</dd>
          <dd>{comTaxa ? 'recebido menos a taxa' : 'no ano'}</dd>
        </div>
      </dl>

      {informe.contratos.map((c) => (
        <section key={c.contrato.id} className="informe__bloco">
          <h2>{c.imovel?.apelido ?? 'Imóvel'}</h2>
          <p className="informe__quem">
            {enderecoCompleto(c.imovel?.endereco) && <span>{enderecoCompleto(c.imovel?.endereco)}</span>}
            <span>
              Inquilino: {c.inquilino?.nome ?? '-'}
              {documento(c.inquilino) && `, ${documento(c.inquilino)}`}
            </span>
          </p>
          <TabelaDoContrato c={c} colunas="proprietario" comTaxa={comTaxa} />
        </section>
      ))}

      <ul className="informe__notas mudo">
        <li>Valores pelo dia em que o inquilino pagou (regime de caixa), como pede a declaração de imposto de renda.</li>
        <li>{comTaxa ? 'A taxa de administração, o condomínio' : 'O condomínio'} e o IPTU não entram no aluguel tributável quando o proprietário arca com eles (Lei 7.739/1989, art. 14). Condomínio e IPTU cobrados do inquilino aparecem à parte.</li>
        {temPJ && <li>Inquilino pessoa jurídica retém o imposto na fonte e entrega o próprio comprovante; o valor retido não está neste informe.</li>}
        <li>Documento de apoio, sem valor fiscal. Confira com o seu contador.</li>
      </ul>
      <p className="recibo__rodape mudo">Gerado em {dataBR(hj)}.</p>
    </article>
  );
}

function FolhaDoInquilino({ empresa, inquilino, informe, hoje: hj }: { empresa: Emissor; inquilino: Pessoa; informe: DadosDoInforme; hoje: string }) {
  return (
    <article className="recibo informe">
      <Cabeca empresa={empresa} titulo="Informe de aluguéis pagos" ano={informe.ano} />
      <p className="recibo__texto">
        Inquilino: <strong>{inquilino.nome}</strong>
        {documento(inquilino) && `, ${documento(inquilino)}`}
      </p>

      <dl className="informe__resumo informe__resumo--3">
        <div>
          <dt>Aluguéis pagos</dt>
          <dd>{moeda(informe.total.aluguel)}</dd>
          <dd>com multa e juros de atraso</dd>
        </div>
        <div>
          <dt>Condomínio e IPTU</dt>
          <dd>{moeda(informe.total.encargos)}</dd>
          <dd>e outros cobrados com o aluguel</dd>
        </div>
        <div>
          <dt>Total pago</dt>
          <dd>{moeda(pago(informe.total))}</dd>
          <dd>no ano</dd>
        </div>
      </dl>

      {informe.contratos.map((c) => (
        <section key={c.contrato.id} className="informe__bloco">
          <h2>{c.imovel?.apelido ?? 'Imóvel'}</h2>
          <p className="informe__quem">
            {enderecoCompleto(c.imovel?.endereco) && <span>{enderecoCompleto(c.imovel?.endereco)}</span>}
            <span>
              Locador (proprietário): {c.proprietario?.nome ?? '-'}
              {documento(c.proprietario) && `, ${documento(c.proprietario)}`}
            </span>
          </p>
          <TabelaDoContrato c={c} colunas="inquilino" />
        </section>
      ))}

      <ul className="informe__notas mudo">
        <li>Valores pelo dia do pagamento.</li>
        <li>Na declaração, o aluguel pago vai em Pagamentos efetuados (código 70, aluguéis de imóveis), com o nome e o CPF ou CNPJ do locador.</li>
        <li>Documento de apoio, sem valor fiscal. Confira com o seu contador.</li>
      </ul>
      <p className="recibo__rodape mudo">Gerado em {dataBR(hj)}.</p>
    </article>
  );
}

function TabelaDoContrato({ c, colunas, comTaxa = false }: { c: InformeDoContrato; colunas: 'proprietario' | 'inquilino'; comTaxa?: boolean }) {
  const dono = colunas === 'proprietario';
  return (
    <table className="recibo__tabela informe__tabela">
      <caption>Valores em reais (R$)</caption>
      <thead>
        <tr>
          <th scope="col">Mês</th>
          <th scope="col" className="num">
            Aluguel, multa e juros
          </th>
          <th scope="col" className="num">
            Condomínio e IPTU
          </th>
          {comTaxa && (
            <th scope="col" className="num">
              Taxa
            </th>
          )}
          <th scope="col" className="num">
            {comTaxa ? 'Líquido' : dono ? 'Total' : 'Total pago'}
          </th>
        </tr>
      </thead>
      <tbody>
        {c.meses.map((m) => (
          <tr key={m.mes} className={pago(m) ? undefined : 'mudo'}>
            <th scope="row">{nomeDoMes(m.mes)}</th>
            <td className="num">{valor(m.aluguel)}</td>
            <td className="num">{valor(m.encargos)}</td>
            {comTaxa && <td className="num">{menos(m.taxa)}</td>}
            <td className="num">{valor(dono ? liquido(m) : pago(m))}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">Total</th>
          <td className="num">{valor(c.total.aluguel)}</td>
          <td className="num">{valor(c.total.encargos)}</td>
          {comTaxa && <td className="num">{menos(c.total.taxa)}</td>}
          <td className="num">{valor(dono ? liquido(c.total) : pago(c.total))}</td>
        </tr>
      </tfoot>
    </table>
  );
}
