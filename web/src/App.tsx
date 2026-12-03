import { Refine, useCustom } from "@refinedev/core";
import routerProvider from "@refinedev/react-router";
import { BrowserRouter, Link, Route, Routes } from "react-router";
import { dataProvider } from "./dataProvider";
import { Admin } from "./Admin";
import styles from "./App.module.css";

function Home() {
  const { result, query } = useCustom<{ status: string }>({
    url: "/api/health",
    method: "get",
    queryOptions: { retry: false },
  });

  let status = "Unavailable";
  if (query.isPending) {
    status = "Checking…";
  } else if (!query.isError && result.data?.status === "ok") {
    status = "Online";
  }

  return (
    <>
      <h1>Osiris</h1>
      <p role="status">API status: {status}</p>
      <Link to="/admin">Admin status</Link>
    </>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Refine dataProvider={dataProvider} routerProvider={routerProvider} options={{ disableTelemetry: true }}>
        <main className={styles.main}>
          <Routes>
            <Route index element={<Home />} />
            <Route path="admin" element={<Admin />} />
            <Route
              path="*"
              element={
                <>
                  <h1>Page not found</h1>
                  <Link to="/">Return to Osiris</Link>
                </>
              }
            />
          </Routes>
        </main>
      </Refine>
    </BrowserRouter>
  );
}
