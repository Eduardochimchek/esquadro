import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useDb, ultimoBackup } from '../data/store';
import { apagarTudo, carregarExemplo, salvarEmpresa } from '../data/actions';
import { espacoUsado } from '../data/arquivos';
import { gerarCopia, lerCopia, restaurarCopia, type ResumoCopia } from '../data/backup';
import type { Empresa } from '../data/types';
import { UFS, mascaraDocumento, mascaraTelefone } from '../lib/br';
import { chavePix } from '../lib/pix';
import { dataBR, hoje, tempoRelativo } from '../lib/dates';
import { logoParaDataUrl } from '../lib/imagem';
import { useTema, type Tema } from '../lib/tema';
import { baixarArquivo, LIMITE_BACKUP_BYTES, nomeDeArquivo, tamanhoLegivel } from '../lib/util';
import { useAvisos } from '../components/Avisos';
import { useAcoes } from '../components/Acoes';
import { Camada } from '../components/Camada';
import { Icone } from '../components/Icone';
import { Cabecalho, Campo, CampoPct } from '../components/ui';
import { MarcaEsquadro } from '../layout/Shell';

export function Ajustes() {
  const db = useDb();
  const { avisar, erro } = useAvisos();
  const [e, setE] = useState<Empresa>(db.empresa);
  useEffect(() => setE(db.empresa), [db.empresa]);
  const mudar = <K extends keyof Empresa>(k: K, v: Empresa[K]) => setE((x) => ({ ...x, [k]: v }));
  const alterado = JSON.stringify(e) !== JSON.stringify(db.empresa);

  function salvar(ev: FormEvent) {
    ev.preventDefault();
    try {
      if (!e.nome.trim()) throw new Error('Dê um nome ao escritório (aparece no recibo).');
      salvarEmpresa({ ...e, nome: e.nome.trim() });
      avisar('Ajustes salvos');
    } catch (x) {
      erro(x);
    }
  }

  async function trocarLogo(f: File | undefined) {
    if (!f) return;
    try {
      mudar('logo', await logoParaDataUrl(f));
    } catch (x) {
      erro(x);
    }
  }

  return (
    <div className="pagina pagina--estreita">
      <Cabecalho titulo="Ajustes" />

      <form onSubmit={salvar} className="ajustes">
        <fieldset className="secao">
          <legend>Escritório</legend>
          <p className="mudo">Nome e logo aparecem no topo, no recibo e no demonstrativo do proprietário.</p>
          <div className="logo-campo">
            <div className="logo-campo__previa">{e.logo ? <img src={e.logo} alt="Logo do escritório" /> : <MarcaEsquadro tam={56} />}</div>
            <div className="logo-campo__acoes">
              <label className="btn btn--secundario btn--p">
                <Icone nome="foto" /> {e.logo ? 'Trocar logo' : 'Enviar logo'}
                <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="so-leitor" onChange={(x) => trocarLogo(x.target.files?.[0])} />
              </label>
              {e.logo && (
                <button type="button" className="btn btn--fantasma btn--p" onClick={() => mudar('logo', undefined)}>
                  Tirar a logo
                </button>
              )}
              <small className="mudo">Sem logo, fica o nome do escritório.</small>
            </div>
          </div>
          <div className="grade">
            <Campo rotulo="Nome do escritório" className="inteiro">
              <input value={e.nome} onChange={(x) => mudar('nome', x.target.value)} required maxLength={80} />
            </Campo>
            <Campo rotulo="CNPJ ou CPF">
              <input value={e.documento ? mascaraDocumento(e.documento) : ''} onChange={(x) => mudar('documento', x.target.value)} inputMode="text" />
            </Campo>
            <Campo rotulo="CRECI">
              <input value={e.creci ?? ''} onChange={(x) => mudar('creci', x.target.value)} />
            </Campo>
            <Campo rotulo="Telefone">
              <input value={e.telefone ?? ''} onChange={(x) => mudar('telefone', mascaraTelefone(x.target.value))} inputMode="tel" />
            </Campo>
            <Campo rotulo="E-mail">
              <input type="email" value={e.email ?? ''} onChange={(x) => mudar('email', x.target.value)} />
            </Campo>
            <Campo rotulo="Endereço" className="inteiro">
              <input value={e.endereco ?? ''} onChange={(x) => mudar('endereco', x.target.value)} placeholder="Rua, número, sala" />
            </Campo>
            <Campo rotulo="Cidade">
              <input value={e.cidade ?? ''} onChange={(x) => mudar('cidade', x.target.value)} />
            </Campo>
            <Campo rotulo="UF">
              <select value={e.uf ?? ''} onChange={(x) => mudar('uf', x.target.value)}>
                <option value="">-</option>
                {UFS.map((u) => (
                  <option key={u.sigla}>{u.sigla}</option>
                ))}
              </select>
            </Campo>
            <Campo
              rotulo="Chave PIX para receber aluguel"
              dica={
                chavePix(e.pixChave)
                  ? `Chave de ${chavePix(e.pixChave)!.tipo}. Vai na mensagem de cobrança, com o PIX copia e cola já com o valor.`
                  : 'Vai na mensagem de cobrança, com o PIX copia e cola já com o valor.'
              }
              className="inteiro"
            >
              <input value={e.pixChave ?? ''} onChange={(x) => mudar('pixChave', x.target.value)} />
            </Campo>
          </div>
        </fieldset>

        <fieldset className="secao">
          <legend>Padrões dos contratos novos</legend>
          <div className="grade">
            <Campo rotulo="Multa por atraso" dica="Comum: 10% (pode ir a 20% em contrato comercial).">
              <CampoPct valor={e.multaPadrao} aoMudar={(v) => mudar('multaPadrao', v ?? 0)} />
            </Campo>
            <Campo rotulo="Juros ao mês" dica="Comum: 1% ao mês, contado por dia.">
              <CampoPct valor={e.jurosPadrao} aoMudar={(v) => mudar('jurosPadrao', v ?? 0)} />
            </Campo>
            <Campo rotulo="Taxa de administração" dica="Descontada do que vai para o proprietário.">
              <CampoPct valor={e.taxaAdmPadrao} aoMudar={(v) => mudar('taxaAdmPadrao', v ?? 0)} />
            </Campo>
            <Campo rotulo="Avisar o fim do contrato com" dica="dias de antecedência">
              <input type="number" min={15} max={365} value={e.avisoContratoDias} onChange={(x) => mudar('avisoContratoDias', Number(x.target.value) || 90)} />
            </Campo>
            <Campo rotulo="Lembrar do aluguel" dica="dias antes do vencimento">
              <input type="number" min={0} max={30} value={e.avisoAluguelDias} onChange={(x) => mudar('avisoAluguelDias', Math.max(0, Number(x.target.value) || 0))} />
            </Campo>
          </div>
        </fieldset>

        <div className="ajustes__salvar">
          <button type="submit" className="btn btn--primario" disabled={!alterado}>
            <Icone nome="check" /> Salvar
          </button>
        </div>
      </form>

      <Aparencia />
      <Copias />
      <Perigo exemplo={!!db.exemplo} temDados={db.pessoas.length + db.imoveis.length > 0} />
    </div>
  );
}

