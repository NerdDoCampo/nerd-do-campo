import re, html, os, tempfile
# Requer fpdf2 + Pillow e fonte DejaVu Sans.
# Rodar da raiz do repo: python3 docs/manuais/gerar_manuais.py
# (sem fpdf2 no sistema: python3 -m venv /tmp/manvenv &&
#  /tmp/manvenv/bin/pip install fpdf2 pillow &&
#  /tmp/manvenv/bin/python docs/manuais/gerar_manuais.py)
# Gera manual.pdf (PT), manual-en.pdf e manual-es.pdf. O manual do Super
# NAO vai pra public/ (v1.81): vira supabase/functions/manual-super/manual.ts,
# servido so a superadmin logado pela Edge Function manual-super.
# Idioma detectado pelo lang do HTML; capa, sumário e dicas localizados.
# Visual: capa vibrante (opção C) + guia por tarefas (opção A),
# nas cores reais do site (src/Conheca.jsx / Admin):
#   verde #0B3D2E · verde2 #174D36 · verde3 #1F5C3E
#   dourado #E8A020 · creme #F0E8D0 · sálvia #8FAF9A · fundo #091F15
from fpdf import FPDF

VERDE = (0x0B, 0x3D, 0x2E)
VERDE2 = (0x17, 0x4D, 0x36)
VERDE3 = (0x1F, 0x5C, 0x3E)
DOURADO = (0xE8, 0xA0, 0x20)
CREME = (0xF0, 0xE8, 0xD0)
SALVIA = (0x8F, 0xAF, 0x9A)
FUNDO = (0x09, 0x1F, 0x15)
TEXTO = (0x1A, 0x2E, 0x24)
BRANCO = (255, 255, 255)

# textos fixos do PDF por idioma (o resto vem do HTML de cada manual)
LOC = {
    'pt': dict(versao='Versão', sumario='Sumário',
               tagline='Guia por tarefas: ache o que você quer fazer, siga os passos e pronto.',
               gratis='nerddocampo.com.br · gratuito para o seu time',
               dicas=('Dica:', 'NOVO', 'Atenção', 'Importante')),
    'en': dict(versao='Version', sumario='Contents',
               tagline="Task-based guide: find what you want to do, follow the steps and you're done.",
               gratis='nerddocampo.com.br · free for your team',
               dicas=('Tip:', 'NEW', 'Note', 'Important', 'Warning')),
    'es': dict(versao='Versión', sumario='Sumario',
               tagline='Guía por tareas: encontrá lo que querés hacer, seguí los pasos y listo.',
               gratis='nerddocampo.com.br · gratis para tu equipo',
               dicas=('Consejo:', 'NUEVO', 'Atención', 'Importante', 'Nota')),
}

# imagem do site por capítulo (só manual do usuário)
IMG_CAP = {
    '7': 'public/recurso-presenca.webp',
    '8': 'public/recurso-financeiro.webp',
    '10': 'public/recurso-estatisticas.webp',
    '11': 'public/recurso-whatsapp.webp',
}


def _jpg(webp):
    from PIL import Image
    im = Image.open(webp).convert('RGB')
    out = os.path.join(tempfile.gettempdir(), os.path.basename(webp) + '.jpg')
    im.save(out, quality=85)
    return out


class Manual(FPDF):
    titulo_curto = ''
    versao = ''

    def header(self):
        if self.page_no() == 1:
            return
        self.set_fill_color(*VERDE)
        self.rect(0, 0, 210, 13, 'F')
        self.set_fill_color(*DOURADO)
        self.rect(0, 13, 210, 1.2, 'F')
        self.set_xy(14, 3.5)
        self.set_font('DejaVu', 'B', 9)
        self.set_text_color(*CREME)
        self.cell(120, 6, 'NERD DO CAMPO')
        self.set_font('DejaVu', '', 8.5)
        self.set_text_color(*SALVIA)
        self.cell(62, 6, f'{self.titulo_curto} · v{self.versao}', align='R')
        self.set_y(20)

    def footer(self):
        if self.page_no() == 1:
            return
        self.set_y(-14)
        self.set_font('DejaVu', '', 8.5)
        self.set_text_color(*VERDE3)
        self.cell(90, 6, 'nerddocampo.com.br')
        self.set_font('DejaVu', 'B', 9)
        self.cell(92, 6, str(self.page_no()), align='R')


def _texto(inner):
    t = html.unescape(re.sub(r'<[^>]+>', '', inner)).strip()
    t = re.sub(r'[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F]', '', t)
    return re.sub(r'\s+', ' ', t).strip()


