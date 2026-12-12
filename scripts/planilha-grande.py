# Planilha grande e "do mundo real" para teste de carga (scripts/carga.mjs):
# o modelo cheio até perto do limite, com dados inventados e digitados de vários jeitos
# (CPF sem pontos ou como número, datas como texto, valores com "R$", nomes em maiúsculas).
# Uso: python scripts/planilha-grande.py <saida.xlsx> [hoje AAAA-MM-DD]
import datetime
import random
import sys
from pathlib import Path

import openpyxl

RAIZ = Path(__file__).resolve().parent.parent
PRIMEIRA = 4

NOMES = ["Ana", "Bruno", "Carla", "Diego", "Eduarda", "Fábio", "Gabriela", "Heitor", "Isabela", "João", "Karina", "Lucas", "Mariana", "Nelson", "Otávio", "Patrícia", "Rafael", "Sílvia", "Tiago", "Vânia", "Wagner", "Yara", "Zeca", "Lúcia", "Márcio", "Neusa", "Rogério", "Sueli"]
SOBRENOMES = ["Almeida", "Barbosa", "Cardoso", "Dias", "Esteves", "Fagundes", "Gonçalves", "Holanda", "Igarashi", "Junqueira", "Klein", "Lopes", "Machado", "Nogueira", "Oliveira", "Pereira", "Quadros", "Rocha", "Siqueira", "Teixeira", "Uchoa", "Vieira", "Weber", "Xavier", "Zanella"]
RUAS = ["Rua das Flores", "Av. Ipiranga", "Rua Ramiro Barcelos", "Rua Fictícia", "Av. Protásio Alves", "Rua do Teste", "Travessa Imaginária", "Rua Sem Fim", "Av. Central", "Rua dos Andradas"]
TIPOS = ["Casa", "Apartamento", "Sala comercial", "Loja", "Kitnet", "Box ou garagem"]


def cpf(r: random.Random) -> str:
    d = [r.randint(0, 9) for _ in range(9)]
    for k in (9, 10):
        s = sum(d[i] * (k + 1 - i) for i in range(k))
        d.append((s * 10) % 11 % 10)
    return "".join(map(str, d))


def cnpj(r: random.Random) -> str:
    d = [r.randint(0, 9) for _ in range(8)] + [0, 0, 0, 1]
    for pesos in ([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]):
        s = sum(a * b for a, b in zip(d, pesos))
        resto = s % 11
        d.append(0 if resto < 2 else 11 - resto)
    return "".join(map(str, d))


def documento_baguncado(r: random.Random, doc: str):
    """Do jeito que as pessoas digitam: com pontos, sem pontos ou como número (perde o zero da frente)."""
    jeito = r.random()
    if jeito < 0.4 and len(doc) == 11:
        return f"{doc[:3]}.{doc[3:6]}.{doc[6:9]}-{doc[9:]}"
    if jeito < 0.7:
        return doc
    return int(doc)


def data_baguncada(r: random.Random, d: datetime.date):
    jeito = r.random()
    if jeito < 0.6:
        return datetime.datetime(d.year, d.month, d.day)
    if jeito < 0.85:
        return d.strftime("%d/%m/%Y")
    return d.strftime("%d/%m/%y")


def dinheiro_baguncado(r: random.Random, centavos: int):
    reais = centavos / 100
    jeito = r.random()
    if jeito < 0.7:
        return reais
    if jeito < 0.9:
        return f"R$ {reais:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"{reais:.2f}".replace(".", ",")


def add_meses(d: datetime.date, n: int, dia: int) -> datetime.date:
    m = d.month - 1 + n
    a = d.year + m // 12
    m = m % 12 + 1
    import calendar
    return datetime.date(a, m, min(dia, calendar.monthrange(a, m)[1]))


