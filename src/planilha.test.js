/**
 * Planilha (v1.83): xlsx saiu da 0.18.5 (CVE-2023-30533/CVE-2024-22363)
 * para o tarball oficial SheetJS pinado. Roundtrip exportar→importar
 * com a mesma API que compartilhado.jsx/financeiro.jsx usam.
 */
import * as XLSX from "xlsx";
import fs from "fs";
import path from "path";

test("xlsx pinado fora da versão vulnerável", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8"));
  expect(pkg.dependencies.xlsx).not.toContain("0.18.5");
  expect(XLSX.version).toBe("0.20.3");
});

test("exportar e reler .xlsx preserva linhas e cabeçalhos", () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([["nome", "gols"], ["Rique", 3], ["Samuca", 2]]);
  XLSX.utils.book_append_sheet(wb, ws, "Dados");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  const relido = XLSX.read(buf, { type: "buffer", cellDates: true });
  const rows = XLSX.utils.sheet_to_json(relido.Sheets.Dados, { defval: "", raw: false });
  expect(rows).toEqual([
    { nome: "Rique", gols: "3" },
    { nome: "Samuca", gols: "2" },
  ]);
});
