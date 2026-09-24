from __future__ import annotations

import os
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.graphics.shapes import Drawing, Line, Polygon, Rect, String
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm, mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    Image,
    KeepTogether,
    ListFlowable,
    ListItem,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Paragraph,
    Preformatted,
    Spacer,
    Table,
    TableStyle,
)
from reportlab.platypus.tableofcontents import TableOfContents


ROOT = Path(__file__).resolve().parents[1]
OUTPUT_DIR = ROOT / "output" / "pdf"
TMP_DIR = ROOT / "tmp" / "pdfs"
OUTPUT_FILE = OUTPUT_DIR / "Manual_WHACRI_Instalacao_e_Atualizacao.pdf"

LOGO = ROOT / "src" / "assets" / "logo.png"
CLIENT_SETUP = Path(os.environ.get("LOCALAPPDATA", "")) / "Temp" / "whacri-client-setup.png"
CLIENT_CONNECTED = Path(os.environ.get("LOCALAPPDATA", "")) / "Temp" / "whacri-client-connected.png"
CLIENT_UPDATE = Path(os.environ.get("LOCALAPPDATA", "")) / "Temp" / "whacri-client-update.png"

NAVY = colors.HexColor("#0B1F3A")
NAVY_2 = colors.HexColor("#163B66")
BLUE = colors.HexColor("#078BD3")
BLUE_LIGHT = colors.HexColor("#EAF6FD")
SLATE = colors.HexColor("#52657A")
SLATE_LIGHT = colors.HexColor("#F2F6FA")
GREEN = colors.HexColor("#16865C")
GREEN_LIGHT = colors.HexColor("#EAF8F1")
AMBER = colors.HexColor("#A46108")
AMBER_LIGHT = colors.HexColor("#FFF7E8")
RED = colors.HexColor("#B42334")
RED_LIGHT = colors.HexColor("#FFF0F2")
LINE = colors.HexColor("#D8E2ED")


def register_fonts() -> tuple[str, str, str]:
    font_dir = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts"
    regular = font_dir / "segoeui.ttf"
    bold = font_dir / "segoeuib.ttf"
    mono = font_dir / "consola.ttf"
    if regular.exists() and bold.exists():
        pdfmetrics.registerFont(TTFont("WHACRI", str(regular)))
        pdfmetrics.registerFont(TTFont("WHACRI-Bold", str(bold)))
        if mono.exists():
            pdfmetrics.registerFont(TTFont("WHACRI-Mono", str(mono)))
        else:
            pdfmetrics.registerFont(TTFont("WHACRI-Mono", str(regular)))
        return "WHACRI", "WHACRI-Bold", "WHACRI-Mono"
    return "Helvetica", "Helvetica-Bold", "Courier"


FONT, FONT_BOLD, FONT_MONO = register_fonts()


class ManualDocTemplate(BaseDocTemplate):
    def afterFlowable(self, flowable):
        if isinstance(flowable, Paragraph):
            style_name = flowable.style.name
            if style_name in ("H1", "H2"):
                level = 0 if style_name == "H1" else 1
                text = flowable.getPlainText()
                key = f"heading-{self.seq.nextf('heading')}"
                self.canv.bookmarkPage(key)
                self.canv.addOutlineEntry(text, key, level=level, closed=False)
                self.notify("TOCEntry", (level, text, self.page, key))


styles = getSampleStyleSheet()
styles.add(ParagraphStyle(
    name="CoverTitle", fontName=FONT_BOLD, fontSize=27, leading=32,
    textColor=colors.white, spaceAfter=12, alignment=TA_LEFT,
))
styles.add(ParagraphStyle(
    name="CoverSubtitle", fontName=FONT, fontSize=13, leading=19,
    textColor=colors.HexColor("#D8EAFE"), spaceAfter=6,
))
styles.add(ParagraphStyle(
    name="CoverMetaLabel", fontName=FONT_BOLD, fontSize=7.8, leading=10.5,
    textColor=colors.HexColor("#9FC3E3"), spaceAfter=4,
))
styles.add(ParagraphStyle(
    name="CoverMetaValue", fontName=FONT, fontSize=7.8, leading=10.5,
    textColor=colors.HexColor("#E8F3FC"), spaceAfter=4,
))
styles.add(ParagraphStyle(
    name="H1", fontName=FONT_BOLD, fontSize=19, leading=24,
    textColor=NAVY, spaceBefore=9, spaceAfter=10, keepWithNext=True,
))
styles.add(ParagraphStyle(
    name="H2", fontName=FONT_BOLD, fontSize=13.5, leading=18,
    textColor=NAVY_2, spaceBefore=10, spaceAfter=7, keepWithNext=True,
))
styles.add(ParagraphStyle(
    name="H3", fontName=FONT_BOLD, fontSize=10.5, leading=14,
    textColor=SLATE, spaceBefore=7, spaceAfter=4, keepWithNext=True,
))
styles.add(ParagraphStyle(
    name="BodyWH", fontName=FONT, fontSize=9.2, leading=13.4,
    textColor=colors.HexColor("#27384A"), spaceAfter=6,
))
styles.add(ParagraphStyle(
    name="Small", fontName=FONT, fontSize=7.8, leading=10.5,
    textColor=SLATE, spaceAfter=4,
))
styles.add(ParagraphStyle(
    name="Caption", fontName=FONT, fontSize=7.5, leading=10,
    textColor=SLATE, alignment=TA_CENTER, spaceBefore=4, spaceAfter=8,
))
styles.add(ParagraphStyle(
    name="Callout", fontName=FONT, fontSize=8.7, leading=12.5,
    textColor=NAVY, spaceAfter=0,
))
styles.add(ParagraphStyle(
    name="TableHead", fontName=FONT_BOLD, fontSize=8.1, leading=10.5,
    textColor=colors.white, alignment=TA_LEFT,
))
styles.add(ParagraphStyle(
    name="TableCell", fontName=FONT, fontSize=7.6, leading=10.3,
    textColor=colors.HexColor("#27384A"),
))
styles.add(ParagraphStyle(
    name="CodeWH", fontName=FONT_MONO, fontSize=7.6, leading=10,
    textColor=colors.HexColor("#E9F2FC"), leftIndent=0, rightIndent=0,
))
styles.add(ParagraphStyle(
    name="TocTitle", fontName=FONT_BOLD, fontSize=22, leading=28,
    textColor=NAVY, spaceAfter=14,
))


