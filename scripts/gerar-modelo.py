# Gera a planilha-modelo do Esquadro a partir de src/planilha/modelo.json (a mesma especificação
# que o sistema usa para importar). Uso: npm run modelo  (precisa de Python 3 com openpyxl).
#
# Saída: public/modelo-planilha-esquadro.xlsx (o sistema oferece para baixar)
#        e, se existir, uma cópia em Downloads com nome amigável (para mandar pelo WhatsApp).

import json
import shutil
import sys
from datetime import date
from pathlib import Path

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

RAIZ = Path(__file__).resolve().parent.parent
MODELO = json.loads((RAIZ / "src" / "planilha" / "modelo.json").read_text(encoding="utf-8"))
SAIDA = RAIZ / "public" / "modelo-planilha-esquadro.xlsx"
LINHAS = {"proprietarios": 100, "imoveis": 300, "inquilinos": 300, "fiadores": 200, "contratos": 300, "pagamentos": 2000}
PRIMEIRA = 4  # 1 = títulos, 2 = dicas, 3 = exemplo

# cores do Esquadro (Papel-manilha, verde-veneziana, grafite)
VERDE = "2F5D50"
MANILHA = "E8D8A8"
MANILHA_CLARA = "F6EFD9"
GRAFITE = "1F2A2E"
CINZA = "6B7478"
CAL = "EEF0EC"

fino = Side(style="thin", color="C9CFC8")
borda = Border(bottom=fino)

EXEMPLOS = {
    "proprietarios": {
        "codigo": "EXEMPLO", "nome": "Fulano de Tal Exemplo", "tipo": "Física", "documento": "123.456.789-09",
        "rg": "1234567890", "estadoCivil": "Casado(a)", "profissao": "Comerciante", "nacionalidade": "brasileira",
        "telefone": "(51) 99999-0000", "email": "fulano@exemplo.com", "cep": "90010-000", "logradouro": "Rua dos Andradas",
        "numero": "1000", "complemento": "Sala 5", "bairro": "Centro Histórico", "cidade": "Porto Alegre", "uf": "RS",
        "banco": "Banrisul", "agencia": "0100", "conta": "12.345678.0-9", "tipoConta": "Corrente", "pix": "fulano@exemplo.com",
        "taxaAdministracao": 0.10, "obs": "Esta linha é só exemplo: o sistema ignora",
    },
    "imoveis": {
        "codigo": "EXEMPLO", "proprietario": "PRO-001", "apelido": "Casa da Rua das Acácias", "tipo": "Casa",
        "finalidade": "Residencial", "cep": "93000-000", "logradouro": "Rua das Acácias", "numero": "45", "bairro": "Centro",
        "cidade": "São Leopoldo", "uf": "RS", "areaM2": 120, "quartos": 3, "banheiros": 2, "vagas": 1,
        "matricula": "12.345", "inscricaoIptu": "001.234.567", "codigoAgua": "123456", "codigoLuz": "3001234567",
        "aluguelPedido": 1800, "iptuAnual": 960, "situacao": "Disponível", "descricao": "Pátio grande, churrasqueira",
    },
    "inquilinos": {
        "codigo": "EXEMPLO", "nome": "Beltrana Exemplo Souza", "tipo": "Física", "documento": "987.654.321-00",
        "rg": "9876543210", "orgaoEmissor": "SSP/RS", "nascimento": date(1988, 4, 12), "estadoCivil": "Solteiro(a)",
        "profissao": "Enfermeira", "nacionalidade": "brasileira", "telefone": "(51) 98888-0000", "whatsapp": "(51) 98888-0000",
        "email": "beltrana@exemplo.com", "empregador": "Hospital Exemplo", "renda": 6500,
        "emergenciaNome": "Ciclana (mãe)", "emergenciaTelefone": "(51) 97777-0000",
    },
    "fiadores": {
        "codigo": "EXEMPLO", "nome": "Sicrano Exemplo Lima", "tipo": "Física", "documento": "111.444.777-35",
        "rg": "1112223334", "estadoCivil": "Casado(a)", "profissao": "Aposentado", "telefone": "(51) 96666-0000",
        "renda": 5200, "conjugeNome": "Maria Exemplo Lima", "imovelGarantia": "Matrícula 9.876, 1º RI de Canoas",
        "cep": "92000-000", "logradouro": "Av. Exemplo", "numero": "300", "bairro": "Centro", "cidade": "Canoas", "uf": "RS",
    },
    "contratos": {
        "codigo": "EXEMPLO", "imovel": "IMO-001", "inquilino": "INQ-001", "fiador": "FIA-001", "finalidade": "Residencial",
        "inicio": date(2026, 3, 10), "prazoMeses": 30, "aluguelAtual": 1800, "diaVencimento": 10, "indice": "IGP-M",
        "garantia": "Fiador", "seguroIncendioVence": date(2027, 3, 9), "multaAtraso": 0.10, "jurosMes": 0.01,
        "multaRescisoria": 3, "situacao": "Ativo",
    },
    "pagamentos": {
        "contrato": "EXEMPLO", "mes": "04/2026", "data": date(2026, 4, 9), "valor": 1800, "forma": "PIX", "repassado": "Sim",
    },
}


