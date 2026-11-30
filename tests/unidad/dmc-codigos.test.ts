import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ESTADOS, PRIOS, TIPOS } from "@/lib/dmc/catalogos";
import { ESTADO_A_BD, PRIORIDAD_A_BD, TIPO_A_BD, estadoDeBd, prioridadDeBd, tipoDeBd } from "@/lib/dmc/codigos";

const script = readFileSync(new URL("../../sql/001_tickets_esquema.sql", import.meta.url), "utf8");

describe("códigos del Sistema de Tickets contra los catálogos de la base", () => {
  it("cubren todos los estados, prioridades y tipos del prototipo", () => {
    expect(Object.keys(ESTADO_A_BD)).toEqual(Object.keys(ESTADOS));
    expect(Object.keys(PRIORIDAD_A_BD)).toEqual(Object.keys(PRIOS));
    expect(Object.keys(TIPO_A_BD).sort()).toEqual(TIPOS.map((t) => t.k).sort());
  });

  it.each([...Object.values(ESTADO_A_BD), ...Object.values(PRIORIDAD_A_BD), ...Object.values(TIPO_A_BD)])(
    "%s está cargado en el script",
    (codigo) => expect(script).toContain(`('${codigo}',`),
  );

  it("traducen de ida y vuelta", () => {
    for (const [app, bd] of Object.entries(ESTADO_A_BD)) expect(estadoDeBd(bd)).toBe(app);
    for (const [app, bd] of Object.entries(PRIORIDAD_A_BD)) expect(prioridadDeBd(bd)).toBe(app);
    for (const [app, bd] of Object.entries(TIPO_A_BD)) expect(tipoDeBd(bd)).toBe(app);
  });

  it("EN_ESPERA_CLIENTE se muestra como asignado y un código ajeno lanza", () => {
    expect(estadoDeBd("EN_ESPERA_CLIENTE")).toBe("asignado");
    expect(() => estadoDeBd("OTRO_ESTADO")).toThrow(/Código desconocido/);
  });
});
