import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const aqui = (ruta: string) => fileURLToPath(new URL(ruta, import.meta.url));

// Dos proyectos, ambos en entorno node:
//  - unidad:    lógica pura (env, esquema, sesión, roles, validación…).
//  - acciones:  repositorios, autenticación y rutas API con la capa de datos
//               simulada.
//
// Ninguno abre una conexión a SQL Server: tests/setup/seguridad.ts lo impide.
// `server-only` se reemplaza por un módulo vacío porque fuera de Next su import lanza.
export default defineConfig({
  resolve: {
    alias: {
      "server-only": aqui("./tests/stubs/server-only.ts"),
      "@": aqui("./"),
    },
  },
  test: {
    coverage: {
      provider: "v8",
      include: ["lib/**/*.{ts,tsx}", "app/actions/**/*.ts", "app/api/**/*.ts", "proxy.ts"],
      exclude: ["lib/types.ts", "**/*.d.ts"],
      reporter: ["text-summary", "text", "json-summary", "html"],
      reportsDirectory: "coverage",
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unidad",
          environment: "node",
          include: ["tests/unidad/**/*.test.ts"],
          setupFiles: ["tests/setup/seguridad.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "acciones",
          environment: "node",
          include: ["tests/acciones/**/*.test.ts", "tests/api/**/*.test.ts"],
          setupFiles: ["tests/setup/seguridad.ts"],
        },
      },
    ],
  },
});