def p(text: str, style: str = "BodyWH") -> Paragraph:
    return Paragraph(text, styles[style])


def heading(text: str, level: int = 1) -> Paragraph:
    return Paragraph(text, styles["H1" if level == 1 else "H2" if level == 2 else "H3"])


def bullets(items: list[str], level: int = 0) -> ListFlowable:
    return ListFlowable(
        [ListItem(p(item), leftIndent=10) for item in items],
        bulletType="bullet",
        start="circle",
        leftIndent=16 + level * 8,
        bulletFontName=FONT,
        bulletFontSize=7,
        bulletColor=BLUE,
        spaceAfter=6,
    )


def numbered(items: list[str]) -> ListFlowable:
    return ListFlowable(
        [ListItem(p(item), leftIndent=12) for item in items],
        bulletType="1",
        leftIndent=20,
        bulletFontName=FONT_BOLD,
        bulletFontSize=8.5,
        bulletColor=BLUE,
        spaceAfter=7,
    )


def callout(title: str, text: str, kind: str = "info") -> Table:
    palette = {
        "info": (BLUE_LIGHT, BLUE),
        "success": (GREEN_LIGHT, GREEN),
        "warning": (AMBER_LIGHT, AMBER),
        "danger": (RED_LIGHT, RED),
    }
    background, accent = palette[kind]
    body = Paragraph(f"<b>{escape(title)}</b><br/>{text}", styles["Callout"])
    table = Table([["", body]], colWidths=[4 * mm, 165 * mm], hAlign="LEFT")
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), background),
        ("BACKGROUND", (0, 0), (0, 0), accent),
        ("BOX", (0, 0), (-1, -1), 0.5, colors.Color(accent.red, accent.green, accent.blue, alpha=0.35)),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (1, 0), (1, 0), 9),
        ("RIGHTPADDING", (1, 0), (1, 0), 9),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
    ]))
    return table


def code(text: str) -> Table:
    block = Preformatted(text.strip("\n"), styles["CodeWH"])
    table = Table([[block]], colWidths=[169 * mm], hAlign="LEFT")
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#10243D")),
        ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#23496F")),
        ("LEFTPADDING", (0, 0), (-1, -1), 9),
        ("RIGHTPADDING", (0, 0), (-1, -1), 9),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
    ]))
    return table


def data_table(headers: list[str], rows: list[list[str]], widths: list[float]) -> Table:
    data = [[Paragraph(escape(cell), styles["TableHead"]) for cell in headers]]
    for row in rows:
        data.append([Paragraph(cell, styles["TableCell"]) for cell in row])
    table = Table(data, colWidths=widths, repeatRows=1, hAlign="LEFT")
    style = [
        ("BACKGROUND", (0, 0), (-1, 0), NAVY_2),
        ("GRID", (0, 0), (-1, -1), 0.45, LINE),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]
    for index in range(1, len(data)):
        if index % 2 == 0:
            style.append(("BACKGROUND", (0, index), (-1, index), SLATE_LIGHT))
    table.setStyle(TableStyle(style))
    return table


def screenshot(path: Path, caption: str, width: float = 164 * mm) -> list:
    if not path.exists():
        return [callout("Imagem indisponível", f"A captura esperada não foi encontrada em {escape(str(path))}.", "warning")]
    image = Image(str(path))
    ratio = image.imageHeight / image.imageWidth
    image.drawWidth = width
    image.drawHeight = width * ratio
    return [image, p(caption, "Caption")]


def architecture_diagram() -> Drawing:
    drawing = Drawing(480, 180)
    drawing.add(Rect(0, 0, 480, 180, rx=12, ry=12, fillColor=SLATE_LIGHT, strokeColor=LINE))
    drawing.add(Rect(165, 82, 150, 72, rx=10, ry=10, fillColor=NAVY, strokeColor=NAVY))
    drawing.add(String(240, 130, "WHACRI SERVIDOR", fontName=FONT_BOLD, fontSize=12, fillColor=colors.white, textAnchor="middle"))
    drawing.add(String(240, 112, "Frontend + Backend", fontName=FONT, fontSize=9, fillColor=colors.HexColor("#D8EAFE"), textAnchor="middle"))
    drawing.add(String(240, 96, "PostgreSQL central", fontName=FONT, fontSize=9, fillColor=colors.HexColor("#D8EAFE"), textAnchor="middle"))
    clients = [(20, 18, "CLIENTE 1"), (180, 18, "CLIENTE 2"), (340, 18, "CLIENTE N")]
    for x, y, label in clients:
        drawing.add(Rect(x, y, 120, 42, rx=8, ry=8, fillColor=colors.white, strokeColor=BLUE))
        drawing.add(String(x + 60, y + 25, label, fontName=FONT_BOLD, fontSize=9, fillColor=NAVY, textAnchor="middle"))
        drawing.add(String(x + 60, y + 10, "Sem banco local", fontName=FONT, fontSize=7.5, fillColor=SLATE, textAnchor="middle"))
        start_x = x + 60
        drawing.add(Line(start_x, y + 42, 240, 82, strokeColor=BLUE, strokeWidth=1.4))
    drawing.add(String(240, 164, "Porta da aplicação: TCP 55123", fontName=FONT_BOLD, fontSize=8.5, fillColor=SLATE, textAnchor="middle"))
    return drawing


def cover_page(canvas, doc):
    width, height = A4
    canvas.saveState()
    canvas.setFillColor(NAVY)
    canvas.rect(0, 0, width, height, fill=1, stroke=0)
    canvas.setFillColor(NAVY_2)
    canvas.rect(0, 0, 18 * mm, height, fill=1, stroke=0)
    canvas.setFillColor(BLUE)
    canvas.rect(18 * mm, 0, 3 * mm, height, fill=1, stroke=0)
    canvas.setFillColor(colors.HexColor("#173B62"))
    canvas.circle(width - 18 * mm, height - 22 * mm, 42 * mm, fill=1, stroke=0)
    canvas.setFillColor(colors.HexColor("#0F2D50"))
    canvas.circle(width - 5 * mm, height - 65 * mm, 32 * mm, fill=1, stroke=0)
    canvas.restoreState()