def col_por_chave(aba):
    return {c["chave"]: i + 1 for i, c in enumerate(aba["colunas"])}


def aba_por_chave(chave):
    return next(a for a in MODELO["abas"] if a["chave"] == chave)


def formula_auto(aba_alvo_chave, coluna_ref, linha):
    """PROCV do nome a partir do código digitado na coluna de referência."""
    alvo = aba_por_chave(aba_alvo_chave)
    cols = col_por_chave(alvo)
    nome_col = cols.get("nome") or cols.get("apelido") or cols.get("inquilinoNome")
    largura = nome_col
    ref = f"{coluna_ref}{linha}"
    faixa = f"'{alvo['nome']}'!$A:${get_column_letter(largura)}"
    return f'=IF({ref}="","",IFERROR(VLOOKUP({ref},{faixa},{largura},FALSE),"código não encontrado"))'


def montar_listas(wb):
    ws = wb.create_sheet("Listas")
    faixas = {}
    for i, (nome, valores) in enumerate(MODELO["listas"].items()):
        col = get_column_letter(i + 1)
        ws[f"{col}1"] = nome
        for j, v in enumerate(valores):
            ws[f"{col}{j + 2}"] = v
        faixas[nome] = f"Listas!${col}$2:${col}${len(valores) + 1}"
    ws.sheet_state = "hidden"
    return faixas


