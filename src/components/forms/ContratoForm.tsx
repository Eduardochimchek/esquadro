import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Camada } from '../Camada';
import { Campo, CampoDinheiro, CampoPct } from '../ui';
import { useAvisos } from '../Avisos';
import { useAcoes } from '../Acoes';
import { getDb, useDb } from '../../data/store';
import { salvarContrato, type ContratoEntrada } from '../../data/actions';
import { codigoSugerido, encargosVigentes, contratoAtualDoImovel, fimDoPrazo, pctTexto, primeiroVencimentoPadrao, taxaDoContrato } from '../../data/selectors';
import { INDICES, type Contrato, type Garantia, type Id } from '../../data/types';
import { addMeses, addMesesChave, dataBR, hoje, mesChave, mesLongo } from '../../lib/dates';
import { parseInteiro } from '../../lib/numeros';
import { uid } from '../../lib/util';
import { Icone } from '../Icone';

const GARANTIAS: [Garantia, string][] = [
  ['fiador', 'Fiador'],
  ['caucao', 'Caução (depósito)'],
  ['seguro-fianca', 'Seguro fiança'],
  ['titulo', 'Título de capitalização'],
  ['fianca-bancaria', 'Fiança bancária'],
  ['nenhuma', 'Sem garantia'],
];

