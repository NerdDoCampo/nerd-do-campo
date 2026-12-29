#!/usr/bin/env python3
"""v1.121 contrato de RESPOSTA (auditoria v1.118 cruzamento M1).

Valida a fixture gerada no Postgres efemero do ensaio
(scripts/fixture-resposta.sql.txt, chamada por ensaiar-sql.sh)
contra scripts/contrato-resposta.json: o formato que o front
consome das RPCs de link/Super. Chave renomeada, removida ou
adicionada, tipo trocado e lista vazia onde a fixture prova item
quebram o CI -- antes retorno de RPC so existia nos mocks do Jest
e renomear chave no delta passava verde quebrando a tela.

v1.127 (auditoria v1.124 cruzamento M4): contrato SEMANTICO --
spec folha pode ser objeto {tipo: texto|numero|booleano,
aceita_nulo, enum, formato: data|datahora|uuid|email, inteiro,
min, max, min_len, max_len}; lista aceita max e ordenado_por
{campo, ordem}. Nulo onde a fixture prova valor, enum fora do
dominio, data malformada e contagem negativa reprovam. Contrato
minimo das Edge em scripts/contrato-edge.json (--edge): chave de
retorno renomeada na fonte quebra o CI.

Uso: python3 scripts/validar-resposta.py <fixture.json>
     python3 scripts/validar-resposta.py --edge
Testes: scripts/validar-resposta.test.py (rodam no CI de push).
"""
import datetime
import glob
import json
import os
import re
import sys

CONTRATO = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                        "contrato-resposta.json")


def tipo_de(valor):
    if valor is None:
        return "nulo"
    if isinstance(valor, bool):
        return "booleano"
    if isinstance(valor, (int, float)):
        return "numero"
    if isinstance(valor, str):
        return "texto"
    if isinstance(valor, list):
        return "lista"
    if isinstance(valor, dict):
        return "objeto"
    return type(valor).__name__


FORMATOS = {
    "data": re.compile(r"^\d{4}-\d{2}-\d{2}$"),
    "datahora": re.compile(
        r"^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?"
        r"(Z|[+-]\d{2}:?\d{2})?$"),
    "uuid": re.compile(
        r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-"
        r"[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"),
    "email": re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$"),
}


def conferir_folha(valor, spec, caminho, erros):
    """Folha semantica v1.127: tipo + nulo/enum/formato/faixa."""
    tipo = spec["tipo"]
    if valor is None:
        if not spec.get("aceita_nulo"):
            erros.append(f"{caminho}: nulo onde o contrato exige {tipo}")
        return
    if tipo_de(valor) != tipo:
        erros.append(f"{caminho}: tipo {tipo_de(valor)} fora de [{tipo!r}]")
        return
    if "enum" in spec and valor not in spec["enum"]:
        erros.append(f"{caminho}: {valor!r} fora do enum {spec['enum']}")
    if tipo == "texto":
        fmt = spec.get("formato")
        if fmt and not FORMATOS[fmt].match(valor):
            erros.append(f"{caminho}: {valor!r} fora do formato {fmt}")
        elif fmt in ("data", "datahora"):
            # v1.132 (M2): regex aceitava 2026-99-99; calendario real
            try:
                datetime.date.fromisoformat(valor[:10])
                if fmt == "datahora":
                    datetime.time.fromisoformat(
                        valor[11:19].replace(" ", "T")[:8])
            except ValueError:
                erros.append(
                    f"{caminho}: {valor!r} nao e data real ({fmt})")
        if len(valor) < spec.get("min_len", 0):
            erros.append(f"{caminho}: texto curto demais ({len(valor)})")
        if "max_len" in spec and len(valor) > spec["max_len"]:
            erros.append(f"{caminho}: texto longo demais ({len(valor)})")
    if tipo == "numero":
        if spec.get("inteiro") and int(valor) != valor:
            erros.append(f"{caminho}: {valor} nao e inteiro")
        if "min" in spec and valor < spec["min"]:
            erros.append(f"{caminho}: {valor} abaixo do minimo {spec['min']}")
        if "max" in spec and valor > spec["max"]:
            erros.append(f"{caminho}: {valor} acima do maximo {spec['max']}")


