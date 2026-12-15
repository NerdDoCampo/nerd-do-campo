import re, html, sys
# Requer fpdf2 (pip install fpdf2) e fonte DejaVu Sans.
# Rodar da raiz do repo: python3 docs/manuais/gerar_manuais.py
# Gera PDFs UTF-8 com fonte embutida (sem mojibake UsuÃ¡rio/VersÃ£o).
from fpdf import FPDF

def gerar(html_path, pdf_path, titulo):
    src = open(html_path, encoding='utf-8').read()
    body = re.search(r'<body>(.*)</body>', src, re.S).group(1)
    blocks = re.findall(r'<(h1|h2|p)>(.*?)</\1>', body, re.S)
    pdf = FPDF(format='A4')
    pdf.set_title(titulo)
    pdf.set_author('Nerd do Campo')
    pdf.set_auto_page_break(True, margin=18)
    pdf.add_font('DejaVu', '', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')
    pdf.add_font('DejaVu', 'B', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf')
    pdf.add_page()
    for tag, inner in blocks:
        text = html.unescape(re.sub(r'<[^>]+>', '', inner)).strip()
        text = re.sub(r'[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F]', '', text)
        text = re.sub(r'\s+', ' ', text).strip()
        if not text:
            continue
        if tag == 'h1':
            pdf.set_font('DejaVu', 'B', 20)
            pdf.multi_cell(0, 10, text)
            pdf.ln(4)
        elif tag == 'h2':
            if pdf.get_y() > 255:
                pdf.add_page()
            pdf.ln(4)
            pdf.set_font('DejaVu', 'B', 13)
            pdf.multi_cell(0, 7, text)
            pdf.ln(2)
        else:
            pdf.set_font('DejaVu', '', 10.5)
            pdf.multi_cell(0, 5.8, text)
            pdf.ln(2.5)
    pdf.output(pdf_path)
    print(pdf_path, pdf.pages_count, 'paginas')

gerar('docs/manuais/manual-usuario.html', 'public/manual.pdf', 'Manual do Usuário v1.58.0')
gerar('docs/manuais/manual-super.html', 'public/manual-super.pdf', 'Manual do Super Admin v1.58.0')
