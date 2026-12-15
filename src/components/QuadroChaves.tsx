// O quadro de chaves do escritório: cada imóvel é uma etiqueta de papel-manilha pendurada num
// prego de latão. Carimbo diz o que pede atenção. Imóvel vago tem a chave pendurada (a chave
// está no escritório).

import { Link } from 'react-router';
import { ChaveDesenho } from './Icone';
import type { Database, Imovel } from '../data/types';
import { contratoAtualDoImovel, parcelasDoContrato, pessoa, primeiroNome, situacaoContrato } from '../data/selectors';
import { diffDias } from '../lib/dates';
import { nomeAlemDaUnidade, unidadePeloNome } from '../lib/imovel';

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

/** Número do apto, sala ou kitnet: o do complemento ou, sem ele, o do nome curto ("KITINETE - 001"). */
const numeroDaUnidade = (im: Imovel): string | undefined => im.endereco.complemento?.match(/\d+[A-Z]?/i)?.[0] ?? unidadePeloNome(im.apelido);

/** Código escolhido por quem cadastrou ("COML-002"), não o IMO-001 que o sistema sugere. */
const numeroDoCodigo = (im: Imovel): string | undefined => (/^IMO-/i.test(im.codigo ?? '') ? undefined : im.codigo?.match(/\d+[A-Z]?$/i)?.[0]);

/** Número que vai em destaque na etiqueta: o da unidade, o do código próprio ou, sem eles, o da porta. */
export function numeroDaEtiqueta(im: Imovel): string {
  return numeroDaUnidade(im) ?? numeroDoCodigo(im) ?? im.endereco.numero ?? im.codigo?.replace(/^\D+-?/, '') ?? '·';
}

export function Etiqueta({ db, imovel, hoje, estado }: { db: Database; imovel: Imovel; hoje: string; estado?: Estado }) {
  const e = estado ?? estadoDoImovel(db, imovel, hoje);
  const rua = (imovel.endereco.logradouro ?? imovel.apelido).replace(/^(Rua|Avenida|Av\.|Travessa|Estrada|Alameda)\s+/i, (m) => ({ rua: 'R. ', avenida: 'Av. ', 'av.': 'Av. ', travessa: 'Tv. ', estrada: 'Estr. ', alameda: 'Al. ' })[m.trim().toLowerCase()] ?? m);
  return (
    <li className="gancho">
      <span className="gancho__prego" />
      <span className="gancho__cordao" />
      <Link to={`/imoveis/${imovel.id}`} className="etiqueta">
        <span className="etiqueta__corpo">
          <span className="so-leitor">{imovel.apelido}: </span>
          <span className="etiqueta__tipo">{imovel.tipo}</span>
          <span className="etiqueta__numero">{numeroDaEtiqueta(imovel)}</span>
          <span className="etiqueta__rua">{nomeAlemDaUnidade(imovel.apelido) ?? rua}</span>
          <span className="etiqueta__quem">{e.quem}</span>
          {e.carimbo ? <span className={`etiqueta__carimbo etiqueta__carimbo--${e.nivel}`}>{e.carimbo}</span> : <span className="so-leitor">, em dia</span>}
        </span>
      </Link>
      {e.vago && !imovel.indisponivel && <ChaveDesenho className="chave-pendurada" />}
    </li>
  );
}

/** `limite`: mostra só as primeiras etiquetas (as que pedem atenção vêm antes); a legenda conta todas. */
export function QuadroChaves({ db, imoveis, hoje, limite }: { db: Database; imoveis: Imovel[]; hoje: string; limite?: number }) {
  // o estado de cada imóvel é calculado uma vez só (ordenar chamando a função a cada comparação
  // custava milhares de cálculos de parcelas com 250 imóveis)
  const estados = new Map(imoveis.map((im) => [im.id, estadoDoImovel(db, im, hoje)]));
  const ordenados = [...imoveis].sort((a, b) => estados.get(a.id)!.ordem - estados.get(b.id)!.ordem || a.apelido.localeCompare(b.apelido));
  const contagem = { alugados: 0, livres: 0, atraso: 0 };
  for (const e of estados.values()) {
    if (e.vago) contagem.livres++;
    else contagem.alugados++;
    if (e.nivel === 'critico') contagem.atraso++;
  }
  const mostrar = limite && ordenados.length > limite ? ordenados.slice(0, limite) : ordenados;
  return (
    <div className="quadro">
      <ul className="quadro__ganchos">
        {mostrar.map((im) => (
          <Etiqueta key={im.id} db={db} imovel={im} hoje={hoje} estado={estados.get(im.id)} />
        ))}
      </ul>
      {mostrar.length < ordenados.length && (
        <Link to="/imoveis?v=quadro" className="quadro__mais">
          Ver as {ordenados.length} chaves
        </Link>
      )}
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
