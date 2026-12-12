# Preenche o modelo de planilha "como uma pessoa faria", de propósito com erros,
# para a bateria (scripts/bateria.mjs) conferir o que a importação aceita e o que recusa.
# Uso: python scripts/bateria-planilha.py <saida.xlsx>
import datetime
import sys
from pathlib import Path

import openpyxl

RAIZ = Path(__file__).resolve().parent.parent
PRIMEIRA = 4  # 1 = títulos, 2 = dicas, 3 = exemplo

DADOS = {
    "Proprietários": [
        # PRO-001 já existe no sistema (a tela numera igual), mas é outra pessoa: entra como cadastro novo
        {"Nome ou razão social": "Dona Planilha Teste", "CPF ou CNPJ": "714.602.380-01", "Telefone": "(51) 3333-0000"},
        # sem nome: tem de virar erro, não sumir calado
        {"CPF ou CNPJ": "111.444.777-35"},
    ],
    "Imóveis": [
        {"Proprietário": "PRO-001", "Nome curto do imóvel": "Sala da planilha", "Endereço": "Rua do Teste", "Número": "10", "Tipo": "Sala comercial"},
        # proprietário que não existe
        {"Proprietário": "PRO-009", "Nome curto do imóvel": "Casa fantasma", "Endereço": "Rua Nenhuma", "Número": "1"},
    ],
    "Inquilinos": [
        # CPF com dígito errado: entra com aviso
        {"Nome ou razão social": "Inquilino Digito Errado", "CPF ou CNPJ": "111.111.111-12", "WhatsApp": "(51) 99999-0000"},
    ],
    "Contratos": [
        {"Imóvel": "IMO-001", "Inquilino": "INQ-001", "Início": datetime.datetime(2026, 8, 5), "Prazo (meses)": 30, "Aluguel atual (R$)": "R$ 2.300,00", "Dia do vencimento": 5},
        # 31 de fevereiro não existe
        {"Imóvel": "IMO-001", "Inquilino": "INQ-001", "Início": "31/02/2026", "Prazo (meses)": 12, "Aluguel atual (R$)": 1000, "Dia do vencimento": 5},
    ],
    "Pagamentos": [
        # 1º aluguel (vence em 05/09), pago adiantado na assinatura
        {"Contrato": "CON-001", "Mês do aluguel": "09/2026", "Pago em": datetime.datetime(2026, 8, 5), "Valor pago (R$)": 2300},
        # contrato que não existe
        {"Contrato": "CON-404", "Mês do aluguel": "08/2026", "Pago em": "05/08/2026", "Valor pago (R$)": 2300},
    ],
}


def main(saida: str) -> None:
    wb = openpyxl.load_workbook(RAIZ / "public" / "modelo-planilha-esquadro.xlsx")
    for aba, linhas in DADOS.items():
        ws = wb[aba]
        colunas = {c.value: c.column for c in ws[1] if c.value}
        for i, dados in enumerate(linhas):
            for titulo, valor in dados.items():
                if titulo not in colunas:
                    raise SystemExit(f"coluna {titulo!r} não existe na aba {aba}")
                ws.cell(row=PRIMEIRA + i, column=colunas[titulo], value=valor)
    wb.save(saida)


if __name__ == "__main__":
    main(sys.argv[1])
