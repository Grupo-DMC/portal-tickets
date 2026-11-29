import { redirect } from "next/navigation";

/* La plataforma arranca siempre en el login. */
export default function Home() {
  redirect("/login");
}
