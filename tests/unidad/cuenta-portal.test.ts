import { describe, expect, it } from "vitest";
import { alcanceTipoDe, esRolDeTienda, perfilDeCuentaPortal, PERMISO_TICKETS, telefonoNacional } from "@/lib/cuenta-portal";

// Cómo un rol de sys_clientes (portal.rol) se vuelve un perfil de tickets.
const TK = [PERMISO_TICKETS, "suc", "vis"];

describe("perfilDeCuentaPortal", () => {
  it.each([
    ["r-adm", "todo", "CLIENTE_ADMIN"],
    ["r-tienda", "sucursales", "CLIENTE_TIENDA"],
    ["r-local", "sucursales", "CLIENTE_TIENDA"],
    ["r-zona", "regiones", "CLIENTE_OPERACIONES"],
    ["r-7", "sucursales", "CLIENTE_OPERACIONES"], // rol propio del cliente
  ] as const)("%s con alcance %s entra como %s", (rolCodigo, alcanceTipo, esperado) => {
    expect(perfilDeCuentaPortal({ rolCodigo, permisos: TK, alcanceTipo })).toBe(esperado);
  });

  it("sin el permiso de tickets no entra, sea cual sea el rol", () => {
    for (const rolCodigo of ["r-adm", "r-zona", "r-tienda", "r-local", "r-9"]) {
      expect(perfilDeCuentaPortal({ rolCodigo, permisos: ["dash", "suc", "vis"], alcanceTipo: "todo" })).toBeNull();
    }
  });

  it("sin rol (cuenta sin portal.cuenta) no entra", () => {
    expect(perfilDeCuentaPortal({ rolCodigo: null, permisos: TK, alcanceTipo: "todo" })).toBeNull();
  });

  it("un r-adm con alcance acotado NO es administrador de todas las tiendas", () => {
    expect(perfilDeCuentaPortal({ rolCodigo: "r-adm", permisos: TK, alcanceTipo: "regiones" })).toBe("CLIENTE_OPERACIONES");
    expect(perfilDeCuentaPortal({ rolCodigo: "r-adm", permisos: TK, alcanceTipo: "sucursales" })).toBe("CLIENTE_OPERACIONES");
  });
});

describe("alcanceTipoDe", () => {
  it("acepta los tres valores de la base", () => {
    expect(alcanceTipoDe("todo")).toBe("todo");
    expect(alcanceTipoDe("regiones")).toBe("regiones");
    expect(alcanceTipoDe("sucursales")).toBe("sucursales");
  });

  it("un valor desconocido o vacío NO abre todas las tiendas", () => {
    for (const v of [null, undefined, "", "TODO", "otro", 1]) expect(alcanceTipoDe(v)).toBe("sucursales");
  });
});

describe("esRolDeTienda", () => {
  it("solo el jefe de tienda y la cuenta de local son «de tienda»", () => {
    expect(esRolDeTienda("r-tienda")).toBe(true);
    expect(esRolDeTienda("r-local")).toBe(true);
    for (const r of ["r-adm", "r-zona", "r-12", "", null, undefined]) expect(esRolDeTienda(r)).toBe(false);
  });
});

describe("telefonoNacional", () => {
  it("deja los 9 dígitos que usan las pantallas (sys_clientes guarda +56 y 9 dígitos)", () => {
    expect(telefonoNacional("+56912345678")).toBe("912345678");
    expect(telefonoNacional("+56223456789")).toBe("223456789");
    expect(telefonoNacional("912 345 678")).toBe("912345678");
  });

  it("sin teléfono o con uno incompleto devuelve vacío", () => {
    for (const t of [null, undefined, "", "12345", "+56"]) expect(telefonoNacional(t)).toBe("");
  });
});
