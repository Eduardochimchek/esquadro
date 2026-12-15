// Carrossel de fotos do imóvel: arrasta no celular, setas e teclado no computador,
// miniaturas embaixo, tela cheia ao clicar. As fotos são reduzidas antes de guardar.

import { useEffect, useRef, useState } from 'react';
import { Icone } from './Icone';
import { Camada } from './Camada';
import { useAvisos } from './Avisos';
import { useAcoes } from './Acoes';
import { useArquivoUrl, pedirArmazenamentoPersistente } from '../data/arquivos';
import { adicionarDocumento, definirCapa, excluirDocumento } from '../data/actions';
import type { Imovel } from '../data/types';
import { reduzirImagem } from '../lib/imagem';

function Foto({ id, alt, eager }: { id: string; alt: string; eager?: boolean }) {
  const url = useArquivoUrl(id);
  return url ? <img src={url} alt={alt} loading={eager ? 'eager' : 'lazy'} draggable={false} /> : null;
}

export function Capa({ imovel, className }: { imovel: Imovel; className?: string }) {
  const url = useArquivoUrl(imovel.fotos[0]);
  return (
    <span className={`capa${className ? ` ${className}` : ''}`}>
      {url ? <img src={url} alt="" loading="lazy" /> : <Icone nome="imovel" tam={34} traco={1.2} />}
    </span>
  );
}

export function Galeria({ imovel }: { imovel: Imovel }) {
  const trilho = useRef<HTMLDivElement>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const [atual, setAtual] = useState(0);
  const [cheia, setCheia] = useState(false);
  const [enviando, setEnviando] = useState(0);
  const { avisar, erro } = useAvisos();
  const { confirmar } = useAcoes();
  const fotos = imovel.fotos;

  useEffect(() => {
    if (atual >= fotos.length) setAtual(Math.max(0, fotos.length - 1));
  }, [fotos.length, atual]);

  const ir = (i: number) => {
    const t = trilho.current;
    if (!t) return;
    const alvo = Math.max(0, Math.min(fotos.length - 1, i));
    t.scrollTo({ left: alvo * t.clientWidth, behavior: 'smooth' });
    setAtual(alvo);
  };

  async function enviar(lista: FileList | null) {
    if (!lista?.length) return;
    const imagens = Array.from(lista).filter((a) => a.type.startsWith('image/'));
    setEnviando(imagens.length);
    try {
      for (const a of imagens) {
        const reduzida = await reduzirImagem(a, 2000, 0.82);
        await adicionarDocumento(reduzida, { nome: a.name.replace(/\.[^.]+$/, ''), categoria: 'foto', imovelId: imovel.id });
        setEnviando((n) => n - 1);
      }
      pedirArmazenamentoPersistente();
      avisar(imagens.length === 1 ? 'Foto adicionada' : `${imagens.length} fotos adicionadas`);
    } catch (e) {
      erro(e);
    } finally {
      setEnviando(0);
    }
  }

  async function apagarAtual() {
    const id = fotos[atual];
    if (!id) return;
    if (!(await confirmar({ titulo: 'Excluir esta foto?', texto: 'A foto sai do imóvel e não tem volta.', botao: 'Excluir', perigo: true }))) return;
    await excluirDocumento(id);
    avisar('Foto excluída');
  }

  const botaoEnviar = (
    <>
      <button type="button" className="btn btn--secundario btn--p" onClick={() => entrada.current?.click()} disabled={enviando > 0}>
        <Icone nome="foto" tam={16} /> {enviando ? `Guardando ${enviando}...` : 'Adicionar fotos'}
      </button>
      <input ref={entrada} type="file" accept="image/*" multiple hidden onChange={(e) => enviar(e.target.files)} />
    </>
  );

  if (!fotos.length) {
    return (
      <div
        className="galeria galeria--vazia"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          enviar(e.dataTransfer.files);
        }}
      >
        <div style={{ display: 'grid', justifyItems: 'center', gap: 10 }}>
          <Icone nome="foto" tam={34} traco={1.2} />
          <p>Sem fotos ainda. Fachada, sala, cozinha, quartos: ajudam a anunciar e servem de registro do estado do imóvel.</p>
          {botaoEnviar}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div
        className="galeria"
        tabIndex={0}
        role="region"
        aria-roledescription="carrossel"
        aria-label={`Fotos de ${imovel.apelido}`}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') ir(atual + 1);
          if (e.key === 'ArrowLeft') ir(atual - 1);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          enviar(e.dataTransfer.files);
        }}
      >
        <div
          className="galeria__trilho"
          ref={trilho}
          onScroll={(e) => {
            const t = e.currentTarget;
            const i = Math.round(t.scrollLeft / Math.max(1, t.clientWidth));
            if (i !== atual) setAtual(i);
          }}
        >
          {fotos.map((id, i) => (
            <button key={id} type="button" className="galeria__foto" onClick={() => setCheia(true)} aria-label={`Foto ${i + 1} de ${fotos.length}, abrir em tela cheia`}>
              <Foto id={id} alt="" eager={i === 0} />
            </button>
          ))}
        </div>
        <button type="button" className="galeria__seta galeria__seta--esq" onClick={() => ir(atual - 1)} disabled={atual === 0} aria-label="Foto anterior">
          <Icone nome="esquerda" />
        </button>
        <button type="button" className="galeria__seta galeria__seta--dir" onClick={() => ir(atual + 1)} disabled={atual >= fotos.length - 1} aria-label="Próxima foto">
          <Icone nome="direita" />
        </button>
        <span className="galeria__contador" aria-live="polite">
          {atual + 1} de {fotos.length}
        </span>
      </div>
      <div className="galeria__miniaturas">
        {fotos.map((id, i) => (
          <button key={id} type="button" className="galeria__mini" aria-current={i === atual} aria-label={`Ver foto ${i + 1}`} onClick={() => ir(i)}>
            <Foto id={id} alt="" />
          </button>
        ))}
      </div>
      <div className="galeria__acoes">
        {botaoEnviar}
        {atual > 0 && (
          <button
            type="button"
            className="btn btn--fantasma btn--p"
            onClick={() => {
              definirCapa(imovel.id, fotos[atual]);
              ir(0);
              avisar('Agora é a foto da capa');
            }}
          >
            <Icone nome="check" tam={16} /> Usar como capa
          </button>
        )}
        <button type="button" className="btn btn--fantasma btn--p" onClick={apagarAtual}>
          <Icone nome="lixeira" tam={16} /> Excluir esta
        </button>
      </div>
      {cheia && (
        <Camada aberta aoFechar={() => setCheia(false)} titulo={`${imovel.apelido} · ${atual + 1} de ${fotos.length}`} largo>
          <div className="visor">
            <Foto id={fotos[atual]} alt={`Foto ${atual + 1}`} eager />
          </div>
        </Camada>
      )}
    </div>
  );
}