function Aparencia() {
  const [tema, setTema] = useTema();
  const opcoes: [Tema, string][] = [
    ['sistema', 'Igual ao aparelho'],
    ['claro', 'Claro'],
    ['escuro', 'Escuro'],
  ];
  return (
    <section className="secao">
      <h2 className="secao__titulo">Aparência</h2>
      <div className="opcoes" role="radiogroup" aria-label="Tema">
        {opcoes.map(([v, r]) => (
          <label key={v} className="opcao">
            <input type="radio" name="tema" checked={tema === v} onChange={() => setTema(v)} />
            <span>{r}</span>
          </label>
        ))}
      </div>
    </section>
  );
}

function Copias() {
  const db = useDb();
  const { avisar, erro } = useAvisos();
  const navegar = useNavigate();
  const [espaco, setEspaco] = useState<{ usado: number; total: number } | null>(null);
  const [gerando, setGerando] = useState(false);
  const [restaurando, setRestaurando] = useState<{ resumo: ResumoCopia; restaurar: () => Promise<void> } | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const ultimo = ultimoBackup();

  useEffect(() => {
    void espacoUsado().then(setEspaco);
  }, [db.documentos.length]);

  async function baixar() {
    setGerando(true);
    try {
      const blob = await gerarCopia();
      baixarArquivo(`copia-esquadro-${nomeDeArquivo(db.empresa.nome || 'escritorio')}-${hoje()}.json`, blob, 'application/json');
      avisar('Cópia baixada. Guarde num pendrive ou no Google Drive.');
    } catch (x) {
      erro(x);
    } finally {
      setGerando(false);
    }
  }

  async function escolher(f: File | undefined) {
    if (entrada.current) entrada.current.value = '';
    if (!f) return;
    if (f.size > LIMITE_BACKUP_BYTES) {
      erro(new Error('Arquivo grande demais.'));
      return;
    }
    try {
      const { copia, resumo } = await lerCopia(f);
      setRestaurando({ resumo, restaurar: () => restaurarCopia(copia) });
    } catch (x) {
      erro(x);
    }
  }

  return (
    <section className="secao">
      <h2 className="secao__titulo">Cópia de segurança</h2>
      <p>
        Tudo fica guardado <strong>neste navegador, neste computador</strong>. Baixe uma cópia toda semana: ela leva o cadastro, os contratos digitalizados e as fotos. Com ela dá para abrir tudo em outro computador.
      </p>
      <p className="mudo">
        {ultimo ? `Última cópia ${tempoRelativo(ultimo)}.` : 'Nenhuma cópia baixada ainda.'}
        {espaco && ` Em uso: ${tamanhoLegivel(espaco.usado)}.`}
      </p>
      <div className="linha-botoes">
        <button type="button" className="btn btn--primario" onClick={baixar} disabled={gerando}>
          <Icone nome="baixar" /> {gerando ? 'Preparando...' : 'Baixar cópia'}
        </button>
        <label className="btn btn--secundario">
          <Icone nome="desfazer" /> Restaurar uma cópia
          <input ref={entrada} type="file" accept=".json,application/json" className="so-leitor" onChange={(x) => escolher(x.target.files?.[0])} />
        </label>
      </div>
      {restaurando && (
        <Camada
          aberta
          titulo="Restaurar esta cópia?"
          aoFechar={() => setRestaurando(null)}
          rodape={
            <>
              <span className="espaco" />
              <button type="button" className="btn btn--fantasma" onClick={() => setRestaurando(null)}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn--perigo"
                onClick={async () => {
                  try {
                    await restaurando.restaurar();
                    setRestaurando(null);
                    avisar('Cópia restaurada');
                    navegar('/');
                  } catch (x) {
                    erro(x);
                  }
                }}
              >
                Restaurar
              </button>
            </>
          }
        >
          <p>
            Cópia de <strong>{restaurando.resumo.escritorio || 'escritório sem nome'}</strong>
            {restaurando.resumo.geradoEm && `, feita em ${dataBR(restaurando.resumo.geradoEm.slice(0, 10))}`}: {restaurando.resumo.pessoas} pessoas, {restaurando.resumo.imoveis} imóveis, {restaurando.resumo.contratos} contratos e {restaurando.resumo.arquivos} arquivos.
          </p>
          <p className="faixa faixa--critico">O que está no sistema agora será substituído por ela.</p>
        </Camada>
      )}
    </section>
  );
}

