// Se algo quebrar numa tela, mostra uma mensagem amigável em vez de página em branco
// (sem expor detalhes técnicos nem dados).

import { Component, type ReactNode } from 'react';

export class ErroLimite extends Component<{ children: ReactNode }, { erro: boolean }> {
  state = { erro: false };

  static getDerivedStateFromError() {
    return { erro: true };
  }

  componentDidCatch(erro: unknown) {
    console.error('Esquadro: erro na tela', erro);
  }

  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="vazio" role="alert" style={{ minHeight: '60vh', justifyContent: 'center' }}>
        <h2>Esta tela travou</h2>
        <p>Os dados estão salvos. Recarregue a página; se continuar, volte para o início.</p>
        <div className="linha-botoes" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn btn--primario" onClick={() => location.reload()}>
            Recarregar
          </button>
          <a className="btn btn--secundario" href="#/" onClick={() => this.setState({ erro: false })}>
            Ir para o início
          </a>
        </div>
      </div>
    );
  }
}
