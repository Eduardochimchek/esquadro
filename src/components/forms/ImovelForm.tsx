import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Camada } from '../Camada';
import { Campo, CampoDinheiro } from '../ui';
import { useAvisos } from '../Avisos';
import { useAcoes } from '../Acoes';
import { getDb, useDb } from '../../data/store';
import { salvarImovel } from '../../data/actions';
import { codigoSugerido } from '../../data/selectors';
import type { Endereco, Id, Imovel } from '../../data/types';
import { mascaraCep, UFS } from '../../lib/br';
import { parseDecimal, parseInteiro } from '../../lib/numeros';
import { consultarCep } from '../../services/brasilapi';
import { MODELO } from '../../planilha/modelo';

export function ImovelForm({ id, proprietarioId, aoSalvar, aoFechar }: { id?: Id; proprietarioId?: Id; aoSalvar?: (id: Id) => void; aoFechar: () => void }) {
  const db = useDb();
  const { avisar, erro } = useAvisos();
  const { abrir } = useAcoes();
  const navegar = useNavigate();
  const existente = id ? getDb().imoveis.find((i) => i.id === id) : undefined;
  const donos = db.pessoas.filter((p) => p.papeis.includes('proprietario')).sort((a, b) => a.nome.localeCompare(b.nome));
  const [im, setIm] = useState<Partial<Imovel>>(
    () =>
      existente ?? {
        tipo: 'Casa',
        finalidade: 'residencial',
        proprietarioId: proprietarioId ?? (donos.length === 1 ? donos[0].id : undefined),
        endereco: { uf: getDb().empresa.uf },
        codigo: codigoSugerido(getDb().imoveis, 'IMO'),
      },
  );
  const set = <K extends keyof Imovel>(k: K, v: Imovel[K] | undefined) => setIm((x) => ({ ...x, [k]: v }));
  const setEnd = (k: keyof Endereco, v: string) => setIm((x) => ({ ...x, endereco: { ...x.endereco, [k]: v } }));

  async function buscarCep(cep: string) {
    if (cep.replace(/\D/g, '').length !== 8) return;
    try {
      const r = await consultarCep(cep);
      setIm((x) => ({ ...x, endereco: { ...x.endereco, cep, logradouro: x.endereco?.logradouro || r.rua, bairro: x.endereco?.bairro || r.bairro, cidade: r.cidade, uf: r.uf } }));
    } catch {
      /* segue digitando */
    }
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    try {
      const salvo = salvarImovel({ ...(im as Imovel), endereco: im.endereco ?? {}, id: existente?.id });
      avisar(existente ? 'Imóvel atualizado' : 'Imóvel cadastrado. Que tal pôr as fotos?');
      aoFechar();
      if (aoSalvar) aoSalvar(salvo.id);
      else if (!existente) navegar(`/imoveis/${salvo.id}`);
    } catch (e2) {
      erro(e2);
    }
  }

  return (
    <Camada
      aberta
      aoFechar={aoFechar}
      tipo="gaveta"
      sobretitulo={existente ? 'Imóvel' : 'Novo imóvel'}
      titulo={existente?.apelido ?? 'Cadastrar imóvel'}
      rodape={
        <>
          <button type="button" className="btn btn--secundario" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="submit" form="form-imovel" className="btn btn--primario">
            {existente ? 'Salvar' : 'Cadastrar'}
          </button>
        </>
      }
    >
      <form id="form-imovel" onSubmit={enviar}>
        <fieldset className="secao">
          <legend>Identificação</legend>
          <div className="grade">
            <Campo rotulo="Nome curto" dica='Como vocês chamam: "Casa da Rua das Acácias", "Sala 302"' className="inteiro">
              <input value={im.apelido ?? ''} onChange={(e) => set('apelido', e.target.value)} required autoFocus={!existente} />
            </Campo>
            <Campo rotulo="Proprietário" className="inteiro">
              <span style={{ display: 'flex', gap: 6 }}>
                <select value={im.proprietarioId ?? ''} onChange={(e) => set('proprietarioId', e.target.value || undefined)}>
                  <option value="">Escolha</option>
                  {donos.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.nome}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn btn--secundario" onClick={() => abrir({ tipo: 'pessoa', papel: 'proprietario', aoSalvar: (pid) => set('proprietarioId', pid) })}>
                  Novo
                </button>
              </span>
            </Campo>
            <Campo rotulo="Tipo">
              <select value={im.tipo} onChange={(e) => set('tipo', e.target.value)}>
                {MODELO.listas.tipoImovel.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Campo>
            <Campo rotulo="Finalidade">
              <select value={im.finalidade} onChange={(e) => set('finalidade', e.target.value as Imovel['finalidade'])}>
                <option value="residencial">Residencial</option>
                <option value="comercial">Comercial</option>
                <option value="temporada">Temporada</option>
              </select>
            </Campo>
          </div>
        </fieldset>

        <fieldset className="secao">
          <legend>Endereço</legend>
          <div className="grade grade--3 manter-2">
            <Campo rotulo="CEP">
              <input
                value={im.endereco?.cep ?? ''}
                inputMode="numeric"
                onChange={(e) => {
                  const cep = mascaraCep(e.target.value);
                  setEnd('cep', cep);
                  buscarCep(cep);
                }}
              />
            </Campo>
            <Campo rotulo="Cidade">
              <input value={im.endereco?.cidade ?? ''} onChange={(e) => setEnd('cidade', e.target.value)} />
            </Campo>
            <Campo rotulo="UF">
              <select value={im.endereco?.uf ?? ''} onChange={(e) => setEnd('uf', e.target.value)}>
                <option value="">-</option>
                {UFS.map((u) => (
                  <option key={u.sigla}>{u.sigla}</option>
                ))}
              </select>
            </Campo>
          </div>
          <div className="grade" style={{ marginTop: 14 }}>
            <Campo rotulo="Rua ou avenida" className="inteiro">
              <input value={im.endereco?.logradouro ?? ''} onChange={(e) => setEnd('logradouro', e.target.value)} required />
            </Campo>
            <Campo rotulo="Número">
              <input value={im.endereco?.numero ?? ''} onChange={(e) => setEnd('numero', e.target.value)} />
            </Campo>
            <Campo rotulo="Complemento" dica="Apto, bloco, sala">
              <input value={im.endereco?.complemento ?? ''} onChange={(e) => setEnd('complemento', e.target.value)} />
            </Campo>
            <Campo rotulo="Bairro" className="inteiro">
              <input value={im.endereco?.bairro ?? ''} onChange={(e) => setEnd('bairro', e.target.value)} />
            </Campo>
          </div>
        </fieldset>

        <fieldset className="secao">
          <legend>Características</legend>
          <div className="grade grade--4 manter-2">
            <Campo rotulo="Área (m²)">
              <input inputMode="decimal" value={im.areaM2 ?? ''} onChange={(e) => set('areaM2', parseDecimal(e.target.value))} />
            </Campo>
            <Campo rotulo="Quartos">
              <input inputMode="numeric" value={im.quartos ?? ''} onChange={(e) => set('quartos', parseInteiro(e.target.value))} />
            </Campo>
            <Campo rotulo="Banheiros">
              <input inputMode="numeric" value={im.banheiros ?? ''} onChange={(e) => set('banheiros', parseInteiro(e.target.value))} />
            </Campo>
            <Campo rotulo="Vagas">
              <input inputMode="numeric" value={im.vagas ?? ''} onChange={(e) => set('vagas', parseInteiro(e.target.value))} />
            </Campo>
          </div>
          <div className="grade" style={{ marginTop: 14 }}>
            <Campo rotulo="Descrição" dica="Para anúncio: o que o imóvel tem de bom" className="inteiro">
              <textarea value={im.descricao ?? ''} onChange={(e) => set('descricao', e.target.value)} />
            </Campo>
          </div>
        </fieldset>

        <fieldset className="secao">
          <legend>Valores e contas</legend>
          <div className="grade">
            <Campo rotulo="Aluguel pedido" dica="Para quando estiver vago">
              <CampoDinheiro valor={im.aluguelPedido} aoMudar={(v) => set('aluguelPedido', v)} />
            </Campo>
            <Campo rotulo="Condomínio por mês">
              <CampoDinheiro valor={im.condominio} aoMudar={(v) => set('condominio', v)} />
            </Campo>
            <Campo rotulo="IPTU por ano">
              <CampoDinheiro valor={im.iptuAnual} aoMudar={(v) => set('iptuAnual', v)} />
            </Campo>
            <Campo rotulo="Inscrição do IPTU">
              <input value={im.inscricaoIptu ?? ''} onChange={(e) => set('inscricaoIptu', e.target.value)} />
            </Campo>
            <Campo rotulo="Matrícula (registro de imóveis)">
              <input value={im.matricula ?? ''} onChange={(e) => set('matricula', e.target.value)} />
            </Campo>
            <Campo rotulo="Código da água">
              <input value={im.codigoAgua ?? ''} onChange={(e) => set('codigoAgua', e.target.value)} />
            </Campo>
            <Campo rotulo="Código da luz" dica="Instalação ou UC">
              <input value={im.codigoLuz ?? ''} onChange={(e) => set('codigoLuz', e.target.value)} />
            </Campo>
            <Campo rotulo="Quando vago, está">
              <select value={im.indisponivel ?? ''} onChange={(e) => set('indisponivel', e.target.value || undefined)}>
                <option value="">Disponível para alugar</option>
                <option>Em reforma</option>
                <option>Uso do proprietário</option>
              </select>
            </Campo>
          </div>
        </fieldset>

        <fieldset className="secao">
          <legend>Outros</legend>
          <div className="grade">
            <Campo rotulo="Código" dica="Liga com a planilha">
              <input value={im.codigo ?? ''} onChange={(e) => set('codigo', e.target.value.toUpperCase())} />
            </Campo>
            <Campo rotulo="Observações" className="inteiro">
              <textarea value={im.obs ?? ''} onChange={(e) => set('obs', e.target.value)} />
            </Campo>
          </div>
        </fieldset>
      </form>
    </Camada>
  );
}
