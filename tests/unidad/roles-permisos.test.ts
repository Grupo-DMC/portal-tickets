import { describe, expect, it } from "vitest";
import { ETIQUETA_ROL, ROLES, esPersonalDmc, esRol, ordenarRoles, textoRoles } from "@/lib/roles";
import { MODULOS, MODULOS_ADMIN, PERMISOS_ADMIN, PERMISOS_CLIENTE, TODOS_LOS_PERMISOS, permisosDeRoles, tiene } from "@/lib/permisos";
import type { RolPortal } from "@/lib/types";

describe("roles", () => {
  it("esRol reconoce solo los roles del portal", () => {
    for (const r of ROLES) expect(esRol(r)).toBe(true);
    expect(esRol("SUPERUSUARIO")).toBe(false);
    expect(esRol(undefined)).toBe(false);
    expect(esRol(3)).toBe(false);
  });

  it("ordenarRoles deja el orden de ROLES, sin repetidos ni desconocidos", () => {
    expect(ordenarRoles(["CLIENTE_TIENDA", "ADMIN", "ADMIN", "HACKER", 42, null])).toEqual(["ADMIN", "CLIENTE_TIENDA"]);
    expect(ordenarRoles(["COORDINADOR", "ADMIN"])).toEqual(["ADMIN", "COORDINADOR"]);
    expect(ordenarRoles([])).toEqual([]);
    expect(ordenarRoles([""])).toEqual([]);
  });

  it("esPersonalDmc es true solo para ADMIN y COORDINADOR", () => {
    expect(esPersonalDmc(["ADMIN"])).toBe(true);
    expect(esPersonalDmc(["COORDINADOR"])).toBe(true);
    expect(esPersonalDmc(["CLIENTE_TIENDA", "COORDINADOR"])).toBe(true);
    expect(esPersonalDmc(["CLIENTE_ADMIN"])).toBe(false);
    expect(esPersonalDmc(["CLIENTE_TIENDA", "CLIENTE_OPERACIONES"])).toBe(false);
    expect(esPersonalDmc([])).toBe(false);
  });

  it("textoRoles une las etiquetas en el orden de ROLES", () => {
    expect(textoRoles(["CLIENTE_OPERACIONES", "ADMIN"])).toBe(`${ETIQUETA_ROL.ADMIN} + ${ETIQUETA_ROL.CLIENTE_OPERACIONES}`);
    expect(textoRoles([])).toBe("");
  });
});

describe("permisosDeRoles", () => {
  it("el catálogo se arma como módulo.acción", () => {
    expect(TODOS_LOS_PERMISOS).toContain("tickets.estado");
    expect(TODOS_LOS_PERMISOS).toHaveLength([...MODULOS, ...MODULOS_ADMIN].reduce((n, m) => n + m.acciones.length, 0));
    expect(TODOS_LOS_PERMISOS).toEqual([...PERMISOS_CLIENTE, ...PERMISOS_ADMIN]);
  });

  it("ADMIN tiene todos los permisos, también los del panel de administración", () => {
    expect(permisosDeRoles(["ADMIN"])).toEqual(TODOS_LOS_PERMISOS);
  });

  it("CLIENTE_ADMIN tiene todo el portal de clientes y NADA del panel de administración", () => {
    const p = permisosDeRoles(["CLIENTE_ADMIN"]);
    expect(p).toEqual(PERMISOS_CLIENTE);
    for (const k of PERMISOS_ADMIN) expect(tiene(p, k)).toBe(false);
  });

  it("COORDINADOR entra al panel pero no administra cuentas ni permisos", () => {
    const p = permisosDeRoles(["COORDINADOR"]);
    expect(p).toEqual([...PERMISOS_CLIENTE, "admin.ver"]);
    expect(tiene(p, "admin.ver")).toBe(true);
    expect(tiene(p, "admin.usuarios")).toBe(false);
  });

  it("ningún rol de cliente hereda un permiso del panel de administración", () => {
    for (const rol of ["CLIENTE_ADMIN", "CLIENTE_TIENDA", "CLIENTE_OPERACIONES"] as RolPortal[]) {
      const p = permisosDeRoles([rol]);
      for (const k of PERMISOS_ADMIN) expect(tiene(p, k)).toBe(false);
    }
  });

  it("CLIENTE_TIENDA no puede cambiar el estado ni exportar", () => {
    const p = permisosDeRoles(["CLIENTE_TIENDA"]);
    expect(tiene(p, "tickets.estado")).toBe(false);
    expect(tiene(p, "tickets.exportar")).toBe(false);
  });

  it("CLIENTE_TIENDA puede ver, crear, comentar y valorar", () => {
    const p = permisosDeRoles(["CLIENTE_TIENDA"]);
    for (const k of ["tickets.ver", "tickets.crear", "tickets.comentar", "tickets.valorar", "dashboard.ver", "tiendas.ver"]) {
      expect(tiene(p, k)).toBe(true);
    }
  });

  it("CLIENTE_OPERACIONES puede exportar pero no cambiar estado ni valorar", () => {
    const p = permisosDeRoles(["CLIENTE_OPERACIONES"]);
    expect(tiene(p, "tickets.exportar")).toBe(true);
    expect(tiene(p, "tickets.estado")).toBe(false);
    expect(tiene(p, "tickets.valorar")).toBe(false);
  });

  it("los roles de cliente restringidos siempre pueden ver cada módulo", () => {
    for (const rol of ["CLIENTE_TIENDA", "CLIENTE_OPERACIONES"] as RolPortal[]) {
      const p = permisosDeRoles([rol]);
      for (const m of MODULOS) expect(tiene(p, `${m.clave}.ver`)).toBe(true);
    }
  });

  it("la unión de roles suma sus permisos, sin repetidos y en orden del catálogo", () => {
    const p = permisosDeRoles(["CLIENTE_TIENDA", "CLIENTE_OPERACIONES"]);
    expect(tiene(p, "tickets.valorar")).toBe(true);
    expect(tiene(p, "tickets.exportar")).toBe(true);
    expect(new Set(p).size).toBe(p.length);
    expect(p).toEqual(TODOS_LOS_PERMISOS.filter((k) => p.includes(k)));
  });

  it("sin roles (o con un rol desconocido) no hay permisos", () => {
    expect(permisosDeRoles([])).toEqual([]);
    expect(permisosDeRoles(["FANTASMA" as RolPortal])).toEqual([]);
  });
});

describe("tiene", () => {
  it("comprueba pertenencia exacta", () => {
    expect(tiene(["tickets.ver"], "tickets.ver")).toBe(true);
    expect(tiene(["tickets.ver"], "tickets")).toBe(false);
    expect(tiene([], "tickets.ver")).toBe(false);
  });
});
