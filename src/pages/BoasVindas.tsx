import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useDb } from '../data/store';
import { carregarExemplo, salvarEmpresa } from '../data/actions';
import { UFS } from '../lib/br';
import { logoParaDataUrl } from '../lib/imagem';
import { useAvisos } from '../components/Avisos';
import { Icone } from '../components/Icone';
import { Campo } from '../components/ui';
import { MarcaEsquadro } from '../layout/Shell';
import { ONLINE } from '../nuvem/modo';

/** Primeiro acesso: nome do escritório (e logo, se tiver) e como começar. */
export function BoasVindas() {
  const db = useDb();
  const navegar = useNavigate();
  const { erro } = useAvisos();
  const [nome, setNome] = useState(db.empresa.nome);
  const [cidade, setCidade] = useState(db.empresa.cidade ?? '');
  const [uf, setUf] = useState(db.empresa.uf ?? '');
  const [logo, setLogo] = useState(db.empresa.logo);
  const [proprios, setProprios] = useState(!!db.empresa.imoveisProprios);
  const [ocupado, setOcupado] = useState(false);

  async function seguir(caminho: 'zero' | 'planilha' | 'exemplo') {
    try {
      if (!nome.trim()) throw new Error('Escreva o nome do escritório. Dá para mudar depois.');
      setOcupado(true);
      salvarEmpresa({ nome: nome.trim(), cidade: cidade.trim() || undefined, uf: uf || undefined, logo, imoveisProprios: proprios || undefined });
      if (caminho === 'exemplo') await carregarExemplo();
      navegar(caminho === 'planilha' ? '/planilha' : '/');
    } catch (e) {
      erro(e);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="boas-vindas">
      <div className="boas-vindas__folha">
        <div className="boas-vindas__marca">{logo ? <img src={logo} alt="" /> : <MarcaEsquadro tam={44} />}</div>
        <h1>Aluguéis em ordem, sem planilha solta.</h1>
        <p className="boas-vindas__lede">Vencimentos, contratos, reajustes e a pasta de cada inquilino num lugar só. Para começar, o nome do escritório.</p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void seguir('zero');
          }}
        >
          <div className="grade">
            <Campo rotulo="Nome do escritório ou imobiliária" className="inteiro">
              <input value={nome} onChange={(e) => setNome(e.target.value)} autoFocus maxLength={80} placeholder="Ex.: Prado Administração de Imóveis" />
            </Campo>
            <Campo rotulo="Cidade">
              <input value={cidade} onChange={(e) => setCidade(e.target.value)} />
            </Campo>
            <Campo rotulo="UF">
              <select value={uf} onChange={(e) => setUf(e.target.value)}>
                <option value="">-</option>
                {UFS.map((u) => (
                  <option key={u.sigla}>{u.sigla}</option>
                ))}
              </select>
            </Campo>
          </div>
          <label className="opcao" style={{ marginTop: 14 }}>
            <input type="checkbox" checked={proprios} onChange={(e) => setProprios(e.target.checked)} />O dono dos imóveis aluga direto, sem imobiliária
          </label>
          <div className="boas-vindas__logo">
            <label className="btn btn--fantasma btn--p">
              <Icone nome="foto" /> {logo ? 'Trocar a logo' : 'Tem logo? Envie aqui'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="so-leitor"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    setLogo(await logoParaDataUrl(f));
                  } catch (x) {
                    erro(x);
                  }
                }}
              />
            </label>
            <small className="mudo">Sem logo, usamos o nome.</small>
          </div>

          <h2 className="boas-vindas__pergunta">Como quer começar?</h2>
          <div className="caminhos">
            <button type="submit" className="caminho" disabled={ocupado}>
              <strong>Começar do zero</strong>
              <span>Sistema vazio, cadastrando pela tela.</span>
            </button>
            <button type="button" className="caminho" disabled={ocupado} onClick={() => seguir('planilha')}>
              <strong>Subir a planilha do Excel</strong>
              <span>Já preencheu o modelo? Traga tudo de uma vez.</span>
            </button>
            {!ONLINE && (
              <button type="button" className="caminho caminho--mudo" disabled={ocupado} onClick={() => seguir('exemplo')}>
                <strong>Ver com dados de exemplo</strong>
                <span>Para conhecer. Apaga com um clique depois.</span>
              </button>
            )}
          </div>
        </form>
        <p className="boas-vindas__rodape mudo">{ONLINE ? 'Já usava em um computador só? Entre, vá em Ajustes e restaure a cópia de segurança: vem tudo, com as fotos.' : 'Os dados ficam neste navegador. Em Ajustes dá para baixar uma cópia de segurança.'}</p>
      </div>
    </div>
  );
}