def gerar(html_path, pdf_path, com_imagens=False):
    src = open(html_path, encoding='utf-8').read()
    titulo = _texto(re.search(r'<title>(.*?)</title>', src, re.S).group(1))
    versao = re.search(r'v(\d+\.\d+\.\d+)', titulo).group(1)
    body = re.search(r'<body>(.*)</body>', src, re.S).group(1)
    blocks = [(tag, _texto(inner)) for tag, inner in
              re.findall(r'<(h1|h2|p)>(.*?)</\1>', body, re.S)]
    # fora a linha "Versão X · AAAA" (a capa já mostra a versão);
    # o changelog inteiro entra, inclusive a entrada mais nova
    blocks = [(t, x) for t, x in blocks
              if x and not re.fullmatch(r'(Versão|Version|Versión) [\d.]+ · \d{4}', x)]
    m_lang = re.search(r"<html lang='([a-z]{2})", src)
    loc = LOC.get(m_lang.group(1) if m_lang else 'pt', LOC['pt'])
    nome = blocks[0][1]
    subtitulo = blocks[1][1] if len(blocks) > 1 else ''

    pdf = Manual(format='A4')
    pdf.titulo_curto = nome
    pdf.versao = versao
    pdf.set_title(titulo)  # título interno = versão atual, sempre
    pdf.set_author('Nerd do Campo')
    pdf.set_auto_page_break(True, margin=18)
    pdf.set_margins(14, 20, 14)
    pdf.add_font('DejaVu', '', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')
    pdf.add_font('DejaVu', 'B', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf')

    # ---------- CAPA (opção C, cores do site) ----------
    pdf.add_page()
    pdf.set_fill_color(*FUNDO)
    pdf.rect(0, 0, 210, 297, 'F')
    pdf.set_fill_color(*VERDE)
    pdf.rect(0, 0, 210, 190, 'F')
    pdf.set_fill_color(*DOURADO)
    pdf.rect(0, 190, 210, 2.5, 'F')
    if os.path.exists('public/logo.webp'):
        pdf.image(_jpg('public/logo.webp'), x=70, y=22, w=70)
    pdf.set_xy(14, 104)
    pdf.set_font('DejaVu', 'B', 34)
    pdf.set_text_color(*CREME)
    pdf.multi_cell(182, 15, nome, align='C')
    pdf.set_x(14)
    pdf.set_font('DejaVu', '', 14)
    pdf.set_text_color(*SALVIA)
    pdf.multi_cell(182, 8, subtitulo, align='C')
    # selo de versão dourado
    y = pdf.get_y() + 8
    pdf.set_fill_color(*DOURADO)
    pdf.rect(75, y, 60, 12, 'F')
    pdf.set_xy(75, y + 2)
    pdf.set_font('DejaVu', 'B', 12)
    pdf.set_text_color(*FUNDO)
    pdf.cell(60, 8, f"{loc['versao']} {versao}", align='C')
    pdf.set_xy(14, 212)
    pdf.set_font('DejaVu', 'B', 13)
    pdf.set_text_color(*CREME)
    pdf.multi_cell(182, 8, loc['tagline'], align='C')
    pdf.set_x(14)
    pdf.set_font('DejaVu', '', 11)
    pdf.set_text_color(*SALVIA)
    pdf.multi_cell(182, 7, loc['gratis'], align='C')

    # ---------- CONTEÚDO (opção A) ----------
    pdf.add_page()

    def banner(texto):
        if pdf.get_y() > 245:
            pdf.add_page()
        pdf.ln(5)
        y = pdf.get_y()
        pdf.set_fill_color(*VERDE)
        pdf.rect(14, y, 182, 13, 'F')
        pdf.set_fill_color(*DOURADO)
        pdf.rect(14, y, 3, 13, 'F')
        pdf.set_xy(21, y + 3)
        pdf.set_font('DejaVu', 'B', 13.5)
        pdf.set_text_color(*CREME)
        pdf.cell(172, 7, texto)
        pdf.set_y(y + 17)

    viu_h2 = False
    sumario_aberto = False
    pendente_num = None
    proximo_num = 1
    for tag, text in blocks[2:]:  # pula h1 e subtítulo (capa já mostra)
        if tag == 'h2':
            viu_h2 = True
            pendente_num = None
            banner(text)
            m = re.match(r'(\d+) ·', text)
            if com_imagens and m and m.group(1) in IMG_CAP and os.path.exists(IMG_CAP[m.group(1)]):
                img = _jpg(IMG_CAP[m.group(1)])
                from PIL import Image
                w, h = Image.open(img).size
                larg = 150
                alt = larg * h / w
                if pdf.get_y() + alt > 272:
                    pdf.add_page()
                pdf.image(img, x=(210 - larg) / 2, y=pdf.get_y(), w=larg)
                pdf.set_y(pdf.get_y() + alt + 5)
            continue

        if not viu_h2 and not text.startswith('•'):
            # sumário: "título / N / título / N ..." e no fim "N título"
            if not sumario_aberto:
                sumario_aberto = True
                banner(loc['sumario'])
            if re.fullmatch(r'\d+', text):
                pendente_num = text
                continue
            m_num = re.match(r'(\d+)\s+(.*)', text)
            if m_num and not pendente_num:
                pendente_num, text = m_num.group(1), m_num.group(2)
            num = pendente_num or str(proximo_num)
            proximo_num = int(num) + 1
            pendente_num = None
            if pdf.get_y() > 268:
                pdf.add_page()
            y = pdf.get_y()
            pdf.set_fill_color(*DOURADO)
            pdf.ellipse(14, y, 8, 8, 'F')
            pdf.set_xy(14, y + 1.2)
            pdf.set_font('DejaVu', 'B', 9)
            pdf.set_text_color(*FUNDO)
            pdf.cell(8, 5.5, num, align='C')
            pdf.set_xy(26, y + 0.8)
            pdf.set_font('DejaVu', 'B', 11)
            pdf.set_text_color(*VERDE)
            pdf.multi_cell(170, 6.5, text)
            pdf.ln(2)
            continue

        if re.match(r'\d+\.\d+ ', text):  # subtítulo de tarefa
            if pdf.get_y() > 258:
                pdf.add_page()
            pdf.ln(3.5)
            y = pdf.get_y()
            pdf.set_fill_color(*DOURADO)
            pdf.rect(14, y + 0.5, 2.2, 6.5, 'F')
            pdf.set_xy(19, y)
            pdf.set_font('DejaVu', 'B', 12)
            pdf.set_text_color(*VERDE2)
            pdf.multi_cell(177, 7, text)
            pdf.ln(1)
            continue

        if text.startswith(loc['dicas']):
            pdf.set_font('DejaVu', '', 10.5)
            linhas = pdf.multi_cell(168, 5.8, text, dry_run=True, output='LINES')
            alt = max(11, len(linhas) * 5.8 + 5)
            if pdf.get_y() + alt > 274:
                pdf.add_page()
            y = pdf.get_y()
            pdf.set_fill_color(*CREME)
            pdf.rect(14, y, 182, alt, 'F')
            pdf.set_fill_color(*DOURADO)
            pdf.rect(14, y, 3, alt, 'F')
            pdf.set_xy(21, y + 2.5)
            pdf.set_text_color(*TEXTO)
            pdf.multi_cell(168, 5.8, text)
            pdf.set_y(y + alt + 3.5)
            continue

        if text.startswith('•'):
            y = pdf.get_y()
            pdf.set_fill_color(*DOURADO)
            pdf.ellipse(15.5, y + 2, 2.4, 2.4, 'F')
            pdf.set_xy(21, y)
            pdf.set_font('DejaVu', '', 10.5)
            pdf.set_text_color(*TEXTO)
            pdf.multi_cell(175, 5.8, text[1:].strip())
            pdf.ln(2)
            continue

        pdf.set_x(14)
        pdf.set_font('DejaVu', '', 10.5)
        pdf.set_text_color(*TEXTO)
        pdf.multi_cell(182, 5.8, text)
        pdf.ln(2.2)

    pdf.output(pdf_path)
    print(pdf_path, pdf.pages_count, 'paginas', '| titulo:', titulo)


gerar('docs/manuais/manual-usuario.html', 'public/manual.pdf', com_imagens=True)
gerar('docs/manuais/manual-usuario-en.html', 'public/manual-en.pdf', com_imagens=True)
gerar('docs/manuais/manual-usuario-es.html', 'public/manual-es.pdf', com_imagens=True)
# Manual do Super: embutido na Edge Function autenticada, fora de public/.
import json as _json
_html_super = open('docs/manuais/manual-super.html', encoding='utf-8').read()
open('supabase/functions/manual-super/manual.ts', 'w', encoding='utf-8').write(
    '// Gerado por docs/manuais/gerar_manuais.py — nao editar a mao.\n'
    'export const MANUAL_SUPER_HTML = ' + _json.dumps(_html_super) + ';\n')
print('supabase/functions/manual-super/manual.ts', len(_html_super), 'chars')

# v1.88: manifest de hashes (trava de regeneracao no CI)
import hashlib as _hashlib
_arqs = ['docs/manuais/manual-usuario.html', 'docs/manuais/manual-usuario-en.html',
         'docs/manuais/manual-usuario-es.html', 'docs/manuais/manual-super.html',
         'public/manual.pdf', 'public/manual-en.pdf', 'public/manual-es.pdf',
         'supabase/functions/manual-super/manual.ts']
_versao = _json.load(open('package.json', encoding='utf-8'))['version']
open('docs/manuais/manifest.json', 'w', encoding='utf-8').write(_json.dumps(
    {'versao': _versao,
     'arquivos': {a: _hashlib.sha256(open(a, 'rb').read()).hexdigest() for a in _arqs}},
    indent=2) + '\n')
print('docs/manuais/manifest.json', _versao)