def main(saida: str, hoje: datetime.date) -> dict:
    r = random.Random(20261212)
    wb = openpyxl.load_workbook(RAIZ / "public" / "modelo-planilha-esquadro.xlsx")

    def escrever(aba: str, linhas: list[dict]) -> None:
        ws = wb[aba]
        colunas = {c.value: c.column for c in ws[1] if c.value}
        for i, dados in enumerate(linhas):
            for titulo, valor in dados.items():
                ws.cell(row=PRIMEIRA + i, column=colunas[titulo], value=valor)

    def nome() -> str:
        n = f"{r.choice(NOMES)} {r.choice(SOBRENOMES)} {r.choice(SOBRENOMES)}"
        return n.upper() if r.random() < 0.15 else n

    n_prop, n_imov, n_inq, n_fia, n_con = 60, 250, 280, 80, 250
    proprietarios = []
    for i in range(n_prop):
        pj = r.random() < 0.15
        doc = cnpj(r) if pj else cpf(r)
        proprietarios.append({
            "Nome ou razão social": (f"{r.choice(SOBRENOMES)} Participações Ltda" if pj else nome()),
            "Pessoa": "Jurídica" if pj else "Física",
            "CPF ou CNPJ": documento_baguncado(r, doc),
            "Telefone": f"(51) 9{r.randint(8000, 9999)}-{r.randint(1000, 9999)}",
            "Chave PIX": f"proprietario{i + 1}@exemplo.com.br",
        })
    escrever("Proprietários", proprietarios)

    imoveis = []
    for i in range(n_imov):
        imoveis.append({
            "Proprietário": f"PRO-{(i % n_prop) + 1:03d}",
            "Nome curto do imóvel": f"{r.choice(TIPOS)} {i + 1}",
            "Tipo": r.choice(TIPOS),
            "Endereço": r.choice(RUAS),
            "Número": str(r.randint(1, 3000)),
            "Cidade": "Porto Alegre",
            "UF": "RS",
        })
    escrever("Imóveis", imoveis)

    inquilinos = [{"Nome ou razão social": nome(), "CPF ou CNPJ": documento_baguncado(r, cpf(r)), "WhatsApp": f"51 9{r.randint(8000, 9999)} {r.randint(1000, 9999)}"} for _ in range(n_inq)]
    escrever("Inquilinos", inquilinos)
    fiadores = [{"Nome": nome(), "CPF ou CNPJ": documento_baguncado(r, cpf(r))} for _ in range(n_fia)]
    escrever("Fiadores", fiadores)

    contratos, pagamentos = [], []
    for i in range(n_con):
        inicio = hoje - datetime.timedelta(days=r.randint(30, 900))
        prazo = r.choice([12, 12, 24, 30, 30, 36])
        dia = r.choice([1, 5, 5, 10, 10, 15, 20, 25, 30])
        aluguel = r.randint(60, 600) * 1000  # R$ 600 a R$ 6.000
        c = {
            "Imóvel": f"IMO-{i + 1:03d}",
            "Inquilino": f"INQ-{i + 1:03d}",
            "Início": data_baguncada(r, inicio),
            "Prazo (meses)": prazo,
            "Aluguel atual (R$)": dinheiro_baguncado(r, aluguel),
            "Dia do vencimento": dia,
        }
        if r.random() < 0.3:
            c["Fiador"] = f"FIA-{(i % n_fia) + 1:03d}"
        contratos.append(c)
        # pagamentos dos últimos meses (alguns atrasados ficam sem pagar)
        for k in range(1, 40):
            venc = add_meses(inicio, k, dia)
            if venc >= hoje or len(pagamentos) >= 1990:
                break
            if venc < hoje - datetime.timedelta(days=240):
                continue  # só os últimos 8 meses (o modelo tem 2000 linhas de pagamento)
            if r.random() < 0.08:
                continue
            pago = venc + datetime.timedelta(days=r.choice([0, 0, 0, -2, 1, 3, 12]))
            if pago > hoje:
                continue
            pagamentos.append({
                "Contrato": f"CON-{i + 1:03d}",
                "Mês do aluguel": venc.strftime("%m/%Y"),
                "Pago em": data_baguncada(r, pago),
                "Valor pago (R$)": dinheiro_baguncado(r, aluguel),
            })
    escrever("Contratos", contratos)
    escrever("Pagamentos", pagamentos)
    wb.save(saida)
    return {"proprietarios": n_prop, "imoveis": n_imov, "inquilinos": n_inq, "fiadores": n_fia, "contratos": n_con, "pagamentos": len(pagamentos)}


if __name__ == "__main__":
    hoje = datetime.date.fromisoformat(sys.argv[2]) if len(sys.argv) > 2 else datetime.date.today()
    import json
    print(json.dumps(main(sys.argv[1], hoje)))