def montar_aba(wb, aba, faixas):
    ws = wb.create_sheet(aba["nome"])
    cols = aba["colunas"]
    n_linhas = LINHAS[aba["chave"]]
    ultima = PRIMEIRA + n_linhas - 1
    exemplo = EXEMPLOS.get(aba["chave"], {})
    ws.sheet_properties.tabColor = VERDE if aba["chave"] in ("contratos", "imoveis") else MANILHA

    for i, c in enumerate(cols):
        letra = get_column_letter(i + 1)
        ws.column_dimensions[letra].width = c.get("largura", 14)
        # 1: títulos (obrigatório em verde)
        cel = ws.cell(row=1, column=i + 1, value=c["titulo"])
        obrig = c.get("obrigatorio")
        auto = c["tipo"] == "auto"
        cel.font = Font(bold=True, color="FFFFFF" if obrig else GRAFITE, size=11)
        cel.fill = PatternFill("solid", fgColor=VERDE if obrig else (CAL if auto else MANILHA))
        cel.alignment = Alignment(wrap_text=True, vertical="center")
        texto = c.get("dica") or ""
        if obrig:
            texto = ("Obrigatório. " + texto).strip()
        if auto:
            texto = "Preenche sozinho a partir do código ao lado. Não precisa digitar."
        if texto:
            com = Comment(texto, "Esquadro")
            com.width = 260
            com.height = 70
            cel.comment = com
        # 2: dicas
        dica = ws.cell(row=2, column=i + 1, value="Dica" if i == 0 else (c.get("dica") or ""))
        dica.font = Font(italic=True, color=CINZA, size=9)
        dica.alignment = Alignment(wrap_text=True, vertical="top")
        dica.fill = PatternFill("solid", fgColor=MANILHA_CLARA)
        # 3: exemplo
        v = exemplo.get(c["chave"])
        if c["tipo"] == "auto":
            v = None
        ex = ws.cell(row=3, column=i + 1, value=v)
        ex.font = Font(italic=True, color=CINZA)
        ex.fill = PatternFill("solid", fgColor=MANILHA_CLARA)
        ex.border = Border(bottom=Side(style="medium", color=VERDE))

        # formatos e listas nas linhas de dados
        faixa_dados = f"{letra}{PRIMEIRA}:{letra}{ultima}"
        formato = {
            "data": "DD/MM/YYYY",
            "dinheiro": "#,##0.00",
            "pct": "0.00%",
            "inteiro": "0",
            "mes": "@",
            "documento": "@",
            "telefone": "@",
            "cep": "@",
            "codigo": "@",
        }.get(c["tipo"])
        if c["tipo"] in ("data", "dinheiro", "pct"):
            for cel3 in (ex,):
                cel3.number_format = formato
        if c["tipo"] == "lista":
            dv = DataValidation(type="list", formula1=f"={faixas[c['lista']]}", allow_blank=True, showDropDown=False)
            dv.errorStyle = "warning"
            dv.errorTitle = "Valor fora da lista"
            dv.error = "Escolha uma opção da setinha. Se precisar de outra, fale com quem cuida do sistema."
            dv.add(faixa_dados)
            ws.add_data_validation(dv)
        elif c["tipo"] == "ref":
            alvo = aba_por_chave(c["ref"])
            dv = DataValidation(type="list", formula1=f"='{alvo['nome']}'!$A${PRIMEIRA}:$A${PRIMEIRA + LINHAS[c['ref']] - 1}", allow_blank=True)
            dv.errorStyle = "warning"
            dv.errorTitle = "Código não encontrado"
            dv.error = f"Use o código da aba {alvo['nome']} (coluna A). Para mais de um, separe com vírgula."
            dv.add(faixa_dados)
            ws.add_data_validation(dv)
        elif c["tipo"] == "pct":
            dv = DataValidation(type="decimal", operator="between", formula1="0", formula2="1", allow_blank=True)
            dv.errorStyle = "warning"
            dv.errorTitle = "Percentual"
            dv.error = "Digite só o número: 10 vira 10%. Se apareceu 1000%, apague e digite de novo."
            dv.add(faixa_dados)
            ws.add_data_validation(dv)
        elif c["tipo"] in ("inteiro",) and c["chave"] == "diaVencimento":
            dv = DataValidation(type="whole", operator="between", formula1="1", formula2="31", allow_blank=True)
            dv.error = "Dia do vencimento: de 1 a 31."
            dv.add(faixa_dados)
            ws.add_data_validation(dv)
        elif c["tipo"] == "data":
            dv = DataValidation(type="date", operator="between", formula1="DATE(1900,1,1)", formula2="DATE(2100,12,31)", allow_blank=True)
            dv.errorStyle = "warning"
            dv.errorTitle = "Data"
            dv.error = "Digite a data como 05/01/2026."
            dv.add(faixa_dados)
            ws.add_data_validation(dv)

        for r in range(PRIMEIRA, ultima + 1):
            cel_d = ws.cell(row=r, column=i + 1)
            if formato:
                cel_d.number_format = formato
            cel_d.border = borda

    # códigos já numerados e colunas automáticas
    por = col_por_chave(aba)
    prefixo = aba.get("prefixo")
    for k, r in enumerate(range(PRIMEIRA, ultima + 1), start=1):
        if prefixo and "codigo" in por:
            c = ws.cell(row=r, column=por["codigo"], value=f"{prefixo}-{k:03d}")
            c.font = Font(color=CINZA)
        for col in aba["colunas"]:
            if col["tipo"] != "auto":
                continue
            # a coluna de referência é a que está logo antes
            ref_col = get_column_letter(por[col["chave"]] - 1)
            alvo = col["formula"]
            cel_f = ws.cell(row=r, column=por[col["chave"]], value=formula_auto(alvo, ref_col, r))
            cel_f.font = Font(color=CINZA, italic=True)
            cel_f.fill = PatternFill("solid", fgColor=CAL)
        if aba["chave"] == "contratos":
            ini = get_column_letter(por["inicio"])
            prz = get_column_letter(por["prazoMeses"])
            ws.cell(row=r, column=por["fim"], value=f'=IF(AND({ini}{r}<>"",{prz}{r}<>""),EDATE({ini}{r},{prz}{r})-1,"")')

    ws.row_dimensions[1].height = 48
    ws.row_dimensions[2].height = 40
    ws.freeze_panes = "B4"
    ws.sheet_view.zoomScale = 110
    return ws


