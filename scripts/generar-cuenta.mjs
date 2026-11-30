#!/usr/bin/env node
// Genera una cuenta de cliente (p. ej. de una tienda) como un SCRIPT SQL nuevo en /sql.
//
// NO SE CONECTA A NINGUNA BASE: calcula el hash bcrypt de una contraseña temporal
// (con lib/password-hash.ts) y ESCRIBE el INSERT en un archivo. Tú lo revisas y lo
// ejecutas cuando quieras.
//
//   npm run cuenta -- --cliente 3 --sucursal 41 --correo tienda@cliente.cl \
//        --nombre "Ana Pérez" --perfil CLIENTE_TIENDA [--cargo "Encargada"] [--telefono 987654321]
//
//   --cliente   id de clientes.cliente
//   --sucursal  id de clientes.sucursal; para varias, separadas por coma (41,42).
//               Obligatoria para CLIENTE_TIENDA y CLIENTE_OPERACIONES; CLIENTE_ADMIN ve todas.
//   --correo    con el que entra (único en toda la base)
//   --nombre    nombre completo
//   --perfil    CLIENTE_TIENDA | CLIENTE_ADMIN | CLIENTE_OPERACIONES
//
// La contraseña temporal NO se imprime ni se guarda en el script SQL (solo su hash):
// queda en scripts/.claves-generadas.txt, que git ignora. Entrégala por un canal seguro
// y bórrala de ese archivo. Con --mostrar-clave también se imprime en la consola.
//
// El script SQL generado se puede correr dos veces sin efecto (si el correo ya existe,
// no hace nada), valida que las tiendas sean del cliente y no contiene DROP.

import { appendFileSync, existsSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generarClaveTemporal, hashearPassword } from "../lib/password-hash.ts";

// GENERAR_CUENTA_RAIZ solo lo usan las pruebas, para escribir en una carpeta temporal.
const RAIZ = process.env.GENERAR_CUENTA_RAIZ ? path.resolve(process.env.GENERAR_CUENTA_RAIZ) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PERFILES = ["CLIENTE_TIENDA", "CLIENTE_ADMIN", "CLIENTE_OPERACIONES"];

function fallar(msg) {
  console.error(`Error: ${msg}\nUso: npm run cuenta -- --cliente <id> --sucursal <id[,id]> --correo <correo> --nombre "<nombre>" --perfil <${PERFILES.join("|")}>`);
  process.exit(1);
}

/** --clave valor  |  --clave=valor  |  --bandera */
function leerArgumentos(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([a-z-]+)(?:=(.*))?$/.exec(argv[i]);
    if (!m) fallar(`argumento no reconocido: ${argv[i]}`);
    if (m[2] !== undefined) o[m[1]] = m[2];
    else if (m[1] === "mostrar-clave") o[m[1]] = true;
    else o[m[1]] = argv[++i] ?? fallar(`falta el valor de --${m[1]}`);
  }
  return o;
}

/** Literal de texto T-SQL (nvarchar): comillas dobles escapadas y sin saltos de línea. */
const lit = (t) => `N'${String(t).replace(/[\r\n]+/g, " ").replace(/'/g, "''")}'`;
const entero = (v, nombre) => (/^[1-9]\d{0,17}$/.test(String(v)) ? String(v) : fallar(`${nombre} debe ser un número entero positivo`));