def conferir(valor, spec, caminho, erros, exigir_min=True):
    """spec: 'texto' | ['texto','nulo'] | {tipo: objeto|lista, ...}"""
    if isinstance(spec, dict) and spec.get("tipo") in (
            "texto", "numero", "booleano"):
        conferir_folha(valor, spec, caminho, erros)
        return
    if isinstance(spec, (str, list)):
        aceitos = [spec] if isinstance(spec, str) else spec
        if tipo_de(valor) not in aceitos:
            erros.append(
                f"{caminho}: tipo {tipo_de(valor)} fora de {aceitos}")
        return
    if spec.get("tipo") == "objeto":
        if not isinstance(valor, dict):
            erros.append(f"{caminho}: esperado objeto, veio {tipo_de(valor)}")
            return
        esperadas = set(spec["chaves"])
        reais = set(valor)
        for chave in sorted(esperadas - reais):
            erros.append(f"{caminho}.{chave}: chave ausente na resposta")
        for chave in sorted(reais - esperadas):
            erros.append(
                f"{caminho}.{chave}: chave nova nao declarada no contrato")
        for chave in sorted(esperadas & reais):
            conferir(valor[chave], spec["chaves"][chave],
                     f"{caminho}.{chave}", erros, exigir_min)
        return
    if spec.get("tipo") == "lista":
        if not isinstance(valor, list):
            erros.append(f"{caminho}: esperado lista, veio {tipo_de(valor)}")
            return
        minimo = spec.get("min", 0) if exigir_min else 0
        if len(valor) < minimo:
            erros.append(
                f"{caminho}: {len(valor)} itens, esperado >= {minimo} "
                "(fixture nao provou o formato do item)")
        if "max" in spec and len(valor) > spec["max"]:
            erros.append(f"{caminho}: {len(valor)} itens, maximo {spec['max']}")
        ordem = spec.get("ordenado_por")
        if ordem and all(isinstance(i, dict) for i in valor):
            campo = ordem["campo"]
            chaves = [i.get(campo) for i in valor]
            esperado = sorted(
                chaves, key=lambda v: (v is None, str(type(v)),
                                       v if isinstance(v, (int, float))
                                       and not isinstance(v, bool)
                                       else str(v)),
                reverse=ordem.get("ordem") == "desc")
            if chaves != esperado:
                erros.append(
                    f"{caminho}: fora de ordem por {campo} "
                    f"({ordem.get('ordem', 'asc')})")
        for i, item in enumerate(valor):
            conferir(item, spec["item"], f"{caminho}[{i}]", erros, exigir_min)
        return
    erros.append(f"{caminho}: spec desconhecida {spec!r}")


def conferir_contrato_completo(contrato):
    """v1.132 (M2): contrato semantico completo e trava, nao promessa:
    folha legada (string/lista de tipos) ou lista sem max reprova --
    folha nova nasce semantica."""
    erros = []

    def andar(spec, caminho):
        if isinstance(spec, (str, list)):
            erros.append(f"{caminho}: folha legada {spec!r} "
                         "(migrar p/ objeto semantico)")
        elif isinstance(spec, dict) and spec.get("tipo") == "objeto":
            for k, v in spec["chaves"].items():
                andar(v, f"{caminho}.{k}")
        elif isinstance(spec, dict) and spec.get("tipo") == "lista":
            if "max" not in spec:
                erros.append(f"{caminho}: lista sem max")
            andar(spec["item"], caminho + "[]")

    for chave, spec in contrato.items():
        if not chave.startswith("_"):
            andar(spec, chave)
    return erros


def validar(fixture, contrato):
    erros = []
    if not isinstance(fixture, dict):
        return ["fixture nao e objeto JSON"]
    esperadas = {k for k in contrato if not k.startswith("_")}
    for chave in sorted(esperadas - set(fixture)):
        erros.append(f"{chave}: RPC ausente na fixture")
    for chave in sorted(set(fixture) - esperadas):
        erros.append(f"{chave}: fixture sem contrato declarado")
    for chave in sorted(esperadas & set(fixture)):
        conferir(fixture[chave], contrato[chave], chave, erros)
    return erros


