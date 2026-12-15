import { useRef, useState } from 'react';
import { useDb, getDb, bancoVazio } from '../data/store';
import { aplicarImportacao, restaurarBanco } from '../data/actions';
import { apagarTodosArquivos } from '../data/arquivos';
import { lerConta } from '../nuvem/modo';
import { lerPlanilha, planejarImportacao, type PlanoImportacao } from '../planilha/importar';
import { abasParaExportar, comCodigos } from '../planilha/exportar';
import { ARQUIVO_MODELO, MODELO } from '../planilha/modelo';
import { criarXlsx, lerXlsx, TIPO_XLSX } from '../lib/xlsx';
import { baixarArquivo, LIMITE_PLANILHA_BYTES, nomeDeArquivo, tamanhoLegivel } from '../lib/util';
import { hoje } from '../lib/dates';
import type { Database } from '../data/types';
import { useAvisos } from '../components/Avisos';
import { Icone } from '../components/Icone';
import { Cabecalho } from '../components/ui';

const ORDEM = [
  ['Proprietários', 'quem é dono dos imóveis que o escritório administra. Cada um ganha um código PRO-001, PRO-002...'],
  ['Imóveis', 'um por linha, com o código do proprietário na coluna "Proprietário".'],
  ['Inquilinos', 'quem aluga. Nome, CPF, telefone e endereço anterior, cada coisa na sua coluna.'],
  ['Fiadores', 'só se houver fiador. Pode deixar a aba vazia.'],
  ['Contratos', 'liga imóvel e inquilino: início, prazo em meses, aluguel, dia do vencimento, índice de reajuste.'],
  ['Pagamentos', 'opcional: os aluguéis que já foram pagos. Contrato antigo não precisa do histórico: na aba Contratos, "Aluguéis pagos até" diz o último mês já pago. Na coluna "Já repassado ao dono", em branco vale Sim para meses passados.'],
] as const;

