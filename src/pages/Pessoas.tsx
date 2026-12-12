import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useDb } from '../data/store';
import { contratoAtivo, imovel, parcelasEmAtraso } from '../data/selectors';
import type { Papel } from '../data/types';
import { hoje } from '../lib/dates';
import { contem } from '../lib/format';
import { documentoProtegido } from '../lib/br';
import { useAcoes } from '../components/Acoes';
import { Icone } from '../components/Icone';
import { Cabecalho, Carimbo, Vazio } from '../components/ui';

const ABAS: [Papel, string][] = [
  ['inquilino', 'Inquilinos'],
  ['proprietario', 'Proprietários'],
  ['fiador', 'Fiadores'],
];

export function Pessoas() {
  const db = useDb();
  const hj = hoje();
  const { abrir } = useAcoes();
  const [params, setParams] = useSearchParams();
  const papel = (params.get('p') as Papel) || 'inquilino';
  const [busca, setBusca] = useState('');
  const devedores = useMemo(() => new Set(parcelasEmAtraso(db, hj).map((l) => l.contrato.inquilinoId)), [db, hj]);

  const lista = db.pessoas
    .filter((p) => p.papeis.includes(papel))
    .filter((p) => !busca || contem(p.nome, busca) || contem(p.documento, busca.replace(/\D/g, '') || busca) || contem(p.telefone, busca) || contem(p.codigo, busca))
    .sort((a, b) => a.nome.localeCompare(b.nome));

  const rotuloNovo = papel === 'inquilino' ? 'Novo inquilino' : papel === 'proprietario' ? 'Novo proprietário' : 'Novo fiador';

  return (
    <div className="pagina">
      <Cabecalho
        titulo="Pessoas"
        sobre="Cada inquilino tem a própria pasta, com os documentos digitalizados."
        acoes={
          <button type="button" className="btn btn--primario" onClick={() => abrir({ tipo: 'pessoa', papel })}>
            <Icone nome="mais" /> {rotuloNovo}
          </button>
        }
      />
      <div className="barra-filtros">
        <div className="abas" role="tablist">
          {ABAS.map(([k, r]) => (
            <button key={k} type="button" role="tab" aria-selected={papel === k} onClick={() => setParams(k === 'inquilino' ? {} : { p: k })}>
              {r}
              <span className="contagem">{db.pessoas.filter((p) => p.papeis.includes(k)).length}</span>
            </button>
          ))}
        </div>
        <label className="busca">
          <Icone nome="busca" />
          <input className="entrada" type="search" placeholder="Nome, CPF, telefone" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar pessoa" />
        </label>
      </div>

      {lista.length === 0 ? (
        <Vazio titulo={busca ? 'Ninguém encontrado' : 'Ninguém cadastrado aqui ainda'} icone="pessoas" acoes={!busca && <button type="button" className="btn btn--secundario" onClick={() => abrir({ tipo: 'pessoa', papel })}>{rotuloNovo}</button>} />
      ) : (
        <ul className="linhas lista-pessoas">
          {lista.map((p) => {
            const contratos = db.contratos.filter((c) => (papel === 'inquilino' ? c.inquilinoId === p.id : c.fiadorIds.includes(p.id)) && contratoAtivo(c, hj));
            const imoveisDono = db.imoveis.filter((i) => i.proprietarioId === p.id);
            const nDocs = db.documentos.filter((d) => d.pessoaId === p.id || (d.contratoId && db.contratos.some((c) => c.id === d.contratoId && c.inquilinoId === p.id))).length;
            return (
              <li key={p.id}>
                <Link to={`/pessoas/${p.id}`} className="linha-pessoa">
                  <span className="linha-pessoa__nome">
                    <strong>{p.nome}</strong>
                    <span className="mudo">
                      {p.documento ? documentoProtegido(p.documento) : 'Sem CPF/CNPJ'}
                      {p.whatsapp || p.telefone ? `, ${p.whatsapp || p.telefone}` : ''}
                    </span>
                  </span>
                  <span className="linha-pessoa__onde mudo">
                    {papel === 'proprietario'
                      ? imoveisDono.length === 1
                        ? '1 imóvel'
                        : `${imoveisDono.length} imóveis`
                      : contratos.map((c) => imovel(db, c.imovelId)?.apelido).filter(Boolean).join(', ') || 'Sem contrato ativo'}
                  </span>
                  <span className="linha-pessoa__docs mudo">
                    <Icone nome="pasta" tam={16} /> {nDocs}
                  </span>
                  <span className="linha-pessoa__sit">{papel === 'inquilino' && devedores.has(p.id) && <Carimbo nivel="critico">Em atraso</Carimbo>}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
