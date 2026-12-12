import { useRef, useState, type FormEvent } from 'react';
import { Camada } from '../Camada';
import { Campo } from '../ui';
import { useAvisos } from '../Avisos';
import { adicionarDocumento } from '../../data/actions';
import { CATEGORIAS_DOCUMENTO, type CategoriaDocumento, type Id } from '../../data/types';
import { reduzirImagem } from '../../lib/imagem';
import { LIMITE_DOCUMENTO_BYTES, TIPOS_DOCUMENTO, tamanhoLegivel } from '../../lib/util';
import { pedirArmazenamentoPersistente } from '../../data/arquivos';
import { Icone } from '../Icone';

interface Alvo {
  pessoaId?: Id;
  contratoId?: Id;
  imovelId?: Id;
  categoria?: CategoriaDocumento;
  arquivos?: File[];
}

const semExtensao = (n: string) => n.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').trim();

export function DocumentoForm({ alvo, aoFechar }: { alvo: Alvo; aoFechar: () => void }) {
  const { avisar, erro } = useAvisos();
  const [arquivos, setArquivos] = useState<{ arquivo: File; nome: string }[]>(() => (alvo.arquivos ?? []).map((a) => ({ arquivo: a, nome: semExtensao(a.name) })));
  const [categoria, setCategoria] = useState<CategoriaDocumento>(alvo.categoria ?? (alvo.contratoId ? 'contrato' : alvo.imovelId ? 'matricula' : 'identidade'));
  const [validade, setValidade] = useState('');
  const [enviando, setEnviando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  const adicionar = (lista: FileList | null) => {
    if (!lista) return;
    const novos: { arquivo: File; nome: string }[] = [];
    for (const a of Array.from(lista)) {
      if (a.size > LIMITE_DOCUMENTO_BYTES) {
        erro(new Error(`${a.name} passa de ${tamanhoLegivel(LIMITE_DOCUMENTO_BYTES)}. Escaneie com resolução menor.`));
        continue;
      }
      const nomeBase = a.name.startsWith('image') || /^IMG|^\d{8}/.test(a.name) ? `${CATEGORIAS_DOCUMENTO[categoria]}` : semExtensao(a.name);
      novos.push({ arquivo: a, nome: nomeBase });
    }
    setArquivos((x) => [...x, ...novos]);
  };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!arquivos.length) return;
    setEnviando(true);
    try {
      let n = 0;
      for (const { arquivo, nome } of arquivos) {
        const conteudo = arquivo.type.startsWith('image/') ? await reduzirImagem(arquivo) : arquivo;
        const total = arquivos.length;
        await adicionarDocumento(conteudo, {
          nome: total > 1 && nome === CATEGORIAS_DOCUMENTO[categoria] ? `${nome} (${n + 1} de ${total})` : nome,
          categoria,
          pessoaId: alvo.pessoaId,
          contratoId: alvo.contratoId,
          imovelId: alvo.imovelId,
          validade: validade || undefined,
        });
        n++;
      }
      pedirArmazenamentoPersistente();
      avisar(n === 1 ? 'Documento guardado na pasta' : `${n} arquivos guardados na pasta`);
      aoFechar();
    } catch (e2) {
      erro(e2);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Camada
      aberta
      aoFechar={aoFechar}
      titulo="Guardar documento"
      rodape={
        <>
          <button type="button" className="btn btn--secundario" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="submit" form="form-documento" className="btn btn--primario" disabled={!arquivos.length || enviando}>
            {enviando ? 'Guardando...' : 'Guardar na pasta'}
          </button>
        </>
      }
    >
      <form id="form-documento" onSubmit={enviar}>
        <div className="grade" style={{ marginBottom: 16 }}>
          <Campo rotulo="O que é">
            <select value={categoria} onChange={(e) => setCategoria(e.target.value as CategoriaDocumento)}>
              {Object.entries(CATEGORIAS_DOCUMENTO)
                .filter(([k]) => k !== 'foto')
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </select>
          </Campo>
          <Campo rotulo="Vale até" dica="Opcional (apólice, laudo)">
            <input type="date" value={validade} onChange={(e) => setValidade(e.target.value)} />
          </Campo>
        </div>

        <div
          className="soltar"
          onDragOver={(e) => {
            e.preventDefault();
            e.currentTarget.classList.add('soltar--ativo');
          }}
          onDragLeave={(e) => e.currentTarget.classList.remove('soltar--ativo')}
          onDrop={(e) => {
            e.preventDefault();
            e.currentTarget.classList.remove('soltar--ativo');
            adicionar(e.dataTransfer.files);
          }}
        >
          <p>PDF do scanner ou foto tirada no celular. Pode escolher vários.</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn--secundario" onClick={() => entrada.current?.click()}>
              <Icone nome="enviar" /> Escolher arquivo
            </button>
            <button type="button" className="btn btn--secundario so-celular" onClick={() => camera.current?.click()}>
              <Icone nome="camera" /> Fotografar
            </button>
          </div>
          <input ref={entrada} type="file" accept={TIPOS_DOCUMENTO} multiple hidden onChange={(e) => adicionar(e.target.files)} />
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => adicionar(e.target.files)} />
        </div>

        {arquivos.length > 0 && (
          <ul className="linhas" style={{ marginTop: 12 }}>
            {arquivos.map((a, i) => (
              <li key={i} className="arquivo">
                <span className="arquivo__capa">{a.arquivo.type === 'application/pdf' ? 'PDF' : <Icone nome="foto" />}</span>
                <span className="arquivo__texto">
                  <input className="entrada" aria-label="Nome do documento" value={a.nome} onChange={(e) => setArquivos((x) => x.map((y, j) => (j === i ? { ...y, nome: e.target.value } : y)))} />
                  <span className="arquivo__meta">{tamanhoLegivel(a.arquivo.size)}{a.arquivo.type.startsWith('image/') ? ', será reduzida para ocupar menos' : ''}</span>
                </span>
                <button type="button" className="btn btn--fantasma btn--icone" aria-label="Tirar" onClick={() => setArquivos((x) => x.filter((_, j) => j !== i))}>
                  <Icone nome="fechar" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </form>
    </Camada>
  );
}
