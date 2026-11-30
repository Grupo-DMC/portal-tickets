import { beforeEach, describe, expect, it, vi } from "vitest";
import { entradaLogin } from "@/lib/validacion/auth";
import { validar } from "@/lib/validacion/comun";
import {
  entradaComentario, entradaEstado, entradaIdTicket, entradaNuevaSolicitud, entradaValoracion,
} from "@/lib/validacion/tickets";

beforeEach(() => {
  // validar() deja un warn en el log por cada rechazo: se silencia y se revisa que no filtre valores.
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

const solicitudValida = {
  tienda: "p1",
  equipo: "SD8088-22-0100",
  tipo: "Conectividad",
  desc: "El pórtico no tiene señal desde ayer.",
};

describe("entradaLogin", () => {
  it("normaliza el correo (recorta y pasa a minúsculas)", () => {
    const r = validar(entradaLogin, { mail: "  V.Araya@cliente-a.test ", pass: "x", recordar: "on" }, "test");
    expect(r).toEqual({ ok: true, datos: { mail: "v.araya@cliente-a.test", pass: "x", recordar: true } });
  });

  it("rechaza un correo inválido y lo reporta en el campo mail", () => {
    const r = validar(entradaLogin, { mail: "no-es@correo", pass: "x", recordar: "" }, "test");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errores)).toContain("mail");
  });

  it("acepta el usuario de una cuenta de local (sin @) y rechaza uno mal formado", () => {
    const ok = validar(entradaLogin, { mail: " Puma.Mall.Paseo-Valdivia ", pass: "x", recordar: "" }, "test");
    expect(ok).toEqual({ ok: true, datos: { mail: "puma.mall.paseo-valdivia", pass: "x", recordar: false } });
    for (const mail of ["abc", "con espacio", "x".repeat(41), "raro_guion_bajo", "", "@", "a@b"]) {
      expect(validar(entradaLogin, { mail, pass: "x", recordar: "" }, "test").ok, mail).toBe(false);
    }
  });

  it("rechaza contraseña vacía o absurdamente larga", () => {
    expect(validar(entradaLogin, { mail: "a@b.cl", pass: "", recordar: "" }, "test").ok).toBe(false);
    expect(validar(entradaLogin, { mail: "a@b.cl", pass: "x".repeat(129), recordar: "" }, "test").ok).toBe(false);
  });

  it("recordar solo es true con «on» o «true»", () => {
    const base = { mail: "a@b.cl", pass: "x" };
    const rec = (v: unknown) => {
      const r = validar(entradaLogin, { ...base, recordar: v }, "test");
      return r.ok ? r.datos.recordar : null;
    };
    expect(rec("on")).toBe(true);
    expect(rec("true")).toBe(true);
    expect(rec("")).toBe(false);
    expect(rec(undefined)).toBe(false);
    expect(rec("off")).toBe(false);
  });
});

describe("entradaNuevaSolicitud", () => {
  it("acepta una solicitud mínima y rellena los valores por defecto", () => {
    const r = validar(entradaNuevaSolicitud, solicitudValida, "test");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.datos.prio).toBe("Media");
      expect(r.datos.sub).toBe("");
      expect(r.datos.cnombre).toBe("");
      expect(r.datos.enciende).toBe("");
    }
  });

  it("recorta espacios en los textos", () => {
    const r = validar(entradaNuevaSolicitud, { ...solicitudValida, tienda: "  p1  " }, "test");
    expect(r.ok && r.datos.tienda).toBe("p1");
  });

  it("rechaza una descripción corta con el mensaje del campo desc", () => {
    const r = validar(entradaNuevaSolicitud, { ...solicitudValida, desc: "corta" }, "test");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errores.desc).toBe("La descripción debe tener al menos 12 caracteres");
      expect(r.error).toBe("La descripción debe tener al menos 12 caracteres");
    }
  });

  it("rechaza un tipo de falla que no está en el catálogo", () => {
    const r = validar(entradaNuevaSolicitud, { ...solicitudValida, tipo: "Inventado" }, "test");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.tipo).toBe("Selecciona el tipo de falla");
  });

  it("rechaza tienda y equipo vacíos", () => {
    const r = validar(entradaNuevaSolicitud, { ...solicitudValida, tienda: "", equipo: "  " }, "test");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errores.tienda).toBe("Selecciona la tienda afectada");
      expect(r.errores.equipo).toBe("Selecciona el equipo instalado");
    }
  });

  it("rechaza una prioridad inválida", () => {
    expect(validar(entradaNuevaSolicitud, { ...solicitudValida, prio: "Urgentísima" }, "test").ok).toBe(false);
  });

  it("rechaza una descripción de más de 2000 caracteres", () => {
    const r = validar(entradaNuevaSolicitud, { ...solicitudValida, desc: "a".repeat(2001) }, "test");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.desc).toMatch(/demasiado largo/);
  });
});

describe("entradaIdTicket", () => {
  it.each(["TKT-2026-0001", "TKT-1999-9999"])("acepta %s", (id) => {
    expect(entradaIdTicket.safeParse(id).success).toBe(true);
  });

  it.each(["", "TKT-2026-1", "tkt-2026-0001", "TKT-2026-00011", " TKT-2026-0001", "TKT-2026-0001\n", "x'; DROP TABLE t;--"])(
    "rechaza %j",
    (id) => {
      expect(entradaIdTicket.safeParse(id).success).toBe(false);
    }
  );
});

describe("entradaValoracion", () => {
  it.each([1, 2, 3, 4, 5])("acepta %i", (n) => {
    expect(entradaValoracion.safeParse(n).success).toBe(true);
  });

  it.each([0, 6, -1, 2.5, "3", null, NaN])("rechaza %j", (n) => {
    expect(entradaValoracion.safeParse(n).success).toBe(false);
  });
});

describe("entradaComentario / entradaEstado", () => {
  it("el comentario no puede estar vacío", () => {
    const r = validar(entradaComentario, { texto: "   " }, "test");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.texto).toBe("Escribe un comentario");
  });

  it("el estado debe ser uno del catálogo", () => {
    expect(entradaEstado.safeParse("Resuelto").success).toBe(true);
    expect(entradaEstado.safeParse("Archivado").success).toBe(false);
  });
});

describe("validar()", () => {
  it("devuelve un error por campo con el primer mensaje de cada uno", () => {
    const r = validar(entradaNuevaSolicitud, { tienda: "", equipo: "", tipo: "x", desc: "no" }, "test");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(Object.keys(r.errores).sort()).toEqual(["desc", "equipo", "tienda", "tipo"]);
      expect(r.error).toBe(Object.values(r.errores)[0]);
    }
  });

  it("ante algo que no es objeto devuelve un error genérico", () => {
    const r = validar(entradaNuevaSolicitud, null, "test");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(typeof r.error).toBe("string");
  });

  it("el log del rechazo nombra el campo pero nunca el valor recibido", () => {
    const warn = vi.mocked(console.warn);
    validar(entradaNuevaSolicitud, { ...solicitudValida, desc: "SECRETO-123" }, "contexto-x");
    const linea = warn.mock.calls.map((c) => String(c[0])).join("\n");
    expect(linea).toContain("contexto-x");
    expect(linea).toContain("desc");
    expect(linea).not.toContain("SECRETO-123");
  });
});