export function Planilha() {
  const db = useDb();
  const { avisar, erro } = useAvisos();
  const entrada = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState<string | null>(null);
  const [plano, setPlano] = useState<PlanoImportacao | null>(null);
  const [lendo, setLendo] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const temCadastro = db.pessoas.length + db.imoveis.length + db.contratos.length > 0;

  async function ler(f: File) {
    if (!/\.xlsx$/i.test(f.name)) {
      erro(new Error('Use o arquivo .xlsx do Excel (no Excel: Arquivo, Salvar como, Pasta de Trabalho do Excel).'));
      return;
    }
    if (f.size > LIMITE_PLANILHA_BYTES) {
      erro(new Error(`Planilha grande demais (${tamanhoLegivel(f.size)}).`));
      return;
    }
    setLendo(true);
    try {
      const abas = await lerXlsx(await f.arrayBuffer());
      const leitura = lerPlanilha(abas);
      const atual = getDb();
      // dados de exemplo não se misturam com os de verdade
      const base: Database = atual.exemplo ? { ...bancoVazio(), configurado: true, empresa: atual.empresa } : atual;
      setPlano(planejarImportacao(base, leitura, hoje()));
      setArquivo(f.name);
    } catch (e) {
      erro(new Error(`Não consegui ler a planilha. ${e instanceof Error ? e.message : ''}`.trim()));
    } finally {
      setLendo(false);
      if (entrada.current) entrada.current.value = '';
    }
  }

  async function confirmar() {
    if (!plano) return;
    const antes = getDb();
    if (antes.exemplo) await apagarTodosArquivos().catch(() => undefined);
    aplicarImportacao(plano.db, `Planilha importada (${arquivo})`);
    const deFora = lerConta()?.deFora();
    setPlano(null);
    setArquivo(null);
    avisar(`${plano.total === 1 ? '1 linha importada' : `${plano.total} linhas importadas`}`, {
      duracao: 12000,
      acao: antes.exemplo ? undefined : { rotulo: 'Desfazer', executar: () => desfazer(antes, deFora) },
    });
  }

  function desfazer(antes: Database, deFora: number | undefined) {
    // na versão online, voltar ao banco de antes apagaria o que outra pessoa lançou nesse meio tempo
    if (lerConta()?.deFora() !== deFora) return erro(new Error('Outra pessoa mudou o cadastro depois da importação, então não dá para desfazer tudo de uma vez.'));
    restaurarBanco(antes, 'Importação desfeita');
  }

  function exportar() {
    const atual = getDb();
    const comCod = comCodigos(atual);
    if (comCod !== atual) restaurarBanco(comCod);
    const bytes = criarXlsx(abasParaExportar(comCod, hoje()));
    baixarArquivo(`cadastro-${nomeDeArquivo(atual.empresa.nome || 'esquadro')}-${hoje()}.xlsx`, bytes, TIPO_XLSX);
    avisar('Planilha baixada');
  }

  return (
    <div className="pagina">
      <Cabecalho titulo="Planilha" sobre="Preencha no Excel no seu tempo e suba aqui. Dá para subir de novo depois: o que já existe é atualizado, não duplica." />

      <div className="planilha">
        <section className="ficha planilha__passo">
          <span className="planilha__numero">1</span>
          <div>
            <h2>Baixe o modelo</h2>
            <p>Uma aba para cada tipo de cadastro, um dado por coluna. A linha verde de cima diz o que é obrigatório; a segunda linha dá a dica; a terceira é um exemplo (pode apagar ou deixar, ela é ignorada).</p>
            <a className="btn btn--primario" href={`./${ARQUIVO_MODELO}`} download="Planilha de cadastro - Esquadro.xlsx">
              <Icone nome="baixar" /> Baixar modelo em Excel
            </a>
          </div>
        </section>

        <section className="ficha planilha__passo">
          <span className="planilha__numero">2</span>
          <div>
            <h2>Preencha nesta ordem</h2>
            <ol className="planilha__ordem">
              {ORDEM.map(([aba, texto]) => (
                <li key={aba}>
                  <strong>{aba}</strong>: {texto}
                </li>
              ))}
            </ol>
            <ul className="planilha__regras">
              <li>Datas como 05/03/2026. Valores como 1.850,00 (sem R$).</li>
              <li>CPF e CNPJ com ou sem pontos. Telefone com DDD.</li>
              <li>Onde houver setinha, escolha da lista. Não mude o nome das abas nem os títulos.</li>
              <li>As colunas cinza se preenchem sozinhas.</li>
            </ul>
          </div>
        </section>

        <section className="ficha planilha__passo">
          <span className="planilha__numero">3</span>
          <div style={{ minWidth: 0 }}>
            <h2>Suba a planilha</h2>
            {!plano ? (
              <>
                <p>O sistema confere tudo e mostra o que vai entrar antes de gravar.</p>
                <label
                  className={`soltar${arrastando ? ' soltar--ativo' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setArrastando(true);
                  }}
                  onDragLeave={() => setArrastando(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setArrastando(false);
                    const f = e.dataTransfer.files[0];
                    if (f) void ler(f);
                  }}
                >
                  <Icone nome="planilha" tam={28} />
                  <span>{lendo ? 'Lendo a planilha...' : 'Arraste a planilha aqui ou clique para escolher'}</span>
                  <input ref={entrada} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="so-leitor" onChange={(e) => e.target.files?.[0] && void ler(e.target.files[0])} />
                </label>
                {db.exemplo && <p className="nota">Os dados de exemplo saem quando você importar a sua planilha.</p>}
              </>
            ) : (
              <Previa plano={plano} arquivo={arquivo ?? ''} aoConfirmar={confirmar} aoCancelar={() => setPlano(null)} />
            )}
          </div>
        </section>

        {temCadastro && (
          <section className="ficha planilha__passo planilha__passo--extra">
            <span className="planilha__numero">
              <Icone nome="sincronizar" tam={18} />
            </span>
            <div>
              <h2>Baixar o cadastro em planilha</h2>
              <p>Sai no mesmo formato do modelo, com tudo o que está no sistema. Serve de cópia, para mandar ao proprietário ou para corrigir no Excel e subir de volta.</p>
              <button type="button" className="btn btn--secundario" onClick={exportar}>
                <Icone nome="baixar" /> Baixar cadastro (.xlsx)
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function Previa({ plano, arquivo, aoConfirmar, aoCancelar }: { plano: PlanoImportacao; arquivo: string; aoConfirmar: () => void; aoCancelar: () => void }) {
  const nomeAba = (chave: string) => MODELO.abas.find((a) => a.chave === chave || a.nome === chave)?.nome ?? chave;
  const nada = plano.total === 0;
  return (
    <div className="previa">
      <p>
        <Icone nome="planilha" tam={16} /> <strong>{arquivo}</strong>
      </p>
      <div className="tabela-rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th scope="col">Aba</th>
              <th scope="col" className="dir">
                Novos
              </th>
              <th scope="col" className="dir">
                Atualizados
              </th>
              <th scope="col" className="dir">
                Ficam de fora
              </th>
            </tr>
          </thead>
          <tbody>
            {plano.resumo.map((r) => (
              <tr key={r.aba}>
                <td>{nomeAba(r.aba)}</td>
                <td className="dir num">{r.novos || '-'}</td>
                <td className="dir num">{r.atualizados || '-'}</td>
                <td className={`dir num${r.ignorados ? ' texto-critico' : ''}`}>{r.ignorados || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {plano.erros.length > 0 && (
        <details className="problemas problemas--erro" open>
          <summary>
            {plano.erros.length === 1 ? '1 linha precisa de correção' : `${plano.erros.length} linhas precisam de correção`} (não entram agora)
          </summary>
          <ul>
            {plano.erros.slice(0, 80).map((p, i) => (
              <li key={i}>
                <span className="problemas__onde">
                  {nomeAba(p.aba)}
                  {p.linha ? `, linha ${p.linha}` : ''}
                </span>
                {p.texto}
              </li>
            ))}
          </ul>
        </details>
      )}
      {plano.avisos.length > 0 && (
        <details className="problemas">
          <summary>{plano.avisos.length === 1 ? '1 aviso para conferir' : `${plano.avisos.length} avisos para conferir`} (entram mesmo assim)</summary>
          <ul>
            {plano.avisos.slice(0, 80).map((p, i) => (
              <li key={i}>
                <span className="problemas__onde">
                  {nomeAba(p.aba)}
                  {p.linha ? `, linha ${p.linha}` : ''}
                </span>
                {p.texto}
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="previa__acoes">
        <button type="button" className="btn btn--fantasma" onClick={aoCancelar}>
          Cancelar
        </button>
        <button type="button" className="btn btn--primario" onClick={aoConfirmar} disabled={nada}>
          <Icone nome="check" /> {nada ? 'Nada para importar' : plano.erros.length ? 'Importar o que está certo' : 'Importar'}
        </button>
      </div>
      {plano.erros.length > 0 && <p className="nota">Pode importar agora e subir a planilha de novo depois de corrigir: o que já entrou não duplica.</p>}
    </div>
  );
}
