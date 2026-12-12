// Pasta de documentos (contrato assinado, RG, vistoria...) de um inquilino, contrato ou imóvel.

import { useState } from 'react';
import { Icone } from './Icone';
import { Camada } from './Camada';
import { Vazio } from './ui';
import { useAcoes } from './Acoes';
import { useAvisos } from './Avisos';
import { abrirArquivoEmNovaAba, lerArquivo, useArquivoUrl } from '../data/arquivos';
import { excluirDocumento } from '../data/actions';
import { CATEGORIAS_DOCUMENTO, type Documento, type Id } from '../data/types';
import { baixarArquivo, nomeDeArquivo, tamanhoLegivel } from '../lib/util';
import { dataBR, hoje } from '../lib/dates';

function Capa({ doc }: { doc: Documento }) {
  const url = useArquivoUrl(doc.mime.startsWith('image/') ? doc.id : undefined);
  return <span className="arquivo__capa">{url ? <img src={url} alt="" /> : doc.mime === 'application/pdf' ? 'PDF' : <Icone nome="contrato" />}</span>;
}

function Visor({ doc, aoFechar }: { doc: Documento; aoFechar: () => void }) {
  const url = useArquivoUrl(doc.id);
  return (
    <Camada aberta aoFechar={aoFechar} titulo={doc.nome} largo>
      <div className="visor">{url && <img src={url} alt={doc.nome} />}</div>
    </Camada>
  );
}

const extensao = (mime: string) => (mime === 'application/pdf' ? '.pdf' : mime === 'image/png' ? '.png' : mime.startsWith('image/') ? '.jpg' : '');

export function Pasta({
  documentos,
  alvo,
  vazio = 'Nada guardado ainda.',
  rotuloOrigem,
}: {
  documentos: Documento[];
  alvo: { pessoaId?: Id; contratoId?: Id; imovelId?: Id };
  vazio?: string;
  rotuloOrigem?: (d: Documento) => string | undefined;
}) {
  const { abrir, confirmar } = useAcoes();
  const { avisar, erro } = useAvisos();
  const [vendo, setVendo] = useState<Documento | null>(null);
  const lista = [...documentos].filter((d) => d.categoria !== 'foto').sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  const hj = hoje();

  async function abrirDoc(d: Documento) {
    if (d.mime.startsWith('image/')) {
      setVendo(d);
      return;
    }
    try {
      await abrirArquivoEmNovaAba(d.id);
    } catch (e) {
      erro(e);
    }
  }

  async function baixar(d: Documento) {
    const blob = await lerArquivo(d.id);
    if (!blob) return erro(new Error('O arquivo não está neste navegador.'));
    baixarArquivo(nomeDeArquivo(d.nome) + extensao(d.mime), blob);
  }

  async function apagar(d: Documento) {
    const ok = await confirmar({ titulo: 'Excluir documento?', texto: `"${d.nome}" sai da pasta e do navegador. Se não tiver cópia, não tem volta.`, botao: 'Excluir', perigo: true });
    if (!ok) return;
    await excluirDocumento(d.id);
    avisar('Documento excluído');
  }

  return (
    <div
      className="pasta"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files.length) abrir({ tipo: 'documento', ...alvo, arquivos: Array.from(e.dataTransfer.files) });
      }}
    >
      {lista.length === 0 ? (
        <Vazio
          titulo={vazio}
          texto="Escaneie ou fotografe e guarde aqui: fica tudo junto, por inquilino e por contrato. Dá para arrastar o arquivo para cá."
          acoes={
            <button type="button" className="btn btn--secundario" onClick={() => abrir({ tipo: 'documento', ...alvo })}>
              <Icone nome="enviar" /> Guardar documento
            </button>
          }
        />
      ) : (
        <>
          <ul className="linhas">
            {lista.map((d) => {
              const origem = rotuloOrigem?.(d);
              const vencido = d.validade && d.validade < hj;
              return (
                <li key={d.id} className="arquivo">
                  <Capa doc={d} />
                  <span className="arquivo__texto">
                    <button type="button" className="arquivo__nome" onClick={() => abrirDoc(d)}>
                      {d.nome}
                    </button>
                    <span className="arquivo__meta">
                      {CATEGORIAS_DOCUMENTO[d.categoria]}
                      {origem ? `, ${origem}` : ''}, {tamanhoLegivel(d.tamanho)}, guardado em {dataBR(d.criadoEm.slice(0, 10))}
                      {d.validade && <span style={{ color: vencido ? 'var(--critico)' : undefined }}>, {vencido ? 'venceu' : 'vale até'} {dataBR(d.validade)}</span>}
                    </span>
                  </span>
                  <button type="button" className="btn btn--fantasma btn--icone btn--p" aria-label={`Baixar ${d.nome}`} onClick={() => baixar(d)}>
                    <Icone nome="baixar" />
                  </button>
                  <button type="button" className="btn btn--fantasma btn--icone btn--p" aria-label={`Excluir ${d.nome}`} onClick={() => apagar(d)}>
                    <Icone nome="lixeira" />
                  </button>
                </li>
              );
            })}
          </ul>
          <button type="button" className="btn btn--secundario" style={{ marginTop: 12 }} onClick={() => abrir({ tipo: 'documento', ...alvo })}>
            <Icone nome="enviar" /> Guardar documento
          </button>
        </>
      )}
      {vendo && <Visor doc={vendo} aoFechar={() => setVendo(null)} />}
    </div>
  );
}
