import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Reglas nuevas de eslint-plugin-react-hooks 7 (pensadas para React Compiler).
    // Se desactivan igual que en sys_tecnicos: el código inicializa estado desde
    // el navegador al montar y se reescribirá aparte, no en esta migración.
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/refs": "off",
      // Patrones del diseño original del portal (selects declarados dentro del
      // componente, mutación de un acumulador en el gráfico de dona). No se
      // reescriben aquí: la migración no toca la UI.
      "react-hooks/static-components": "off",
      "react-hooks/immutability": "off",
    },
  },
  {
    // «Ingresar otra solicitud» es una navegación completa a propósito: reinicia el formulario.
    files: ["app/(clasico)/(app)/tickets/nueva/nueva-form.tsx"],
    rules: { "@next/next/no-html-link-for-pages": "off" },
  },
  globalIgnores([".next/**", "out/**", "build/**", "coverage/**", "next-env.d.ts"]),
]);

export default eslintConfig;
