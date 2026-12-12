// Ícones próprios do Esquadro (grade 24, traço 1.6, pontas arredondadas). Sem biblioteca genérica.

const P = {
  inicio: 'M4 11.5 12 5l8 6.5 M6 10v9.5h12V10 M10 19.5v-5h4v5',
  aluguel: 'M4.5 6.5h15v13h-15z M4.5 10.5h15 M8.5 4v4 M15.5 4v4 M8 14h3 M8 16.5h6',
  contrato: 'M7 3.5h7.5l3.5 3.5v13.5H7z M14.5 3.5V7H18 M9.5 11h6 M9.5 14h6 M9.5 17h3.5',
  imovel: 'M3.5 20.5h17 M5.5 20.5V10L12 5l6.5 5v10.5 M10 20.5v-5.5h4v5.5 M9 11.5h1.5 M13.5 11.5H15',
  pessoas: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M3.5 19c.7-3 2.9-4.5 5.5-4.5s4.8 1.5 5.5 4.5 M15.5 5.3a3 3 0 0 1 0 5.4 M17 14.8c1.8.5 3 1.9 3.5 4.2',
  pessoa: 'M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M5 20c.9-3.6 3.6-5.5 7-5.5s6.1 1.9 7 5.5',
  repasse: 'M4 8h13 M13.5 4.5 17 8l-3.5 3.5 M20 16H7 M10.5 12.5 7 16l3.5 3.5',
  planilha: 'M4.5 4.5h15v15h-15z M4.5 9.5h15 M4.5 14.5h15 M10 4.5v15',
  ajustes: 'M4 7h9 M17 7h3 M15 5v4 M4 12h3 M11 12h9 M9 10v4 M4 17h11 M19 17h1 M17 15v4',
  chave: 'M8 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z M11.5 12H20 M17 12v3 M19.5 12v2',
  pasta: 'M3.5 7V5.5a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1V18.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z M3.5 9.5h17',
  camera: 'M4 8.5h3.5l1.5-2.5h6l1.5 2.5H20v10H4z M12 10.5a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.4z',
  foto: 'M4.5 5.5h15v13h-15z M4.5 15l4-4 3.5 3.5 2.5-2.5 5 5 M15.5 9a1 1 0 1 1 0 .01',
  menu: 'M4 7h16 M4 12h16 M4 17h10',
  busca: 'M11 4.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13z M16 16l4.5 4.5',
  mais: 'M12 5v14 M5 12h14',
  fechar: 'M6 6l12 12 M18 6 6 18',
  check: 'M5 12.5 9.5 17 19 7.5',
  baixo: 'M6 9l6 6 6-6',
  direita: 'M9 6l6 6-6 6',
  esquerda: 'M15 6l-6 6 6 6',
  enviar: 'M12 15V4.5 M8 8.5l4-4 4 4 M4.5 14.5v4a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-4',
  baixar: 'M12 4.5V15 M8 11l4 4 4-4 M4.5 14.5v4a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-4',
  copiar: 'M9 9h10.5v10.5H9z M15 9V4.5H4.5V15H9',
  externo: 'M13.5 4.5h6v6 M19.5 4.5 11 13 M17 14v5.5H4.5V7H10',
  editar: 'M14.5 5.5l4 4L9 19H5v-4z M12.5 7.5l4 4',
  lixeira: 'M4.5 7h15 M9.5 7V4.5h5V7 M6.5 7l1 12.5h9l1-12.5 M10.5 10.5v6 M13.5 10.5v6',
  calendario: 'M4.5 6.5h15v13h-15z M4.5 10.5h15 M8.5 4v4 M15.5 4v4',
  alerta: 'M12 4 21 19.5H3z M12 10v4 M12 16.8v.2',
  info: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17z M12 11v5.5 M12 7.8v.2',
  lua: 'M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z',
  sol: 'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z M12 2.5v2 M12 19.5v2 M2.5 12h2 M19.5 12h2 M5.3 5.3l1.4 1.4 M17.3 17.3l1.4 1.4 M5.3 18.7l1.4-1.4 M17.3 6.7l1.4-1.4',
  relogio: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17z M12 7.5V12l3 2',
  sincronizar: 'M19.5 12a7.5 7.5 0 0 1-13 5.1 M4.5 12a7.5 7.5 0 0 1 13-5.1 M17.5 3.5v3.6h-3.6 M6.5 20.5v-3.6h3.6',
  telefone: 'M6.5 4h3l1.5 4-2 1.3a10 10 0 0 0 5.7 5.7l1.3-2 4 1.5v3a1.5 1.5 0 0 1-1.6 1.5A15.5 15.5 0 0 1 5 5.6 1.5 1.5 0 0 1 6.5 4z',
  email: 'M4 6.5h16v11H4z M4.5 7l7.5 6 7.5-6',
  local: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z M12 7.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z',
  conversa: 'M5 19.5l1.3-3.7A7.5 7.5 0 1 1 9.6 18.6z M9 10.5h6 M9 13.5h4',
  imprimir: 'M7 9V3.5h10V9 M7 17H4.5V9h15v8H17 M7 14h10v6.5H7z',
  dinheiro: 'M3.5 7h17v10h-17z M12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z M6.5 10v4 M17.5 10v4',
  sobe: 'M4.5 16.5l5-5 3.5 3.5 6.5-6.5 M14.5 8.5h5v5',
  pontos: 'M6 12h.01 M12 12h.01 M18 12h.01',
  escudo: 'M12 3.5l7 2.5v5.5c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6z M9 12l2 2 4-4',
  voltar: 'M19 12H5 M10.5 6.5 5 12l5.5 5.5',
  desfazer: 'M9 5.5 4.5 10 9 14.5 M4.5 10H15a4.5 4.5 0 0 1 0 9h-3',
  porta: 'M6.5 20.5V4.5h11v16 M4 20.5h16 M14.5 12.5v.5',
} as const;

export type NomeIcone = keyof typeof P;

export function Icone({ nome, tam = 18, traco = 1.6, className, titulo }: { nome: NomeIcone; tam?: number; traco?: number; className?: string; titulo?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={tam}
      height={tam}
      fill="none"
      stroke="currentColor"
      strokeWidth={nome === 'pontos' ? 3 : traco}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden={titulo ? undefined : true}
      role={titulo ? 'img' : undefined}
      style={{ flex: 'none' }}
    >
      {titulo && <title>{titulo}</title>}
      <path d={P[nome]} />
    </svg>
  );
}

/** Chave de latão desenhada: pendurada nas etiquetas de imóvel vago (a chave está no escritório). */
export function ChaveDesenho({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 34 14" className={className} aria-hidden="true">
      <circle cx="6" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <path d="M11 7h20 M25 7v4 M29 7v3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
