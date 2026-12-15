import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { useDb } from '../data/store';
import { contrato, emissor, encargosDoMes, enderecoCompleto, imovel, parcelaDoMes, pessoa } from '../data/selectors';
import { dataBR, dataExtenso, hoje, mesLongo } from '../lib/dates';
import { moeda } from '../lib/format';
import { mascaraDocumento } from '../lib/br';
import { valorPorExtenso } from '../lib/extenso';
import { Icone } from '../components/Icone';
import { MarcaEsquadro } from '../layout/Shell';

/** Recibo de aluguel para imprimir ou salvar em PDF (Ctrl+P). */
export function Recibo() {
  const { contratoId, ref } = useParams();
  const db = useDb();
  const c = contrato(db, contratoId);
  const p = c && ref ? parcelaDoMes(db, c, ref, hoje()) : undefined;
  const inq = pessoa(db, c?.inquilinoId);
  const im = imovel(db, c?.imovelId);
  const dono = pessoa(db, im?.proprietarioId);
  const emp = emissor(db, dono);
  const docDoEmissor = emp.documento && `${emp.documento.length > 11 ? 'CNPJ' : 'CPF'} ${mascaraDocumento(emp.documento)}`;

  useEffect(() => {
    document.title = p ? `Recibo ${mesLongo(p.ref)} - ${inq?.nome ?? ''}` : 'Recibo';
    return () => {
      document.title = 'Esquadro';
    };
  }, [p, inq]);

  if (!c || !p || !inq) {
    return (
      <div className="impressao">
        <p>Recibo não encontrado.</p>
        <Link to="/alugueis">Voltar</Link>
      </div>
    );
  }
  if (p.recebido <= 0) {
    return (
      <div className="impressao">
        <Barra voltar={`/contratos/${c.id}`} />
        <p>O aluguel de {mesLongo(p.ref)} ainda não foi pago. Registre o pagamento para gerar o recibo.</p>
      </div>
    );
  }

  const quitado = p.saldo <= 0;
  const linhas: [string, number][] = [[`Aluguel de ${mesLongo(p.ref)}`, p.aluguel]];
  for (const e of encargosDoMes(c, p.ref)) linhas.push([e.descricao, e.valor]);
  for (const a of p.avulsos) linhas.push([a.descricao, a.valor]);
  if (p.desconto) linhas.push(['Desconto', -p.desconto]);
  if (p.multaPaga) linhas.push(['Multa por atraso', p.multaPaga]);
  if (p.jurosPagos) linhas.push(['Juros de mora', p.jurosPagos]);
  const datas = [...new Set(p.pagamentos.map((x) => x.data))].sort();
  const cidade = emp.cidade ? `${emp.cidade}${emp.uf ? `/${emp.uf}` : ''}` : '';
  const numero = `${c.codigo ?? c.id.slice(-6).toUpperCase()}-${p.ref.replace('-', '')}`;

  return (
    <div className="impressao">
      <Barra voltar={`/contratos/${c.id}`} />
      <article className="recibo">
        <header className="recibo__cabeca">
          <div className="recibo__emissor">
            {emp.logo ? <img src={emp.logo} alt="" className="recibo__logo" /> : <MarcaEsquadro tam={40} />}
            <div>
              <strong>{emp.nome || 'Administração de imóveis'}</strong>
              <span>
                {[docDoEmissor, emp.creci && `CRECI ${emp.creci}`].filter(Boolean).join(' · ')}
              </span>
              <span>{[emp.endereco, cidade, emp.telefone].filter(Boolean).join(' · ')}</span>
            </div>
          </div>
          <div className="recibo__titulo">
            <h1>Recibo de aluguel</h1>
            <span>Nº {numero}</span>
            <strong className="recibo__valor num">{moeda(p.recebido)}</strong>
          </div>
        </header>

        <p className="recibo__texto">
          {emp.proprio ? 'Recebi' : 'Recebemos'} de <strong>{inq.nome}</strong>
          {inq.documento && `, ${inq.tipo === 'PJ' ? 'CNPJ' : 'CPF'} ${mascaraDocumento(inq.documento)}`}, a importância de <strong>{moeda(p.recebido)}</strong> ({valorPorExtenso(p.recebido)}), referente ao aluguel de <strong>{mesLongo(p.ref)}</strong>
          {quitado ? '' : ' (pagamento parcial)'} do imóvel situado em {enderecoCompleto(im?.endereco) || im?.apelido}, com vencimento em {dataBR(p.vencimento)}
          {dono && !emp.proprio ? `, de propriedade de ${dono.nome}` : ''}.
        </p>

        <table className="recibo__tabela">
          <tbody>
            {linhas.map(([d, v], i) => (
              <tr key={i}>
                <td>{d}</td>
                <td className="num">{moeda(v)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total pago</th>
              <td className="num">{moeda(p.recebido)}</td>
            </tr>
            {!quitado && (
              <tr>
                <th scope="row">Falta pagar</th>
                <td className="num">{moeda(p.saldo)}</td>
              </tr>
            )}
          </tfoot>
        </table>

        <p className="recibo__texto">
          Pago em {datas.map(dataBR).join(', ')}
          {p.pagamentos[0]?.forma ? `, por ${[...new Set(p.pagamentos.map((x) => x.forma))].join(' e ')}` : ''}. {quitado ? `${emp.proprio ? 'Dou' : 'Damos'} plena quitação deste mês.` : 'A quitação deste mês fica para quando o restante for pago.'}
        </p>

        <footer className="recibo__assinatura">
          <p>
            {cidade ? `${emp.cidade}, ` : ''}
            {dataExtenso(datas[datas.length - 1] ?? hoje())}.
          </p>
          <div className="recibo__linha" />
          <p>
            <strong>{emp.nome || 'Administradora'}</strong>
            {emp.proprio && docDoEmissor && <span>{docDoEmissor}</span>}
            {dono && !emp.proprio && <span>em nome de {dono.nome}</span>}
          </p>
        </footer>
      </article>
    </div>
  );
}

export function Barra({ voltar }: { voltar: string }) {
  return (
    <div className="impressao__barra">
      <Link to={voltar} className="btn btn--fantasma">
        <Icone nome="voltar" /> Voltar
      </Link>
      <button type="button" className="btn btn--primario" onClick={() => window.print()}>
        <Icone nome="imprimir" /> Imprimir ou salvar PDF
      </button>
    </div>
  );
}
