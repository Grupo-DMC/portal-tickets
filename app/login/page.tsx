import type { Metadata } from "next";
import { Figtree, Outfit } from "next/font/google";
import { Login } from "./login";

export const metadata: Metadata = { title: "Ingresar" };

/* Se resuelve en cada petición, no en el build. */
export const dynamic = "force-dynamic";

const outfit = Outfit({ subsets: ["latin"], weight: ["300", "400", "500"], variable: "--font-outfit", display: "swap" });
const figtree = Figtree({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-figtree", display: "swap" });

export default function LoginPage() {
  return <Login fontClass={`${outfit.variable} ${figtree.variable}`} />;
}
