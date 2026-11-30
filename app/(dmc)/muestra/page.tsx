import type { Metadata } from "next";
import { exigirAdmin } from "@/lib/auth";
import { Muestra } from "./muestra";

export const metadata: Metadata = { title: "Muestra de componentes" };

/** Página interna (solo DMC) para comparar el sistema visual con el prototipo. */
export default async function PaginaMuestra() {
  await exigirAdmin();
  return <Muestra />;
}
