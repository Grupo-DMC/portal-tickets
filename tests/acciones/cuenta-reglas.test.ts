import { describe, expect, it } from "vitest";
import { equipoDeAgente, medidasJpeg, reglasClave, seguridadClave, textoMiembroDesde, textoUltimoAcceso, validarDatos } from "@/lib/dmc/cuenta";
import { MAX_INTENTOS_CLAVE, devolverIntento, reiniciarFreno, tomarIntento } from "@/lib/dmc/servidor/cuenta-freno";
import { jpegDePrueba } from "../dobles/cuenta";

describe("reglas de «Mi cuenta»", () => {
  it("normaliza nombre, correo y teléfono", () => {
    expect(validarDatos({ nombre: "  Eva   Uno ", correo: " EVA@X.test ", telefono: "9 1234 5678" })).toEqual({
      datos: { nombre: "Eva Uno", correo: "eva@x.test", telefono: "912345678" }, errores: {},
    });
  });

  it("las cuatro reglas del prototipo", () => {
    expect(reglasClave("a", "", "", "x@y.test").map((r) => r.ok)).toEqual([false, false, false, false]);
    expect(reglasClave("anterior-123", "nueva-segura-1", "nueva-segura-1", "x@y.test").every((r) => r.ok)).toBe(true);
    expect(reglasClave("anterior-123", "X@Y.TEST", "X@Y.TEST", "x@y.test").find((r) => r.k === "mail")!.ok).toBe(false);
  });

  it("el medidor sube con el largo y la variedad", () => {
    expect(seguridadClave("")).toBeNull();
    expect(seguridadClave("abc")?.texto).toBe("Débil");
    expect(seguridadClave("abcdefghij")?.texto).toBe("Débil");
    expect(seguridadClave("abcdefghij1")?.texto).toBe("Regular");
    expect(seguridadClave("Abcdefghij1")?.texto).toBe("Buena");
    expect(seguridadClave("Abcdefghij1-xyz")?.texto).toBe("Muy segura");
  });

  it("lee las medidas de un JPEG por sus bytes", () => {
    expect(medidasJpeg(jpegDePrueba(300, 120))).toEqual({ ancho: 300, alto: 120 });
    expect(medidasJpeg(Buffer.from([0xff, 0xd8, 0xff, 0xd9]))).toBeNull();
    expect(medidasJpeg(Buffer.from("GIF89a"))).toBeNull();
  });

  it("fechas del resumen", () => {
    expect(textoUltimoAcceso("2031-03-13T18:05:00")).toBe("13/03/2031, 18:05");
    expect(textoMiembroDesde("2030-07-02T09:00:00")).toBe("07/2030");
    expect(textoUltimoAcceso(null)).toBe("Sin registro");
  });

  it("describe el equipo según el navegador, sin inventar nada", () => {
    expect(equipoDeAgente("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/130.0 Safari/537.36")).toEqual({ nombre: "Chrome en Windows", movil: false });
    expect(equipoDeAgente("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile/15E148 Safari/604.1")).toEqual({ nombre: "Safari en iPhone", movil: true });
    expect(equipoDeAgente("")).toEqual({ nombre: "Navegador", movil: false });
  });
});

describe("freno de la contraseña actual", () => {
  it("bloquea al llegar al tope, se libera al pasar la ventana y devuelve lo que no se probó", () => {
    reiniciarFreno();
    for (let i = 0; i < MAX_INTENTOS_CLAVE; i++) expect(tomarIntento(1, 0)).toBe(true);
    expect(tomarIntento(1, 1)).toBe(false);
    expect(tomarIntento(2, 1)).toBe(true);
    devolverIntento(1);
    expect(tomarIntento(1, 1)).toBe(true);
    expect(tomarIntento(1, 16 * 60 * 1000)).toBe(true);
  });
});
