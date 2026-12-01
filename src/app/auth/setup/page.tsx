import { SetupForm } from "@/components/auth-forms";
import { Brand } from "@/components/shell";

export default function Setup() {
  return <main className="auth-layout"><section className="auth-panel">
    <Brand /><h1>Set Your Password</h1><SetupForm />
  </section></main>;
}