def body_page(canvas, doc):
    width, height = A4
    canvas.saveState()
    canvas.setStrokeColor(LINE)
    canvas.setLineWidth(0.5)
    canvas.line(20 * mm, height - 15 * mm, width - 20 * mm, height - 15 * mm)
    canvas.setFont(FONT_BOLD, 7.5)
    canvas.setFillColor(NAVY_2)
    canvas.drawString(20 * mm, height - 11.5 * mm, "WHACRI GLPI - MANUAL DE INSTALAÇÃO E ATUALIZAÇÃO")
    canvas.setFont(FONT, 7)
    canvas.setFillColor(SLATE)
    canvas.drawRightString(width - 20 * mm, height - 11.5 * mm, "Versão do documento 1.0 | Aplicação 0.3.x")
    canvas.line(20 * mm, 14 * mm, width - 20 * mm, 14 * mm)
    canvas.drawString(20 * mm, 9.5 * mm, "Evehx Engenharia | Uso interno e implantação controlada")
    canvas.drawRightString(width - 20 * mm, 9.5 * mm, f"Página {canvas.getPageNumber()}")
    canvas.restoreState()


def build_story() -> list:
    story = []

    story.extend([
        Spacer(1, 44 * mm),
        Image(str(LOGO), width=56 * mm, height=19.9 * mm) if LOGO.exists() else Spacer(1, 10 * mm),
        Spacer(1, 15 * mm),
        p("MANUAL COMPLETO", "CoverSubtitle"),
        p("Instalação, rede e atualização do WHACRI GLPI", "CoverTitle"),
        p("Servidor central • Clientes em rede • PostgreSQL • Atualizações • Diagnóstico", "CoverSubtitle"),
        Spacer(1, 28 * mm),
        Table([
            [p("VERSÃO DA APLICAÇÃO", "CoverMetaLabel"), p("0.3.x", "CoverMetaValue")],
            [p("PLATAFORMA", "CoverMetaLabel"), p("Windows 10/11 ou Windows Server, 64 bits", "CoverMetaValue")],
            [p("ARQUITETURA", "CoverMetaLabel"), p("1 Servidor central + vários Clientes", "CoverMetaValue")],
            [p("PORTA DA APLICAÇÃO", "CoverMetaLabel"), p("TCP 55123", "CoverMetaValue")],
            [p("DATA", "CoverMetaLabel"), p("Agosto de 2026", "CoverMetaValue")],
        ], colWidths=[48 * mm, 103 * mm], style=[
            ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#102B4B")),
            ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#34577A")),
            ("INNERGRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#34577A")),
            ("TEXTCOLOR", (0, 0), (-1, -1), colors.white),
            ("LEFTPADDING", (0, 0), (-1, -1), 8),
            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ("TOPPADDING", (0, 0), (-1, -1), 7),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
        ]),
        Spacer(1, 27 * mm),
        p("Documento operacional para desenvolvimento, implantação, suporte e atualização.", "CoverSubtitle"),
        NextPageTemplate("Body"),
        PageBreak(),
    ])

    story.append(p("Sumário", "TocTitle"))
    toc = TableOfContents()
    toc.levelStyles = [
        ParagraphStyle(name="TOC1", fontName=FONT_BOLD, fontSize=9.2, leading=14, leftIndent=0, firstLineIndent=0, textColor=NAVY, spaceBefore=4),
        ParagraphStyle(name="TOC2", fontName=FONT, fontSize=8.3, leading=12, leftIndent=14, firstLineIndent=0, textColor=SLATE),
    ]
    story.extend([toc, PageBreak()])

    story.extend([
        heading("1. Objetivo e visão geral"),
        p("Este manual descreve o ciclo completo do WHACRI GLPI: preparação da publicação, instalação do Servidor, instalação dos Clientes, criação do primeiro administrador, comunicação pela rede local, atualização, assinatura digital, backup, acesso pelo pgAdmin e diagnóstico de falhas."),
        callout("Regra principal", "Existe somente <b>um banco central</b>. O instalador Servidor é usado apenas no computador principal. Os demais computadores recebem o instalador Cliente e nunca criam outro PostgreSQL.", "success"),
        Spacer(1, 4 * mm),
        architecture_diagram(),
        p("Figura 1 - Arquitetura recomendada. Todos os Clientes usam a mesma aplicação e a mesma base do Servidor.", "Caption"),
        heading("1.1 Responsabilidade de cada instalador", 2),
        data_table(
            ["Componente", "Instalar onde", "Conteúdo", "Banco local"],
            [
                ["WHACRI Servidor", "Somente no computador principal", "Tauri, frontend, Node.js, Spring Boot, Java e PostgreSQL", "Sim, banco central"],
                ["WHACRI Cliente", "Computadores dos usuários", "Tauri leve e endereço do Servidor", "Não"],
            ],
            [34 * mm, 42 * mm, 70 * mm, 23 * mm],
        ),
        heading("1.2 Portas e limites de exposição", 2),
        data_table(
            ["Porta", "Uso", "Exposição correta"],
            [
                ["55123/TCP", "Interface web, API do Node e atualização dos Clientes", "Rede local/VPN; nunca publicar diretamente na internet"],
                ["55432/TCP", "PostgreSQL portátil", "Somente 127.0.0.1 no Servidor"],
                ["Dinâmica local", "Spring Boot interno", "Somente 127.0.0.1 no Servidor"],
            ],
            [28 * mm, 66 * mm, 75 * mm],
        ),
        PageBreak(),
    ])

    story.extend([
        heading("2. Checklist antes da instalação"),
        heading("2.1 Computador Servidor", 2),
        bullets([
            "Windows 10/11 ou Windows Server de 64 bits, atualizado.",
            "Conta responsável definida e acesso administrativo disponível para configurar o firewall.",
            "Computador ligado durante o horário de uso; fechar o WHACRI interrompe temporariamente todos os Clientes.",
            "IP reservado no DHCP ou nome de computador estável, para o endereço não mudar.",
            "Espaço livre recomendado: pelo menos 2 GB para instalação, banco, logs e crescimento inicial.",
            "Backup e pasta de destino definidos antes de colocar o sistema em produção.",
        ]),
        heading("2.2 Computadores Cliente", 2),
        bullets([
            "Windows 10/11 de 64 bits e Microsoft Edge WebView2 disponível.",
            "Conectividade com o Servidor pela mesma rede, domínio ou VPN.",
            "Porta TCP 55123 liberada entre Cliente e Servidor.",
            "Usuário previamente cadastrado pelo administrador central.",
        ]),
        heading("2.3 Arquivos da publicação", 2),
        code(r"""
release\
  Whacri-GLPI-Servidor_0.3.0_x64-setup.exe
  Whacri-GLPI-Cliente_0.3.0_x64-setup.exe
  Configurar-Rede-Servidor.ps1
  LEIA-ME-REDE-E-ATUALIZACOES.md
"""),
        callout("Não misture os instaladores", "No Servidor use o instalador Servidor. Nos computadores de usuário use o instalador Cliente. Instalar o Cliente no Servidor não inicia PostgreSQL nem backend.", "warning"),
        PageBreak(),
    ])

    story.extend([
        heading("3. Gerar uma publicação no computador de desenvolvimento"),
        p("Esta seção é destinada ao responsável pelo código. O computador que apenas usa o WHACRI não precisa de Node.js, Java, PostgreSQL, Rust ou Maven."),
        heading("3.1 Dependências de compilação", 2),
        bullets([
            "Node.js e npm.",
            "Rust instalado pelo rustup, com cargo disponível no PATH.",
            "Visual Studio Build Tools com Desktop development with C++.",
            "Maven 3.9 e JDK compatível para compilar o backend.",
            "PostgreSQL instalado apenas na máquina de compilação para copiar o runtime portátil.",
            "Windows SDK com signtool.exe para assinatura comercial.",
        ]),
        heading("3.2 Comando completo", 2),
        code(r"""
cd C:\Users\Acrisson\mini-glpi-FontEnd
npm install
npm run installers
"""),
        p("O pipeline executa o lint, gera primeiro o Cliente, calcula seu SHA-256, incorpora o Cliente ao Servidor e por fim gera o instalador Servidor."),
        heading("3.3 Versões que devem ser alteradas", 2),
        data_table(
            ["Tipo de mudança", "Arquivos de versão", "Comando"],
            [
                ["Frontend ou backend", "src-tauri/tauri.conf.json e src-tauri/Cargo.toml", "npm run installer:server"],
                ["Aplicativo Cliente Tauri", "Os dois arquivos do Servidor e os dois de src-tauri-client", "npm run installers"],
            ],
            [46 * mm, 76 * mm, 47 * mm],
        ),
        callout("Publicação controlada", "Não publique a cada salvamento do código. Finalize a alteração, execute os testes, aumente a versão e gere uma versão identificável, por exemplo 0.3.1.", "info"),
        PageBreak(),
    ])

    story.extend([
        heading("4. Assinatura digital dos instaladores"),
        p("Para distribuição profissional, os instaladores devem ser assinados. Sem uma assinatura reconhecida, o SmartScreen pode mostrar aviso e o Smart App Control pode bloquear totalmente o EXE com a mensagem de que o Windows não pode acessar o arquivo."),
        callout("Bloqueio já identificado", "Um EXE com status <b>NotSigned</b> pode compilar perfeitamente e ainda assim ser bloqueado pelo Windows. Esse comportamento não deve ser contornado desativando a segurança; assine a publicação.", "danger"),
        heading("4.1 Configurar o certificado", 2),
        code(r"""
$env:WHACRI_CERT_THUMBPRINT = 'THUMBPRINT_DO_CERTIFICADO'
$env:WHACRI_REQUIRE_SIGNING = 'true'
npm run installers
"""),
        p("O certificado precisa ter finalidade Code Signing e chave privada acessível no repositório CurrentUser\\My ou LocalMachine\\My. O pipeline usa SHA-256, carimbo de tempo e verifica a assinatura ao final."),
        heading("4.2 Conferir antes de distribuir", 2),
        code(r"""
Get-AuthenticodeSignature .\release\Whacri-GLPI-Cliente_0.3.0_x64-setup.exe
Get-AuthenticodeSignature .\release\Whacri-GLPI-Servidor_0.3.0_x64-setup.exe
"""),
        p("O campo Status deve ser Valid. Em ambiente corporativo, uma autoridade certificadora interna também pode ser usada se a confiança for distribuída pela equipe de TI. Para clientes externos, prefira certificado reconhecido publicamente."),
        PageBreak(),
    ])

    story.extend([
        heading("5. Instalação do WHACRI Servidor"),
        heading("5.1 Instalar", 2),
        numbered([
            "Copie <b>Whacri-GLPI-Servidor_..._x64-setup.exe</b> para o computador principal.",
            "Confirme a assinatura digital em Propriedades > Assinaturas Digitais.",
            "Feche uma versão anterior do WHACRI antes da atualização. O encerramento normal também para Node.js, Spring Boot e PostgreSQL.",
            "Execute o instalador. A versão nova deve ser instalada sobre a anterior; o banco em LOCALAPPDATA não é removido.",
            "Abra WHACRI pelo menu Iniciar e aguarde a tela de preparação. No primeiro uso, a criação do PostgreSQL e das tabelas demora mais.",
        ]),
        heading("5.2 O que é criado", 2),
        data_table(
            ["Local", "Conteúdo"],
            [
                ["Pasta de instalação", "Executável, Java, Node.js, PostgreSQL, backend, frontend e pacote de atualização do Cliente"],
                ["%LOCALAPPDATA%\\com.whacri.glpi", "Banco, segredos, configurações e logs persistentes"],
                ["%LOCALAPPDATA%\\com.whacri.glpi\\postgresql\\data", "Cluster PostgreSQL central"],
                ["%LOCALAPPDATA%\\com.whacri.glpi\\logs", "startup.log, backend.log, frontend.log e logs do PostgreSQL"],
            ],
            [68 * mm, 101 * mm],
        ),
        callout("Conta do Windows", "Execute sempre o Servidor com a mesma conta do Windows. Outra conta possui outro LOCALAPPDATA e poderá aparentar um banco vazio.", "warning"),
        heading("5.3 Estado esperado", 2),
        code(r"""
Get-NetTCPConnection -LocalPort 55123,55432 -State Listen

# Esperado:
# 0.0.0.0:55123   -> acesso dos Clientes
# 127.0.0.1:55432 -> PostgreSQL somente local
"""),
        PageBreak(),
    ])

    story.extend([
        heading("6. Configuração de rede e firewall"),
        heading("6.1 Descobrir o endereço do Servidor", 2),
        code(r"""
ipconfig

# Exemplo correto observado:
# IPv4 Address . . . . . . . . . : 192.168.0.187
"""),
        callout("Atenção ao IP", "Digite <b>192.168.0.187</b>. O endereço 192.162.0.187 é diferente e não pertence à mesma rede local. Uma troca de 168 por 162 faz o Cliente aguardar até o timeout.", "warning"),
        heading("6.2 Rede privada, domínio e política de grupo", 2),
        p("Em uma máquina comum, o perfil pode ser alterado para Private. Em domínio, o perfil DomainAuthenticated é controlado pela organização e não deve ser forçado para Private."),
        code(r"""
Get-NetConnectionProfile -InterfaceAlias "Ethernet"
"""),
        data_table(
            ["NetworkCategory", "Ação"],
            [
                ["Private", "Criar a regra no perfil Private."],
                ["DomainAuthenticated", "Criar a regra no perfil Domain; não tentar mudar para Private."],
                ["Public", "Preferir correção pela TI. Se necessário, restringir a regra a LocalSubnet."],
            ],
            [52 * mm, 117 * mm],
        ),
        heading("6.3 Regra restrita à rede local", 2),
        code(r"""
$network = Get-NetConnectionProfile -InterfaceAlias "Ethernet"
$profile = switch ($network.NetworkCategory.ToString()) {
  "DomainAuthenticated" { "Domain" }
  "Private"             { "Private" }
  "Public"              { "Public" }
}

New-NetFirewallRule `
  -DisplayName "WHACRI Servidor - Rede Local" `
  -Direction Inbound -Action Allow -Protocol TCP `
  -LocalPort 55123 -Profile $profile -RemoteAddress LocalSubnet
"""),
        p("O PowerShell deve ser aberto com Executar como administrador. Se uma política de grupo bloquear a criação da regra, a equipe de domínio precisa liberar TCP 55123 para a sub-rede dos Clientes."),
        PageBreak(),
    ])

    story.extend([
        heading("7. Testar a comunicação antes de instalar Clientes"),
        heading("7.1 No Servidor", 2),
        code(r"""
Get-NetTCPConnection -LocalPort 55123 -State Listen
Invoke-RestMethod http://127.0.0.1:55123/health
"""),
        p("A porta deve aparecer em 0.0.0.0:55123 e o health deve retornar status UP."),
        heading("7.2 No computador Cliente", 2),
        code(r"""
Test-Connection 192.168.0.187 -Count 2
Test-NetConnection 192.168.0.187 -Port 55123
Invoke-RestMethod http://192.168.0.187:55123/health
"""),
        data_table(
            ["Ping", "TCP 55123", "Interpretação"],
            [
                ["True", "True", "Rede e aplicação acessíveis. Prosseguir com o Cliente."],
                ["True", "False", "Máquinas se enxergam, mas firewall bloqueia ou o Servidor escuta somente em 127.0.0.1."],
                ["False", "False", "IP incorreto, máquinas em redes diferentes, isolamento Wi-Fi/VLAN ou rota ausente."],
            ],
            [30 * mm, 31 * mm, 108 * mm],
        ),
        callout("Não avance com TCP falso", "Instalar novamente o Cliente não corrige uma porta fechada no Servidor. Resolva firewall, perfil de rede ou versão do Servidor primeiro.", "danger"),
        PageBreak(),
    ])

    story.extend([
        heading("8. Primeiro acesso e usuários"),
        heading("8.1 Criar o primeiro administrador", 2),
        numbered([
            "Abra o WHACRI Servidor e espere todos os serviços ficarem prontos.",
            "Quando o banco estiver vazio, a tela Primeiro acesso será exibida.",
            "Informe o e-mail do administrador e crie uma senha com no mínimo oito caracteres.",
            "Confirme a senha e escolha Criar administrador e entrar.",
            "Depois da criação, o fluxo inicial é desativado e o login normal passa a ser obrigatório.",
        ]),
        callout("Primeiro ADMIN central", "O primeiro administrador deve ser criado uma única vez no Servidor. Um computador Cliente não cria administrador e não possui banco próprio.", "success"),
        heading("8.2 Criar os demais usuários", 2),
        bullets([
            "Entre como ADMIN e abra Usuários.",
            "Cadastre nome, e-mail, setor/cargo, senha e perfil.",
            "Use ADMIN somente para administradores; atribua TÉCNICO, FINANCEIRO ou USUÁRIO conforme a função.",
            "Contas inativas não podem entrar. A reativação deve ser realizada por administrador.",
            "Cada usuário acessa o mesmo banco, mas as permissões são validadas no backend central.",
        ]),
        heading("8.3 Segurança de autenticação", 2),
        p("O Cliente envia credenciais ao Servidor pela rede local. O Node valida a sessão no backend e não confia no perfil declarado pelo navegador. O PostgreSQL e o backend Spring Boot não ficam expostos diretamente aos Clientes."),
        PageBreak(),
    ])

    story.extend([
        heading("9. Instalação do WHACRI Cliente"),
        numbered([
            "No computador do usuário, execute <b>Whacri-GLPI-Cliente_..._x64-setup.exe</b>.",
            "Abra WHACRI Cliente. Na primeira execução será exibida a tela de endereço do Servidor.",
            "Digite somente o IP ou nome, por exemplo <b>192.168.0.187</b> ou <b>SERVIDOR-TI</b>. Se a porta não for informada, 55123 será aplicada automaticamente.",
            "Clique em Conectar ao servidor. O Cliente consulta /health e salva o endereço somente se houver resposta válida.",
            "Na tela de login, entre com a conta criada pelo administrador central.",
        ]),
        *screenshot(CLIENT_SETUP, "Figura 2 - Primeira abertura do Cliente. Informe o IP correto do computador Servidor."),
        PageBreak(),
        heading("9.1 Resultado esperado", 2),
        p("Após a validação, o Cliente troca a tela local pela aplicação carregada do Servidor. Ele não inicia Java, Node.js nem PostgreSQL; apenas o executável Cliente e o WebView2 permanecem no computador."),
        *screenshot(CLIENT_CONNECTED, "Figura 3 - Login central carregado no Cliente após conexão com o Servidor."),
        callout("Servidor precisa permanecer aberto", "Se o WHACRI Servidor for fechado, os Clientes mostram erro de conexão. Os dados permanecem no banco e voltam a ficar disponíveis quando o Servidor for reaberto.", "warning"),
        PageBreak(),
    ])

    story.extend([
        heading("10. Atualizações do sistema"),
        heading("10.1 Mudança somente no frontend ou backend", 2),
        numbered([
            "Finalize a mudança e execute lint e testes.",
            "Aumente a versão do Servidor em src-tauri/tauri.conf.json e src-tauri/Cargo.toml.",
            "Gere npm run installer:server ou npm run installers.",
            "Assine e valide o instalador.",
            "Faça backup do Servidor.",
            "Feche o WHACRI no Servidor e instale a nova versão sobre a anterior.",
            "Abra o Servidor e valide /health. Os Clientes receberão as telas e APIs novas na próxima abertura/recarregamento.",
        ]),
        heading("10.2 Mudança no aplicativo Cliente Tauri", 2),
        numbered([
            "Aumente a versão também em src-tauri-client/tauri.conf.json e src-tauri-client/Cargo.toml.",
            "Execute npm run installers. O Cliente é gerado primeiro, assinado, calculado por SHA-256 e incorporado ao Servidor.",
            "Instale somente o novo Servidor no computador principal.",
            "Na próxima abertura, cada Cliente consulta o manifesto do Servidor.",
            "Se a versão publicada for maior, o Cliente exibe a tela de atualização antes do login.",
        ]),
        *screenshot(CLIENT_UPDATE, "Figura 4 - Atualização do Cliente oferecida automaticamente pelo Servidor."),
        PageBreak(),
    ])

    story.extend([
        heading("10.3 Como funciona o canal de atualização", 2),
        data_table(
            ["Etapa", "Responsável", "Validação"],
            [
                ["Compilar", "Computador de desenvolvimento", "Lint, testes, versões coerentes"],
                ["Assinar Cliente", "Pipeline de publicação", "Authenticode válido"],
                ["Publicar no Servidor", "Instalador Servidor", "Manifesto, versão e SHA-256"],
                ["Consultar", "Cliente ao iniciar", "Servidor acessível e versão maior"],
                ["Baixar", "Cliente", "Download pela rede local"],
                ["Verificar e instalar", "Cliente + usuário", "SHA-256 e assinatura digital"],
            ],
            [35 * mm, 54 * mm, 80 * mm],
        ),
        callout("Atualização não é cada Ctrl+S", "O canal distribui versões publicadas. Nunca instale automaticamente código ainda não testado. Uma publicação deve ter versão, testes, assinatura, backup e possibilidade de retorno.", "info"),
        heading("10.4 Publicação em pasta de rede", 2),
        p("Para automatizar a transferência até o Servidor, a organização pode criar uma pasta como \\SERVIDOR-TI\\WHACRI-Updates. O pipeline copia o instalador assinado para essa pasta. A instalação do Servidor deve ocorrer em janela controlada, pois reinicia o acesso de todos."),
        code(r"""
Copy-Item `
  .\release\Whacri-GLPI-Servidor_0.3.1_x64-setup.exe `
  \\SERVIDOR-TI\WHACRI-Updates\
"""),
        p("Não armazene senha administrativa dentro de scripts. Em domínio, use permissões da pasta, conta de serviço ou solução corporativa de implantação."),
        PageBreak(),
    ])

    story.extend([
        heading("11. Banco de dados, pgAdmin e backup"),
        heading("11.1 Conexão local pelo pgAdmin", 2),
        data_table(
            ["Campo", "Valor"],
            [
                ["Host", "127.0.0.1"],
                ["Porta", "55432"],
                ["Banco da aplicação", "evehx_db"],
                ["Banco de manutenção", "postgres"],
                ["Usuário", "postgres"],
                ["Senha", "%LOCALAPPDATA%\\com.whacri.glpi\\config\\database.secret"],
            ],
            [60 * mm, 109 * mm],
        ),
        callout("pgAdmin somente no Servidor", "O WHACRI precisa estar aberto para o PostgreSQL portátil responder. Não libere 55432 no firewall para os Clientes.", "warning"),
        heading("11.2 Backup manual seguro", 2),
        numbered([
            "Avise os usuários e feche o WHACRI Servidor normalmente.",
            "Confirme que as portas 55123 e 55432 não estão mais em LISTEN.",
            "Copie a pasta completa %LOCALAPPDATA%\\com.whacri.glpi para um destino protegido.",
            "Identifique a cópia com data, versão do sistema e responsável.",
            "Teste periodicamente a restauração em uma máquina isolada.",
        ]),
        heading("11.3 Restauração", 2),
        p("A restauração substitui dados e deve ser executada somente por responsável autorizado. Feche o Servidor, preserve uma cópia do estado atual, restaure a pasta completa para a mesma conta do Windows e abra o Servidor. Nunca misture arquivos de clusters PostgreSQL diferentes."),
        callout("Evite cópia com o banco aberto", "Copiar diretamente a pasta data enquanto o PostgreSQL grava pode produzir backup inconsistente. Para operação contínua, adote pg_dump e política de retenção automatizada.", "danger"),
        PageBreak(),
    ])

    story.extend([
        heading("12. Logs e coleta de diagnóstico"),
        p("Os logs ficam em %LOCALAPPDATA%\\com.whacri.glpi\\logs no computador Servidor."),
        data_table(
            ["Arquivo", "O que verificar"],
            [
                ["startup.log", "Sequência de inicialização, portas, endereço de rede e erro que interrompeu a abertura"],
                ["postgresql.log", "Corrupção, permissões, porta ocupada e desligamento inesperado"],
                ["postgresql-control.log", "Falha do pg_ctl ao iniciar ou parar"],
                ["backend.log", "Spring Boot, migração das tabelas, autenticação e conexão com o banco"],
                ["frontend.log", "Node.js, rotas, proxy e porta 55123"],
            ],
            [48 * mm, 121 * mm],
        ),
        heading("12.1 Comandos para suporte", 2),
        code(r"""
Get-Process whacri-glpi,node,java,postgres -ErrorAction SilentlyContinue
Get-NetTCPConnection -LocalPort 55123,55432 -State Listen
Get-NetConnectionProfile
Get-NetFirewallRule -DisplayName "WHACRI Servidor - Rede Local"
Get-Content "$env:LOCALAPPDATA\com.whacri.glpi\logs\startup.log"
"""),
        heading("12.2 Informações mínimas para abrir um chamado", 2),
        bullets([
            "Versão do Servidor e do Cliente.",
            "IP do Servidor e IP do Cliente.",
            "Resultado de Test-NetConnection para a porta 55123.",
            "Resultado de Get-NetTCPConnection no Servidor.",
            "Perfil da rede e regra de firewall.",
            "Horário exato da falha e arquivos de log correspondentes.",
            "Captura da mensagem sem expor senhas, tokens ou database.secret.",
        ]),
        PageBreak(),
    ])

    troubleshooting_rows = [
        ["Windows não pode acessar o EXE", "Smart App Control/Code Integrity bloqueou arquivo NotSigned.", "Assinar com certificado Code Signing confiável; conferir Get-AuthenticodeSignature. Não desativar segurança."],
        ["cargo metadata: program not found", "Rust/Cargo ausente do PATH.", "Instalar rustup, reabrir PowerShell e confirmar cargo --version."],
        ["com.tauri.dev não permitido", "Identificador padrão do Tauri.", "Definir identificador único, como com.whacri.glpi."],
        ["Cliente não conecta", "IP incorreto, Servidor fechado ou porta bloqueada.", "Usar 192.168.0.187, abrir Servidor e testar TCP 55123."],
        ["Ping True, TCP False", "Firewall ou processo ouvindo apenas em 127.0.0.1.", "Verificar regra e exigir 0.0.0.0:55123 no Servidor."],
        ["Set-NetConnectionProfile negado", "Sem elevação, domínio ou GPO.", "Executar elevado; em DomainAuthenticated usar perfil Domain; solicitar TI se GPO impedir."],
        ["Servidor mostra 127.0.0.1:55123", "Versão antiga ou configuração HOST local.", "Atualizar Servidor para versão LAN e confirmar HOST=0.0.0.0."],
        ["Tela branca por muito tempo", "Serviços ainda iniciando, cache antigo ou erro de frontend.", "Aguardar tela de carga; verificar startup.log e frontend.log; validar /health."],
        ["CMD preto aparece", "Processo filho iniciado sem modo oculto.", "Usar versão Tauri que aplica CREATE_NO_WINDOW; não iniciar node/java/pg_ctl manualmente."],
        ["Login não funciona", "Backend indisponível, senha incorreta, conta inativa ou banco errado.", "Verificar /health, backend.log, conta central e execução com a mesma conta do Windows."],
        ["PDF não baixa no Cliente", "Tentativa de gravar no Servidor ou bloqueio do WebView.", "Usar a versão que baixa Blob no computador Cliente; conferir pasta Downloads."],
        ["Atualização não aparece", "Versão do manifesto não é maior ou Cliente não alcança o Servidor.", "Conferir manifest, versões 0.3.x, SHA-256 e TCP 55123; reiniciar Cliente."],
        ["Porta 55123 ocupada", "Outro processo já usa a porta fixa.", "Identificar OwningProcess, encerrar conflito autorizado e reabrir WHACRI."],
        ["Banco parece vazio", "Servidor executado por outra conta do Windows.", "Usar a conta original ou restaurar corretamente o LOCALAPPDATA daquela conta."],
    ]
    story.extend([
        heading("13. Solução de problemas"),
        p("Use a tabela como roteiro inicial. Preserve os logs antes de reinstalar ou alterar dados."),
        data_table(["Sintoma", "Causa provável", "Correção"], troubleshooting_rows, [43 * mm, 55 * mm, 71 * mm]),
        PageBreak(),
    ])

    story.extend([
        heading("14. Procedimentos detalhados para falhas de rede"),
        heading("14.1 O Servidor abre localmente, mas nenhum Cliente entra", 2),
        numbered([
            "No Servidor, confirme que WHACRI Servidor - e não WHACRI Cliente - está aberto.",
            "Execute Get-NetTCPConnection -LocalPort 55123 -State Listen.",
            "Se não houver saída, consulte startup.log e frontend.log.",
            "Se LocalAddress for 127.0.0.1, atualize a instalação; o acesso LAN exige 0.0.0.0.",
            "Se LocalAddress for 0.0.0.0, verifique firewall, perfil Domain/Private/Public e LocalSubnet.",
            "No Cliente, confirme que o IP pertence à mesma rede. Compare os três primeiros blocos em uma máscara /24.",
            "Execute Test-NetConnection. Somente prossiga quando TcpTestSucceeded for True.",
        ]),
        heading("14.2 Erro de domínio ao mudar NetworkCategory", 2),
        p("A mensagem cita DomainAuthenticated ou Network List Manager Policies porque o perfil é administrado. Não tente substituir o perfil. Crie uma regra no perfil Domain, ou solicite a alteração na GPO."),
        code(r"""
$network = Get-NetConnectionProfile -InterfaceAlias "Ethernet"
$network.NetworkCategory

# Para DomainAuthenticated, a regra usa:
New-NetFirewallRule `
  -DisplayName "WHACRI Servidor - Rede Local" `
  -Direction Inbound -Action Allow -Protocol TCP `
  -LocalPort 55123 -Profile Domain -RemoteAddress LocalSubnet
"""),
        heading("14.3 Verificar se o endereço responde", 2),
        code(r"""
# No Cliente
Invoke-RestMethod http://192.168.0.187:55123/health

# Resposta esperada
status
------
UP
"""),
        PageBreak(),
    ])

    story.extend([
        heading("15. Checklist de implantação"),
        data_table(
            ["OK", "Verificação", "Responsável / observação"],
            [
                ["☐", "Servidor 64 bits escolhido e conta operacional definida", ""],
                ["☐", "Backup inicial e política de retenção definidos", ""],
                ["☐", "Instaladores assinados com Status Valid", ""],
                ["☐", "WHACRI Servidor instalado somente no computador principal", ""],
                ["☐", "Primeiro ADMIN criado e credencial guardada com segurança", ""],
                ["☐", "Porta 55123 em 0.0.0.0 e 55432 em 127.0.0.1", ""],
                ["☐", "Regra de firewall restrita ao perfil correto e LocalSubnet", ""],
                ["☐", "IP reservado ou nome do Servidor estável", ""],
                ["☐", "Test-NetConnection aprovado em um Cliente real", ""],
                ["☐", "Cliente instalado sem Java/PostgreSQL local", ""],
                ["☐", "Login de ADMIN, TÉCNICO e USUÁRIO validado", ""],
                ["☐", "Download de PDF validado no Cliente", ""],
                ["☐", "Atualização simulada com versão maior e SHA-256 correto", ""],
                ["☐", "Procedimento de suporte e logs comunicado à equipe", ""],
            ],
            [13 * mm, 102 * mm, 54 * mm],
        ),
        Spacer(1, 7 * mm),
        callout("Aceite de produção", "Somente libere o uso geral quando conectividade, autenticação, backup, assinatura e atualização estiverem validados em pelo menos um Servidor e um Cliente físico diferentes.", "success"),
        heading("15.1 Checklist de cada atualização", 2),
        bullets([
            "Issue/mudança identificada e revisada.",
            "Versão incrementada corretamente.",
            "npm run lint e testes do backend aprovados.",
            "Cliente gerado antes do Servidor quando houver alteração no shell.",
            "Assinaturas com Status Valid e SHA-256 registrado.",
            "Backup concluído antes de atualizar o Servidor.",
            "Janela de indisponibilidade comunicada.",
            "Health, login e uma operação de leitura/escrita validados após atualização.",
            "Plano de retorno disponível.",
        ]),
        PageBreak(),
    ])

    story.extend([
        heading("16. Referência rápida de comandos"),
        heading("Desenvolvimento", 2),
        code(r"""
npm run lint
npm run installer:client
npm run installer:server
npm run installers
"""),
        heading("Servidor", 2),
        code(r"""
ipconfig
Get-NetConnectionProfile
Get-NetTCPConnection -LocalPort 55123,55432 -State Listen
Invoke-RestMethod http://127.0.0.1:55123/health
Get-NetFirewallRule -DisplayName "WHACRI Servidor - Rede Local"
"""),
        heading("Cliente", 2),
        code(r"""
Test-Connection 192.168.0.187 -Count 2
Test-NetConnection 192.168.0.187 -Port 55123
Invoke-RestMethod http://192.168.0.187:55123/health
"""),
        heading("Assinatura e integridade", 2),
        code(r"""
Get-AuthenticodeSignature .\Whacri-GLPI-Servidor_0.3.1_x64-setup.exe
Get-FileHash .\Whacri-GLPI-Servidor_0.3.1_x64-setup.exe -Algorithm SHA256
"""),
        heading("Locais importantes", 2),
        data_table(
            ["Item", "Caminho"],
            [
                ["Banco", "%LOCALAPPDATA%\\com.whacri.glpi\\postgresql\\data"],
                ["Segredo PostgreSQL", "%LOCALAPPDATA%\\com.whacri.glpi\\config\\database.secret"],
                ["Logs", "%LOCALAPPDATA%\\com.whacri.glpi\\logs"],
                ["Configuração Cliente", "%LOCALAPPDATA%\\com.whacri.glpi.client\\config\\server-url.txt"],
                ["Publicação", "C:\\Users\\Acrisson\\mini-glpi-FontEnd\\release"],
            ],
            [55 * mm, 114 * mm],
        ),
        Spacer(1, 10 * mm),
        callout("Fim do manual", "Mantenha este PDF junto à versão correspondente dos instaladores. Atualize o documento quando portas, caminhos, processo de assinatura ou arquitetura forem alterados.", "info"),
    ])

    return story


def generate_pdf() -> Path:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    TMP_DIR.mkdir(parents=True, exist_ok=True)

    width, height = A4
    cover_frame = Frame(28 * mm, 22 * mm, width - 50 * mm, height - 40 * mm, id="cover", leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    body_frame = Frame(20 * mm, 18 * mm, width - 40 * mm, height - 36 * mm, id="body", leftPadding=0, rightPadding=0, topPadding=3 * mm, bottomPadding=3 * mm)

    document = ManualDocTemplate(
        str(OUTPUT_FILE),
        pagesize=A4,
        title="Manual completo de instalação e atualização do WHACRI GLPI",
        author="Evehx Engenharia",
        subject="Instalação do Servidor e Cliente, rede, atualizações e diagnóstico",
        creator="WHACRI Documentation Pipeline",
        leftMargin=20 * mm,
        rightMargin=20 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
    )
    document.addPageTemplates([
        PageTemplate(id="Cover", frames=[cover_frame], onPage=cover_page),
        PageTemplate(id="Body", frames=[body_frame], onPage=body_page),
    ])
    document.multiBuild(build_story())
    return OUTPUT_FILE


if __name__ == "__main__":
    print(generate_pdf())
