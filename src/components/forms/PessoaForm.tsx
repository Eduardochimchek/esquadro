import { useState, type FormEvent } from 'react';
import { Camada } from '../Camada';
import { Campo, CampoDinheiro, CampoPct } from '../ui';
import { useAvisos } from '../Avisos';
import { getDb } from '../../data/store';
import { salvarPessoa } from '../../data/actions';
import { codigoSugerido } from '../../data/selectors';
import type { Endereco, Id, Papel, Pessoa } from '../../data/types';
import { mascaraCep, mascaraDocumento, mascaraTelefone, normalizarDocumento, UFS } from '../../lib/br';
import { consultarCep, consultarCnpj } from '../../services/brasilapi';
import { MODELO } from '../../planilha/modelo';
import { Icone } from '../Icone';

const PREFIXO: Record<Papel, string> = { proprietario: 'PRO', inquilino: 'INQ', fiador: 'FIA' };
const ROTULO_PAPEL: Record<Papel, string> = { proprietario: 'Proprietário', inquilino: 'Inquilino', fiador: 'Fiador' };

export function PessoaForm({ id, papel, aoSalvar, aoFechar }: { id?: Id; papel?: Papel; aoSalvar?: (id: Id) => void; aoFechar: () => void }) {
  const { avisar, erro } = useAvisos();
  const existente = id ? getDb().pessoas.find((p) => p.id === id) : undefined;
  const [p, setP] = useState<Partial<Pessoa>>(
    () =>
      existente ?? {
        papeis: papel ? [papel] : ['inquilino'],
        tipo: 'PF',
        nacionalidade: 'brasileira',
        codigo: codigoSugerido(getDb().pessoas, PREFIXO[papel ?? 'inquilino']),
      },
  );
  const [buscando, setBuscando] = useState(false);
  const set = <K extends keyof Pessoa>(k: K, v: Pessoa[K] | undefined) => setP((x) => ({ ...x, [k]: v }));
  const setEnd = (k: keyof Endereco, v: string) => setP((x) => ({ ...x, endereco: { ...x.endereco, [k]: v } }));
  const setBanco = (k: string, v: string) => setP((x) => ({ ...x, banco: { ...x.banco, [k]: v } }));
  const papeis = p.papeis ?? [];
  const tem = (x: Papel) => papeis.includes(x);

  const alternarPapel = (x: Papel) => set('papeis', tem(x) ? papeis.filter((y) => y !== x) : [...papeis, x]);

  async function buscarCep(cep: string) {
    if (cep.replace(/\D/g, '').length !== 8) return;
    try {
      const r = await consultarCep(cep);
      setP((x) => ({ ...x, endereco: { ...x.endereco, cep, logradouro: x.endereco?.logradouro || r.rua, bairro: x.endereco?.bairro || r.bairro, cidade: r.cidade, uf: r.uf } }));
    } catch {
      /* CEP não achado: segue digitando */
    }
  }

  async function buscarCnpj() {
    setBuscando(true);
    try {
      const r = await consultarCnpj(p.documento ?? '');
      setP((x) => ({ ...x, nome: x.nome || r.razaoSocial, email: x.email || r.email, telefone: x.telefone || r.telefone, endereco: { ...x.endereco, cep: r.cep, cidade: r.cidade, uf: r.uf } }));
      avisar(`Achei: ${r.razaoSocial}${r.situacao ? ` (${r.situacao.toLowerCase()})` : ''}`);
    } catch (e) {
      erro(e);
    } finally {
      setBuscando(false);
    }
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    try {
      const salvo = salvarPessoa({ ...(p as Pessoa), id: existente?.id, documento: p.documento ? normalizarDocumento(p.documento) : undefined });
      avisar(existente ? 'Cadastro atualizado' : `${salvo.nome} cadastrado`);
      aoFechar();
      aoSalvar?.(salvo.id);
    } catch (e2) {
      erro(e2);
    }
  }

  const pj = p.tipo === 'PJ';
  const doc = normalizarDocumento(p.documento ?? '');

  return (
    <Camada
      aberta
      aoFechar={aoFechar}
      tipo="gaveta"
      sobretitulo={existente ? 'Cadastro' : 'Novo cadastro'}
      titulo={existente?.nome ?? (papel ? `Novo ${ROTULO_PAPEL[papel].toLowerCase()}` : 'Nova pessoa')}
      rodape={
        <>
          <button type="button" className="btn btn--secundario" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="submit" form="form-pessoa" className="btn btn--primario">
            {existente ? 'Salvar' : 'Cadastrar'}
          </button>
        </>
      }
    >
      <form id="form-pessoa" onSubmit={enviar}>
        <fieldset className="secao">
          <legend>Quem é</legend>
          <div className="opcoes" style={{ marginBottom: 14 }}>
            {(['proprietario', 'inquilino', 'fiador'] as Papel[]).map((x) => (
              <label key={x} className="opcao">
                <input type="checkbox" checked={tem(x)} onChange={() => alternarPapel(x)} />
                {ROTULO_PAPEL[x]}
              </label>
            ))}
          </div>
          <div className="grade">
            <Campo rotulo="Pessoa">
              <select value={p.tipo} onChange={(e) => set('tipo', e.target.value as 'PF' | 'PJ')}>
                <option value="PF">Física (CPF)</option>
                <option value="PJ">Jurídica (CNPJ)</option>
              </select>
            </Campo>
            <Campo rotulo={pj ? 'CNPJ' : 'CPF'}>
              <span style={{ display: 'flex', gap: 6 }}>
                <input value={p.documento ? mascaraDocumento(p.documento) : ''} onChange={(e) => set('documento', e.target.value)} inputMode={pj ? 'text' : 'numeric'} autoComplete="off" />
                {pj && doc.length === 14 && (
                  <button type="button" className="btn btn--secundario" onClick={buscarCnpj} disabled={buscando} title="Buscar dados na Receita">
                    <Icone nome="busca" />
                  </button>
                )}
              </span>
            </Campo>
            <Campo rotulo={pj ? 'Razão social' : 'Nome completo'} className="inteiro">
              <input value={p.nome ?? ''} onChange={(e) => set('nome', e.target.value)} required autoFocus={!existente} />
            </Campo>
            {pj ? (
              <Campo rotulo="Representante que assina" className="inteiro">
                <input value={p.representante ?? ''} onChange={(e) => set('representante', e.target.value)} />
              </Campo>
            ) : (
              <>
                <Campo rotulo="RG">
                  <input value={p.rg ?? ''} onChange={(e) => set('rg', e.target.value)} />
                </Campo>
                <Campo rotulo="Órgão emissor">
                  <input value={p.orgaoEmissor ?? ''} onChange={(e) => set('orgaoEmissor', e.target.value)} placeholder="SSP/RS" />
                </Campo>
                <Campo rotulo="Nascimento">
                  <input type="date" value={p.nascimento ?? ''} onChange={(e) => set('nascimento', e.target.value || undefined)} />
                </Campo>
                <Campo rotulo="Estado civil">
                  <select value={p.estadoCivil ?? ''} onChange={(e) => set('estadoCivil', e.target.value || undefined)}>
                    <option value="">-</option>
                    {MODELO.listas.estadoCivil.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </Campo>
                <Campo rotulo="Profissão">
                  <input value={p.profissao ?? ''} onChange={(e) => set('profissao', e.target.value)} />
                </Campo>
                <Campo rotulo="Nacionalidade">
                  <input value={p.nacionalidade ?? ''} onChange={(e) => set('nacionalidade', e.target.value)} />
                </Campo>
              </>
            )}
          </div>
        </fieldset>

        <fieldset className="secao">
          <legend>Contato</legend>
          <div className="grade">
            <Campo rotulo="Telefone">
              <input value={p.telefone ?? ''} onChange={(e) => set('telefone', mascaraTelefone(e.target.value))} inputMode="tel" />
            </Campo>
            <Campo rotulo="WhatsApp" dica="Se for outro número">
              <input value={p.whatsapp ?? ''} onChange={(e) => set('whatsapp', mascaraTelefone(e.target.value))} inputMode="tel" />
            </Campo>
            <Campo rotulo="E-mail" className="inteiro">
              <input type="email" value={p.email ?? ''} onChange={(e) => set('email', e.target.value)} />
            </Campo>
          </div>
        </fieldset>

        <fieldset className="secao">
          <legend>Endereço{tem('inquilino') && !tem('proprietario') ? ' (se diferente do imóvel alugado)' : ''}</legend>
          <div className="grade grade--3 manter-2">
            <Campo rotulo="CEP">
              <input
                value={p.endereco?.cep ?? ''}
                inputMode="numeric"
                onChange={(e) => {
                  const cep = mascaraCep(e.target.value);
                  setEnd('cep', cep);
                  buscarCep(cep);
                }}
              />
            </Campo>
            <Campo rotulo="Cidade">
              <input value={p.endereco?.cidade ?? ''} onChange={(e) => setEnd('cidade', e.target.value)} />
            </Campo>
            <Campo rotulo="UF">
              <select value={p.endereco?.uf ?? ''} onChange={(e) => setEnd('uf', e.target.value)}>
                <option value="">-</option>
                {UFS.map((u) => (
                  <option key={u.sigla}>{u.sigla}</option>
                ))}
              </select>
            </Campo>
          </div>
          <div className="grade" style={{ marginTop: 14 }}>
            <Campo rotulo="Rua ou avenida" className="inteiro">
              <input value={p.endereco?.logradouro ?? ''} onChange={(e) => setEnd('logradouro', e.target.value)} />
            </Campo>
            <Campo rotulo="Número">
              <input value={p.endereco?.numero ?? ''} onChange={(e) => setEnd('numero', e.target.value)} />
            </Campo>
            <Campo rotulo="Complemento">
              <input value={p.endereco?.complemento ?? ''} onChange={(e) => setEnd('complemento', e.target.value)} />
            </Campo>
            <Campo rotulo="Bairro" className="inteiro">
              <input value={p.endereco?.bairro ?? ''} onChange={(e) => setEnd('bairro', e.target.value)} />
            </Campo>
          </div>
        </fieldset>

        {(tem('inquilino') || tem('fiador')) && (
          <fieldset className="secao">
            <legend>Renda e família</legend>
            <div className="grade">
              <Campo rotulo="Renda mensal">
                <CampoDinheiro valor={p.renda} aoMudar={(v) => set('renda', v)} />
              </Campo>
              <Campo rotulo="Onde trabalha">
                <input value={p.empregador ?? ''} onChange={(e) => set('empregador', e.target.value)} />
              </Campo>
              <Campo rotulo="Cônjuge">
                <input value={p.conjugeNome ?? ''} onChange={(e) => set('conjugeNome', e.target.value)} />
              </Campo>
              <Campo rotulo="CPF do cônjuge">
                <input value={p.conjugeCpf ? mascaraDocumento(p.conjugeCpf) : ''} onChange={(e) => set('conjugeCpf', normalizarDocumento(e.target.value))} inputMode="numeric" />
              </Campo>
              {tem('inquilino') && (
                <>
                  <Campo rotulo="Contato de emergência">
                    <input value={p.emergenciaNome ?? ''} onChange={(e) => set('emergenciaNome', e.target.value)} />
                  </Campo>
                  <Campo rotulo="Telefone de emergência">
                    <input value={p.emergenciaTelefone ?? ''} onChange={(e) => set('emergenciaTelefone', mascaraTelefone(e.target.value))} inputMode="tel" />
                  </Campo>
                </>
              )}
              {tem('fiador') && (
                <Campo rotulo="Imóvel dado em garantia" dica="Matrícula e cartório" className="inteiro">
                  <input value={p.imovelGarantia ?? ''} onChange={(e) => set('imovelGarantia', e.target.value)} />
                </Campo>
              )}
            </div>
          </fieldset>
        )}

        {tem('proprietario') && (
          <fieldset className="secao">
            <legend>{getDb().empresa.imoveisProprios ? 'Conta do proprietário' : 'Repasse do aluguel'}</legend>
            <div className="grade">
              <Campo rotulo="Banco">
                <input value={p.banco?.banco ?? ''} onChange={(e) => setBanco('banco', e.target.value)} />
              </Campo>
              <Campo rotulo="Agência e conta">
                <span style={{ display: 'flex', gap: 6 }}>
                  <input value={p.banco?.agencia ?? ''} onChange={(e) => setBanco('agencia', e.target.value)} placeholder="Agência" style={{ width: '40%' }} />
                  <input value={p.banco?.conta ?? ''} onChange={(e) => setBanco('conta', e.target.value)} placeholder="Conta" />
                </span>
              </Campo>
              <Campo rotulo="Chave PIX">
                <input value={p.banco?.pix ?? ''} onChange={(e) => setBanco('pix', e.target.value)} />
              </Campo>
              {!getDb().empresa.imoveisProprios && (
                <Campo rotulo="Taxa de administração" dica={`Em branco: ${getDb().empresa.taxaAdmPadrao / 100}% (padrão do escritório)`}>
                  <CampoPct valor={p.taxaAdministracao} aoMudar={(v) => set('taxaAdministracao', v)} />
                </Campo>
              )}
            </div>
          </fieldset>
        )}

        <fieldset className="secao">
          <legend>Outros</legend>
          <div className="grade">
            <Campo rotulo="Código" dica="Liga com a planilha">
              <input value={p.codigo ?? ''} onChange={(e) => set('codigo', e.target.value.toUpperCase())} />
            </Campo>
            <Campo rotulo="Observações" className="inteiro">
              <textarea value={p.obs ?? ''} onChange={(e) => set('obs', e.target.value)} />
            </Campo>
          </div>
        </fieldset>
      </form>
    </Camada>
  );
}
