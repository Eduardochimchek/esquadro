import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { useDb } from '../data/store';
import { enderecoCurto, parcelaDoMes, pctTexto, pessoa, repasseDaParcela } from '../data/selectors';
import { addMesesChave, dataBR, hoje, mesChave, mesLongo, mesLongoTitulo } from '../lib/dates';
import { moeda } from '../lib/format';
import { mascaraDocumento } from '../lib/br';
import { Icone } from '../components/Icone';
import { MarcaEsquadro } from '../layout/Shell';
import { Barra } from './Recibo';

/** Demonstrativo mensal para o proprietário: o que cada imóvel rendeu, a taxa e o repasse. */
export function Demonstrativo() {
  const { proprietarioId, mes } = useParams();
  const db = useDb();
  const hj = hoje();
  const ref = mes && /^\d{4}-\d{2}$/.test(mes) ? mes : mesChave(hj);
  const dono = pessoa(db, proprietarioId);
  const emp = db.empresa;

  useEffect(() => {
    document.title = `Demonstrativo ${mesLongo(ref)} - ${dono?.nome ?? ''}`;
    return () => {
      document.title = 'Esquadro';
    };
  }, [ref, dono]);

  if (!dono) {
    return (
      <div className="impressao">
        <p>Proprietário não encontrado.</p>
        <Link to="/repasses">Voltar</Link>
      </div>
    );
  }

  const imoveis = db.imoveis.filter((i) => i.proprietarioId === dono.id);
  const linhas = imoveis.flatMap((im) =>
    db.contratos
      .filter((c) => c.imovelId === im.id)
      .map((c) => {
        const p = parcelaDoMes(db, c, ref, hj);
        return p ? { im, c, p, r: repasseDaParcela(db, c, p) } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null),
  );
  const vagos = imoveis.filter((im) => !linhas.some((l) => l.im.id === im.id));
  const tot = linhas.reduce(
    (s, l) => ({ devido: s.devido + l.p.devido, recebido: s.recebido + l.r.recebido, taxa: s.taxa + l.r.taxa, liquido: s.liquido + l.r.aRepassar, repassado: s.repassado + l.r.repassado }),
    { devido: 0, recebido: 0, taxa: 0, liquido: 0, repassado: 0 },
  );

  return (
    <div className="impressao">
      <Barra voltar="/repasses" />
      <nav className="impressao__meses" aria-label="Mês">
        <Link className="btn btn--fantasma btn--p" to={`/demonstrativo/${dono.id}/${addMesesChave(ref, -1)}`}>
          <Icone nome="esquerda" /> Mês anterior
        </Link>
        <Link className="btn btn--fantasma btn--p" to={`/demonstrativo/${dono.id}/${addMesesChave(ref, 1)}`}>
          Próximo mês <Icone nome="direita" />
        </Link>
      </nav>
      <article className="recibo demonstrativo">
        <header className="recibo__cabeca">
          <div className="recibo__emissor">
            {emp.logo ? <img src={emp.logo} alt="" className="recibo__logo" /> : <MarcaEsquadro tam={40} />}
            <div>
              <strong>{emp.nome || 'Administração de imóveis'}</strong>
              <span>{[emp.creci && `CRECI ${emp.creci}`, emp.telefone, emp.email].filter(Boolean).join(' · ')}</span>
            </div>
          </div>
          <div className="recibo__titulo">
            <h1>Demonstrativo do proprietário</h1>
            <span>{mesLongoTitulo(ref)}</span>
          </div>
        </header>

        <p className="recibo__texto">
          <strong>{dono.nome}</strong>
          {dono.documento && `, ${dono.tipo === 'PJ' ? 'CNPJ' : 'CPF'} ${mascaraDocumento(dono.documento)}`}
        </p>

        <table className="recibo__tabela demonstrativo__tabela" tabIndex={0} aria-label={`Imóveis de ${dono.nome} em ${mesLongo(ref)}`}>
          <thead>
            <tr>
              <th scope="col">Imóvel e inquilino</th>
              <th scope="col" className="num">
                Aluguel do mês
              </th>
              <th scope="col" className="num">
                Recebido
              </th>
              <th scope="col" className="num">
                Taxa
              </th>
              <th scope="col" className="num">
                Líquido
              </th>
              <th scope="col" className="num">
                Repassado
              </th>
            </tr>
          </thead>
          <tbody>
            {linhas.map(({ im, c, p, r }) => (
              <tr key={c.id}>
                <td>
                  <strong>{im.apelido}</strong>
                  <span className="sub">
                    {pessoa(db, c.inquilinoId)?.nome}, vence {dataBR(p.vencimento)}
                    {p.saldo > 0 && p.vencimento < hj ? `, em atraso (${moeda(p.saldo)})` : ''}
                  </span>
                </td>
                <td className="num">{moeda(p.devido)}</td>
                <td className="num">{moeda(r.recebido)}</td>
                <td className="num">
                  {r.taxa ? `-${moeda(r.taxa)}` : '-'}
                  <span className="sub">{pctTexto(r.taxaPct)}</span>
                </td>
                <td className="num">{moeda(r.aRepassar)}</td>
                <td className="num">
                  {r.repassado ? moeda(r.repassado) : '-'}
                  {r.repasses[0] && <span className="sub">{dataBR(r.repasses[r.repasses.length - 1].data)}</span>}
                </td>
              </tr>
            ))}
            {vagos.map((im) => (
              <tr key={im.id} className="mudo">
                <td>
                  <strong>{im.apelido}</strong>
                  <span className="sub">{im.indisponivel ?? 'Sem contrato neste mês'}</span>
                </td>
                <td colSpan={5} className="num">
                  -
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className="num">{moeda(tot.devido)}</td>
              <td className="num">{moeda(tot.recebido)}</td>
              <td className="num">{tot.taxa ? `-${moeda(tot.taxa)}` : '-'}</td>
              <td className="num">{moeda(tot.liquido)}</td>
              <td className="num">{moeda(tot.repassado)}</td>
            </tr>
          </tfoot>
        </table>

        {tot.liquido > tot.repassado && <p className="recibo__texto">Falta repassar {moeda(tot.liquido - tot.repassado)}.</p>}
        {dono.banco && (dono.banco.banco || dono.banco.pix) && (
          <p className="recibo__texto mudo">
            Conta para repasse: {[dono.banco.banco, dono.banco.agencia && `ag. ${dono.banco.agencia}`, dono.banco.conta && `conta ${dono.banco.conta}`, dono.banco.pix && `PIX ${dono.banco.pix}`].filter(Boolean).join(', ')}.
          </p>
        )}
        <p className="recibo__rodape mudo">
          Gerado em {dataBR(hj)}. Imóveis: {imoveis.map((i) => enderecoCurto(i.endereco) || i.apelido).join('; ')}.
        </p>
      </article>
    </div>
  );
}
