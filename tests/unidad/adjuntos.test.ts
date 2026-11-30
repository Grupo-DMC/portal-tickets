import { describe, expect, it } from "vitest";
import { MAX_ADJUNTOS, MAX_BYTES_ADJUNTO, MIMES_PERMITIDOS, detectarTipo, nombreSeguro } from "@/lib/adjuntos/tipos";

const bytes = (...n: number[]) => Uint8Array.from([...n, ...new Array(Math.max(0, 16 - n.length)).fill(0)]);
const texto = (s: string, relleno = 16) => Uint8Array.from([...Buffer.from(s, "latin1"), ...new Array(relleno).fill(0)]);
/** Contenedor ISO (MP4, MOV, HEIC…): 4 bytes de tamaño, "ftyp" y la marca. */
const ftyp = (marca: string) => texto(`\0\0\0\x18ftyp${marca}`);

describe("tipo real del archivo (por sus primeros bytes)", () => {
  it.each([
    ["JPEG", bytes(0xff, 0xd8, 0xff, 0xe0), "image/jpeg"],
    ["PNG", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), "image/png"],
    ["GIF", texto("GIF89a"), "image/gif"],
    ["WebP", texto("RIFF\0\0\0\0WEBPVP8 "), "image/webp"],
    ["HEIC de iPhone", ftyp("heic"), "image/heic"],
    ["HEIF", ftyp("mif1"), "image/heif"],
    ["MP4", ftyp("isom"), "video/mp4"],
    ["MP4 (mp42)", ftyp("mp42"), "video/mp4"],
    ["MOV de iPhone", ftyp("qt  "), "video/quicktime"],
    ["MOV antiguo (sin ftyp)", texto("\0\0\0\x08moov"), "video/quicktime"],
    ["3GP", ftyp("3gp4"), "video/3gpp"],
    ["WebM", bytes(0x1a, 0x45, 0xdf, 0xa3), "video/webm"],
  ])("%s", (_n, datos, mime) => {
    expect(detectarTipo(datos)?.mime).toBe(mime);
  });

  it("todo tipo detectado está en la lista que permite la base (sql/005)", () => {
    for (const d of [bytes(0xff, 0xd8, 0xff), ftyp("heic"), ftyp("isom"), ftyp("qt  "), texto("RIFF\0\0\0\0WEBPVP8 ")]) {
      expect(MIMES_PERMITIDOS).toContain(detectarTipo(d)!.mime);
    }
  });

  it.each([
    ["un texto renombrado a .jpg", texto("esto no es una imagen, solo un texto")],
    ["un ejecutable (MZ)", texto("MZ\x90\0\x03\0\0\0\x04\0\0\0\xff\xff")],
    ["un PDF", texto("%PDF-1.7\n%âãÏÓ\n")],
    ["un SVG (puede llevar código)", texto('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">')],
    ["un HTML", texto("<!DOCTYPE html><script>alert(1)</script>")],
    ["un ZIP", bytes(0x50, 0x4b, 0x03, 0x04)],
    ["un audio M4A (ftyp M4A)", ftyp("M4A ")],
    ["un archivo vacío o muy corto", new Uint8Array(5)],
  ])("rechaza %s", (_n, datos) => {
    expect(detectarTipo(datos)).toBeNull();
  });
});

describe("límites y nombres", () => {
  it("hasta 6 archivos de 50 MB, como el prototipo", () => {
    expect(MAX_ADJUNTOS).toBe(6);
    expect(MAX_BYTES_ADJUNTO).toBe(50 * 1024 * 1024);
  });

  it("el nombre guardado usa la extensión REAL, sin ruta ni caracteres raros", () => {
    expect(nombreSeguro("foto.png", "jpg")).toBe("foto.jpg");
    expect(nombreSeguro("C:\\Users\\Ana\\Fotos\\antena entrada.HEIC", "heic")).toBe("antena entrada.heic");
    expect(nombreSeguro("../../etc/passwd", "jpg")).toBe("passwd.jpg");
    expect(nombreSeguro('a<b>"c|d?.jpg', "jpg")).toBe("abcd.jpg");
    expect(nombreSeguro("", "mp4")).toBe("archivo.mp4");
    expect(nombreSeguro("x".repeat(500) + ".jpg", "jpg").length).toBeLessThanOrEqual(155);
  });
});
