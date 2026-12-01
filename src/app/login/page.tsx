import { LoginForm } from "@/components/auth-forms";
import { Brand } from "@/components/shell";

export default async function Login({ searchParams }: { searchParams: Promise<{ password?: string }> }) {
  const { password } = await searchParams;
  return <main className="auth-layout"><section className="auth-panel">
    <Brand /><h1>Sign In</h1>
    {password === "set" && <p role="status">Your password is set. You can sign in now.</p>}
    <LoginForm />
    <p className="muted">Ask your household organizer for an invitation or recovery link.</p>
  </section></main>;
}