def montar_leiame(ws):
    ws.title = "Leia-me"
    ws.sheet_properties.tabColor = GRAFITE
    ws.column_dimensions["A"].width = 3
    ws.column_dimensions["B"].width = 30
    ws.column_dimensions["C"].width = 92
    ws.sheet_view.showGridLines = False
    linha = 2

    def escreve(b, c="", negrito=False, tamanho=11, cor=GRAFITE, altura=None, fundo=None):
        nonlocal linha
        cb = ws.cell(row=linha, column=2, value=b)
        cc = ws.cell(row=linha, column=3, value=c)
        cb.font = Font(bold=negrito or bool(c), size=tamanho, color=cor)
        cc.font = Font(size=tamanho, color=cor)
        cb.alignment = Alignment(vertical="top", wrap_text=True)
        cc.alignment = Alignment(vertical="top", wrap_text=True)
        if fundo:
            for col in (2, 3):
                ws.cell(row=linha, column=col).fill = PatternFill("solid", fgColor=fundo)
        if altura:
            ws.row_dimensions[linha].height = altura
        linha += 1

    escreve("Planilha de cadastro do Esquadro", negrito=True, tamanho=20, cor=VERDE, altura=30)
    escreve("Imóveis, inquilinos, contratos e pagamentos. Preencha aqui e depois importe no sistema: nada precisa ser digitado duas vezes.", cor=CINZA, altura=20)
    linha += 1
    escreve("Ordem para preencher", negrito=True, tamanho=13, cor=VERDE)
    passos = [
        ("1. Proprietários", "Os donos dos imóveis (o Maurício, por exemplo). Um por linha."),
        ("2. Imóveis", "Cada casa, apartamento ou sala. Na coluna Proprietário, digite o código do dono (PRO-001)."),
        ("3. Inquilinos", "Quem aluga. Empresa também entra aqui (Pessoa = Jurídica)."),
        ("4. Fiadores", "Só se algum contrato tiver fiador."),
        ("5. Contratos", "Um por linha, ligando imóvel (IMO-...), inquilino (INQ-...) e fiador (FIA-...). O término calcula sozinho."),
        ("6. Pagamentos", "Opcional: os aluguéis já pagos, para o sistema saber quem está em dia e quem está devendo. Contrato antigo não precisa do histórico: veja \"Contrato antigo\" abaixo."),
    ]
    for a, b in passos:
        escreve(a, b, altura=30)
    linha += 1
    escreve("Como digitar", negrito=True, tamanho=13, cor=VERDE)
    regras = [
        ("Uma informação por célula", "Endereço, número, bairro, cidade e UF ficam em colunas separadas. Não junte."),
        ("Datas", "Digite 05/01/2026. O Excel entende como data."),
        ("Valores em reais", "Só o número: 1850 ou 1850,50. Sem R$ (o formato põe sozinho)."),
        ("Percentuais", "Só o número: 10 vira 10%. Juros de 1% ao mês: digite 1."),
        ("CPF e CNPJ", "Com ou sem pontos. O CNPJ novo, com letras, também serve."),
        ("Mês do aluguel", "Na aba Pagamentos: 04/2026 (mês em que o aluguel venceu)."),
        ("Contrato antigo", "Na aba Contratos, coluna \"Aluguéis pagos até\": o último mês já pago (11/2026). Os meses antes dele não viram atraso. Alguém deve desde o começo? Escreva Nenhum. Em branco: conta a partir do 1º pagamento da aba Pagamentos (sem nenhum, até o mês passado)."),
        ("Códigos", "Já vêm numerados (PRO-001, IMO-001...). São eles que ligam uma aba na outra. Não repita e não troque depois de importar."),
        ("Setinhas", "Colunas com lista (Pessoa, UF, Índice, Garantia...) têm uma setinha: escolha por ali."),
        ("Linhas cinza", "A linha Dica e a linha EXEMPLO podem ficar: o sistema ignora as duas."),
        ("Em branco", "Não sabe? Deixe em branco e complete depois, aqui ou no sistema. Só as colunas verdes são obrigatórias."),
    ]
    for a, b in regras:
        escreve(a, b, altura=30)
    linha += 1
    escreve("Cores dos títulos", negrito=True, tamanho=13, cor=VERDE)
    escreve("Verde", "Obrigatório. Sem ele a linha não entra.", fundo=None, altura=20)
    ws.cell(row=linha - 1, column=2).fill = PatternFill("solid", fgColor=VERDE)
    ws.cell(row=linha - 1, column=2).font = Font(bold=True, color="FFFFFF")
    escreve("Bege", "Opcional, mas quanto mais completo, melhor (contrato, cobrança e recibo saem prontos).", altura=20)
    ws.cell(row=linha - 1, column=2).fill = PatternFill("solid", fgColor=MANILHA)
    escreve("Cinza", "Automático: mostra o nome a partir do código, para você conferir.", altura=20)
    ws.cell(row=linha - 1, column=2).fill = PatternFill("solid", fgColor=CAL)
    linha += 1
    escreve("Depois de preencher", negrito=True, tamanho=13, cor=VERDE)
    escreve("No sistema", "Abra Planilha > Importar planilha e escolha este arquivo. O sistema mostra o que vai entrar e aponta linha por linha o que precisa corrigir, antes de gravar.", altura=44)
    escreve("Atualizar depois", "Pode continuar usando a planilha: importe de novo e o sistema atualiza pelos códigos, sem duplicar. No sistema também dá para baixar tudo neste mesmo formato.", altura=44)
    linha += 1
    escreve(f"Modelo versão {MODELO['versao']}", cor=CINZA, tamanho=9)


def main():
    wb = Workbook()
    montar_leiame(wb.active)
    faixas = montar_listas(wb)
    for aba in MODELO["abas"]:
        montar_aba(wb, aba, faixas)
    # Listas por último (oculta)
    wb.move_sheet("Listas", offset=len(wb.sheetnames))
    wb.active = 0
    SAIDA.parent.mkdir(parents=True, exist_ok=True)
    wb.save(SAIDA)
    print(f"Modelo gerado: {SAIDA}")
    destino = Path.home() / "Downloads"
    if "--downloads" in sys.argv and destino.exists():
        alvo = destino / "Planilha de cadastro - Esquadro (aluguéis).xlsx"
        shutil.copyfile(SAIDA, alvo)
        print(f"Cópia em: {alvo}")


if __name__ == "__main__":
    main()
