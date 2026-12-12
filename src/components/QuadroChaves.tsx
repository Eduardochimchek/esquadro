// O quadro de chaves do escritório: cada imóvel é uma etiqueta de papel-manilha pendurada num
// prego de latão. Carimbo diz o que pede atenção. Imóvel vago tem a chave pendurada (a chave
// está no escritório).

import { Link } from 'react-router';
import { ChaveDesenho } from './Icone';
import type { Database, Imovel } from '../data/types';
import { contratoAtualDoImovel, parcelasDoContrato, pessoa, primeiroNome, situacaoContrato } from '../data/selectors';
import { diffDias } from '../lib/dates';

type Estado = { carimbo?: string; nivel?: 'critico' | 'atencao' | 'livre' | 'mudo'; quem: string; vago: boolean; ordem: number };

export function estadoDoImovel(db: Database, im: Imovel, hoje: string): Estado {
  const c = contratoAtualDoImovel(db, im.id, hoje);
  if (!c) {
    if (im.indisponivel) return { carimbo: im.indisponivel === 'Em reforma' ? 'Em reforma' : 'Fora', nivel: 'mudo', quem: im.indisponivel, vago: true, ordem: 4 };
    return { carimbo: 'Livre', nivel: 'livre', quem: 'Vago', vago: true, ordem: 3 };
  }
  const inq = primeiroNome(pessoa(db, c.inquilinoId)) || 'Inquilino';
  const parcelas = parcelasDoContrato(db, c, hoje, hoje);
  const atrasadas = parcelas.filter((p) => p.status === 'atrasado');
  if (atrasadas.length) return { carimbo: atrasadas.length > 1 ? `${atrasadas.length} em atraso` : 'Em atraso', nivel: 'critico', quem: inq, vago: false, ordem: 0 };
  if (parcelas.some((p) => p.status === 'hoje')) return { carimbo: 'Vence hoje', nivel: 'atencao', quem: inq, vago: false, ordem: 1 };
  const sit = situacaoContrato(c, hoje, db.empresa.avisoContratoDias);
  if (sit === 'vencendo') return { carimbo: `Fim em ${diffDias(c.fim, hoje)}d`, nivel: 'atencao', quem: inq, vago: false, ordem: 2 };
  if (sit === 'prazo-vencido') return { carimbo: 'Sem prazo', nivel: 'atencao', quem: inq, vago: false, ordem: 2 };
  if (sit === 'encerrando') return { carimbo: 'De saída', nivel: 'atencao', quem: inq, vago: false, ordem: 2 };
  return { quem: inq, vago: false, ordem: 5 };
}

/** Número que vai em destaque na etiqueta: o da porta, ou o apto/sala. */
export function numeroDaEtiqueta(im: Imovel): string {
  const comp = im.endereco.complemento?.match(/\d+[A-Z]?/i)?.[0];
  return comp ?? im.endereco.numero ?? im.codigo?.replace(/^\D+-?/, '') ?? '·';
}

export function Etiqueta({ db, imovel, hoje }: { db: Database; imovel: Imovel; hoje: string }) {
  const e = estadoDoImovel(db, imovel, hoje);
  const rua = (imovel.endereco.logradouro ?? imovel.apelido).replace(/^(Rua|Avenida|Av\.|Travessa|Estrada|Alameda)\s+/i, (m) => ({ rua: 'R. ', avenida: 'Av. ', 'av.': 'Av. ', travessa: 'Tv. ', estrada: 'Estr. ', alameda: 'Al. ' })[m.trim().toLowerCase()] ?? m);
  const temComplemento = !!imovel.endereco.complemento?.match(/\d/);
  return (
    <li className="gancho">
      <span className="gancho__prego" />
      <span className="gancho__cordao" />
      <Link to={`/imoveis/${imovel.id}`} className="etiqueta" aria-label={`${imovel.apelido}: ${e.carimbo ?? 'em dia'}, ${e.quem}`}>
        <span className="etiqueta__corpo">
          <span className="etiqueta__tipo">{temComplemento ? `${imovel.tipo}, nº ${imovel.endereco.numero ?? ''}` : imovel.tipo}</span>
          <span className="etiqueta__numero">{numeroDaEtiqueta(imovel)}</span>
          <span className="etiqueta__rua">{rua}</span>
          <span className="etiqueta__quem">{e.quem}</span>
          {e.carimbo && <span className={`etiqueta__carimbo etiqueta__carimbo--${e.nivel}`}>{e.carimbo}</span>}
        </span>
      </Link>
      {e.vago && !imovel.indisponivel && <ChaveDesenho className="chave-pendurada" />}
    </li>
  );
}

export function QuadroChaves({ db, imoveis, hoje }: { db: Database; imoveis: Imovel[]; hoje: string }) {
  const ordenados = [...imoveis].sort((a, b) => estadoDoImovel(db, a, hoje).ordem - estadoDoImovel(db, b, hoje).ordem || a.apelido.localeCompare(b.apelido));
  const contagem = { alugados: 0, livres: 0, atraso: 0 };
  for (const im of imoveis) {
    const e = estadoDoImovel(db, im, hoje);
    if (e.vago) contagem.livres++;
    else contagem.alugados++;
    if (e.nivel === 'critico') contagem.atraso++;
  }
  return (
    <div className="quadro">
      <ul className="quadro__ganchos">
        {ordenados.map((im) => (
          <Etiqueta key={im.id} db={db} imovel={im} hoje={hoje} />
        ))}
      </ul>
      <p className="quadro__legenda">
        <span>
          <b>{contagem.alugados}</b> alugados
        </span>
        <span>
          <b>{contagem.livres}</b> com a chave aqui
        </span>
        {contagem.atraso > 0 && (
          <span>
            <b>{contagem.atraso}</b> em atraso
          </span>
        )}
      </p>
    </div>
  );
}
