import { useState } from 'react';
import { Camada } from '../Camada';
import { Campo } from '../ui';
import { useAvisos } from '../Avisos';
import { useDb } from '../../data/store';
import { encargosDeAtraso, imovel, parcelaDoMes, pessoa, primeiroNome } from '../../data/selectors';
import type { Id, Mes } from '../../data/types';
import { hoje } from '../../lib/dates';
import { linkWhatsApp, mensagemAluguel, telefoneWhatsApp } from '../../lib/cobranca';
import { copiarTexto } from '../../lib/util';
import { pixParaReceber } from '../../lib/pix';
import { Icone } from '../Icone';

export function CobrarDialog({ contratoId, refMes, aoFechar }: { contratoId: Id; refMes: Mes; aoFechar: () => void }) {
  const db = useDb();
  const { avisar } = useAvisos();
  const c = db.contratos.find((x) => x.id === contratoId)!;
  const hj = hoje();
  const p = parcelaDoMes(db, c, refMes, hj)!;
  const inq = pessoa(db, c.inquilinoId);
  const im = imovel(db, c.imovelId);
  const atraso = encargosDeAtraso(c, p, hj);
  const valorHoje = p.saldo + atraso.multa + atraso.juros;
  const pix = pixParaReceber({ chave: db.empresa.pixChave, nome: db.empresa.nome, cidade: db.empresa.cidade, valor: valorHoje, txid: `${c.codigo ?? ''}${refMes.replace('-', '')}` });
  const [texto, setTexto] = useState(() =>
    mensagemAluguel({
      escritorio: db.empresa.nome,
      nome: primeiroNome(inq),
      imovel: im?.apelido ?? '',
      ref: refMes,
      vencimento: p.vencimento,
      valor: p.saldo,
      hoje: hj,
      pix: db.empresa.pixChave,
      pixCodigo: pix,
      pixValor: valorHoje,
      multa: atraso.multa,
      juros: atraso.juros,
    }),
  );
  const telefone = inq?.whatsapp || inq?.telefone;
  const temTelefone = !!telefoneWhatsApp(telefone);

  return (
    <Camada
      aberta
      aoFechar={aoFechar}
      sobretitulo={inq?.nome}
      titulo="Mensagem para o inquilino"
      rodape={
        <>
          <button
            type="button"
            className="btn btn--secundario"
            onClick={async () => {
              if (await copiarTexto(texto)) avisar('Mensagem copiada');
            }}
          >
            <Icone nome="copiar" /> Copiar
          </button>
          {pix && (
            <button
              type="button"
              className="btn btn--secundario"
              onClick={async () => {
                if (await copiarTexto(pix)) avisar('Código PIX copiado: cole numa mensagem separada');
              }}
            >
              <Icone nome="copiar" /> Só o PIX
            </button>
          )}
          <a className="btn btn--primario" href={linkWhatsApp(texto, telefone)} target="_blank" rel="noopener noreferrer" onClick={aoFechar}>
            <Icone nome="conversa" /> Abrir no WhatsApp
          </a>
        </>
      }
    >
      <Campo rotulo="Pode editar antes de mandar" dica={temTelefone ? `Vai para ${telefone}` : 'Sem WhatsApp no cadastro: o WhatsApp vai pedir para escolher o contato.'}>
        <textarea rows={11} value={texto} onChange={(e) => setTexto(e.target.value)} />
      </Campo>
    </Camada>
  );
}
