#!/usr/bin/env python3
"""v1.99 (R1) faxina unica das fotos legadas enumeraveis.

Objetos antigos nos buckets publicos (escudos/jogadores/uniformes) tem
nome previsivel na raiz (time_<id>.jpg, jogador_<id>.png,
uniforme_<temp>_<n>.png): quem adivinha o padrao baixa sem login.
Este script MOVE cada objeto legado para <id_time>/<base>_<128 bits>.<ext>
pela API de move do Storage (renomear a linha em storage.objects via
SQL quebra o download — provado no dev) e atualiza as URLs gravadas.

Uso (chave nunca vai para o repo nem para log):
  SUPABASE_URL=https://<ref>.supabase.co \
  SUPABASE_SERVICE_ROLE_KEY=<service_role> \
  python3 scripts/faxina_fotos_legadas.py            # dry-run
  ... python3 scripts/faxina_fotos_legadas.py --aplicar
"""
import json, os, re, secrets, sys, urllib.error, urllib.parse, urllib.request

BASE = os.environ["SUPABASE_URL"].rstrip("/")
KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
APLICAR = "--aplicar" in sys.argv
BUCKETS = ["escudos", "jogadores", "uniformes"]
# (tabela, pk, coluna_url, coluna_time)
REFERENCIAS = [
    ("time", "id_time", "escudo_url", "id_time"),
    ("temporada", "id_temporada", "escudo_url", "id_time"),
    ("temporada", "id_temporada", "uniforme_1_url", "id_time"),
    ("temporada", "id_temporada", "uniforme_2_url", "id_time"),
    ("temporada", "id_temporada", "uniforme_3_url", "id_time"),
    ("jogador", "id_jogador", "foto_url", "id_time"),
]
LEGADO = re.compile(r"^[^/]+$")
COM_SUFIXO = re.compile(r"_[0-9a-f]{32}\.[a-z0-9]+$", re.I)


def req(method, path, body=None):
    r = urllib.request.Request(BASE + path, method=method,
        data=json.dumps(body).encode() if body is not None else None)
    r.add_header("apikey", KEY)
    r.add_header("Authorization", f"Bearer {KEY}")
    if body is not None:
        r.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(r, timeout=60) as resp:
            raw = resp.read()
            return resp.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{method} {path}: HTTP {e.code} {e.read().decode()[:500]}") from e


def listar(bucket):
    _, dados = req("POST", f"/storage/v1/object/list/{bucket}",
                   {"prefix": "", "limit": 1000, "offset": 0})
    return [d["name"] for d in dados if d.get("id")]


def referencias(bucket, nome):
    achadas = []
    for tabela, pk, coluna, col_time in REFERENCIAS:
        q = urllib.parse.quote(f"*{nome}*", safe="")
        _, linhas = req("GET", f"/rest/v1/{tabela}?select={pk},{col_time},{coluna}&{coluna}=like.{q}")
        for linha in linhas or []:
            achadas.append((tabela, pk, coluna, linha))
    return achadas


def main():
    total = 0
    for bucket in BUCKETS:
        for nome in listar(bucket):
            if not LEGADO.match(nome) or COM_SUFIXO.search(nome):
                continue
            refs = referencias(bucket, nome)
            base, _, ext = nome.rpartition(".")
            id_time = refs[0][3].get("id_time") if refs else None
            destino = (f"{id_time}/{base}_{secrets.token_hex(16)}.{ext}" if id_time
                       else f"{base}_{secrets.token_hex(16)}.{ext}")
            total += 1
            print(f"{bucket}: {nome} -> {destino} (refs={len(refs)})")
            if not APLICAR:
                continue
            req("POST", "/storage/v1/object/move",
                {"bucketId": bucket, "sourceKey": nome, "destinationKey": destino})
            nova_url = f"{BASE}/storage/v1/object/public/{bucket}/{destino}"
            for tabela, pk, coluna, linha in refs:
                req("PATCH", f"/rest/v1/{tabela}?{pk}=eq.{linha[pk]}",
                    {coluna: nova_url})
    print(f"{'APLICADO' if APLICAR else 'DRY-RUN'}: {total} objeto(s) legado(s)")


if __name__ == "__main__":
    main()
