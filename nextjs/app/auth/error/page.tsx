// Generic error response avoids exposing OAuth codes or token details to users.
export default function AuthenticationErrorPage() {
  return (
    <main className="mx-auto max-w-xl p-10">
      <h1 className="text-2xl font-semibold">Sign-in was not completed</h1>
      <p className="mt-3">Your session could not be verified. Please try again.</p>
      <a className="mt-6 inline-block underline" href="/auth/login">Try signing in again</a>
    </main>
  );
}