export function ContratoForm({ id, imovelId, inquilinoId, aoFechar }: { id?: Id; imovelId?: Id; inquilinoId?: Id; aoFechar: () => void }) {
  const db = useDb();
  const { avisar, erro } = useAvisos();
  const { abrir } = useAcoes();
  const navegar = useNavigate();
  const existente = id ? getDb().contratos.find((c) => c.id === id) : undefined;
  const emp = db.empresa;
  const [c, setC] = useState<Partial<Contrato>>(() => {
    // no formulário, só os encargos que valem hoje (os trocados ficam no histórico do contrato)
    if (existente) return { ...existente, encargos: encargosVigentes(existente) };
    const im = imovelId ? getDb().imoveis.find((i) => i.id === imovelId) : undefined;
    return {
      imovelId,
      inquilinoId,
      fiadorIds: [],
      finalidade: im?.finalidade ?? 'residencial',
      inicio: hoje(),
      prazoMeses: 12,
      aluguel: im?.aluguelPedido,
      diaVencimento: 10,
      indice: 'IGP-M',
      garantia: 'nenhuma',
      multaAtraso: emp.multaPadrao,
      jurosMes: emp.jurosPadrao,
      multaRescisoria: 3,
      encargos: [
        ...(im?.condominio ? [{ id: uid('e'), descricao: 'Condomínio', valor: im.condominio }] : []),
      ],
      codigo: codigoSugerido(getDb().contratos, 'CON'),
    };
  });
  const [fimManual, setFimManual] = useState(!!existente && existente.fim !== fimDoPrazo(existente.inicio, existente.prazoMeses));
  // contrato que começou antes de usar o sistema: até que mês os aluguéis já estão acertados?
  // novo contrato precisa responder (sem resposta, todo mês desde o início viraria atraso)
  const [emDia, setEmDia] = useState<string>(existente ? (existente.emDiaAte ?? '') : 'escolha');
  const [vencManual, setVencManual] = useState(!!existente && existente.primeiroVencimento !== primeiroVencimentoPadrao(existente.inicio, existente.diaVencimento));
  const set = <K extends keyof Contrato>(k: K, v: Contrato[K] | undefined) => setC((x) => ({ ...x, [k]: v }));

  const imoveis = useMemo(
    () =>
      db.imoveis
        .filter((i) => i.id === c.imovelId || i.id === existente?.imovelId || !contratoAtualDoImovel(db, i.id, hoje()))
        .sort((a, b) => a.apelido.localeCompare(b.apelido)),
    [db, c.imovelId, existente],
  );
  const inquilinos = db.pessoas.filter((p) => p.papeis.includes('inquilino') || p.id === c.inquilinoId).sort((a, b) => a.nome.localeCompare(b.nome));
  const fiadores = db.pessoas.filter((p) => p.papeis.includes('fiador') && p.id !== c.inquilinoId).sort((a, b) => a.nome.localeCompare(b.nome));

  const fim = fimManual && c.fim ? c.fim : c.inicio && c.prazoMeses ? fimDoPrazo(c.inicio, c.prazoMeses) : '';
  const primeiro = vencManual && c.primeiroVencimento ? c.primeiroVencimento : c.inicio && c.diaVencimento ? primeiroVencimentoPadrao(c.inicio, c.diaVencimento) : '';
  const contratoAntigo = !!c.inicio && addMeses(c.inicio, 12) <= hoje();
  const mesHoje = mesChave(hoje());
  const temMesesPassados = !!primeiro && mesChave(primeiro) < mesHoje;
  const mesesPassados: string[] = [];
  if (temMesesPassados) for (let m = addMesesChave(mesHoje, -1); m >= mesChave(primeiro) && mesesPassados.length < 600; m = addMesesChave(m, -1)) mesesPassados.push(m);
  const taxaPadrao = c.imovelId ? taxaDoContrato(db, { ...(c as Contrato), taxaAdministracao: undefined }) : emp.taxaAdmPadrao;

  function enviar(e: FormEvent) {
    e.preventDefault();
    try {
      if (temMesesPassados && emDia === 'escolha') throw new Error('Diga até que mês os aluguéis já estão acertados (ou escolha cobrar desde o primeiro).');
      const entrada: ContratoEntrada = {
        ...(c as Contrato),
        id: existente?.id,
        fim,
        primeiroVencimento: primeiro,
        emDiaAte: temMesesPassados && emDia && emDia !== 'escolha' && emDia >= mesChave(primeiro) ? emDia : undefined,
        encargos: (c.encargos ?? []).filter((x) => x.descricao.trim() && x.valor),
      };
      const salvo = salvarContrato(entrada);
      avisar(existente ? 'Contrato atualizado' : 'Contrato registrado. Guarde o contrato assinado na pasta.');
      aoFechar();
      if (!existente) navegar(`/contratos/${salvo.id}`);
    } catch (e2) {
      erro(e2);
    }
  }

  const encargos = c.encargos ?? [];

  return (
    <Camada
      aberta
      aoFechar={aoFechar}
      tipo="gaveta"
      largo
      sobretitulo={existente ? 'Contrato de locação' : 'Novo contrato'}
      titulo={existente ? 'Alterar contrato' : 'Registrar contrato de locação'}
      rodape={
        <>
          <button type="button" className="btn btn--secundario" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="submit" form="form-contrato" className="btn btn--primario">
            {existente ? 'Salvar' : 'Registrar contrato'}
          </button>
        </>
      }
    >
      <form id="form-contrato" onSubmit={enviar}>
        <fieldset className="secao">
          <legend>Partes</legend>
          <div className="grade">
            <Campo rotulo="Imóvel" className="inteiro">
              <span style={{ display: 'flex', gap: 6 }}>
                <select value={c.imovelId ?? ''} onChange={(e) => set('imovelId', e.target.value || undefined)} required>
                  <option value="">Escolha o imóvel</option>
                  {imoveis.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.apelido}
                      {i.codigo ? ` (${i.codigo})` : ''}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn btn--secundario" onClick={() => abrir({ tipo: 'imovel', aoSalvar: (iid) => set('imovelId', iid) })}>
                  Novo
                </button>
              </span>
            </Campo>
            <Campo rotulo="Inquilino" className="inteiro">
              <span style={{ display: 'flex', gap: 6 }}>
                <select value={c.inquilinoId ?? ''} onChange={(e) => set('inquilinoId', e.target.value || undefined)} required>
                  <option value="">Escolha o inquilino</option>
                  {inquilinos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn btn--secundario" onClick={() => abrir({ tipo: 'pessoa', papel: 'inquilino', aoSalvar: (pid) => set('inquilinoId', pid) })}>
                  Novo
                </button>
              </span>
            </Campo>
            <Campo rotulo="Finalidade">
              <select value={c.finalidade} onChange={(e) => set('finalidade', e.target.value as Contrato['finalidade'])}>
                <option value="residencial">Residencial</option>
                <option value="comercial">Comercial</option>
                <option value="temporada">Temporada (até 90 dias)</option>
              </select>
            </Campo>
            <Campo rotulo="Código" dica="Liga com a planilha">
              <input value={c.codigo ?? ''} onChange={(e) => set('codigo', e.target.value.toUpperCase())} />
            </Campo>
          </div>
        </fieldset>

        <fieldset className="secao">
          <legend>Prazo</legend>
          <div className="grade grade--3">
            <Campo rotulo="Início">
              <input type="date" value={c.inicio ?? ''} onChange={(e) => set('inicio', e.target.value)} required />
            </Campo>
            <Campo rotulo="Prazo em meses">
              <input inputMode="numeric" value={c.prazoMeses ?? ''} onChange={(e) => set('prazoMeses', parseInteiro(e.target.value))} required list="prazos" />
              <datalist id="prazos">
                <option value="12" />
                <option value="24" />
                <option value="30" />
                <option value="36" />
                <option value="60" />
              </datalist>
            </Campo>
            <Campo rotulo="Término" dica={fimManual ? 'Digitado' : 'Calculado pelo prazo'}>
              <input
                type="date"
                value={fim}
                onChange={(e) => {
                  setFimManual(true);
                  set('fim', e.target.value);
                }}
              />
            </Campo>
          </div>
          {c.finalidade === 'residencial' && (c.prazoMeses ?? 0) < 30 && (
            <p className="nota" style={{ marginTop: 12 }}>
              Residencial com menos de 30 meses: no fim do prazo o dono só retoma o imóvel nos casos do art. 47 da Lei do Inquilinato. Com 30 meses ou mais, pode pedir de volta sem motivo.
            </p>
          )}
        </fieldset>

        <fieldset className="secao">
          <legend>Valores</legend>
          <div className="grade grade--3">
            <Campo rotulo="Aluguel">
              <CampoDinheiro valor={c.aluguel} aoMudar={(v) => set('aluguel', v)} obrigatorio />
            </Campo>
            <Campo rotulo="Dia do vencimento">
              <input inputMode="numeric" value={c.diaVencimento ?? ''} onChange={(e) => set('diaVencimento', parseInteiro(e.target.value))} required />
            </Campo>
            <Campo rotulo="Primeiro vencimento" dica={vencManual ? 'Digitado' : 'No mês seguinte ao início'}>
              <input
                type="date"
                value={primeiro}
                onChange={(e) => {
                  setVencManual(true);
                  set('primeiroVencimento', e.target.value);
                }}
              />
            </Campo>
            {temMesesPassados && (
              <Campo rotulo="Aluguéis já acertados" dica="Antes de usar o Esquadro. Os meses acertados não entram como atraso nem repasse." className="inteiro">
                <select value={emDia} onChange={(e) => setEmDia(e.target.value)}>
                  {emDia === 'escolha' && <option value="escolha">Escolha: o contrato começou antes de hoje</option>}
                  {mesesPassados.map((m) => (
                    <option key={m} value={m}>
                      Pagos até {mesLongo(m)}
                    </option>
                  ))}
                  <option value="">Nenhum: cobrar desde o 1º aluguel ({mesLongo(mesChave(primeiro))})</option>
                </select>
              </Campo>
            )}
          </div>
          <div style={{ marginTop: 16 }}>
            <span className="rotulo-campo">Cobrado junto todo mês{!emp.imoveisProprios && ' (repassa sem taxa)'}</span>
            {encargos.map((x, i) => (
              <div key={x.id} className="linha-encargo">
                <input
                  aria-label="Descrição"
                  value={x.descricao}
                  placeholder="Condomínio, IPTU..."
                  onChange={(e) => set('encargos', encargos.map((y, j) => (j === i ? { ...y, descricao: e.target.value } : y)))}
                />
                <CampoDinheiro valor={x.valor} aoMudar={(v) => set('encargos', encargos.map((y, j) => (j === i ? { ...y, valor: v ?? 0 } : y)))} />
                <button type="button" className="btn btn--fantasma btn--icone" aria-label="Tirar" onClick={() => set('encargos', encargos.filter((_, j) => j !== i))}>
                  <Icone nome="fechar" />
                </button>
              </div>
            ))}
            <button type="button" className="btn btn--fantasma btn--p" onClick={() => set('encargos', [...encargos, { id: uid('e'), descricao: encargos.length ? 'IPTU' : 'Condomínio', valor: 0 }])}>
              <Icone nome="mais" tam={16} /> Condomínio, IPTU ou outra cobrança fixa
            </button>
          </div>
        </fieldset>

        <fieldset className="secao">
          <legend>Reajuste, multa e juros</legend>
          <div className="grade grade--3">
            <Campo rotulo="Índice de reajuste" dica="Anual, no aniversário">
              <select value={c.indice} onChange={(e) => set('indice', e.target.value as Contrato['indice'])}>
                {INDICES.map((i) => (
                  <option key={i}>{i}</option>
                ))}
              </select>
            </Campo>
            <Campo rotulo="Multa por atraso">
              <CampoPct valor={c.multaAtraso} aoMudar={(v) => set('multaAtraso', v ?? 0)} />
            </Campo>
            <Campo rotulo="Juros ao mês">
              <CampoPct valor={c.jurosMes} aoMudar={(v) => set('jurosMes', v ?? 0)} />
            </Campo>
            <Campo rotulo="Multa por sair antes" dica="Em aluguéis; cobra proporcional ao que falta">
              <input inputMode="decimal" value={c.multaRescisoria ?? ''} onChange={(e) => set('multaRescisoria', Number(e.target.value.replace(',', '.')) || 0)} />
            </Campo>
            {!emp.imoveisProprios && (
              <Campo rotulo="Taxa de administração" dica={`Em branco: ${pctTexto(taxaPadrao)}`}>
                <CampoPct valor={c.taxaAdministracao} aoMudar={(v) => set('taxaAdministracao', v)} />
              </Campo>
            )}
            {contratoAntigo && (
              <Campo rotulo="Último reajuste feito" dica="Antes de usar o sistema (mês)">
                <input type="month" value={c.reajusteBase ?? ''} onChange={(e) => set('reajusteBase', e.target.value || undefined)} max={mesChave(hoje())} />
              </Campo>
            )}
          </div>
        </fieldset>

        <fieldset className="secao">
          <legend>Garantia</legend>
          <div className="opcoes" style={{ marginBottom: 14 }}>
            {GARANTIAS.map(([g, rot]) => (
              <label key={g} className="opcao">
                <input type="radio" name="garantia" checked={c.garantia === g} onChange={() => set('garantia', g)} />
                {rot}
              </label>
            ))}
          </div>
          <p className="nota" style={{ marginBottom: 14 }}>
            A lei permite uma garantia só por contrato. Caução em dinheiro: até 3 aluguéis.
          </p>
          {c.garantia === 'fiador' ? (
            <div className="grade">
              <Campo rotulo="Fiador" className="inteiro">
                <span style={{ display: 'flex', gap: 6 }}>
                  <select
                    value=""
                    onChange={(e) => e.target.value && set('fiadorIds', [...(c.fiadorIds ?? []), e.target.value])}
                  >
                    <option value="">{c.fiadorIds?.length ? 'Adicionar outro fiador' : 'Escolha o fiador'}</option>
                    {fiadores
                      .filter((f) => !c.fiadorIds?.includes(f.id))
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.nome}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn--secundario"
                    onClick={() => abrir({ tipo: 'pessoa', papel: 'fiador', aoSalvar: (pid) => setC((x) => ({ ...x, fiadorIds: [...(x.fiadorIds ?? []), pid] })) })}
                  >
                    Novo
                  </button>
                </span>
              </Campo>
              {(c.fiadorIds ?? []).map((fid) => (
                <div key={fid} className="fiador-escolhido inteiro">
                  <Icone nome="pessoa" />
                  <span>{db.pessoas.find((p) => p.id === fid)?.nome}</span>
                  <button type="button" className="btn btn--fantasma btn--p" onClick={() => set('fiadorIds', c.fiadorIds!.filter((x) => x !== fid))}>
                    Tirar
                  </button>
                </div>
              ))}
            </div>
          ) : c.garantia !== 'nenhuma' ? (
            <div className="grade grade--3">
              <Campo rotulo={c.garantia === 'caucao' ? 'Valor depositado' : 'Valor coberto'}>
                <CampoDinheiro valor={c.garantiaValor} aoMudar={(v) => set('garantiaValor', v)} />
              </Campo>
              <Campo rotulo={c.garantia === 'caucao' ? 'Onde está depositado' : 'Seguradora, banco, apólice'}>
                <input value={c.garantiaDetalhe ?? ''} onChange={(e) => set('garantiaDetalhe', e.target.value)} />
              </Campo>
              <Campo rotulo="Vale até">
                <input type="date" value={c.garantiaVence ?? ''} onChange={(e) => set('garantiaVence', e.target.value || undefined)} />
              </Campo>
            </div>
          ) : null}
          <div className="grade" style={{ marginTop: 14 }}>
            <Campo rotulo="Seguro incêndio vale até" dica="Obrigatório pela lei; avisamos 30 dias antes">
              <input type="date" value={c.seguroIncendioVence ?? ''} onChange={(e) => set('seguroIncendioVence', e.target.value || undefined)} />
            </Campo>
          </div>
        </fieldset>

        <fieldset className="secao">
          <legend>Observações</legend>
          <Campo rotulo="Combinados que não estão nos campos acima">
            <textarea value={c.obs ?? ''} onChange={(e) => set('obs', e.target.value)} />
          </Campo>
        </fieldset>

        {fim && c.inicio && (
          <p className="nota">
            Contrato de {dataBR(c.inicio)} a {dataBR(fim)}. Primeiro aluguel vence em {dataBR(primeiro)}.
          </p>
        )}
      </form>
    </Camada>
  );
}