def validar_mocks(mocks, contrato):
    """v1.124 (M2): mocks do E2E (e2e/mocks-rpc.json) contra o mesmo
    contrato -- mock inventado (camisa numero, chave a mais/menos)
    reprova. Lista vazia vale no mock (min e da fixture do banco)."""
    erros = []
    if not isinstance(mocks, dict):
        return ["mocks nao e objeto JSON"]
    for chave in sorted(mocks):
        if chave not in contrato or chave.startswith("_"):
            erros.append(f"{chave}: mock de RPC sem contrato declarado")
        else:
            conferir(mocks[chave], contrato[chave], chave, erros,
                     exigir_min=False)
    return erros


def validar_edge(raiz=None):
    """Contrato das Edge (M4 + v1.132 M2): chave de retorno na fonte,
    inventario automatico dos slugs que a tela chama, codigos de
    erro completos nos dois sentidos e status HTTP declarados."""
    raiz = raiz or os.path.dirname(os.path.dirname(
        os.path.abspath(__file__)))
    with open(os.path.join(raiz, "scripts", "contrato-edge.json"),
              encoding="utf-8") as f:
        contrato = json.load(f)
    erros = []
    declarados = {k for k in contrato if not k.startswith("_")}
    # inventario: functions/v1/<slug> em src/ (sem teste)
    chamados = set()
    for caminho in glob.glob(os.path.join(raiz, "src", "**", "*.js*"),
                             recursive=True):
        if ".test." in caminho:
            continue
        chamados.update(re.findall(
            r"functions/v1/([a-z0-9-]+)",
            open(caminho, encoding="utf-8").read()))
    webhook = set(contrato.get("_webhook_sem_tela", []))
    for slug in sorted(chamados - declarados):
        erros.append(f"{slug}: Edge chamada pela tela sem contrato")
    for slug in sorted(declarados - chamados - webhook):
        erros.append(f"{slug}: contrato de Edge que a tela nao chama "
                     "(declarar em _webhook_sem_tela se for webhook)")
    for slug in sorted(declarados):
        spec = contrato[slug]
        caminho = os.path.join(
            raiz, "supabase", "functions", slug, "index.ts")
        if not os.path.exists(caminho):
            erros.append(f"{slug}: fonte ausente")
            continue
        fonte = open(caminho, encoding="utf-8").read()
        for chave in spec["chaves_retorno"]:
            if not re.search(r"(?<![\w])" + re.escape(chave) + r"\s*[:),}]", fonte):
                erros.append(
                    f"{slug}: chave de retorno {chave!r} sumiu da fonte")
        erros_fonte = set(re.findall(r'erro:\s*"([a-z_]+)"', fonte))
        for codigo in sorted(erros_fonte - set(spec.get("erros", []))):
            erros.append(f"{slug}: codigo de erro {codigo!r} na fonte "
                         "sem declarar no contrato")
        for codigo in sorted(set(spec.get("erros", [])) - erros_fonte):
            erros.append(f"{slug}: codigo de erro {codigo!r} declarado "
                         "sumiu da fonte")
        status_fonte = {int(n) for n in re.findall(
            r"status\s*[:=]\s*(\d{3})|,\s*(\d{3})\)", fonte)
            for n in n if n}
        # 200 e o default do helper json() das funcoes
        if "status = 200" in fonte or "status: 200" in fonte:
            status_fonte.add(200)
        for st in sorted(status_fonte - set(spec.get("status", []))):
            erros.append(f"{slug}: status HTTP {st} na fonte sem "
                         "declarar no contrato")
    return erros