const a = leerArgumentos(process.argv.slice(2));
const perfil = String(a.perfil ?? "").toUpperCase();
if (!PERFILES.includes(perfil)) fallar(`--perfil debe ser uno de: ${PERFILES.join(", ")}`);
const cliente = entero(a.cliente ?? fallar("falta --cliente"), "--cliente");
const correo = String(a.correo ?? fallar("falta --correo")).trim().toLowerCase();
if (!/^[^\s@']+@[^\s@']+\.[^\s@']{2,}$/.test(correo) || correo.length > 160) fallar("--correo no parece un correo válido");
const nombre = String(a.nombre ?? fallar("falta --nombre")).trim();
if (nombre.length < 3 || nombre.length > 120) fallar("--nombre debe tener entre 3 y 120 caracteres");
const cargo = a.cargo ? String(a.cargo).trim().slice(0, 80) : null;
const telefono = a.telefono ? String(a.telefono).replace(/\D/g, "") : null;
if (telefono !== null && !/^\d{9}$/.test(telefono)) fallar("--telefono debe tener 9 dígitos");
const sucursales = a.sucursal ? String(a.sucursal).split(",").map((s) => entero(s.trim(), "--sucursal")) : [];
if (perfil !== "CLIENTE_ADMIN" && !sucursales.length) fallar(`el perfil ${perfil} necesita al menos una --sucursal`);
if (perfil === "CLIENTE_ADMIN" && sucursales.length) fallar("CLIENTE_ADMIN ve todas las tiendas del cliente: no lleva --sucursal");
if (new Set(sucursales).size !== sucursales.length) fallar("--sucursal tiene ids repetidos");

// ── Archivo nuevo, desde el siguiente número libre ──────────────────────────
const carpeta = path.join(RAIZ, "sql");
const ultimo = Math.max(0, ...readdirSync(carpeta).map((f) => /^(\d{3})_/.exec(f)?.[1]).filter(Boolean).map(Number));
const numero = String(ultimo + 1).padStart(3, "0");
const slug = correo.split("@")[0].normalize("NFD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) || "cuenta";
const archivo = path.join(carpeta, `${numero}_cuenta_${perfil.toLowerCase().replace("cliente_", "")}_${slug}.sql`);
if (existsSync(archivo)) fallar(`ya existe ${path.basename(archivo)}`);

const clave = generarClaveTemporal();
const hash = hashearPassword(clave);

const validarTiendas = sucursales.map((s) => `
    IF NOT EXISTS (SELECT 1 FROM clientes.sucursal WHERE id = ${s} AND cliente_id = @cliente)
        THROW 50061, 'La sucursal ${s} no existe o no es del cliente indicado.', 1;`).join("");
const asignarTiendas = sucursales.map((s) => `
    INSERT INTO tickets.usuario_sucursal (usuario_cliente_id, sucursal_id) VALUES (@id, ${s});`).join("");

const sql = `/* =====================================================================
   Portal Tickets DMC · ${numero} · cuenta de cliente ${perfil}
   Generado por scripts/generar-cuenta.mjs el ${new Date().toISOString().slice(0, 10)}. NO se conectó a ninguna base.

   Qué hace : crea la cuenta ${correo} (${nombre}) del cliente ${cliente}, con el perfil
              ${perfil}${sucursales.length ? ` y las sucursales ${sucursales.join(", ")}` : " (ve todas las tiendas del cliente)"}.
              Inserta en seguridad.usuario_cliente, tickets.usuario_perfil${sucursales.length ? " y tickets.usuario_sucursal" : ""}.
   Orden    : después de 001 a 008 (usa tickets.usuario_perfil.telefono, de 008).
   Depende  : clientes.cliente, clientes.sucursal, seguridad.usuario_cliente (extras.sql) y 001.
   Seguridad: sin DROP ni DELETE. Se puede ejecutar más de una vez: si el correo ya existe,
              no hace nada. Todo va en una transacción: o se crea completo o no se crea.
              Valida que cada sucursal sea del cliente (si no, falla sin crear nada).
   Clave    : este archivo trae solo el HASH bcrypt de una contraseña temporal. La contraseña
              quedó en scripts/.claves-generadas.txt (ignorado por git): entrégala por un canal
              seguro. La cuenta queda marcada para cambiarla (debe_cambiar_password).
   ===================================================================== */

SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF N'ñ' <> NCHAR(241) OR N'í' <> NCHAR(237)
    THROW 50001, 'El archivo no se leyó como UTF-8: vuelve a correr con sqlcmd -f 65001.', 1;
IF OBJECT_ID(N'seguridad.usuario_cliente', N'U') IS NULL OR OBJECT_ID(N'tickets.usuario_perfil', N'U') IS NULL
    THROW 50060, 'Faltan seguridad.usuario_cliente o tickets.usuario_perfil: aplica antes extras.sql y 001 a 008.', 1;
GO

IF EXISTS (SELECT 1 FROM seguridad.usuario_cliente WHERE email = ${lit(correo)})
    PRINT 'La cuenta ${correo} ya existe: no se hizo nada.';
ELSE
BEGIN
    DECLARE @cliente bigint = ${cliente};
    DECLARE @id bigint;

    IF NOT EXISTS (SELECT 1 FROM clientes.cliente WHERE id = @cliente)
        THROW 50062, 'El cliente indicado no existe.', 1;${validarTiendas}

    BEGIN TRANSACTION;

    INSERT INTO seguridad.usuario_cliente (cliente_id, email, nombre, password_hash, debe_cambiar_password)
    VALUES (@cliente, ${lit(correo)}, ${lit(nombre)}, ${lit(hash)}, 1);
    SET @id = SCOPE_IDENTITY();

    INSERT INTO tickets.usuario_perfil (usuario_cliente_id, perfil, cargo, telefono)
    VALUES (@id, '${perfil}', ${cargo ? lit(cargo) : "NULL"}, ${telefono ? `'${telefono}'` : "NULL"});${asignarTiendas}

    COMMIT TRANSACTION;
    PRINT 'Cuenta ${correo} creada.';
END;
GO
`;

writeFileSync(archivo, sql, "utf8");
appendFileSync(path.join(RAIZ, "scripts", ".claves-generadas.txt"), `${new Date().toISOString()}\t${correo}\t${clave}\t${path.basename(archivo)}\n`, "utf8");
console.log(`Listo. Script SQL: sql/${path.basename(archivo)}  (no se ejecutó nada)`);
console.log("La contraseña temporal quedó en scripts/.claves-generadas.txt (ignorado por git).");
if (a["mostrar-clave"]) console.log(`Contraseña temporal: ${clave}`);
