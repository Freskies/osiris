import { useCustom } from "@refinedev/core";
import { useState, type FormEvent } from "react";
import { dataProvider } from "./dataProvider";
import styles from "./App.module.css";

type Identity = {
  authenticated: boolean;
  isAdmin: boolean;
};

const sessionURL = "/api/session";

export function Admin() {
  const { result, query } = useCustom<Identity>({
    url: sessionURL,
    method: "get",
    queryOptions: { retry: false },
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const identity = result.data;
  let heading = "Checking admin status…";
  if (query.isError) {
    heading = "Admin status unavailable";
  } else if (identity) {
    heading = identity.isAdmin ? "You are an admin" : "You are not an admin";
  }

  async function updateSession(method: "post" | "delete", payload?: object) {
    setBusy(true);
    setError("");
    try {
      await dataProvider.custom!({ url: sessionURL, method, payload });
      await query.refetch();
    } catch (failure) {
      const status = (failure as { statusCode?: number }).statusCode;
      setError(status === 401 ? "Invalid username or password." : "Unable to update your session. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void updateSession("post", {
      username: form.get("username"),
      password: form.get("password"),
    });
  }

  return (
    <section className={styles.admin}>
      <h1 aria-live="polite">{heading}</h1>
      {identity?.authenticated ? (
        <button type="button" disabled={busy} onClick={() => void updateSession("delete")}>
          Sign out
        </button>
      ) : identity && (
        <form onSubmit={signIn}>
          <label htmlFor="username">Username</label>
          <input id="username" name="username" autoComplete="username" autoCapitalize="none"
            autoCorrect="off" spellCheck={false} required maxLength={128} />
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete="current-password"
            required maxLength={1024} />
          <button type="submit" disabled={busy}>Sign in</button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