def validar_mocks_tabela(raiz=None):
    """M5: mock de tabela do E2E contra colunas do snapshot --
    coluna inventada no mock reprova (antes so RPC era validado)."""
    raiz = raiz or os.path.dirname(os.path.dirname(
        os.path.abspath(__file__)))
    with open(os.path.join(raiz, "e2e", "mocks-tabela.json"),
              encoding="utf-8") as f:
        mocks = json.load(f)
    snapshot = open(os.path.join(
        raiz, "docs", "banco", "schema-producao.sql.txt"),
        encoding="utf-8").read()
    colunas = {}
    tipos = {}
    for m in re.finditer(
            r'create table public\."?(\w+)"? \((.*?)\n\);',
            snapshot, re.S | re.I):
        cols = set()
        for linha in m.group(2).splitlines():
            cm = re.match(r'\s*"?(\w+)"?\s+([a-z]+(?: [a-z]+)?)', linha)
            if cm and cm.group(1).lower() not in (
                    "primary", "unique", "check", "constraint", "foreign"):
                cols.add(cm.group(1))
                tipos.setdefault(m.group(1), {})[cm.group(1)] = \
                    cm.group(2).strip().lower()
        colunas[m.group(1)] = cols
    # colunas criadas por delta (add column) tambem valem
    cadeia = json.load(open(os.path.join(
        raiz, "docs", "banco", "cadeia.json"), encoding="utf-8"))["cadeia"]
    for arquivo in cadeia:
        texto = open(os.path.join(raiz, "docs", "banco", arquivo),
                     encoding="utf-8").read()
        for m in re.finditer(
                r'alter table (?:only )?public\."?(\w+)"?\s+add column'
                r'(?: if not exists)?\s+"?(\w+)"?', texto, re.I):
            colunas.setdefault(m.group(1), set()).add(m.group(2))
    erros = []
    for tabela, linhas in mocks.items():
        if tabela not in colunas:
            erros.append(f"{tabela}: tabela inexistente no snapshot")
            continue
        for linha in linhas:
            for chave, valor in linha.items():
                if isinstance(valor, (list, dict)):
                    # v1.132 (M2/M3): embed tem que ser tabela real
                    # (alias de embed inventado reprova)
                    if chave not in colunas and chave not in (
                            "temporada",):
                        erros.append(
                            f"{tabela}.{chave}: embed sem tabela real")
                    continue
                if chave not in colunas[tabela]:
                    erros.append(f"{tabela}.{chave}: coluna inexistente")
                    continue
                # tipo do mock x tipo da coluna (camisa numero no
                # mock de coluna texto reprova)
                tipo_sql = tipos.get(tabela, {}).get(chave, "")
                if valor is None or not tipo_sql:
                    continue
                if tipo_sql.startswith(("int", "bigint", "smallint",
                                        "numeric", "double", "real")) \
                        and tipo_de(valor) != "numero":
                    erros.append(f"{tabela}.{chave}: mock "
                                 f"{tipo_de(valor)} p/ coluna {tipo_sql}")
                elif tipo_sql.startswith(("text", "varchar", "char",
                                          "date", "timestamp", "uuid")) \
                        and tipo_de(valor) != "texto":
                    erros.append(f"{tabela}.{chave}: mock "
                                 f"{tipo_de(valor)} p/ coluna {tipo_sql}")
                elif tipo_sql.startswith("bool") \
                        and tipo_de(valor) != "booleano":
                    erros.append(f"{tabela}.{chave}: mock "
                                 f"{tipo_de(valor)} p/ coluna {tipo_sql}")
    return erros


def main(argv):
    if argv[1:] == ["--mocks-tabela"]:
        erros = validar_mocks_tabela()
        if erros:
            print("MOCKS TABELA QUEBRADOS:")
            for erro in erros:
                print(" -", erro)
            return 1
        print("mocks de tabela E2E ok (colunas do snapshot)")
        return 0
    if argv[1:] == ["--edge"]:
        erros = validar_edge()
        if erros:
            print("CONTRATO EDGE QUEBRADO:")
            for erro in erros:
                print(" -", erro)
            return 1
        print("contrato Edge ok (chaves de retorno presentes na fonte)")
        return 0
    mocks = len(argv) == 3 and argv[1] == "--mocks"
    if len(argv) != 2 and not mocks:
        print("uso: validar-resposta.py [--mocks] <arquivo.json>")
        return 2
    with open(argv[2] if mocks else argv[1], encoding="utf-8") as f:
        fixture = json.load(f)
    with open(CONTRATO, encoding="utf-8") as f:
        contrato = json.load(f)
    erros = conferir_contrato_completo(contrato) + (
        validar_mocks(fixture, contrato) if mocks
        else validar(fixture, contrato))
    if erros:
        print("CONTRATO DE RESPOSTA QUEBRADO:")
        for erro in erros:
            print(" -", erro)
        return 1
    if mocks:
        print(f"mocks E2E ok ({len(fixture)} RPCs: {', '.join(sorted(fixture))})")
        return 0
    rpcs = [k for k in contrato if not k.startswith("_")]
    print(f"contrato de resposta ok ({len(rpcs)} RPCs: {', '.join(rpcs)})")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