function Perigo({ exemplo, temDados }: { exemplo: boolean; temDados: boolean }) {
  const { confirmar } = useAcoes();
  const { avisar } = useAvisos();
  const navegar = useNavigate();
  return (
    <section className="secao secao--perigo">
      <h2 className="secao__titulo">Começar de novo</h2>
      <div className="linha-botoes">
        <button
          type="button"
          className="btn btn--perigo"
          onClick={async () => {
            if (
              !(await confirmar({
                titulo: exemplo ? 'Apagar os dados de exemplo?' : 'Apagar todo o cadastro?',
                texto: exemplo ? 'Fica o nome e a logo do escritório; o resto começa do zero.' : 'Pessoas, imóveis, contratos, pagamentos e arquivos saem deste navegador. Baixe uma cópia antes se quiser guardar.',
                botao: 'Apagar tudo',
                perigo: true,
              }))
            )
              return;
            await apagarTudo(true);
            avisar('Cadastro zerado');
            navegar('/');
          }}
        >
          <Icone nome="lixeira" /> {exemplo ? 'Apagar os dados de exemplo' : 'Apagar todo o cadastro'}
        </button>
        {!exemplo && (
          <button
            type="button"
            className="btn btn--fantasma"
            onClick={async () => {
              if (temDados && !(await confirmar({ titulo: 'Trocar pelo exemplo?', texto: 'O cadastro atual sai e entram dados inventados para testar. Baixe uma cópia antes.', botao: 'Trocar', perigo: true }))) return;
              await carregarExemplo();
              avisar('Dados de exemplo carregados');
              navegar('/');
            }}
          >
            Ver com dados de exemplo
          </button>
        )}
      </div>
    </section>
  );
}
